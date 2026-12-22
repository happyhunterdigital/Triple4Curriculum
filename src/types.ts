export type UserRole = 'student' | 'lecturer' | 'admin';

/** Shape returned by the server-side generateQuiz callable (or its fallback). */
export interface GeneratedQuiz {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  xpReward: number;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatarUrl?: string;
  departmentId?: string;
  departmentName?: string;
  studentId?: string;
  employeeId?: string;
  level?: number;
  xp?: number;
  streakDays?: number;
  lastActiveDate?: string;
  badges?: string[];
  registeredDate: string;
  /** ISO timestamp from users/{uid}.createdAt, when present. */
  registeredAt?: string;
  /** Sign-up provider recorded by onboarding ('google' | 'email'). */
  provider?: string;
  /** 'active' | 'provisioned' | 'removed'. Removed staff keep an archived stub. */
  status?: string;
  /** True only for view-only admins (claim viewOnly:true): /admin is read-only. */
  adminViewOnly?: boolean;
  /** Reason category recorded when a teacher was removed (detail stays in audit_logs). */
  removalCategory?: string;
}

export interface Department {
  id: string;
  name: string;
  code: string;
  description: string;
  headOfDepartment: string;
  facultyCount: number;
  studentCount: number;
  color: string;
}

export interface Course {
  id: string;
  code: string;
  title: string;
  departmentId: string;
  lecturerId: string;
  lecturerName: string;
  credits: number;
  description: string;
  semester: string;
  thumbnail?: string;
  progressPercent?: number;
  modulesCount: number;
  totalHours: number;
}

/**
 * Links a learner to a course. This is the authorisation boundary for "my
 * courses / my assignments": without an active enrolment a learner sees
 * nothing rather than the whole catalogue.
 */
export interface Enrollment {
  id: string;
  studentId: string;
  studentName?: string;
  studentEmail?: string;
  courseId: string;
  courseCode: string;
  courseTitle: string;
  departmentId?: string;
  status: 'active' | 'completed' | 'withdrawn';
  enrolledAt?: string;
  updatedAt?: string;
}

export interface Lecture {
  id: string;
  courseId: string;
  courseTitle: string;
  courseCode: string;
  title: string;
  moduleName: string;
  order: number;
  videoDurationMinutes: number;
  videoUrl?: string;
  bitrates: Array<{ label: string; resolution: string; bitrateKbps: number }>;
  summary: string;
  readingNotes: string;
  completed?: boolean;
  dripReleaseDate?: string;
  quiz?: {
    question: string;
    options: string[];
    correctIndex: number;
    explanation: string;
    xpReward: number;
  };
}

export interface TimetableSlot {
  id: string;
  courseId: string;
  courseCode: string;
  courseTitle: string;
  lecturerName: string;
  lecturerId: string;
  dayOfWeek: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday';
  startTime: string; // e.g. "09:00"
  endTime: string;   // e.g. "10:30"
  room: string;
  type: 'Lecture' | 'Lab' | 'Tutorial' | 'Seminar' | 'Training';
  departmentId: string;
  onlineLink?: string;
}

export interface RubricCriterion {
  id: string;
  title: string;
  maxScore: number;
  description: string;
}

export interface Assignment {
  id: string;
  courseId: string;
  courseCode: string;
  courseTitle: string;
  title: string;
  description: string;
  dueDate: string;
  maxPoints: number;
  departmentId: string;
  lecturerId: string;
  rubric: RubricCriterion[];
  status?: 'pending' | 'submitted' | 'graded';
}

export interface AssignmentSubmission {
  id: string;
  assignmentId: string;
  assignmentTitle: string;
  courseCode: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  submittedAt: string;
  fileName: string;
  fileSizeKb: number;
  filePath?: string;
  fileURL?: string;
  contentNotes: string;
  status: 'submitted' | 'graded';
  grade?: number;
  maxGrade: number;
  feedback?: string;
  rubricScores?: Record<string, number>;
  gradedBy?: string;
  gradedAt?: string;
}

export interface AttendanceRecord {
  id: string;
  date: string;
  courseId: string;
  courseCode: string;
  courseTitle: string;
  studentId: string;
  studentName: string;
  status: 'Present' | 'Late' | 'Absent';
  checkInTime?: string;
  method: 'Self Check-in' | 'Lecturer Roster' | 'QR Code';
}

export interface Badge {
  id: string;
  name: string;
  description: string;
  icon: string;
  unlockedAt?: string;
  category: 'streak' | 'academic' | 'engagement' | 'mastery';
  rarity: 'Common' | 'Rare' | 'Epic' | 'Legendary';
  color: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  action: string;
  resource: string;
  details: string;
  ipAddress: string;
  status: 'SUCCESS' | 'WARNING' | 'FAILED';
  popiaCompliant: boolean;
}

export interface PushNotification {
  id: string;
  recipientRole?: UserRole | 'all';
  recipientId?: string;
  title: string;
  message: string;
  category: 'academic' | 'urgent' | 'announcement' | 'grading' | 'streak';
  timestamp: string;
  read: boolean;
  actionUrl?: string;
  priority: 'low' | 'normal' | 'high';
}

/** A named discussion channel (cohort, course room, campus lounge). */
export interface ChatChannel {
  id: string;
  name: string;
  description?: string;
  courseCode?: string;
  memberCount?: number;
  createdBy?: string;
  /** ISO string, bumped by every message so unread dots are one doc read. */
  lastMessageAt?: string;
  lastMessageBy?: string;
  archived?: boolean;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  recipientId?: string; // direct messages
  recipientName?: string;
  channelId?: string; // channel messages
  /** Sorted uid pair for a 1:1 thread, e.g. "uidA_uidB". */
  conversationId?: string;
  /** Both uids on a direct message; rules gate reads on this array. */
  participants?: string[];
  message: string;
  timestamp: string;
  /** ISO timestamp of the Firestore server write, used for ordering. */
  createdAt?: string;
  avatarUrl?: string;
}

/** A safe, public-facing entry in the member directory (no email or PII). */
export interface DirectoryMember {
  id: string;
  name: string;
  role: UserRole;
  avatarUrl?: string;
}

/** One turn in the AI tutor conversation (shared by drawer + floating chat). */
export interface TutorMessage {
  id: string;
  sender: 'ai' | 'user';
  text: string;
  timestamp: string;
  quiz?: GeneratedQuiz;
  /** Where an AI answer came from: live model or the bundled study guide. */
  source?: 'gemini' | 'fallback';
  /** A send is in flight and the reply is not here yet. */
  pending?: boolean;
  /** The last send failed; the bubble offers a retry. */
  error?: boolean;
}

export interface SystemAnnouncement {
  id: string;
  title: string;
  content: string;
  targetAudience: 'All' | 'Students' | 'Lecturers' | 'Staff';
  createdAt: string;
  authorName: string;
  pinned: boolean;
  priority: 'info' | 'warning' | 'critical';
}

export interface LearnerModuleProgress {
  moduleId: string;
  moduleName: string;
  lectureTitle: string;
  completed: boolean;
  watchedPercent: number;
  quizScore?: number;
  quizPassed?: boolean;
  completedAt?: string;
  timeSpentMinutes: number;
}

export interface LearnerCourseProgress {
  id: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  studentIdNumber: string;
  courseId: string;
  courseCode: string;
  courseTitle: string;
  teacherId: string;
  teacherName: string;
  enrolledDate: string;
  overallProgressPercent: number;
  completedLecturesCount: number;
  totalLecturesCount: number;
  averageQuizScore: number;
  quizzesAttemptedCount: number;
  quizzesTotalCount: number;
  assignmentsSubmittedCount: number;
  assignmentsTotalCount: number;
  latestAssignmentGrade?: number;
  attendanceRatePercent: number;
  streakDays: number;
  lastActive: string;
  performanceBand: 'High Distinction' | 'On Track' | 'Needs Attention' | 'At Risk';
  teacherNotes?: string;
  moduleDetails: LearnerModuleProgress[];
  submittedAssignments: Array<{
    assignmentId: string;
    title: string;
    submittedAt: string;
    status: 'submitted' | 'graded' | 'missing';
    grade?: number;
    maxGrade: number;
    feedback?: string;
  }>;
}

export interface TeacherSummary {
  id: string;
  name: string;
  email: string;
  title: string;
  departmentId: string;
  departmentName: string;
  employeeId: string;
  avatarUrl?: string;
  coursesAssigned: string[]; // course ids
  totalStudentsTaught: number;
  averageCohortScore: number;
  pendingGradingCount: number;
}

export interface InstitutionalDocument {
  id: string;
  title: string;
  category: 'Statutory & Compliance' | 'Curriculum & Syllabus' | 'Academic Policies' | 'Student Handbooks' | 'Laboratory & Safety';
  departmentId?: string;
  departmentName: string;
  version: string;
  lastUpdated: string;
  author: string;
  fileSizeKb: number;
  fileFormat: 'PDF' | 'DOCX' | 'XML';
  summary: string;
  dhetAccreditationCode?: string;
  popiaCompliant: boolean;
  content: string;
  tags: string[];
}

export interface SearchResultItem {
  id: string;
  type: 'course' | 'lecture' | 'assignment' | 'document' | 'faculty' | 'action';
  title: string;
  subtitle: string;
  meta?: string;
  route: string;
  badge?: string;
  category: string;
  iconName: string;
  documentId?: string;
}

export interface UserProfileSettings {
  bio: string;
  phone: string;
  learningGoal: string;
  preferredLanguage: string;
  popiaConsentGiven: boolean;
  shareProgressWithAdvisor: boolean;
  receiveEmailSummaries: boolean;
  twoFactorEnabled: boolean;
}


/** Flattened view of a students/{uid} registration profile for staff list views. */
export interface LearnerRegistration {
  id: string;
  /** Guardian (parent/teacher) account uid when registered by a signed-in adult. */
  parentUid?: string;
  name: string;
  email: string;
  department: string;
  level: string;
  enrollmentStatus: string;
  dob: string;
  isMinor: boolean;
  guardianName: string;
  guardianContact: string;
  homeAddress: string;
  previousSchool: string;
  lastGrade: string;
  transcriptsProvided: boolean;
  paymentStatus: string;
  paymentMethod: string;
  paymentPlan?: string;
  payerName: string;
  provider: string;
  /** EFT reference quoted on the bank deposit, generated from the uid. */
  eftReference?: string;
  documentsCount: number;
  /** Counts of documents in the restricted subcollection (staff-safe). */
  documentCounts?: { academic: number; scholarship: number; eft: number };
  academicDocuments: RegistrationDocument[];
  paymentDocuments: RegistrationDocument[];
  /** Proof-of-payment slips attached by EFT payers. */
  eftProofDocuments: RegistrationDocument[];
  createdAt: string;
}


/** A file attached to a registration (id, degree, transcript, scholarship...). */
export interface RegistrationDocument {
  name: string;
  size: number;
  type: string;
  downloadURL: string;
  /** Storage path - preferred over the permanent download URL. */
  path?: string;
}

/** Flattened view of a teacher_applications/{uid} record for the staff review queue. */
export interface TeacherApplication {
  id: string;
  name: string;
  email: string;
  submittedAt: string;
  status: string;
  highestDegree: string;
  degreeField: string;
  teachingCertificate: string;
  teachingPhase: string;
  yearsExperience: string;
  referenceContact: string;
  backgroundCheckStatus: string;
  addressProofVerified: boolean;
  idDocuments: RegistrationDocument[];
  addressDocuments: RegistrationDocument[];
  degreeDocuments: RegistrationDocument[];
  resumeDocuments: RegistrationDocument[];
  documentsReceived: number;
  documentsRequired: number;
  /** Sign-up provider recorded by onboarding ('google' | 'email'). */
  provider?: string;
}

/** A website contact-form enquiry (CRM lead), stored in enquiries/{id}. */
export interface EnquiryRecord {
  id: string;
  name: string;
  email: string;
  phone: string;
  message: string;
  /** 'new' | 'contacted' | 'converted' | 'archived' */
  status: string;
  source: string;
  createdAt: string;
}

