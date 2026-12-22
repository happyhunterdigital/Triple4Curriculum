/**
 * Triple4Curriculum Phase 1 backend trust layer.
 * All privileged writes (XP, grades, roles, secrets) happen here — never in the client.
 */
import { createHash } from "node:crypto";
import * as admin from "firebase-admin";
import { HttpsError, onCall, onRequest } from "firebase-functions/v2/https";
import { z } from "zod";
import { deleteUserStorage } from "./storageSecurity";

admin.initializeApp();
const db = admin.firestore();
const auth = admin.auth();

type Role = "teacher" | "learner" | "admin";

const RoleSchema = z.enum(["teacher", "learner", "admin"]);

function requireAuthUid(request: { auth?: { uid: string } | null }): string {
  if (!request.auth?.uid) {
    throw new HttpsError("unauthenticated", "Sign in required.");
  }
  return request.auth.uid;
}

function tokenRole(request: {
  auth?: { uid: string; token?: Record<string, unknown> } | null;
}): string | undefined {
  const t = request.auth?.token;
  if (!t || typeof t !== "object") return undefined;
  const r = (t as Record<string, unknown>).role;
  return typeof r === "string" ? r : undefined;
}

function requireAdmin(request: {
  auth?: { uid: string; token?: Record<string, unknown> } | null;
}): string {
  const uid = requireAuthUid(request);
  const t = request.auth?.token as Record<string, unknown> | undefined;
  const isAdmin = t?.role === "admin" || t?.admin === true;
  if (!isAdmin) throw new HttpsError("permission-denied", "Admin only.");
  return uid;
}

/**
 * Admin tiers (claims): full admin {role:'admin'} may mutate; view-only
 * admin {role:'admin', viewOnly:true} may read /admin surfaces but never
 * write. Every mutating admin callable must use requireFullAdmin.
 */
function isViewOnlyAdminToken(t: Record<string, unknown> | undefined): boolean {
  return !!t && (t.role === "admin" || t.admin === true) && t.viewOnly === true;
}

function requireFullAdmin(request: {
  auth?: { uid: string; token?: Record<string, unknown> } | null;
}): string {
  const uid = requireAuthUid(request);
  const t = request.auth?.token as Record<string, unknown> | undefined;
  const isAdmin = t?.role === "admin" || t?.admin === true;
  if (!isAdmin) throw new HttpsError("permission-denied", "Admin only.");
  if (isViewOnlyAdminToken(t)) {
    throw new HttpsError(
      "permission-denied",
      "View-only admin access cannot make changes. Only the full admin can do this.",
    );
  }
  return uid;
}

function requireStaff(request: {
  auth?: { uid: string; token?: Record<string, unknown> } | null;
}): string {
  const uid = requireAuthUid(request);
  const t = request.auth?.token as Record<string, unknown> | undefined;
  // View-only admins are read-only everywhere: never "staff" for writes.
  if (isViewOnlyAdminToken(t)) {
    throw new HttpsError("permission-denied", "View-only admin access is read-only.");
  }
  const role = tokenRole(request);
  const ok = t?.role === "admin" || t?.admin === true || role === "teacher" || role === "lecturer";
  if (!ok) throw new HttpsError("permission-denied", "Staff only.");
  return uid;
}

function sha256(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

function yyyymmdd(d = new Date()): string {
  return d.toISOString().slice(0, 10).replace(/-/g, "");
}

function minuteKey(d = new Date()): string {
  return d.toISOString().slice(0, 16).replace(/[-:T]/g, "");
}

function stamp(): string {
  return new Date().toISOString().replace("T", " ").slice(0, 16);
}

// ── setCustomRole (admin-only) ──────────────────────────────────────────────

const SetRoleSchema = z.object({
  uid: z.string().min(1).max(128),
  role: RoleSchema,
});

export const setCustomRole = onCall(async (request) => {
  requireFullAdmin(request);
  const parsed = SetRoleSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "uid and role required.");
  const { uid, role } = parsed.data;
  const claimsRole: Role = role;
  await auth.setCustomUserClaims(uid, { role: claimsRole });
  await db.doc(`users/${uid}`).set(
    { role: claimsRole, updatedAt: admin.firestore.FieldValue.serverTimestamp() },
    { merge: true },
  );
  return { success: true, uid, role: claimsRole };
});

// ── removeTeacher (full-admin-only, mandatory reason, audited) ─────────────
//
// Removing a teacher is destructive, so it is never a bare delete:
//   1. the caller must be an admin and must not be the target;
//   2. a reason category plus >=20 characters of detail are required, and the
//      caller must echo the word REMOVE (enforced again here, not just in UI);
//   3. the teacher custom claim is revoked (claims are the only authority);
//   4. sign-in is disabled and refresh tokens are revoked so a live session
//      cannot keep the faculty surface open;
//   5. the `teachers/{uid}` staff record is deleted;
//   6. `users/{uid}` is retained as an archived stub because grades,
//      attendance and submissions reference it for academic-record integrity;
//   7. the reason is written to the admin-only `audit_logs` collection.
// The Auth account itself is disabled, not deleted, so the audit trail and
// learner records stay resolvable and an admin can restore it in the console.

const TeacherRemovalCategorySchema = z.enum([
  "resigned",
  "misconduct",
  "safeguarding",
  "nonperformance",
  "duplicate",
  "other",
]);

const RemoveTeacherSchema = z.object({
  uid: z.string().min(1).max(128),
  category: TeacherRemovalCategorySchema,
  detail: z.string().trim().min(20).max(1000),
  confirmation: z.literal("REMOVE"),
});

const TEACHER_REMOVAL_LABELS: Record<z.infer<typeof TeacherRemovalCategorySchema>, string> = {
  resigned: "Resigned or contract ended",
  misconduct: "Misconduct or policy violation",
  safeguarding: "Safeguarding or learner-safety concern",
  nonperformance: "Non-performance or abandonment of duties",
  duplicate: "Duplicate or erroneous account",
  other: "Other",
};

export const removeTeacher = onCall(async (request) => {
  const actorUid = requireFullAdmin(request);
  const parsed = RemoveTeacherSchema.safeParse(request.data);
  if (!parsed.success) {
    throw new HttpsError(
      "invalid-argument",
      "A reason category, at least 20 characters of detail and the REMOVE confirmation are required.",
    );
  }
  const { uid: targetUid, category, detail } = parsed.data;
  const reason = detail.replace(/\s+/g, " ").trim();
  if (reason.length < 20) {
    throw new HttpsError("invalid-argument", "The removal reason must be at least 20 characters.");
  }
  if (targetUid === actorUid) {
    throw new HttpsError("failed-precondition", "You cannot remove your own account.");
  }

  const userRef = db.doc(`users/${targetUid}`);
  const teacherRef = db.doc(`teachers/${targetUid}`);
  const [userSnap, teacherSnap] = await Promise.all([userRef.get(), teacherRef.get()]);

  let authUser: admin.auth.UserRecord | null = null;
  try {
    authUser = await auth.getUser(targetUid);
  } catch (err) {
    // A provisioned directory entry may never have registered, so there is no
    // Auth record to disable. Anything else is a real failure.
    if ((err as { code?: string }).code !== "auth/user-not-found") throw err;
  }

  const claimRole = typeof authUser?.customClaims?.role === "string" ? authUser.customClaims.role : undefined;
  const profileRole = String(userSnap.data()?.role ?? "");
  const profileStatus = String(userSnap.data()?.status ?? "");

  const wasTeacher =
    claimRole === "teacher" ||
    claimRole === "lecturer" ||
    profileRole === "teacher" ||
    profileRole === "lecturer" ||
    teacherSnap.exists;

  if (!wasTeacher) {
    throw new HttpsError("failed-precondition", "This account is not a teacher.");
  }
  if (claimRole === "admin" || profileRole === "admin") {
    throw new HttpsError(
      "failed-precondition",
      "This account is an administrator. Remove the admin role first.",
    );
  }
  if (profileStatus === "removed" && !authUser) {
    throw new HttpsError("failed-precondition", "This teacher has already been removed.");
  }

  const targetName =
    authUser?.displayName ||
    (userSnap.data()?.name as string | undefined) ||
    authUser?.email ||
    targetUid;
  const targetEmail = authUser?.email || (userSnap.data()?.email as string | undefined) || "";

  // Revoke faculty authority first: claims are what firestore.rules trust.
  if (authUser) {
    await auth.setCustomUserClaims(targetUid, { role: "learner" });
    await auth.updateUser(targetUid, { disabled: true });
    await auth.revokeRefreshTokens(targetUid);
  }

  const now = admin.firestore.FieldValue.serverTimestamp();
  const actorToken = request.auth?.token as Record<string, unknown> | undefined;
  const actorDoc = await db.doc(`users/${actorUid}`).get().catch(() => null);
  const actorName = String(
    (actorDoc?.exists && actorDoc.data()?.name) ||
      actorToken?.name ||
      actorToken?.email ||
      actorUid,
  );

  // The archive, the staff-record delete and the audit entry commit together:
  // a removal can never land without its written reason behind it.
  const auditRef = db.collection("audit_logs").doc();
  const batch = db.batch();
  if (teacherSnap.exists) batch.delete(teacherRef);
  batch.set(
    userRef,
    {
      role: "learner",
      status: "removed",
      removedAt: now,
      removedBy: actorUid,
      removalCategory: category,
      updatedAt: now,
    },
    { merge: true },
  );
  batch.set(auditRef, {
    userId: actorUid,
    userName: actorName,
    userRole: "admin",
    action: "REMOVE_TEACHER",
    resource: `/teachers/${targetUid}`,
    details: `Removed teacher ${targetName}${targetEmail ? ` (${targetEmail})` : ""}. Category: ${
      TEACHER_REMOVAL_LABELS[category]
    }. Reason: ${reason}`,
    ipAddress: "not-collected (callable)",
    status: "SUCCESS",
    popiaCompliant: true,
    timestamp: stamp(),
    createdAt: now,
    targetUid,
    targetEmail,
    reasonCategory: category,
    reasonDetail: reason,
  });
  await batch.commit();

  // Registration documents (ID scans, certificates, CVs) are personal data:
  // removal deletes them from Storage. Best effort - the account is already
  // disabled and archived, so a storage hiccup must not fail the removal.
  let documentsDeleted = 0;
  try {
    documentsDeleted = await deleteUserStorage(targetUid);
  } catch {
    // Left for the scheduled retention purge to retry.
  }

  return {
    success: true,
    uid: targetUid,
    auditId: auditRef.id,
    signInDisabled: Boolean(authUser),
    detailLength: reason.length,
    documentsDeleted,
  };
});

// ── removeStudent (full-admin-only, mandatory reason, audited) ─────────────
//
// Student/learner cleanup is for test, demo, duplicate or erroneous accounts:
//   1. the caller must be a FULL admin (view-only admins are read-only) and
//      must not be the target;
//   2. a reason category plus >=20 characters of detail are required, and the
//      caller must echo the word REMOVE (enforced again here, not just in UI);
//   3. sign-in is disabled and refresh tokens are revoked;
//   4. the `students/{uid}` registration record is deleted;
//   5. `users/{uid}` is retained as an archived stub (status 'removed') so
//      submissions/attendance references stay resolvable;
//   6. the reason is written to the admin-only `audit_logs` collection.
// The Auth account itself is disabled, not deleted, so the audit trail stays
// resolvable and an admin can restore it in the console.

const StudentRemovalCategorySchema = z.enum([
  "test-account",
  "demo-account",
  "duplicate",
  "erroneous-registration",
  "withdrawn",
  "safeguarding",
  "other",
]);

const RemoveStudentSchema = z.object({
  uid: z.string().min(1).max(128),
  category: StudentRemovalCategorySchema,
  detail: z.string().trim().min(20).max(1000),
  confirmation: z.literal("REMOVE"),
});

const STUDENT_REMOVAL_LABELS: Record<z.infer<typeof StudentRemovalCategorySchema>, string> = {
  "test-account": "Test account",
  "demo-account": "Demo account",
  duplicate: "Duplicate or erroneous account",
  "erroneous-registration": "Registration submitted in error",
  withdrawn: "Withdrawn by learner or guardian",
  safeguarding: "Safeguarding concern",
  other: "Other",
};

export const removeStudent = onCall(async (request) => {
  const actorUid = requireFullAdmin(request);
  const parsed = RemoveStudentSchema.safeParse(request.data);
  if (!parsed.success) {
    throw new HttpsError(
      "invalid-argument",
      "A reason category, at least 20 characters of detail and the REMOVE confirmation are required.",
    );
  }
  const { uid: targetUid, category, detail } = parsed.data;
  const reason = detail.replace(/\s+/g, " ").trim();
  if (reason.length < 20) {
    throw new HttpsError("invalid-argument", "The removal reason must be at least 20 characters.");
  }
  if (targetUid === actorUid) {
    throw new HttpsError("failed-precondition", "You cannot remove your own account.");
  }

  const userRef = db.doc(`users/${targetUid}`);
  const studentRef = db.doc(`students/${targetUid}`);
  const teacherAppRef = db.doc(`teacher_applications/${targetUid}`);
  const [userSnap, studentSnap, teacherAppSnap] = await Promise.all([
    userRef.get(),
    studentRef.get(),
    teacherAppRef.get(),
  ]);

  let authUser: admin.auth.UserRecord | null = null;
  try {
    authUser = await auth.getUser(targetUid);
  } catch (err) {
    if ((err as { code?: string }).code !== "auth/user-not-found") throw err;
  }

  const claimRole = typeof authUser?.customClaims?.role === "string" ? authUser.customClaims.role : undefined;
  const profileRole = String(userSnap.data()?.role ?? "");
  const profileStatus = String(userSnap.data()?.status ?? "");

  const wasStudent =
    claimRole === "learner" ||
    claimRole === "student" ||
    profileRole === "learner" ||
    profileRole === "student" ||
    studentSnap.exists;

  if (!wasStudent) {
    throw new HttpsError("failed-precondition", "This account is not a student/learner.");
  }
  if (claimRole === "admin" || profileRole === "admin" || claimRole === "teacher" || claimRole === "lecturer" || teacherAppSnap.exists) {
    throw new HttpsError(
      "failed-precondition",
      "This account is staff or an admin. Use the teacher removal flow instead.",
    );
  }
  if (profileStatus === "removed" && !studentSnap.exists && !authUser) {
    throw new HttpsError("failed-precondition", "This student has already been removed.");
  }

  const targetName =
    authUser?.displayName ||
    (userSnap.data()?.name as string | undefined) ||
    (studentSnap.data()?.name as string | undefined) ||
    authUser?.email ||
    targetUid;
  const targetEmail = authUser?.email || (userSnap.data()?.email as string | undefined) || "";

  if (authUser) {
    await auth.updateUser(targetUid, { disabled: true });
    await auth.revokeRefreshTokens(targetUid);
  }

  const now = admin.firestore.FieldValue.serverTimestamp();
  const actorToken = request.auth?.token as Record<string, unknown> | undefined;
  const actorDoc = await db.doc(`users/${actorUid}`).get().catch(() => null);
  const actorName = String(
    (actorDoc?.exists && actorDoc.data()?.name) ||
      actorToken?.name ||
      actorToken?.email ||
      actorUid,
  );

  const auditRef = db.collection("audit_logs").doc();
  const batch = db.batch();
  if (studentSnap.exists) batch.delete(studentRef);
  batch.set(
    userRef,
    {
      status: "removed",
      removedAt: now,
      removedBy: actorUid,
      removalCategory: category,
      updatedAt: now,
    },
    { merge: true },
  );
  batch.set(auditRef, {
    userId: actorUid,
    userName: actorName,
    userRole: "admin",
    action: "REMOVE_STUDENT",
    resource: `/students/${targetUid}`,
    details: `Removed student ${targetName}${targetEmail ? ` (${targetEmail})` : ""}. Category: ${
      STUDENT_REMOVAL_LABELS[category]
    }. Reason: ${reason}`,
    ipAddress: "not-collected (callable)",
    status: "SUCCESS",
    popiaCompliant: true,
    timestamp: stamp(),
    createdAt: now,
    targetUid,
    targetEmail,
    reasonCategory: category,
    reasonDetail: reason,
  });
  await batch.commit();

  let documentsDeleted = 0;
  try {
    documentsDeleted = await deleteUserStorage(targetUid);
  } catch {
    // Left for the scheduled retention purge to retry.
  }

  return {
    success: true,
    uid: targetUid,
    auditId: auditRef.id,
    signInDisabled: Boolean(authUser),
    detailLength: reason.length,
    documentsDeleted,
  };
});

// ── generateQuiz (auth, quota 20/day, cache) ────────────────────────────────

const QuizSchema = z.object({
  topic: z.string().min(1).max(200),
  difficulty: z.string().min(1).max(80).optional(),
});

interface Quiz {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  xpReward: number;
}

function cannedQuiz(topic: string): Quiz {
  return {
    question: `Under the 444 Curriculum framework for ${topic}, what is the primary guarantee provided by state machine replication?`,
    options: [
      "Deterministic state convergence across all un-crashed nodes executing log operations in the identical sequence",
      "Elimination of network hardware latency",
      "Automatic conversion of all unstructured data into relational tables",
      "Zero CPU overhead during cryptographic signing",
    ],
    correctIndex: 0,
    explanation:
      "State machine replication guarantees identical inputs executed in exact order on deterministic machines produce identical state.",
    xpReward: 150,
  };
}

async function geminiQuiz(topic: string, difficulty: string): Promise<Quiz | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  try {
    const prompt =
      `Return ONLY valid JSON with keys question, options (4 strings), correctIndex (0-3), ` +
      `explanation, xpReward (number). Topic: ${topic}. Level: ${difficulty}.`;
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
      },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    const parsed = JSON.parse(text.slice(start, end + 1)) as Partial<Quiz>;
    if (
      typeof parsed.question !== "string" ||
      !Array.isArray(parsed.options) ||
      parsed.options.length !== 4 ||
      typeof parsed.correctIndex !== "number"
    ) {
      return null;
    }
    return {
      question: parsed.question,
      options: parsed.options.map(String),
      correctIndex: Math.min(3, Math.max(0, Math.floor(parsed.correctIndex))),
      explanation: String(parsed.explanation ?? ""),
      xpReward: Number(parsed.xpReward ?? 150),
    };
  } catch {
    return null;
  }
}

export const generateQuiz = onCall(
  { secrets: ["GEMINI_API_KEY"] },
  async (request) => {
    const uid = requireAuthUid(request);
    const parsed = QuizSchema.safeParse(request.data);
    if (!parsed.success) throw new HttpsError("invalid-argument", "topic required.");
    const topic = parsed.data.topic.trim();
    const difficulty = (parsed.data.difficulty ?? "Undergraduate Level 3").trim();

    // Per-uid daily quota: 20.
    const quotaId = `${uid}_${yyyymmdd()}`;
    const quotaRef = db.doc(`quiz_quotas/${quotaId}`);
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(quotaRef);
      const count = Number((snap.data()?.count ?? 0) as number);
      if (count >= 20) throw new HttpsError("resource-exhausted", "Daily quiz quota reached (20).");
      tx.set(quotaRef, { uid, count: count + 1, updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
    });

    // Cache per topic + difficulty.
    const cacheId = sha256(`${topic.toLowerCase()}::${difficulty.toLowerCase()}`).slice(0, 48);
    const cacheRef = db.doc(`quiz_cache/${cacheId}`);
    const cached = await cacheRef.get();
    if (cached.exists) {
      const data = cached.data() as { quiz?: Quiz } | undefined;
      if (data?.quiz?.question) return { quiz: data.quiz, cached: true };
    }

    const quiz = (await geminiQuiz(topic, difficulty)) ?? cannedQuiz(topic);
    await cacheRef.set({
      topic,
      difficulty,
      quiz,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    return { quiz, cached: false };
  },
);

// ── aiTutor (auth, quota 40/day) ────────────────────────────────────────────

const TutorSchema = z.object({
  message: z.string().min(1).max(2000),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(4000),
      }),
    )
    .max(12)
    .optional(),
});

async function geminiTutor(
  message: string,
  history: Array<{ role: "user" | "assistant"; content: string }>,
): Promise<string | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  try {
    const system =
      "You are the 444 Academic Copilot for Triple 4 Curriculum Online School " +
      "(South Africa, NQF-aligned). Help learners understand their syllabus, " +
      "assignments and rubric criteria. Be concise, use Markdown, show reasoning " +
      "steps, and never invent citations, grades or policies. For high-stakes " +
      "grading or safeguarding questions, tell them to contact faculty. Keep " +
      "answers under 400 words.";
    const contents = [
      ...history.slice(-10).map(h => ({
        role: h.role === "assistant" ? "model" : "user",
        parts: [{ text: h.content }],
      })),
      { role: "user", parts: [{ text: message }] },
    ];
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents,
          generationConfig: { temperature: 0.4, maxOutputTokens: 700 },
        }),
      },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text =
      data.candidates?.[0]?.content?.parts?.map(p => p.text ?? "").join("") ?? "";
    return text.trim() || null;
  } catch {
    return null;
  }
}

export const aiTutor = onCall({ secrets: ["GEMINI_API_KEY"] }, async request => {
  const uid = requireAuthUid(request);
  const parsed = TutorSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "A message is required.");
  const message = parsed.data.message.trim();
  const history = parsed.data.history ?? [];

  // Per-uid daily quota: 40.
  const quotaId = `${uid}_${yyyymmdd()}`;
  const quotaRef = db.doc(`tutor_quotas/${quotaId}`);
  await db.runTransaction(async tx => {
    const snap = await tx.get(quotaRef);
    const count = Number((snap.data()?.count ?? 0) as number);
    if (count >= 40) throw new HttpsError("resource-exhausted", "Daily AI tutor quota reached (40).");
    tx.set(
      quotaRef,
      { uid, count: count + 1, updatedAt: admin.firestore.FieldValue.serverTimestamp() },
      { merge: true },
    );
  });

  const text = await geminiTutor(message, history);
  if (!text) throw new HttpsError("unavailable", "The AI tutor is unavailable right now.");
  return { text };
});

// ── completeLectureAndAwardXP (auth, server-side XP) ─────────────────────────

const CompleteLectureSchema = z.object({
  lectureId: z.string().min(1).max(128),
  quizPassed: z.boolean().optional(),
  studentId: z.string().min(1).max(128).optional(),
});

export const completeLectureAndAwardXP = onCall(async (request) => {
  const caller = requireAuthUid(request);
  const parsed = CompleteLectureSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "lectureId required.");
  const { lectureId, quizPassed } = parsed.data;

  // Learners may only award XP to themselves; staff may pass studentId.
  let target = caller;
  const role = tokenRole(request);
  const callerToken = request.auth?.token as Record<string, unknown> | undefined;
  const isStaffCaller =
    !isViewOnlyAdminToken(callerToken) &&
    (callerToken?.admin === true ||
      role === "admin" ||
      role === "teacher" ||
      role === "lecturer");
  if (parsed.data.studentId && parsed.data.studentId !== caller) {
    if (!isStaffCaller) throw new HttpsError("permission-denied", "Cannot award XP to others.");
    target = parsed.data.studentId;
  }

  const award = quizPassed ? 200 : 100;
  const result = await db.runTransaction(async (tx) => {
    const userRef = db.doc(`users/${target}`);
    const snap = await tx.get(userRef);
    const prev = (snap.data() ?? {}) as Record<string, unknown>;
    const prevXp = Number(prev.xp ?? 0);
    const xp = prevXp + award;
    const level = Math.floor(xp / 400) + 1;
    tx.set(
      userRef,
      {
        xp,
        level,
        streakDays: Number(prev.streakDays ?? 0) + 1,
        lastActiveDate: new Date().toISOString().slice(0, 10),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
    const lectureRef = db.doc(`lectures/${lectureId}`);
    tx.set(lectureRef, { completed: true }, { merge: true });
    return { xp, level };
  });

  await db.collection("audit_logs").add({
    userId: caller,
    action: "LECTURE_COMPLETED",
    resource: `/lectures/${lectureId}`,
    details: `Server-awarded ${award} XP to ${target}.`.slice(0, 1500),
    status: "SUCCESS",
    timestamp: stamp(),
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  return { success: true, studentId: target, xpAwarded: award, xp: result.xp, level: result.level };
});

// ── gradeSubmission (staff-only) ─────────────────────────────────────────────

const GradeSchema = z.object({
  submissionId: z.string().min(1).max(128),
  grade: z.number().min(0).max(1000),
  feedback: z.string().max(5000).optional(),
  rubricScores: z.record(z.string(), z.number()).optional(),
  graderName: z.string().max(120).optional(),
});

export const gradeSubmission = onCall(async (request) => {
  const caller = requireAuthUid(request);
  requireStaff(request);
  const parsed = GradeSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "submissionId and grade required.");

  const { submissionId, grade, feedback, rubricScores, graderName } = parsed.data;
  const subRef = db.doc(`submissions/${submissionId}`);
  const snap = await subRef.get();
  if (!snap.exists) throw new HttpsError("not-found", "Submission not found.");
  const current = snap.data() as Record<string, unknown>;

  await subRef.update({
    status: "graded",
    grade: Number(grade),
    feedback: feedback ?? "",
    rubricScores: rubricScores ?? {},
    gradedBy: graderName ?? caller,
    gradedAt: stamp(),
  });
  await db.collection("notifications").add({
    recipientRole: "student",
    recipientId: current.studentId,
    title: `Assignment Graded: ${String(current.assignmentTitle ?? "Assignment")}`,
    message: `Score: ${grade}. Graded by ${graderName ?? caller}. Check detailed rubric feedback.`,
    category: "grading",
    timestamp: stamp(),
    read: false,
    actionUrl: "/assignments",
    priority: "high",
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });
  return { success: true, submissionId };
});

// ── writeAudit (auth, size-checked, 30/min quota) ───────────────────────────

const AuditSchema = z.object({
  action: z.string().min(1).max(120),
  resource: z.string().min(1).max(300),
  details: z.string().min(1).max(1500),
});

export const writeAudit = onCall(async (request) => {
  const uid = requireAuthUid(request);
  const parsed = AuditSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "action/resource/details required.");

  const quotaId = `${uid}_${minuteKey()}`;
  const quotaRef = db.doc(`audit_quotas/${quotaId}`);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(quotaRef);
    const count = Number((snap.data()?.count ?? 0) as number);
    if (count >= 30) throw new HttpsError("resource-exhausted", "Audit rate limit (30/min).");
    tx.set(quotaRef, { uid, count: count + 1 }, { merge: true });
  });

  const ref = await db.collection("audit_logs").add({
    userId: uid,
    userName: String((request.auth?.token as Record<string, unknown> | undefined)?.name ?? uid),
    action: parsed.data.action,
    resource: parsed.data.resource,
    details: parsed.data.details,
    status: "SUCCESS",
    timestamp: stamp(),
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });
  return { success: true, id: ref.id };
});

// ── sendEmailNudge (staff-only, Resend stub + notification/message writes) ───

const NudgeSchema = z.object({
  recipientId: z.string().min(1).max(128),
  title: z.string().min(1).max(160),
  message: z.string().min(1).max(4000),
  email: z.string().email().optional(),
});

export const sendEmailNudge = onCall(
  { secrets: ["RESEND_API_KEY"] },
  async (request) => {
    const caller = requireAuthUid(request);
    requireStaff(request);
    const parsed = NudgeSchema.safeParse(request.data);
    if (!parsed.success) throw new HttpsError("invalid-argument", "recipientId/title/message required.");
    const { recipientId, title, message, email } = parsed.data;

    // Best-effort email via Resend; stub (log + continue) when unconfigured.
    const apiKey = process.env.RESEND_API_KEY;
    let emailSent = false;
    if (apiKey && email) {
      try {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            from: "Triple 4 Curriculum Online School <noreply@triple4c.com>",
            to: [email],
            subject: title,
            text: message,
          }),
        });
        emailSent = res.ok;
      } catch {
        emailSent = false;
      }
    }

    const ts = admin.firestore.FieldValue.serverTimestamp();
    await db.collection("notifications").add({
      recipientRole: "student",
      recipientId,
      title,
      message,
      category: "academic",
      timestamp: stamp(),
      read: false,
      priority: "high",
      actionUrl: "/lectures",
      createdAt: ts,
    });
    await db.collection("messages").add({
      senderId: caller,
      channelId: "staff-nudge",
      recipientId,
      message: `[STAFF NUDGE] ${message}`.slice(0, 4000),
      timestamp: stamp(),
      createdAt: ts,
    });
    return { success: true, emailSent };
  },
);

// ── createCertificate (staff or self-completion) ─────────────────────────────

const CertSchema = z.object({
  studentId: z.string().min(1).max(128).optional(),
  courseId: z.string().min(1).max(128),
  courseTitle: z.string().min(1).max(200).optional(),
});

export const createCertificate = onCall(async (request) => {
  const caller = requireAuthUid(request);
  const parsed = CertSchema.safeParse(request.data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "courseId required.");

  const role = tokenRole(request);
  const callerToken = request.auth?.token as Record<string, unknown> | undefined;
  const isStaffCaller =
    !isViewOnlyAdminToken(callerToken) &&
    (callerToken?.admin === true ||
      role === "admin" ||
      role === "teacher" ||
      role === "lecturer");
  const studentId = parsed.data.studentId ?? caller;
  if (studentId !== caller && !isStaffCaller) {
    throw new HttpsError("permission-denied", "Cannot issue certificates to others.");
  }

  const ref = await db.collection("certificates").add({
    studentId,
    courseId: parsed.data.courseId,
    courseTitle: parsed.data.courseTitle ?? parsed.data.courseId,
    issuedBy: caller,
    storagePath: `certificates/${studentId}/${parsed.data.courseId}.pdf`,
    status: "issued",
    issuedAt: stamp(),
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });
  return { success: true, id: ref.id, storagePath: `certificates/${studentId}/${parsed.data.courseId}.pdf` };
});

// ── Phase 4: retention + DSR (purgeExpired, exportMyDataStrict, eraseMyData) ──
export * from "./retention";
export * from "./youtubeSync";
export * from "./attendanceThanks";
export * from "./welcomeEmail";
export * from "./storageSecurity";

// ── Payment webhooks (signature-verified, PayFast-validated, idempotent) ───

/** Monthly ZAR tuition per phase, matching the published pricing table. */
const PAYFAST_MONTHLY_ZAR: Record<string, number> = {
  Foundation: 1500,
  Intermediate: 2500,
  Senior: 3500,
  FET: 4500,
};
const PAYFAST_ANNUAL_MONTHS = 12;

/**
 * PayFast signature: sort fields, URL-encode values (%20 -> +), join with &,
 * then append "&passphrase=<encoded>" when a passphrase is configured.
 */
function payfastSignature(fields: Record<string, string>, passphrase: string): string {
  const pairs = Object.keys(fields)
    .filter((key) => key !== "signature" && fields[key] !== undefined && fields[key] !== null && fields[key] !== "")
    .sort()
    .map((key) => `${key}=${encodeURIComponent(fields[key]).replace(/%20/g, "+")}`)
    .join("&");
  const withPassphrase = passphrase
    ? `${pairs}&passphrase=${encodeURIComponent(passphrase).replace(/%20/g, "+")}`
    : pairs;
  return createHash("md5").update(withPassphrase).digest("hex");
}

const CheckoutSchema = z.object({
  plan: z.enum(["monthly", "annual"]).default("monthly"),
  phase: z.string().max(40).optional(),
});

/**
 * Creates a pending payment + returns the PayFast process URL and signed fields.
 * The client POSTs those fields (full-page redirect), so card details never
 * touch T4C / Firebase. Amount is computed server-side from the phase.
 */
export const createPayfastCheckout = onCall(
  { secrets: ["PAYFAST_MERCHANT_ID", "PAYFAST_MERCHANT_KEY", "PAYFAST_PASSPHRASE"] },
  async (request) => {
    const uid = requireAuthUid(request);
    const parsed = CheckoutSchema.safeParse(request.data ?? {});
    if (!parsed.success) throw new HttpsError("invalid-argument", "Invalid checkout request.");
    const { plan } = parsed.data;

    const userSnap = await db.doc(`users/${uid}`).get();
    const user = (userSnap.data() ?? {}) as Record<string, unknown>;
    const phase = parsed.data.phase || String(user.departmentId ?? user.department ?? "");
    const monthly = PAYFAST_MONTHLY_ZAR[phase];
    if (!monthly) {
      throw new HttpsError(
        "failed-precondition",
        "Select a phase (Foundation, Intermediate, Senior or FET) before paying.",
      );
    }

    const merchantId = process.env.PAYFAST_MERCHANT_ID ?? "";
    const merchantKey = process.env.PAYFAST_MERCHANT_KEY ?? "";
    // Secret Manager cannot store an empty value; "none" = no passphrase.
    const passphrase = process.env.PAYFAST_PASSPHRASE === "none" ? "" : (process.env.PAYFAST_PASSPHRASE ?? "");
    if (!merchantId || !merchantKey) {
      throw new HttpsError("failed-precondition", "PayFast is not configured yet.");
    }

    const amount = (plan === "annual" ? monthly * PAYFAST_ANNUAL_MONTHS : monthly).toFixed(2);
    const base = (process.env.APP_BASE_URL || "https://triple4c.com").replace(/\/$/, "");
    const sandbox = (process.env.PAYFAST_SANDBOX ?? "").toLowerCase() === "true";
    const project = process.env.GCLOUD_PROJECT || "triple4curriculum";

    const token = (request.auth?.token ?? {}) as Record<string, unknown>;
    const email = String(user.email ?? token.email ?? "");
    const fullName = String(user.name ?? token.name ?? "Triple 4C Parent").trim();
    const [firstName, ...rest] = fullName.split(/\s+/);
    const mPaymentId = `t4c_${uid.slice(0, 8)}_${Date.now()}`;

    const fields: Record<string, string> = {
      merchant_id: merchantId,
      merchant_key: merchantKey,
      return_url: `${base}/dashboard?payment=success`,
      cancel_url: `${base}/onboarding?payment=cancelled`,
      notify_url: `https://us-central1-${project}.cloudfunctions.net/payfastWebhook`,
      name_first: firstName || "Triple 4C",
      name_last: rest.join(" ") || "Parent",
      email_address: email,
      m_payment_id: mPaymentId,
      amount,
      item_name: `Triple 4C ${phase} tuition (${plan})`.slice(0, 100),
      email_confirmation: "1",
      confirmation_address: email,
    };
    const signature = payfastSignature(fields, passphrase);

    await db.doc(`payments/${mPaymentId}`).set({
      provider: "payfast",
      uid,
      phase,
      plan,
      amount: Number(amount),
      status: "pending",
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    return {
      url: sandbox
        ? "https://sandbox.payfast.co.za/eng/process"
        : "https://www.payfast.co.za/eng/process",
      fields: { ...fields, signature },
      sandbox,
      mPaymentId,
    };
  },
);

export const payfastWebhook = onRequest(
  { secrets: ["PAYFAST_MERCHANT_ID", "PAYFAST_MERCHANT_KEY", "PAYFAST_PASSPHRASE"] },
  async (req, res): Promise<void> => {
    if (req.method !== "POST") {
      res.status(405).send("Method not allowed");
      return;
    }

    const body = (req.body ?? {}) as Record<string, string>;
    const passphrase = process.env.PAYFAST_PASSPHRASE === "none" ? "" : (process.env.PAYFAST_PASSPHRASE ?? "");
    const { signature, ...params } = body;

    // 1. Signature: recompute over sorted fields (+ passphrase).
    const expected = payfastSignature(params, passphrase);
    if (!signature || String(signature).toLowerCase() !== expected) {
      console.warn("payfast webhook: bad signature", body.m_payment_id);
      res.status(400).send("Bad signature");
      return;
    }

    const paymentId = String(body.m_payment_id ?? "");
    const paymentRef = paymentId ? db.doc(`payments/${paymentId}`) : null;
    const paymentSnap = paymentRef ? await paymentRef.get() : null;
    const payment = (paymentSnap?.data() ?? null) as
      | { uid?: string; amount?: number; plan?: string; phase?: string }
      | null;

    // 2. Amount must match the pending payment we created (prevents tampering).
    const gross = Number(body.amount_gross ?? body.amount ?? 0);
    if (payment && Number.isFinite(gross) && Math.abs(Number(payment.amount ?? 0) - gross) > 0.01) {
      console.warn("payfast webhook: amount mismatch", { paymentId, expected: payment.amount, gross });
      res.status(400).send("Amount mismatch");
      return;
    }

    // 3. Server-to-server validation with PayFast (the authoritative check).
    const sandbox = (process.env.PAYFAST_SANDBOX ?? "").toLowerCase() === "true";
    const validateUrl = sandbox
      ? "https://sandbox.payfast.co.za/eng/query/validate"
      : "https://www.payfast.co.za/eng/query/validate";
    try {
      const validation = await fetch(validateUrl, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams(body).toString(),
      });
      const verdict = (await validation.text()).trim().toUpperCase();
      if (verdict !== "VALID") {
        console.warn("payfast webhook: validation failed", { paymentId, verdict });
        res.status(400).send("Invalid");
        return;
      }
    } catch (e) {
      console.error("payfast webhook: validation request failed", e);
      res.status(500).send("Validation unavailable");
      return;
    }

    const status = String(body.payment_status ?? "UNKNOWN").toUpperCase();
    const record = {
      provider: "payfast",
      eventType: status,
      pfPaymentId: String(body.pf_payment_id ?? ""),
      amountGross: gross,
      payload: body,
      receivedAt: admin.firestore.FieldValue.serverTimestamp(),
    };

    if (paymentRef) {
      await paymentRef.set({ ...record, status }, { merge: true });
    } else {
      // Unknown reference: keep an audit record but do not grant access.
      await db.collection("payments").add({ ...record, status, unlinked: true });
    }

    // 4. On success, unlock the learner's payment status (idempotent).
    if (status === "COMPLETE" && payment?.uid) {
      await db.doc(`students/${payment.uid}`).set(
        {
          payment: {
            status: "paid",
            provider: "payfast",
            plan: payment.plan ?? "monthly",
            phase: payment.phase ?? "",
            lastPaymentId: paymentId,
            paidAt: stamp(),
          },
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
      await db.collection("audit_logs").add({
        userId: payment.uid,
        action: "PAYFAST_PAYMENT_COMPLETE",
        resource: `/payments/${paymentId}`,
        details: `${payment.phase ?? ""} ${payment.plan ?? ""} tuition paid: R${gross.toFixed(2)}.`,
        status: "SUCCESS",
        timestamp: stamp(),
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    }

    res.status(200).send("OK");
  },
);

// ── verifyEftPayment (staff-only, manual EFT reconciliation) ─────────────────

const VerifyEftSchema = z.object({
  applicantId: z.string().min(1).max(128),
  note: z.string().max(500).optional(),
});

/**
 * EFT deposits cannot be matched automatically. A staff member checks the bank
 * statement and the uploaded proof, then calls this function. The client can
 * never set payment.status = 'paid' itself (see firestore.rules), and every
 * verification is written to the admin-only audit_logs collection.
 */
export const verifyEftPayment = onCall(async (request) => {
  const verifierUid = requireStaff(request);
  const parsed = VerifyEftSchema.safeParse(request.data);
  if (!parsed.success) {
    throw new HttpsError("invalid-argument", "A valid applicant id is required.");
  }

  const ref = db.doc(`students/${parsed.data.applicantId}`);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError("not-found", "Learner registration not found.");

  const data = snap.data() as Record<string, unknown>;
  const payment = (data.payment ?? {}) as Record<string, unknown>;
  if (payment.method !== "eft") {
    throw new HttpsError("failed-precondition", "This registration is not paying by EFT.");
  }
  if (payment.status === "paid") {
    return { success: true, alreadyPaid: true, auditId: "" };
  }
  if (payment.status !== "invoice_pending") {
    throw new HttpsError("failed-precondition", "Only invoice-pending EFT registrations can be verified.");
  }
  const eft = (payment.eft ?? {}) as Record<string, unknown>;
  const proof = Array.isArray(eft.documents) ? eft.documents : [];
  if (proof.length === 0) {
    throw new HttpsError("failed-precondition", "The learner has not uploaded proof of payment yet.");
  }

  await ref.set(
    {
      payment: {
        ...payment,
        status: "paid",
        provider: "eft",
        verifiedBy: verifierUid,
        verifiedAt: stamp(),
        verificationNote: parsed.data.note ?? "",
      },
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true },
  );

  const audit = await db.collection("audit_logs").add({
    userId: verifierUid,
    action: "EFT_PAYMENT_VERIFIED",
    resource: `/students/${parsed.data.applicantId}`,
    details: `EFT payment verified for ${String(data.name ?? parsed.data.applicantId)}. Reference: ${String(eft.reference ?? "unknown")}.${parsed.data.note ? ` Note: ${parsed.data.note}` : ""}`,
    status: "SUCCESS",
    timestamp: stamp(),
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  return { success: true, alreadyPaid: false, auditId: audit.id };
});
