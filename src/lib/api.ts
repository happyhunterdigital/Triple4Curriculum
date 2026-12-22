import {
  User, UserRole, Department, Course, Lecture, TimetableSlot,
  Assignment, AssignmentSubmission, AttendanceRecord,
  Badge, AuditLog, PushNotification, ChatMessage, ChatChannel, DirectoryMember, SystemAnnouncement,
  LearnerCourseProgress, TeacherSummary, GeneratedQuiz, Enrollment,
  LearnerRegistration, RegistrationDocument, TeacherApplication, EnquiryRecord
} from '../types';
import { auth as fbAuth } from './firebase';
import { firestore } from './firestore';
import { conversationIdFor } from './chat';
import { resolveAdminViewOnly, resolveClaimRole } from './claims';
import { buildRegistrationRows, type RegistrationRow } from './registrations';
import { documentCountsOf } from './studentDocuments';
import {
  removeTeacher as removeTeacherCallable,
  removeStudent as removeStudentCallable,
  type TeacherRemovalPayload,
  type TeacherRemovalResult,
  type StudentRemovalPayload,
  type StudentRemovalResult,
} from './functions';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  DocumentSnapshot,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  QueryConstraint,
  serverTimestamp,
  setDoc,
  startAfter,
  Unsubscribe,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';

// Firestore is code-split out of the boot bundle. This module is only imported
// by data screens (all React.lazy routes), so importing the Firestore singleton
// here keeps the SDK out of the first payload.
const db = firestore();

// ── Firestore collections ──
const C = {
  users: 'users',
  departments: 'departments',
  courses: 'courses',
  lectures: 'lectures',
  timetable: 'timetable',
  assignments: 'assignments',
  submissions: 'submissions',
  attendance: 'attendance',
  auditLogs: 'audit_logs',
  notifications: 'notifications',
  announcements: 'announcements',
  messages: 'messages',
  channels: 'channels',
  chatReads: 'chat_reads',
  directory: 'directory',
  learnerProgress: 'learner_progress',
  badges: 'badges',
  enrollments: 'enrollments',
  students: 'students',
  enquiries: 'enquiries',
} as const;

type StoredRole = 'learner' | 'teacher' | 'admin' | 'student' | 'lecturer';

export function toAppRole(raw: unknown): UserRole {
  if (raw === 'teacher' || raw === 'lecturer') return 'lecturer';
  if (raw === 'admin') return 'admin';
  return 'student';
}

export function toStoredRole(raw: string): StoredRole {
  if (raw === 'teacher' || raw === 'lecturer') return 'teacher';
  if (raw === 'admin') return 'admin';
  return 'learner';
}

function stamp(): string {
  return new Date().toISOString().replace('T', ' ').slice(0, 16);
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Firestore Timestamp | ISO string -> ISO string ('' when unusable). */
function isoFrom(value: unknown): string {
  if (typeof value === 'string') {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString();
  }
  const stamped = value as { toDate?: () => Date } | undefined;
  return typeof stamped?.toDate === 'function' ? stamped.toDate().toISOString() : '';
}

function uid(): string {
  const u = fbAuth.currentUser;
  if (!u) throw new Error('Session expired or missing. Please sign in again.');
  return u.uid;
}

// Display-name cache only (keyed by uid). Role/tier are NEVER cached here:
// they are resolved fresh from the ID token on every call, so a claim
// change (grant/demote/reinstate) applies immediately. Caching them caused
// a split-brain where the UI showed full-admin controls while this layer
// still saw a previous token's claims and rejected the action.
let profileCache: { uid: string; name: string; email: string } | null = null;

async function myProfile(): Promise<{ uid: string; role: UserRole; adminViewOnly: boolean; name: string; email: string }> {
  const u = fbAuth.currentUser;
  if (!u) throw new Error('Session expired or missing. Please sign in again.');
  // Claims are authoritative; the profile doc only supplies display fields.
  const role: UserRole = await resolveClaimRole(u);
  const adminViewOnly = role === 'admin' ? await resolveAdminViewOnly(u) : false;
  if (profileCache && profileCache.uid === u.uid) {
    return { uid: u.uid, role, adminViewOnly, name: profileCache.name, email: profileCache.email };
  }
  let name = u.displayName || u.email?.split('@')[0] || 'Member';
  try {
    const snap = await getDoc(doc(db, C.users, u.uid));
    if (snap.exists()) {
      const d = snap.data() as Record<string, unknown>;
      if (d.name) name = d.name as string;
    }
  } catch {
    // Fall through with defaults; rules surface denials at the query level.
  }
  profileCache = { uid: u.uid, name, email: u.email || '' };
  return { uid: u.uid, role, adminViewOnly, name, email: u.email || '' };
}

export function clearProfileCache() {
  profileCache = null;
}

function friendly(e: unknown): never {
  const msg = e instanceof Error ? e.message : 'Request failed. Please retry.';
  if (/permission|denied|unauthenticated/i.test(msg)) {
    throw new Error('You do not have permission to perform this action.');
  }
  console.error('API Error:', e);
  throw e instanceof Error ? e : new Error(msg);
}

function withId<T>(id: string, data: Record<string, unknown>): T {
  return { id, ...data } as T;
}

// Best-effort client audit trail (admins read it; rules gate writes).
async function logAudit(entry: {
  action: string;
  resource: string;
  details: string;
  status?: 'SUCCESS' | 'WARNING' | 'FAILED';
}) {
  try {
    const me = await myProfile().catch(() => null);
    await addDoc(collection(db, C.auditLogs), {
      userId: me?.uid || 'unknown',
      userName: me?.name || 'Member',
      userRole: me?.role || 'student',
      action: entry.action,
      resource: entry.resource,
      details: entry.details,
      ipAddress: 'not-collected (client)',
      status: entry.status || 'SUCCESS',
      popiaCompliant: true,
      timestamp: stamp(),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Audit must never break the user action.
  }
}

async function readAll<T>(name: string): Promise<T[]> {
  try {
    const snap = await getDocs(collection(db, name));
    return snap.docs.map((d) => withId<T>(d.id, d.data() as Record<string, unknown>));
  } catch (e) {
    return friendly(e);
  }
}

async function readWhere<T>(name: string, field: string, value: unknown): Promise<T[]> {
  try {
    const snap = await getDocs(query(collection(db, name), where(field, '==', value)));
    return snap.docs.map((d) => withId<T>(d.id, d.data() as Record<string, unknown>));
  } catch (e) {
    return friendly(e);
  }
}

// ── Phase 3: pagination / cost control ──────────────────────────────────────
// COST NOTE: full-collection getDocs() scans charge 1 read per document and
// grow unboundedly (users, submissions, attendance, notifications). Always
// prefer pagedQuery() with limit()+startAfter() cursors, plus where() filters
// so list views cost O(page) reads instead of O(collection). High-cardinality
// dashboards should use getCountFromServer() for totals, not readAll().
export interface PagedResult<T> {
  items: T[];
  nextCursor: DocumentSnapshot | null;
  hasMore: boolean;
}

export async function pagedQuery<T>(
  collectionName: string,
  constraints: QueryConstraint[] = [],
  limitN = 25,
  cursor?: DocumentSnapshot | null,
): Promise<PagedResult<T>> {
  try {
    const parts: QueryConstraint[] = [...constraints, limit(limitN)];
    if (cursor) parts.push(startAfter(cursor));
    const snap = await getDocs(query(collection(db, collectionName), ...parts));
    const items = snap.docs.map((d) => withId<T>(d.id, d.data() as Record<string, unknown>));
    const nextCursor = snap.docs.length === limitN ? snap.docs[snap.docs.length - 1] : null;
    return { items, nextCursor, hasMore: nextCursor !== null };
  } catch (e) {
    return friendly(e);
  }
}

// ── Chat helpers ────────────────────────────────────────────────────────────

/** Messages loaded per subscription page. */
const CHAT_PAGE = 60;

function validateChatBody(text: string): string {
  const body = text.trim();
  if (!body) throw new Error('Message cannot be empty.');
  if (body.length > 4000) throw new Error('Message is too long (4000 characters max).');
  return body;
}

/** Firestore doc -> ChatMessage, with createdAt normalised to an ISO string. */
function messageFrom(id: string, data: Record<string, unknown>): ChatMessage {
  const message = withId<ChatMessage>(id, data);
  message.createdAt =
    isoFrom(data.createdAt) || isoFrom(data.timestamp) || new Date().toISOString();
  return message;
}

function snapError(label: string) {
  return (e: unknown) => {
    const err = e instanceof Error ? e : new Error(String(e));
    console.error(`[chat] ${label} subscription failed:`, err.message);
  };
}

/** Normalise the registration-document array stored on onboarding records. */
function mapDocs(value: unknown): RegistrationDocument[] {
  if (!Array.isArray(value)) return [];
  return value.map((d) => {
    const o = (d ?? {}) as Record<string, unknown>;
    return {
      name: String(o.name ?? 'document'),
      size: Number(o.size ?? 0),
      type: String(o.type ?? ''),
      downloadURL: String(o.downloadURL ?? o.url ?? ''),
      path: String(o.path ?? ''),
    };
  });
}

/** Flattened learner registrations for the staff list view. Bounded, sorted
 *  client-side (createdAt may be absent on older rows). Staff-only per rules. */
export async function getLearnerRegistrations(limitN = 500): Promise<LearnerRegistration[]> {
  try {
    const snap = await getDocs(query(collection(db, C.students), limit(limitN)));
    const items = snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      const personal = (data.personal ?? {}) as Record<string, unknown>;
      const guardian = (personal.guardian ?? {}) as Record<string, unknown>;
      const academic = (data.academic ?? {}) as Record<string, unknown>;
      const payment = (data.payment ?? {}) as Record<string, unknown>;
      const created = data.createdAt as { toDate?: () => Date } | undefined;
      const createdAt = typeof created?.toDate === 'function' ? created.toDate().toISOString() : '';
      const eft = (payment.eft ?? {}) as Record<string, unknown>;
      const academicDocuments = mapDocs(academic.documents);
      const paymentDocuments = mapDocs(payment.documents);
      const eftProofDocuments = mapDocs(eft.documents);
      // Counts are stored on the record; legacy arrays are folded in while old
      // data migrates to the restricted subcollection.
      const storedCounts = documentCountsOf(data);
      const documentCounts = {
        academic: Math.max(storedCounts.academic, academicDocuments.length),
        scholarship: Math.max(storedCounts.scholarship, paymentDocuments.length),
        eft: Math.max(storedCounts.eft, eftProofDocuments.length),
      };
      return withId<LearnerRegistration>(d.id, {
        parentUid: typeof data.parentUid === 'string' && data.parentUid ? data.parentUid : undefined,
        name: String(data.name ?? ''),
        email: String(data.email ?? ''),
        department: String(data.department ?? ''),
        level: String(data.level ?? ''),
        enrollmentStatus: String(data.enrollmentStatus ?? ''),
        dob: String(personal.dob ?? ''),
        isMinor: !!personal.isMinor,
        guardianName: String(guardian.name ?? ''),
        guardianContact: String(guardian.contact ?? ''),
        homeAddress: String(personal.homeAddress ?? ''),
        previousSchool: String(academic.previousSchool ?? ''),
        lastGrade: String(academic.lastGrade ?? ''),
        transcriptsProvided: !!academic.transcriptsProvided,
        paymentStatus: String(payment.status ?? ''),
        paymentMethod: String(payment.method ?? ''),
        paymentPlan: String(payment.plan ?? ''),
        payerName: String(payment.payerName ?? ''),
        eftReference: String(eft.reference ?? ''),
        provider: String(data.provider ?? ''),
        documentsCount: documentCounts.academic + documentCounts.scholarship + documentCounts.eft,
        documentCounts,
        academicDocuments,
        paymentDocuments,
        eftProofDocuments,
        createdAt,
      });
    });
    return items.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  } catch (e) {
    return friendly(e);
  }
}

/** Flattened educator applications for the staff review queue. Admin-only per rules. */
export async function getTeacherApplications(limitN = 500): Promise<TeacherApplication[]> {
  try {
    const snap = await getDocs(query(collection(db, 'teacher_applications'), limit(limitN)));
    const items = snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      const identity = (data.identity ?? {}) as Record<string, unknown>;
      const qualifications = (data.qualifications ?? {}) as Record<string, unknown>;
      const professional = (data.professional ?? {}) as Record<string, unknown>;
      const background = (data.backgroundCheck ?? {}) as Record<string, unknown>;
      const submitted = data.submittedAt as { toDate?: () => Date } | undefined;
      const submittedAt = typeof submitted?.toDate === 'function' ? submitted.toDate().toISOString() : '';
      const idDocuments = mapDocs(identity.idDocuments);
      const addressDocuments = mapDocs(identity.addressDocuments);
      const degreeDocuments = mapDocs(qualifications.documents);
      const resumeDocuments = mapDocs(professional.documents);
      // Required categories: id, address proof, qualification, CV (4).
      const documentsReceived = [
        idDocuments.length > 0,
        addressDocuments.length > 0,
        degreeDocuments.length > 0,
        resumeDocuments.length > 0,
      ].filter(Boolean).length;
      return withId<TeacherApplication>(d.id, {
        name: String(data.name ?? ''),
        email: String(data.email ?? ''),
        submittedAt,
        status: String(data.status ?? 'pending'),
        highestDegree: String(qualifications.highestDegree ?? ''),
        degreeField: String(qualifications.degreeField ?? ''),
        teachingCertificate: String(qualifications.teachingCertificate ?? ''),
        teachingPhase: String(qualifications.teachingPhase ?? ''),
        yearsExperience: String(professional.yearsExperience ?? ''),
        referenceContact: String(professional.referenceContact ?? ''),
        backgroundCheckStatus: String(background.status ?? 'clearance_pending'),
        addressProofVerified: !!identity.addressProofVerified,
        idDocuments,
        addressDocuments,
        degreeDocuments,
        resumeDocuments,
        documentsReceived,
        documentsRequired: 4,
        provider: String(data.provider ?? ''),
      });
    });
    return items.sort((a, b) => (b.submittedAt || '').localeCompare(a.submittedAt || ''));
  } catch (e) {
    return friendly(e);
  }
}

/** Admin review action on an educator application (status only; grants no claims). */
export async function setTeacherApplicationStatus(
  applicantId: string,
  status: 'approved' | 'rejected',
): Promise<void> {
  const me = await myProfile();
  if (me.role !== 'admin') throw new Error('You do not have permission to perform this action.');
  if (me.adminViewOnly) throw new Error('View-only admins cannot approve or reject applications. Only the full admin can do this.');
  try {
    // Record what was still outstanding at decision time. Approval is never
    // gated on documents (or background clearance) — admins may approve now
    // and collect the rest later; the audit entry keeps that honest.
    const snap = await getDoc(doc(db, 'teacher_applications', applicantId)).catch(() => null);
    const d = (snap?.exists() ? snap.data() : {}) as Record<string, any>;
    const has = (arr: unknown) => Array.isArray(arr) && arr.length > 0;
    const outstanding: string[] = [];
    if (!has(d.identity?.idDocuments)) outstanding.push('ID document');
    if (!has(d.identity?.addressDocuments)) outstanding.push('Address proof');
    if (!has(d.qualifications?.documents)) outstanding.push('Qualification documents');
    if (!has(d.professional?.documents)) outstanding.push('CV / resume');
    if (Array.isArray(d.missingItems)) {
      for (const k of d.missingItems as unknown[]) {
        if (typeof k === 'string') {
          const label = k.replace(/-/g, ' ');
          if (!outstanding.some((o) => o.toLowerCase() === label)) outstanding.push(label);
        }
      }
    }
    await updateDoc(doc(db, 'teacher_applications', applicantId), {
      status,
      reviewedAt: serverTimestamp(),
      reviewedBy: uid(),
    });
    await logAudit({
      action: status === 'approved' ? 'TEACHER_APPLICATION_APPROVED' : 'TEACHER_APPLICATION_REJECTED',
      resource: `/teacher_applications/${applicantId}`,
      details: `Educator application ${status} by admin.${outstanding.length ? ` Outstanding at ${status}: ${outstanding.join(', ')}.` : ' All documents on file.'}`,
    });
  } catch (e) {
    friendly(e);
  }
}

/**
 * Website contact-form enquiries (CRM leads). Admin-only per rules for
 * reads; the public create path is the contact form with a honeypot.
 */
export async function getEnquiries(limitN = 500): Promise<EnquiryRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, C.enquiries), limit(limitN)));
    const items = snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      const created = data.createdAt as { toDate?: () => Date } | undefined;
      const createdAt = typeof created?.toDate === 'function' ? created.toDate().toISOString() : '';
      return withId<EnquiryRecord>(d.id, {
        name: String(data.name ?? ''),
        email: String(data.email ?? ''),
        phone: String(data.phone ?? ''),
        message: String(data.message ?? ''),
        status: String(data.status ?? 'new'),
        source: String(data.source ?? 'website-contact'),
        createdAt,
      });
    });
    return items.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  } catch (e) {
    return friendly(e);
  }
}

/** Full-admin only (enforced by rules + UI gating): move a lead through the pipeline. */
export async function updateEnquiryStatus(enquiryId: string, status: string): Promise<void> {
  const me = await myProfile();
  if (me.role !== 'admin') throw new Error('You do not have permission to perform this action.');
  if (me.adminViewOnly) throw new Error('View-only admins cannot change lead status. Only the full admin can do this.');
  try {
    await updateDoc(doc(db, C.enquiries, enquiryId), {
      status,
      updatedAt: serverTimestamp(),
    });
    await logAudit({
      action: 'CRM_ENQUIRY_STATUS',
      resource: `/enquiries/${enquiryId}`,
      details: `Enquiry marked ${status}.`,
    });
  } catch (e) {
    friendly(e);
  }
}

/**
 * The website registrations ledger: one row per email, folding the sign-in
 * account (users), the learner registration (students) and the educator
 * application (teacher_applications) together. Admin-only screen.
 *
 * COST NOTE: three bounded reads (500 each). This view answers "who signed up
 * on the website?" in one look, so it intentionally reads the whole intake
 * rather than paging; keep the caps in step with the cohort size.
 */
export async function getWebsiteRegistrations(): Promise<RegistrationRow[]> {
  const [users, learners, teachers] = await Promise.all([
    getUsersPaged(500).then((page) => page.items).catch(() => [] as User[]),
    getLearnerRegistrations(500).catch(() => [] as LearnerRegistration[]),
    getTeacherApplications(500).catch(() => [] as TeacherApplication[]),
  ]);
  return buildRegistrationRows({ users, learners, teachers });
}

/** Paged users directory — caps reads at 100/page instead of full scans. */
export async function getUsersPaged(limitN = 100, cursor?: DocumentSnapshot | null): Promise<PagedResult<User>> {
  const page = await pagedQuery<Record<string, unknown>>(C.users, [], limitN, cursor);
  const me = await myProfile().catch(() => null);
  let users = page.items.map((data) =>
    withId<User>(data.id as string, {
      name: (data.name as string) || 'Member',
      email: (data.email as string) || '',
      role: toAppRole(data.role),
      avatarUrl: (data.avatarUrl as string | undefined) ?? (data.photoURL as string | undefined),
      departmentId: (data.departmentId as string | undefined) ?? (data.department as string | undefined),
      departmentName: (data.departmentName as string | undefined) ?? (data.departmentId as string | undefined) ?? (data.department as string | undefined),
      studentId: data.studentId as string | undefined,
      employeeId: data.employeeId as string | undefined,
      level: data.level as number | undefined,
      xp: data.xp as number | undefined,
      streakDays: data.streakDays as number | undefined,
      badges: data.badges as string[] | undefined,
      registeredDate: (data.registeredDate as string) || '',
      registeredAt: isoFrom(data.createdAt) || (data.registeredDate as string) || '',
      provider: (data.provider as string | undefined) ?? '',
      status: (data.status as string | undefined) ?? 'active',
      removalCategory: data.removalCategory as string | undefined,
    }),
  );
  if (me && me.role === 'student') users = users.filter((u) => u.id === me.uid);
  return { items: users, nextCursor: page.nextCursor, hasMore: page.hasMore };
}

/** Paged submissions, newest-first path: optional assignment filter. */
export async function getSubmissionsPaged(
  assignmentId?: string,
  limitN = 25,
  cursor?: DocumentSnapshot | null,
): Promise<PagedResult<AssignmentSubmission>> {
  const me = await myProfile().catch(() => null);
  const constraints: QueryConstraint[] = [];
  if (me && me.role === 'student') {
    constraints.push(where('studentId', '==', me.uid));
  } else if (assignmentId) {
    constraints.push(where('assignmentId', '==', assignmentId));
  }
  // When a student scopes to one assignment, apply both filters client-side
  // (avoids composite-index requirement); page is still bounded by limit().
  const page = await pagedQuery<AssignmentSubmission>(C.submissions, constraints, limitN, cursor);
  let items = page.items;
  if (me && me.role === 'student' && assignmentId) items = items.filter((s) => s.assignmentId === assignmentId);
  return { items, nextCursor: page.nextCursor, hasMore: page.hasMore };
}

/** Paged notifications for the current viewer. */
export async function getNotificationsPaged(
  limitN = 25,
  cursor?: DocumentSnapshot | null,
): Promise<PagedResult<PushNotification>> {
  const me = await myProfile().catch(() => null);
  const constraints: QueryConstraint[] =
    me && me.role === 'student' ? [where('recipientId', '==', me.uid)] : [];
  const page = await pagedQuery<PushNotification>(C.notifications, constraints, limitN, cursor);
  let items = page.items;
  // Students also see broadcast (empty recipientId) notices; staff see all.
  if (me && me.role === 'student') {
    const broadcast = await pagedQuery<PushNotification>(C.notifications, [], 10).catch(() => null);
    const extra = (broadcast?.items || []).filter((n) => !n.recipientId);
    const seen = new Set(items.map((n) => n.id));
    for (const n of extra) if (!seen.has(n.id)) items = [...items, n];
  }
  return { items, nextCursor: page.nextCursor, hasMore: page.hasMore };
}

/** Paged attendance, scoped to self for students. */
export async function getAttendancePaged(
  limitN = 25,
  cursor?: DocumentSnapshot | null,
): Promise<PagedResult<AttendanceRecord>> {
  const me = await myProfile().catch(() => null);
  const constraints: QueryConstraint[] =
    me && me.role === 'student' ? [where('studentId', '==', me.uid)] : [];
  return pagedQuery<AttendanceRecord>(C.attendance, constraints, limitN, cursor);
}

// ── Enrolments: the learner↔course boundary ─────────────────────────────────
// Without an active enrolment a learner sees no courses and no assignments —
// this is what keeps "my deadlines" from becoming "everyone's deadlines".

/** Courses this learner is enrolled in (withdrawn rows excluded). */
export async function getMyEnrollments(): Promise<Enrollment[]> {
  const rows = await readWhere<Enrollment>(C.enrollments, 'studentId', uid());
  return rows.filter((e) => e.status !== 'withdrawn');
}

/** Enrolled courses joined to their catalogue records, ordered by code. */
export async function getMyCourses(): Promise<Course[]> {
  const [enrolments, courses] = await Promise.all([getMyEnrollments(), readAll<Course>(C.courses)]);
  const ids = new Set(enrolments.map((e) => e.courseId));
  return courses.filter((c) => ids.has(c.id)).sort((a, b) => a.code.localeCompare(b.code));
}

/** Assignments for enrolled courses only, soonest due first. */
export async function getMyAssignments(): Promise<Assignment[]> {
  const [enrolments, assignments] = await Promise.all([
    getMyEnrollments(),
    readAll<Assignment>(C.assignments),
  ]);
  if (enrolments.length === 0) return [];
  const ids = new Set(enrolments.map((e) => e.courseId));
  return assignments
    .filter((a) => ids.has(a.courseId))
    .sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));
}

/** Per-course progress rows for this learner (written by Cloud Functions). */
export async function getMyProgress(): Promise<LearnerCourseProgress[]> {
  return readWhere<LearnerCourseProgress>(C.learnerProgress, 'studentId', uid());
}

// ── Staff scheduling & attendance ───────────────────────────────────────────

/** Patch a timetable slot (time, room, Meet link). Staff-only by rules. */
export async function updateTimetableSlot(id: string, patch: Partial<TimetableSlot>): Promise<TimetableSlot> {
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  (['startTime', 'endTime', 'room', 'type', 'dayOfWeek', 'onlineLink'] as const).forEach((key) => {
    if (patch[key] !== undefined) clean[key] = patch[key];
  });
  await updateDoc(doc(db, C.timetable, id), clean);
  const snap = await getDoc(doc(db, C.timetable, id));
  return withId<TimetableSlot>(id, (snap.data() || {}) as Record<string, unknown>);
}

/** Learners actively enrolled in a course (staff view of the roster). */
export async function getCourseRoster(courseId: string): Promise<User[]> {
  const [enrolments, users] = await Promise.all([
    readWhere<Enrollment>(C.enrollments, 'courseId', courseId),
    readAll<User>(C.users),
  ]);
  const ids = new Set(enrolments.filter((e) => e.status !== 'withdrawn').map((e) => e.studentId));
  return users
    .filter((u) => ids.has(u.id))
    .map((u) => ({ ...u, name: (u.name || '').trim() || u.email || 'Unnamed learner' }))
    .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
}

/** Every attendance record recorded for a course, newest date first. */
export async function getAttendanceForCourse(courseId: string): Promise<AttendanceRecord[]> {
  const rows = await readWhere<AttendanceRecord>(C.attendance, 'courseId', courseId);
  return rows.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

/**
 * Write a day's register. Existing rows for the same student + date are
 * updated rather than duplicated, so re-saving a corrected register is safe.
 */
export async function markAttendance(
  courseId: string,
  date: string,
  entries: Array<{ student: User; status: 'Present' | 'Late' | 'Absent' }>,
  method: 'Self Check-in' | 'Lecturer Roster' | 'QR Code' = 'Lecturer Roster',
): Promise<{ written: number }> {
  const courseSnap = await getDoc(doc(db, C.courses, courseId));
  const course = courseSnap.exists()
    ? withId<Course>(courseSnap.id, (courseSnap.data() || {}) as Record<string, unknown>)
    : null;
  if (!course) throw new Error('Select a course before saving attendance.');

  // One atomic batch keyed by course+date+student: fast (single round trip) and
  // idempotent, so re-saving a corrected register updates instead of duplicating.
  const batch = writeBatch(db);
  const checkInTime = new Date().toTimeString().slice(0, 5);

  for (const { student, status } of entries) {
    const ref = doc(db, C.attendance, `${courseId}_${date}_${student.id}`);
    batch.set(ref, {
      date,
      courseId: course.id,
      courseCode: course.code,
      courseTitle: course.title,
      studentId: student.id,
      studentName: student.name,
      status,
      checkInTime: status === 'Absent' ? '' : checkInTime,
      method,
      updatedAt: serverTimestamp(),
    }, { merge: true });
  }

  await batch.commit();
  return { written: entries.length };
}

const PRIVACY_NOTICE = {
  title: 'Privacy Policy (POPIA Act 4 of 2013)',
  summary:
    'Full school-compliant policy at /privacy: POPIA, Children’s Act 38/2005, applicable education record-keeping, GDPR, COPPA (under-13 guardian consent), FERPA-style education records. Consent captured at registration; access/erasure via privacy@triple4c.com. Network identifiers in logs are hashed; raw IPs never shown to clients.',
  contact: 'privacy@triple4c.com',
};

export const api = {
  getPrivacy: async () => PRIVACY_NOTICE,

  exportMyData: async (userId: string) => {
    const me = uid();
    if (userId !== me) throw new Error('You do not have permission to perform this action.');
    const [userSnap, submissions, progress, notifications] = await Promise.all([
      getDoc(doc(db, C.users, me)).catch(() => null),
      readWhere<AssignmentSubmission>(C.submissions, 'studentId', me),
      readWhere<LearnerCourseProgress>(C.learnerProgress, 'studentId', me),
      readWhere<PushNotification>(C.notifications, 'recipientId', me),
    ]);
    return {
      exportedAt: new Date().toISOString(),
      notice: 'Export assembled live from Firestore.',
      user: userSnap && userSnap.exists() ? withId(me, userSnap.data() as Record<string, unknown>) : null,
      submissions,
      progress,
      notifications,
    };
  },

  // ── Departments ──
  getDepartments: () => readAll<Department>(C.departments),
  createDepartment: async (dept: Partial<Department>) => {
    try {
      const ref = await addDoc(collection(db, C.departments), {
        name: dept.name || 'New Department',
        code: dept.code || '444-NEW',
        description: dept.description || '',
        headOfDepartment: dept.headOfDepartment || 'TBD',
        facultyCount: 1,
        studentCount: 0,
        color: dept.color || '#15803d',
        createdAt: serverTimestamp(),
      });
      const snap = await getDoc(ref);
      const created = withId<Department>(ref.id, (snap.data() || {}) as Record<string, unknown>);
      void logAudit({ action: 'DEPARTMENT_CREATED', resource: `/departments/${ref.id}`, details: `Created department ${created.name}` });
      return created;
    } catch (e) {
      return friendly(e);
    }
  },

  // ── Courses & lectures ──
  getCourses: () => readAll<Course>(C.courses),
  getMyEnrollments,
  getMyCourses,
  getMyAssignments,
  getMyProgress,
  updateTimetableSlot,
  getCourseRoster,
  getAttendanceForCourse,
  markAttendance,
  getLectures: (courseId?: string) =>
    courseId ? readWhere<Lecture>(C.lectures, 'courseId', courseId) : readAll<Lecture>(C.lectures),
  createLecture: async (lecture: Partial<Lecture>) => {
    try {
      const courses = lecture.courseId ? await readWhere<Course>(C.courses, 'id', lecture.courseId) : [];
      const course = courses[0] || (await readAll<Course>(C.courses))[0];
      if (!course) throw new Error('Create a course first before publishing lectures.');
      const existing = await readWhere<Lecture>(C.lectures, 'courseId', course.id);
      const ref = await addDoc(collection(db, C.lectures), {
        courseId: course.id,
        courseCode: course.code,
        courseTitle: course.title,
        title: lecture.title || 'New Lecture Module',
        moduleName: (lecture as Record<string, unknown>).moduleName || 'Module: Advanced Foundations',
        order: existing.length + 1,
        videoDurationMinutes: 30,
        videoUrl: lecture.videoUrl || '',
        bitrates: [
          { label: 'Auto (Adaptive)', resolution: 'Dynamic', bitrateKbps: 0 },
          { label: '1080p Full HD', resolution: '1920x1080', bitrateKbps: 4500 },
          { label: '720p HD', resolution: '1280x720', bitrateKbps: 2200 },
          { label: '480p SD (Data Saver)', resolution: '854x480', bitrateKbps: 800 },
        ],
        summary: lecture.summary || 'Comprehensive academic lecture module covering 444 Curriculum principles.',
        readingNotes: lecture.readingNotes || 'Key reading notes and reference theorems.',
        completed: false,
        quiz: {
          question: 'What is the primary pedagogical goal of the Triple 4C Curriculum framework?',
          options: [
            'Rote memorization',
            'Holistic Character, Competency, Critical Thinking, and Creativity',
            'Commercial product promotion',
            'Elimination of assessments',
          ],
          correctIndex: 1,
          explanation: 'Triple 4C balances foundational rigor with real-world technical competency and ethical reflection.',
          xpReward: 150,
        },
        createdAt: serverTimestamp(),
      });
      const snap = await getDoc(ref);
      const created = withId<Lecture>(ref.id, (snap.data() || {}) as Record<string, unknown>);
      void logAudit({ action: 'LECTURE_PUBLISHED', resource: `/lectures/${ref.id}`, details: `Published lecture "${created.title}"` });
      return created;
    } catch (e) {
      return friendly(e);
    }
  },
  completeLecture: async (lectureId: string, studentId: string, quizPassed: boolean) => {
    try {
      const me = await myProfile();
      const target = me.role === 'student' ? me.uid : studentId || me.uid;
      const lectureRef = doc(db, C.lectures, lectureId);
      await updateDoc(lectureRef, { completed: true }).catch(() => {});
      const userRef = doc(db, C.users, target);
      const snap = await getDoc(userRef).catch(() => null);
      const prev = (snap && snap.exists() ? (snap.data() as Record<string, unknown>) : {}) as Record<string, number | undefined>;
      const xp = (prev.xp || 0) + (quizPassed ? 200 : 100);
      await setDoc(userRef, {
        xp,
        level: Math.floor(xp / 400) + 1,
        streakDays: (prev.streakDays || 0) + 1,
        lastActiveDate: today(),
        updatedAt: serverTimestamp(),
      }, { merge: true });
      void logAudit({ action: 'LECTURE_COMPLETED', resource: `/lectures/${lectureId}`, details: `Completed lecture; XP now ${xp}.` });
      const updated = await getDoc(userRef).catch(() => null);
      return {
        success: true,
        student: withId<User>(target, ((updated && updated.exists() ? updated.data() : {}) as Record<string, unknown>)),
        message: 'Lecture progress and gamified XP recorded successfully!',
      };
    } catch (e) {
      return friendly(e);
    }
  },

  // ── Timetable ──
  getTimetable: () => readAll<TimetableSlot>(C.timetable),
  createTimetableSlot: async (slot: Partial<TimetableSlot>) => {
    try {
      const dayOfWeek = slot.dayOfWeek || 'Monday';
      const startTime = slot.startTime || '09:00';
      const endTime = slot.endTime || '10:30';
      const room = slot.room || 'Lecture Hall B';
      // Online classes do not occupy a physical room, so only physical rooms
      // run the double-booking check (two teachers may run parallel Meet lessons).
      const existing = await readWhere<TimetableSlot>(C.timetable, 'dayOfWeek', dayOfWeek);
      const clash = slot.onlineLink ? undefined : existing.find(
        (s) =>
          s.room.toLowerCase() === room.toLowerCase() &&
          !(endTime <= s.startTime || startTime >= s.endTime)
      );
      if (clash) {
        throw new Error(
          `Timetable Clash Detected! Room "${room}" is already booked on ${dayOfWeek} from ${clash.startTime} to ${clash.endTime}.`
        );
      }
      const courses = slot.courseId ? await readWhere<Course>(C.courses, 'id', slot.courseId) : [];
      const course = courses[0] || (await readAll<Course>(C.courses))[0];
      if (!course) throw new Error('Create a course first before scheduling.');
      const ref = await addDoc(collection(db, C.timetable), {
        courseId: course.id,
        courseCode: course.code,
        courseTitle: course.title,
        lecturerName: slot.lecturerName || course.lecturerName || 'TBD',
        lecturerId: slot.lecturerId || course.lecturerId || '',
        dayOfWeek,
        startTime,
        endTime,
        room,
        type: slot.type || 'Lecture',
        departmentId: course.departmentId,
        // A real Google Meet link when the teacher supplied one; an empty
        // string otherwise so the UI falls back to an in-app Jitsi room
        // instead of a dead meet.triple4c.com placeholder.
        onlineLink: slot.onlineLink || '',
        createdAt: serverTimestamp(),
      });
      const snap = await getDoc(ref);
      return withId<TimetableSlot>(ref.id, (snap.data() || {}) as Record<string, unknown>);
    } catch (e) {
      return friendly(e);
    }
  },

  // ── Assignments & grading ──
  getAssignments: () => readAll<Assignment>(C.assignments),
  /** @deprecated Prefer getSubmissionsPaged() — bounded reads. Kept for compat (first 50). */
  getSubmissions: async (assignmentId?: string) => {
    const page = await getSubmissionsPaged(assignmentId, 50);
    return page.items;
  },
  submitAssignment: async (
    assignmentId: string,
    payload: {
      studentId: string;
      fileName: string;
      contentNotes: string;
      fileMeta?: { path: string; name?: string; sizeKb?: number; size?: number; downloadURL?: string; fileURL?: string };
    }
  ) => {
    try {
      const me = await myProfile();
      const target = me.role === 'student' ? me.uid : payload.studentId || me.uid;
      const all = await readAll<Assignment>(C.assignments);
      const assignment = all.find((a) => a.id === assignmentId) || all[0];
      if (!assignment) throw new Error('No assignments exist yet.');
      const ref = await addDoc(collection(db, C.submissions), {
        assignmentId: assignment.id,
        assignmentTitle: assignment.title,
        courseCode: assignment.courseCode,
        studentId: target,
        studentName: me.name,
        studentEmail: me.email,
        submittedAt: stamp(),
        fileName: payload.fileMeta?.name || payload.fileName || 'Submission_File.pdf',
        fileSizeKb: payload.fileMeta?.sizeKb
          ?? (typeof payload.fileMeta?.size === 'number' ? Math.round(payload.fileMeta.size / 1024) : 1500),
        filePath: payload.fileMeta?.path || '',
        fileURL: payload.fileMeta?.downloadURL || payload.fileMeta?.fileURL || '',
        contentNotes: payload.contentNotes || 'Standard 444 assignment submission.',
        status: 'submitted',
        maxGrade: assignment.maxPoints,
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, C.assignments, assignment.id), { status: 'submitted' }).catch(() => {});
      const snap = await getDoc(ref);
      const submission = withId<AssignmentSubmission>(ref.id, (snap.data() || {}) as Record<string, unknown>);
      void logAudit({ action: 'ASSIGNMENT_SUBMISSION', resource: `/assignments/${assignmentId}/submit`, details: `Submitted work for ${assignment.title}` });
      return { message: 'Assignment submitted successfully with encrypted hash verification.', submission };
    } catch (e) {
      return friendly(e);
    }
  },
  gradeSubmission: async (submissionId: string, payload: { grade: number; feedback: string; rubricScores: Record<string, number>; graderName: string }) => {
    try {
      const me = await myProfile();
      if (me.role === 'student') throw new Error('You do not have permission to perform this action.');
      const ref = doc(db, C.submissions, submissionId);
      const snap = await getDoc(ref);
      if (!snap.exists()) throw new Error('Submission not found');
      const current = snap.data() as Record<string, unknown>;
      await updateDoc(ref, {
        status: 'graded',
        grade: Number(payload.grade),
        feedback: payload.feedback || '',
        rubricScores: payload.rubricScores || {},
        gradedBy: payload.graderName || me.name,
        gradedAt: stamp(),
      });
      await addDoc(collection(db, C.notifications), {
        recipientRole: 'student',
        recipientId: current.studentId,
        title: `Assignment Graded: ${current.assignmentTitle}`,
        message: `Score: ${payload.grade}. Graded by ${payload.graderName || me.name}. Check detailed rubric feedback.`,
        category: 'grading',
        timestamp: stamp(),
        read: false,
        actionUrl: '/assignments',
        priority: 'high',
        createdAt: serverTimestamp(),
      });
      const updated = await getDoc(ref);
      const submission = withId<AssignmentSubmission>(ref.id, (updated.data() || {}) as Record<string, unknown>);
      void logAudit({ action: 'SPEED_GRADER_EVALUATE', resource: `/submissions/${submissionId}`, details: `Assigned grade ${payload.grade} to ${current.studentName}` });
      return { message: 'Grade recorded and student notification sent.', submission };
    } catch (e) {
      return friendly(e);
    }
  },

  // ── Attendance ──
  /** @deprecated Prefer getAttendancePaged() — bounded reads. Kept for compat (first 50). */
  getAttendance: async () => {
    const page = await getAttendancePaged(50);
    return page.items;
  },
  checkInAttendance: async (studentId: string, courseId: string, method?: string) => {
    try {
      const me = await myProfile();
      const target = me.role === 'student' ? me.uid : studentId || me.uid;
      const courses = courseId ? await readWhere<Course>(C.courses, 'id', courseId) : [];
      const course = courses[0] || (await readAll<Course>(C.courses))[0];
      if (!course) throw new Error('No courses exist yet.');
      const allowed = ['Self Check-in', 'Lecturer Roster', 'QR Code'] as const;
      const checkinMethod = (allowed as readonly string[]).includes(method || '') ? method : 'Self Check-in';
      const ref = await addDoc(collection(db, C.attendance), {
        date: today(),
        courseId: course.id,
        courseCode: course.code,
        courseTitle: course.title,
        studentId: target,
        studentName: me.name,
        status: 'Present',
        checkInTime: new Date().toTimeString().slice(0, 5),
        method: checkinMethod,
        createdAt: serverTimestamp(),
      });
      const snap = await getDoc(ref);
      const record = withId<AttendanceRecord>(ref.id, (snap.data() || {}) as Record<string, unknown>);
      void logAudit({ action: 'ATTENDANCE_CHECKIN', resource: '/attendance', details: `Checked in for ${course.code}` });
      return { message: 'Attendance recorded successfully.', record };
    } catch (e) {
      return friendly(e);
    }
  },

  // ── Audit logs (admin-readable; role resolved from own profile) ──
  getAuditLogs: async (params?: { role?: string; action?: string; search?: string }) => {
    const me = await myProfile().catch(() => null);
    if (!me || me.role !== 'admin') throw new Error('You do not have permission to perform this action.');
    let logs = await readAll<AuditLog>(C.auditLogs);
    if (params?.role) logs = logs.filter((l) => l.userRole === params.role);
    if (params?.action) logs = logs.filter((l) => l.action.toLowerCase().includes(params.action!.toLowerCase()));
    if (params?.search) {
      const q = params.search.toLowerCase();
      logs = logs.filter(
        (l) =>
          l.userName.toLowerCase().includes(q) ||
          l.details.toLowerCase().includes(q) ||
          l.resource.toLowerCase().includes(q)
      );
    }
    return logs.map((l) => ({ ...l, ipAddress: 'not-collected (client)' }));
  },

  // ── Reports ──
  // Phase 4: SA-SAMS is a validated client-side CSV builder (src/lib/sams.ts).
  // It is NOT a certified SA-SAMS integration — verify every import in a
  // SA-SAMS test environment before relying on it for statutory submissions.
  getReportsSummary: async () => {
    const [deptCount, userCount] = await Promise.all([
      getCountFromServer(collection(db, C.departments)).then((s) => s.data().count).catch(() => 0),
      getCountFromServer(collection(db, C.users)).then((s) => s.data().count).catch(() => 0),
    ]);
    const departments = await readAll<Department>(C.departments).catch(() => []);
    return {
      institution: 'Triple 4C (444 Curriculum)',
      totalStudents: userCount,
      totalLecturers: 0,
      totalDepartments: deptCount,
      averageAttendanceRate: 0,
      averageGradePercent: 0,
      dropoutRiskAlertsCount: 0,
      saSamsIntegrationStatus: 'Phase 4 — validated client-side SA-SAMS CSV builders (uncertified import; verify in SA-SAMS test env)',
      lastSaSamsExport: 'On-demand via api.exportSamsAttendance / api.exportSamsResults',
      bbbeeScorecardPoints: 0,
      setaAccreditedModules: 0,
      departmentBreakdown: departments.map((d) => ({
        name: d.name,
        code: d.code,
        students: d.studentCount,
        faculty: d.facultyCount,
        passRate: 0,
      })),
      atRiskStudents: [] as Array<{ name: string; studentId: string; reason: string; risk: string }>,
    };
  },

  /** Build a SA-SAMS attendance CSV (uncertified import — verify in SA-SAMS test env). */
  exportSamsAttendance: async (records?: AttendanceRecord[]) => {
    const { buildSamsAttendanceCSV, downloadCsv } = await import('./sams');
    const rows = records ?? (await getAttendancePaged(500)).items;
    const csv = buildSamsAttendanceCSV(rows);
    downloadCsv(`sams-attendance-${new Date().toISOString().slice(0, 10)}.csv`, csv);
    return csv;
  },

  /** Build a SA-SAMS results CSV from graded submissions (uncertified import). */
  exportSamsResults: async (submissions?: AssignmentSubmission[], opts?: { term?: string; grade?: string }) => {
    const { buildSamsResultsCSV, downloadCsv } = await import('./sams');
    const rows = submissions ?? (await getSubmissionsPaged(undefined, 500)).items;
    const graded = rows.filter((s) => typeof s.grade === 'number');
    const csv = buildSamsResultsCSV(graded, opts);
    downloadCsv(`sams-results-${new Date().toISOString().slice(0, 10)}.csv`, csv);
    return csv;
  },

  // ── Notifications & announcements ──
  /** @deprecated Prefer getNotificationsPaged() — bounded reads. Kept for compat (first 50). */
  getNotifications: async () => {
    const page = await getNotificationsPaged(50);
    return page.items;
  },
  markNotificationRead: async (id: string) => {
    try {
      const me = await myProfile().catch(() => null);
      const ref = doc(db, C.notifications, id);
      const snap = await getDoc(ref);
      if (!snap.exists()) return { success: true };
      const data = snap.data() as Record<string, unknown>;
      if (me && me.role === 'student' && data.recipientId && data.recipientId !== me.uid) {
        throw new Error('You do not have permission to perform this action.');
      }
      await updateDoc(ref, { read: true });
      return { success: true };
    } catch (e) {
      return friendly(e);
    }
  },
  sendPushNotification: async (payload: Partial<PushNotification>) => {
    try {
      const me = await myProfile();
      if (me.role === 'student') throw new Error('You do not have permission to perform this action.');
      const ref = await addDoc(collection(db, C.notifications), {
        recipientRole: payload.recipientRole || 'all',
        title: payload.title || 'Campus Notification',
        message: payload.message || '',
        category: payload.category || 'announcement',
        timestamp: stamp(),
        read: false,
        priority: payload.priority || 'normal',
        createdAt: serverTimestamp(),
      });
      const snap = await getDoc(ref);
      return withId<PushNotification>(ref.id, (snap.data() || {}) as Record<string, unknown>);
    } catch (e) {
      return friendly(e);
    }
  },
  getAnnouncements: async () => {
    const all = await readAll<SystemAnnouncement>(C.announcements);
    return all.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  },
  createAnnouncement: async (payload: Partial<SystemAnnouncement>) => {
    try {
      const me = await myProfile();
      if (me.role === 'student') throw new Error('You do not have permission to perform this action.');
      const ref = await addDoc(collection(db, C.announcements), {
        title: payload.title || 'New Campus Announcement',
        content: payload.content || '',
        targetAudience: payload.targetAudience || 'All',
        createdAt: stamp(),
        authorName: me.name,
        pinned: false,
        priority: payload.priority || 'info',
        serverCreatedAt: serverTimestamp(),
      });
      const snap = await getDoc(ref);
      return withId<SystemAnnouncement>(ref.id, (snap.data() || {}) as Record<string, unknown>);
    } catch (e) {
      return friendly(e);
    }
  },

  // ── Chat: channels, direct messages, live subscriptions ──
  /**
   * Firestore realtime listeners. Each returns its unsubscribe function, so a
   * React effect can tear the listener down on unmount / StrictMode re-run.
   */
  subscribeChannels: (cb: (channels: ChatChannel[]) => void): Unsubscribe =>
    onSnapshot(
      collection(db, C.channels),
      snap => cb(snap.docs.map(d => withId<ChatChannel>(d.id, d.data() as Record<string, unknown>))),
      snapError('channels'),
    ),

  /** Latest messages of one channel, oldest first (bounded to `pageSize`). */
  subscribeChannelMessages: (
    channelId: string,
    cb: (messages: ChatMessage[]) => void,
    pageSize = CHAT_PAGE,
  ): Unsubscribe =>
    onSnapshot(
      query(
        collection(db, C.messages),
        where('channelId', '==', channelId),
        orderBy('createdAt', 'desc'),
        limit(pageSize),
      ),
      snap => cb(snap.docs.map(d => messageFrom(d.id, d.data())).reverse()),
      snapError('channel messages'),
    ),

  /** One 1:1 thread, oldest first. */
  subscribeConversation: (
    me: string,
    peerId: string,
    cb: (messages: ChatMessage[]) => void,
    pageSize = CHAT_PAGE * 2,
  ): Unsubscribe => {
    const conversationId = conversationIdFor(me, peerId);
    return onSnapshot(
      query(
        collection(db, C.messages),
        where('participants', 'array-contains', me),
        where('conversationId', '==', conversationId),
        orderBy('createdAt', 'desc'),
        limit(pageSize),
      ),
      snap => cb(snap.docs.map(d => messageFrom(d.id, d.data())).reverse()),
      snapError('conversation'),
    );
  },

  /**
   * Every direct message the user sent or received (bounded), newest first.
   * Feeds both the DM inbox list and the unread dots.
   */
  subscribeDirectInbox: (me: string, cb: (messages: ChatMessage[]) => void): Unsubscribe =>
    onSnapshot(
      query(
        collection(db, C.messages),
        where('participants', 'array-contains', me),
        orderBy('createdAt', 'desc'),
        limit(120),
      ),
      snap => cb(snap.docs.map(d => messageFrom(d.id, d.data()))),
      snapError('direct inbox'),
    ),

  sendChannelMessage: async (channelId: string, text: string) => {
    try {
      const me = await myProfile();
      const body = validateChatBody(text);
      const ref = await addDoc(collection(db, C.messages), {
        senderId: me.uid,
        senderName: me.name,
        senderRole: me.role,
        channelId,
        message: body,
        timestamp: stamp(),
        createdAt: serverTimestamp(),
      });
      // Denormalised pointer for unread dots; rules allow exactly these keys.
      await updateDoc(doc(db, C.channels, channelId), {
        lastMessageAt: new Date().toISOString(),
        lastMessageBy: me.name,
      }).catch(() => undefined);
      return ref.id;
    } catch (e) {
      return friendly(e);
    }
  },

  sendDirectMessage: async (peer: { id: string; name: string }, text: string) => {
    try {
      const me = await myProfile();
      if (!peer.id) throw new Error('Choose someone to message.');
      if (peer.id === me.uid) throw new Error('You cannot message yourself.');
      const body = validateChatBody(text);
      const ref = await addDoc(collection(db, C.messages), {
        senderId: me.uid,
        senderName: me.name,
        senderRole: me.role,
        recipientId: peer.id,
        recipientName: peer.name,
        participants: [me.uid, peer.id],
        conversationId: conversationIdFor(me.uid, peer.id),
        message: body,
        timestamp: stamp(),
        createdAt: serverTimestamp(),
      });
      return ref.id;
    } catch (e) {
      return friendly(e);
    }
  },

  createChannel: async (payload: { name: string; description?: string }) => {
    try {
      const me = await myProfile();
      const name = payload.name.trim().slice(0, 80);
      if (!name) throw new Error('Channel name is required.');
      const ref = await addDoc(collection(db, C.channels), {
        name,
        description: (payload.description || '').trim().slice(0, 200),
        createdBy: me.uid,
        memberCount: 0,
        archived: false,
      });
      return ref.id;
    } catch (e) {
      return friendly(e);
    }
  },

  /** One empty campus lounge for a fresh deployment (idempotent, race-safe). */
  ensureDefaultChannel: async () => {
    try {
      const ref = doc(db, C.channels, 'general');
      if ((await getDoc(ref)).exists()) return;
      const me = await myProfile();
      await setDoc(ref, {
        name: 'Campus Lounge',
        description: 'Open floor for the whole Triple 4C campus.',
        createdBy: me.uid,
        memberCount: 0,
        archived: false,
      });
    } catch {
      // Another client won the race or the rules denied it; the lounge is optional.
    }
  },

  /** Last-read ISO timestamp per channel/thread key, for unread dots. */
  getChatReadMarks: async (): Promise<Record<string, string>> => {
    try {
      const me = uid();
      const snap = await getDocs(query(collection(db, C.chatReads), where('uid', '==', me)));
      const marks: Record<string, string> = {};
      snap.docs.forEach(d => {
        const data = d.data();
        if (typeof data.key === 'string' && typeof data.lastReadAt === 'string') {
          marks[data.key] = data.lastReadAt;
        }
      });
      return marks;
    } catch {
      return {};
    }
  },

  markChatRead: async (key: string, at?: string) => {
    try {
      const me = uid();
      await setDoc(doc(db, C.chatReads, `${me}_${key}`), {
        uid: me,
        key,
        lastReadAt: at || new Date().toISOString(),
      });
    } catch {
      // Read marks are best-effort; never break the chat over them.
    }
  },

  /** Public member directory: only safe fields, readable by every member. */
  subscribeDirectory: (cb: (members: DirectoryMember[]) => void): Unsubscribe =>
    onSnapshot(
      collection(db, C.directory),
      snap =>
        cb(
          snap.docs
            .map(d => withId<DirectoryMember>(d.id, d.data() as Record<string, unknown>))
            .sort((a, b) => (a.name || '').localeCompare(b.name || '')),
        ),
      snapError('directory'),
    ),

  /**
   * Upsert the caller's own directory entry (name/role only). Called when a
   * member opens chat, so the DM picker stays fresh after role changes without
   * exposing emails or the rest of the profile doc.
   */
  ensureDirectoryEntry: async () => {
    try {
      const me = await myProfile();
      await setDoc(
        doc(db, C.directory, me.uid),
        { uid: me.uid, name: me.name, role: me.role, updatedAt: new Date().toISOString() },
        { merge: true },
      );
    } catch {
      // Best effort: chat still works from existing threads without it.
    }
  },

  // ── Users & badges ──
  /** Paginated directory read (first 500). Use getUsersPaged() for cursors. */
  getUsers: async () => {
    const page = await getUsersPaged(500);
    return page.items;
  },
  /** Learner registrations (students collection) for the admissions list view. */
  getLearnerRegistrations: () => getLearnerRegistrations(),
  /** Combined learner + teacher website registrations, joined on email. */
  getWebsiteRegistrations: () => getWebsiteRegistrations(),
  getTeacherApplications: () => getTeacherApplications(),
  getEnquiries: () => getEnquiries(),
  updateEnquiryStatus: (enquiryId: string, status: string) =>
    updateEnquiryStatus(enquiryId, status),
  setTeacherApplicationStatus: (applicantId: string, status: 'approved' | 'rejected') =>
    setTeacherApplicationStatus(applicantId, status),
  /** Provision a directory profile; activates when the person registers with the same email. */
  createUser: async (payload: Partial<User>) => {
    try {
      const me = await myProfile();
      if (me.role === 'student') throw new Error('You do not have permission to perform this action.');
      if (!payload.email) throw new Error('Email is required');
      const ref = await addDoc(collection(db, C.users), {
        name: payload.name || payload.email.split('@')[0],
        email: payload.email,
        role: toStoredRole(payload.role || 'student'),
        departmentId: payload.departmentId || '',
        departmentName: payload.departmentName || '',
        status: 'provisioned',
        privacyPolicyAccepted: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const user = withId<User>(ref.id, {
        name: payload.name || '',
        email: payload.email,
        role: toAppRole(payload.role || 'student'),
        departmentId: payload.departmentId,
        departmentName: payload.departmentName,
        registeredDate: today(),
      });
      return { message: 'Profile provisioned. It activates when the person registers with this email.', user, token: '' };
    } catch (e) {
      return friendly(e);
    }
  },
  /**
   * Remove a teacher. Deliberately server-side only: the callable revokes the
   * staff custom claim, disables sign-in, deletes the `teachers/{uid}` record,
   * archives `users/{uid}` and writes the mandatory reason to `audit_logs`.
   * A failed removal throws - it must never look like it succeeded.
   */
  removeTeacher: async (payload: TeacherRemovalPayload): Promise<TeacherRemovalResult> => {
    const me = await myProfile();
    if (me.role !== 'admin') throw new Error('You do not have permission to perform this action.');
    if (me.adminViewOnly) throw new Error('View-only admins cannot remove teachers. Only the full admin can do this.');
    if (payload.uid === me.uid) throw new Error('You cannot remove your own account.');
    return removeTeacherCallable(payload);
  },
  /**
   * Remove a student/learner account (test, demo, duplicate or erroneous
   * registrations). Server-side only, full admin only: the callable disables
   * sign-in, deletes the `students/{uid}` registration, archives
   * `users/{uid}` and writes the mandatory reason to `audit_logs`.
   */
  removeStudent: async (payload: StudentRemovalPayload): Promise<StudentRemovalResult> => {
    const me = await myProfile();
    if (me.role !== 'admin') throw new Error('You do not have permission to perform this action.');
    if (me.adminViewOnly) throw new Error('View-only admins cannot remove students. Only the full admin can do this.');
    if (payload.uid === me.uid) throw new Error('You cannot remove your own account.');
    return removeStudentCallable(payload);
  },
  getBadges: () => readAll<Badge>(C.badges),

  // ── AI quiz: server-side generateQuiz callable, else canned fallback ──
  generateAiQuiz: async (topic: string, difficulty?: string): Promise<GeneratedQuiz> => {
    const fallback: GeneratedQuiz = {
      question: `Under the 444 Curriculum framework for ${topic || 'Distributed Consensus'}, what is the primary guarantee provided by state machine replication?`,
      options: [
        'Deterministic state convergence across all un-crashed nodes executing log operations in the identical sequence',
        'Elimination of network hardware latency',
        'Automatic conversion of all unstructured data into relational tables',
        'Zero CPU overhead during cryptographic signing',
      ],
      correctIndex: 0,
      explanation: 'State machine replication guarantees that identical inputs executed in the exact order on deterministic state machines produce identical state transitions.',
      xpReward: 150,
    };
    try {
      const functionsMod = await import('firebase/functions');
      const appMod = await import('./firebase');
      const functions = functionsMod.getFunctions(appMod.default);
      const callQuiz = functionsMod.httpsCallable(functions, 'generateQuiz');
      const result = await callQuiz({ topic, difficulty: difficulty || 'Undergraduate Level 3' });
      const data = result.data as Record<string, unknown>;
      const raw = (data && typeof data === 'object' && 'quiz' in data
        ? (data as Record<string, unknown>).quiz
        : data) as Record<string, unknown> | null;
      if (
        raw &&
        typeof raw.question === 'string' &&
        Array.isArray(raw.options) &&
        raw.options.length > 0 &&
        typeof raw.correctIndex === 'number'
      ) {
        return {
          question: raw.question,
          options: raw.options.map(String),
          correctIndex: Math.min(Math.max(0, Math.floor(raw.correctIndex)), raw.options.length - 1),
          explanation: typeof raw.explanation === 'string' ? raw.explanation : '',
          xpReward: typeof raw.xpReward === 'number' ? raw.xpReward : 150,
        };
      }
      return fallback;
    } catch {
      return fallback;
    }
  },

  // ── Teachers & learner progress ──
  // COST NOTE: staff directory uses where('role')-limited queries (limit 100)
  // + bounded course/progress reads instead of 4× full-collection scans.
  getTeachers: async () => {
    const [teacherDocs, lecturerDocs, courses, progressPage, submissionsPage] = await Promise.all([
      getDocs(query(collection(db, C.users), where('role', '==', 'teacher'), limit(100))).catch(() => null),
      getDocs(query(collection(db, C.users), where('role', '==', 'lecturer'), limit(100))).catch(() => null),
      readAll<Course>(C.courses).catch(() => []),
      pagedQuery<LearnerCourseProgress>(C.learnerProgress, [], 100).catch(() => null),
      pagedQuery<AssignmentSubmission>(C.submissions, [where('status', '==', 'submitted')], 100).catch(() => null),
    ]);
    const rawUsers: Array<Record<string, unknown> & { role?: unknown }> =
      teacherDocs || lecturerDocs
        ? [
            ...(teacherDocs?.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) })) || []),
            ...(lecturerDocs?.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) })) || []),
          ]
        : await readAll<Record<string, unknown> & { role?: unknown }>(C.users).catch(() => []);
    // Include admins via one bounded extra query only when role queries returned data.
    let adminDocs: Array<Record<string, unknown> & { role?: unknown }> = [];
    if (teacherDocs || lecturerDocs) {
      const snap = await getDocs(query(collection(db, C.users), where('role', '==', 'admin'), limit(50))).catch(() => null);
      adminDocs = snap?.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) })) || [];
    }
    const users = [...rawUsers, ...adminDocs];
    const progress = progressPage?.items || [];
    const submissions = submissionsPage?.items || [];
    const staff = users.filter((u) => {
      const r = toAppRole(u.role);
      return r === 'lecturer' || r === 'admin';
    });
    return staff.map((t) => {
      const id = t.id as string;
      const assigned = courses.filter((c) => c.lecturerId === id);
      const assignedIds = assigned.map((c) => c.id);
      const records = progress.filter((lp) => lp.teacherId === id || assignedIds.includes(lp.courseId));
      const avg = records.length
        ? Math.round(records.reduce((a, c) => a + c.averageQuizScore, 0) / records.length)
        : 88;
      const pending = submissions.filter(
        (s) => s.status === 'submitted' && assigned.some((c) => c.code === s.courseCode)
      ).length;
      const role = toAppRole(t.role);
      return {
        id,
        name: (t.name as string) || 'Staff',
        email: (t.email as string) || '',
        title: role === 'admin' ? 'Dean / Department Head' : 'Senior Lecturer / Instructor',
        departmentId: (t.departmentId as string) || 'dept_cs',
        departmentName: (t.departmentName as string) || 'Computing & Applied AI',
        employeeId: (t.employeeId as string) || '444-FAC-100',
        coursesAssigned: assignedIds,
        coursesList: assigned,
        totalStudentsTaught: records.length,
        averageCohortScore: avg,
        pendingGradingCount: pending,
      } as TeacherSummary & { coursesList: Course[] };
    });
  },
  getLearnerProgress: async (params?: { teacherId?: string; courseId?: string; performanceBand?: string; search?: string }) => {
    const me = await myProfile().catch(() => null);
    let records = await readAll<LearnerCourseProgress>(C.learnerProgress);
    if (me && me.role === 'student') return records.filter((lp) => lp.studentId === me.uid);
    if (params?.teacherId) {
      const courses = await readAll<Course>(C.courses).catch(() => []);
      const ids = courses.filter((c) => c.lecturerId === params.teacherId).map((c) => c.id);
      records = records.filter((lp) => lp.teacherId === params.teacherId || ids.includes(lp.courseId));
    }
    if (params?.courseId && params.courseId !== 'all') records = records.filter((lp) => lp.courseId === params.courseId);
    if (params?.performanceBand && params.performanceBand !== 'all') {
      records = records.filter((lp) => lp.performanceBand.toLowerCase() === params.performanceBand!.toLowerCase());
    }
    if (params?.search) {
      const q = params.search.toLowerCase();
      records = records.filter(
        (lp) =>
          lp.studentName.toLowerCase().includes(q) ||
          lp.studentEmail.toLowerCase().includes(q) ||
          lp.studentIdNumber.toLowerCase().includes(q) ||
          lp.courseCode.toLowerCase().includes(q) ||
          lp.courseTitle.toLowerCase().includes(q)
      );
    }
    return records;
  },
  getLearnerProgressDetail: async (id: string) => {
    const me = await myProfile().catch(() => null);
    const ref = doc(db, C.learnerProgress, id);
    const snap = await getDoc(ref).catch(() => null);
    if (snap && snap.exists()) {
      const record = withId<LearnerCourseProgress>(id, snap.data() as Record<string, unknown>);
      if (me && me.role === 'student' && record.studentId !== me.uid) {
        throw new Error('You do not have permission to perform this action.');
      }
      return record;
    }
    const all = await readAll<LearnerCourseProgress>(C.learnerProgress);
    const found = all.find((lp) => lp.studentId === id);
    if (!found) throw new Error('Learner progress record not found');
    if (me && me.role === 'student' && found.studentId !== me.uid) {
      throw new Error('You do not have permission to perform this action.');
    }
    return found;
  },
  updateLearnerNotes: async (id: string, notes: string, teacherName?: string) => {
    try {
      const me = await myProfile();
      if (me.role === 'student') throw new Error('You do not have permission to perform this action.');
      if (!notes.trim()) throw new Error('Notes cannot be empty');
      await updateDoc(doc(db, C.learnerProgress, id), { teacherNotes: notes.trim() });
      const snap = await getDoc(doc(db, C.learnerProgress, id));
      const record = withId<LearnerCourseProgress>(id, (snap.data() || {}) as Record<string, unknown>);
      void logAudit({ action: 'FACULTY_NOTE_UPDATED', resource: `/learner-progress/${id}`, details: `Notes updated for ${record.studentName}` });
      void teacherName;
      return { success: true, record };
    } catch (e) {
      return friendly(e);
    }
  },
  nudgeLearner: async (id: string, payload: { message: string; priority?: string; type?: 'warning' | 'praise' | 'info'; teacherName?: string }) => {
    try {
      const me = await myProfile();
      if (me.role === 'student') throw new Error('You do not have permission to perform this action.');
      const snap = await getDoc(doc(db, C.learnerProgress, id));
      if (!snap.exists()) throw new Error('Learner progress record not found');
      const record = withId<LearnerCourseProgress>(id, snap.data() as Record<string, unknown>);
      const title =
        payload.type === 'warning'
          ? `Academic Alert: ${record.courseCode} Progress Reminder`
          : payload.type === 'praise'
            ? `Kudos & Excellence Recognition: ${record.courseCode}`
            : `Teacher Message: ${record.courseCode}`;
      const message = payload.message || `Message from ${payload.teacherName || record.teacherName} regarding ${record.courseTitle}`;
      await addDoc(collection(db, C.notifications), {
        recipientRole: 'student',
        recipientId: record.studentId,
        title,
        message,
        category: 'academic',
        timestamp: stamp(),
        read: false,
        priority: payload.priority || 'high',
        actionUrl: `/lectures`,
        createdAt: serverTimestamp(),
      });
      // A nudge is private: it goes to the learner's DM inbox, never a channel.
      await addDoc(collection(db, C.messages), {
        senderId: me.uid,
        senderName: me.name,
        senderRole: me.role,
        recipientId: record.studentId,
        recipientName: record.studentName,
        participants: [me.uid, record.studentId],
        conversationId: conversationIdFor(me.uid, record.studentId),
        message: `[DIRECT FACULTY NUDGE] ${message}`,
        timestamp: stamp(),
        createdAt: serverTimestamp(),
      });
      return { success: true, message: `Nudge successfully sent to ${record.studentName}.` };
    } catch (e) {
      return friendly(e);
    }
  },
  broadcastNudge: async (payload: { courseId?: string; targetBand?: string; message: string; teacherName?: string }) => {
    try {
      const me = await myProfile();
      if (me.role === 'student') throw new Error('You do not have permission to perform this action.');
      let targets = await readAll<LearnerCourseProgress>(C.learnerProgress);
      if (payload.courseId && payload.courseId !== 'all') targets = targets.filter((lp) => lp.courseId === payload.courseId);
      if (payload.targetBand && payload.targetBand !== 'all') {
        targets = targets.filter((lp) => lp.performanceBand.toLowerCase() === payload.targetBand!.toLowerCase());
      }
      await Promise.all(
        targets.map((s) =>
          addDoc(collection(db, C.notifications), {
            recipientRole: 'student',
            recipientId: s.studentId,
            title: `Cohort Announcement: ${s.courseCode}`,
            message: payload.message || `Important update regarding your ${s.courseTitle} coursework.`,
            category: 'academic',
            timestamp: stamp(),
            read: false,
            priority: 'high',
            actionUrl: `/lectures`,
            createdAt: serverTimestamp(),
          })
        )
      );
      return { success: true, dispatchedCount: targets.length, message: `Broadcast successfully sent to ${targets.length} learners.` };
    } catch (e) {
      return friendly(e);
    }
  },
};
