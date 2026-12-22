import { getFunctionsClient } from "./firebase";
import { localTutorAnswer } from "./tutorFallback";

/**
 * Lazy callable factory. `firebase/functions` is code-split, so a visitor who
 * never triggers a Cloud Function never downloads the SDK.
 */
export async function callable<TIn, TOut>(name: string) {
  const [{ httpsCallable }, functions] = await Promise.all([
    import("firebase/functions"),
    getFunctionsClient(),
  ]);
  return httpsCallable<TIn, TOut>(functions, name);
}

export { getFunctionsClient };

export interface Quiz {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  xpReward: number;
}

export interface QuizResponse {
  quiz: Quiz;
  cached?: boolean;
}

function cannedQuiz(topic: string): Quiz {
  return {
    question: `Under the 444 Curriculum framework for ${topic || "Distributed Consensus"}, what is the primary guarantee provided by state machine replication?`,
    options: [
      "Deterministic state convergence across all un-crashed nodes executing log operations in the identical sequence",
      "Elimination of network hardware latency",
      "Automatic conversion of all unstructured data into relational tables",
      "Zero CPU overhead during cryptographic signing",
    ],
    correctIndex: 0,
    explanation:
      "State machine replication guarantees that identical inputs executed in the exact order on deterministic state machines produce identical state transitions.",
    xpReward: 150,
  };
}

async function callFn<T>(name: string, payload: unknown, fallback: T): Promise<T> {
  try {
    const fn = await callable<unknown, T>(name);
    const res = await fn(payload);
    return res.data;
  } catch {
    return fallback;
  }
}

export async function generateQuiz(topic: string, difficulty = "Undergraduate Level 3"): Promise<QuizResponse> {
  const fallback: QuizResponse = { quiz: cannedQuiz(topic), cached: false };
  try {
    const fn = await callable<{ topic: string; difficulty: string }, QuizResponse>("generateQuiz");
    const res = await fn({ topic, difficulty });
    if (res.data?.quiz?.question) return res.data;
    return fallback;
  } catch {
    return fallback;
  }
}

export interface TutorTurn {
  role: "user" | "assistant";
  content: string;
}

export interface TutorReply {
  text: string;
  source: "gemini" | "fallback";
}

/**
 * Ask the AI tutor. Falls back to the bundled study guide when the callable is
 * unavailable, so the chat always answers something useful - and tells the UI
 * which source it got via `source` instead of pretending they are the same.
 */
export async function askTutor(message: string, history: TutorTurn[] = []): Promise<TutorReply> {
  try {
    const fn = await callable<{ message: string; history: TutorTurn[] }, { text: string }>("aiTutor");
    const res = await fn({ message, history: history.slice(-10) });
    const text = res.data?.text?.trim();
    if (text) return { text, source: "gemini" };
  } catch {
    // Fall through to the offline guide.
  }
  return { text: localTutorAnswer(message), source: "fallback" };
}

export interface CompleteLectureResult {
  success: boolean;
  studentId: string;
  xpAwarded: number;
  xp: number;
  level: number;
}

export function completeLecture(
  lectureId: string,
  quizPassed: boolean,
  studentId?: string,
): Promise<CompleteLectureResult> {
  return callFn<CompleteLectureResult>(
    "completeLectureAndAwardXP",
    { lectureId, quizPassed, studentId },
    { success: false, studentId: studentId ?? "", xpAwarded: 0, xp: 0, level: 1 },
  );
}

export interface GradeResult {
  success: boolean;
  submissionId: string;
}

export function gradeSubmission(
  submissionId: string,
  payload: { grade: number; feedback?: string; rubricScores?: Record<string, number>; graderName?: string },
): Promise<GradeResult> {
  return callFn<GradeResult>("gradeSubmission", { submissionId, ...payload }, { success: false, submissionId });
}

export function setRole(uid: string, role: "teacher" | "learner" | "admin"): Promise<{ success: boolean }> {
  return callFn("setCustomRole", { uid, role }, { success: false });
}

// ── Teacher removal (admin-only, mandatory reason) ─────────────────────────

export interface TeacherRemovalPayload {
  uid: string;
  category: string;
  detail: string;
  confirmation: string;
}

export interface TeacherRemovalResult {
  success: boolean;
  uid: string;
  auditId: string;
  signInDisabled: boolean;
  detailLength: number;
}

/**
 * Unlike the other wrappers, this one must NOT fall back silently: a failed
 * removal has to reach the admin, and a fake `success: false` would be read as
 * "removed" by a careless caller. Throwing keeps the action honest.
 */
export async function removeTeacher(payload: TeacherRemovalPayload): Promise<TeacherRemovalResult> {
  const fn = await callable<TeacherRemovalPayload, TeacherRemovalResult>("removeTeacher");
  try {
    const res = await fn(payload);
    if (!res.data?.success) throw new Error("The teacher could not be removed. Please retry.");
    return res.data;
  } catch (e) {
    const raw = e instanceof Error ? e.message : "";
    // firebase/functions prefixes the server message with the gRPC error code,
    // e.g. "invalid-argument: A reason category ...". Show only the server text.
    const cleaned = raw
      .replace(/^FirebaseError:\s*/i, "")
      .replace(
        /^(cancelled|unknown|invalid-argument|deadline-exceeded|not-found|already-exists|permission-denied|resource-exhausted|failed-precondition|aborted|out-of-range|unimplemented|internal|unavailable|data-loss|unauthenticated)\/?:\s*/i,
        "",
      )
      .trim();
    throw new Error(cleaned && !/^internal\b/i.test(cleaned)
      ? cleaned
      : "The removal service is unavailable right now (server error). Your account was NOT changed. Please try again later or contact support@triple4c.com.");
  }
}

// ── Student removal (full-admin-only, mandatory reason) ─────────────────────

export interface StudentRemovalPayload {
  uid: string;
  category: string;
  detail: string;
  confirmation: string;
}

export interface StudentRemovalResult {
  success: boolean;
  uid: string;
  auditId: string;
  signInDisabled: boolean;
  detailLength: number;
}

/** Same honest-failure contract as removeTeacher: never fake success. */
export async function removeStudent(payload: StudentRemovalPayload): Promise<StudentRemovalResult> {
  const fn = await callable<StudentRemovalPayload, StudentRemovalResult>("removeStudent");
  try {
    const res = await fn(payload);
    if (!res.data?.success) throw new Error("The student could not be removed. Please retry.");
    return res.data;
  } catch (e) {
    const raw = e instanceof Error ? e.message : "";
    const cleaned = raw
      .replace(/^FirebaseError:\s*/i, "")
      .replace(
        /^(cancelled|unknown|invalid-argument|deadline-exceeded|not-found|already-exists|permission-denied|resource-exhausted|failed-precondition|aborted|out-of-range|unimplemented|internal|unavailable|data-loss|unauthenticated)\/?:\s*/i,
        "",
      )
      .trim();
    throw new Error(cleaned && !/^internal\b/i.test(cleaned)
      ? cleaned
      : "The removal service is unavailable right now (server error). Your account was NOT changed. Please try again later or contact support@triple4c.com.");
  }
}


// ── EFT payment verification (staff-only) ───────────────────────────────────

export interface EftVerificationPayload {
  applicantId: string;
  note?: string;
}

export interface EftVerificationResult {
  success: boolean;
  alreadyPaid: boolean;
  auditId: string;
}

/** A failed verification must be visible — never fall back to a fake success. */
export async function verifyEftPayment(
  payload: EftVerificationPayload,
): Promise<EftVerificationResult> {
  const fn = await callable<EftVerificationPayload, EftVerificationResult>("verifyEftPayment");
  try {
    const res = await fn(payload);
    if (!res.data?.success) throw new Error("The EFT payment could not be verified. Please retry.");
    return res.data;
  } catch (e) {
    const raw = e instanceof Error ? e.message : "";
    const cleaned = raw
      .replace(/^FirebaseError:\s*/i, "")
      .replace(
        /^(cancelled|unknown|invalid-argument|deadline-exceeded|not-found|already-exists|permission-denied|resource-exhausted|failed-precondition|aborted|out-of-range|unimplemented|internal|unavailable|data-loss|unauthenticated)\/?:\s*/i,
        "",
      )
      .trim();
    throw new Error(cleaned || "The EFT payment could not be verified. Please retry.");
  }
}

export function sendNudge(payload: {
  recipientId: string;
  title: string;
  message: string;
  email?: string;
}): Promise<{ success: boolean; emailSent: boolean }> {
  return callFn("sendEmailNudge", payload, { success: false, emailSent: false });
}

export function createCertificate(payload: {
  courseId: string;
  courseTitle?: string;
  studentId?: string;
}): Promise<{ success: boolean; id: string; storagePath: string }> {
  return callFn("createCertificate", payload, { success: false, id: "", storagePath: "" });
}

export function writeAuditEntry(
  action: string,
  resource: string,
  details: string,
): Promise<{ success: boolean; id: string }> {
  return callFn("writeAudit", { action, resource, details }, { success: false, id: "" });
}
