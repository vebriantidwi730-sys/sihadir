export type UserRole = 'admin' | 'dosen' | 'mahasiswa';

export type AttendanceStatus = 'hadir' | 'izin' | 'sakit' | 'alpa';

export type VerificationStatus = 'pending' | 'approved' | 'rejected';

export type SessionStatus = 'open' | 'closed';

export interface AuthUser {
  id: number;
  username: string;
  email: string;
  role: UserRole;
  fullName: string;
  lecturerId?: number | null;
  studentId?: number | null;
  studentNim?: string | null;
  lecturerNidn?: string | null;
}

export interface DemoAccountInfo {
  username: string;
  email: string;
  role: UserRole;
  label: string;
  nim?: string | null;
  nidn?: string | null;
  courses: Array<{ code: string; name: string }>;
}

export interface AuthStatusResponse {
  bootstrapped: boolean;
  adminPasscodeConfigured: boolean;
  demoAccounts: DemoAccountInfo[];
}

export interface AttendanceFormulaConfig {
  izinWeight: number; // 0 | 0.5 | 1
  sakitWeight: number; // 0 | 0.5 | 1
}

export interface StudentRecord {
  id: number;
  userId: number | null;
  nim: string;
  name: string;
  className: string;
  isDemo: boolean;
  username: string | null;
  email: string | null;
  accountActive: boolean | null;
}

export interface LecturerRecord {
  id: number;
  userId: number | null;
  nidn: string;
  name: string;
  isDemo: boolean;
  username: string | null;
  email: string | null;
  accountActive: boolean | null;
  courses: Array<{ id: number; code: string; name: string }>;
}

export interface CourseRecord {
  id: number;
  code: string;
  name: string;
  lecturerId: number | null;
  lecturerName: string | null;
  lecturerNidn: string | null;
  lecturerUsername?: string | null;
  lecturerEmail?: string | null;
  dayOfWeek: string;
  startTime: string;
  endTime: string;
  room: string;
  sessionCount: number;
  openSessionId: number | null;
}

export interface UserAccountRecord {
  id: number;
  username: string;
  email: string;
  role: UserRole;
  fullName: string;
  isActive: boolean;
  createdAt: string;
  linkedStudentId: number | null;
  linkedStudentNim: string | null;
  linkedLecturerId: number | null;
  linkedLecturerNidn: string | null;
  assignedCourses?: Array<{ code: string; name: string }>;
}

export interface AttendanceSessionRecord {
  id: number;
  courseId: number;
  courseCode: string;
  courseName: string;
  lecturerName: string | null;
  dayOfWeek: string;
  startTime: string;
  endTime: string;
  room: string;
  meetingNumber: number;
  sessionDate: string;
  topic: string;
  status: SessionStatus;
  openedAt: string;
  closedAt: string | null;
  submittedCount: number;
  pendingVerificationCount: number;
  totalStudents: number;
}

export interface SessionRosterRow {
  studentId: number;
  nim: string;
  studentName: string;
  className: string;
  recordId: number | null;
  status: AttendanceStatus | null;
  notes: string;
  verificationStatus: VerificationStatus | null;
  submittedAt: string | null;
  updatedAt: string | null;
}

export interface AttendanceHistoryRow {
  id: number;
  sessionId: number;
  courseId: number;
  courseCode: string;
  courseName: string;
  meetingNumber: number;
  sessionDate: string;
  topic: string;
  sessionStatus: SessionStatus;
  studentId: number;
  studentNim: string;
  studentName: string;
  status: AttendanceStatus;
  notes: string;
  verificationStatus: VerificationStatus;
  submittedAt: string;
}

export interface AttendanceRecapRow {
  studentId: number;
  nim: string;
  studentName: string;
  courseId: number;
  courseCode: string;
  courseName: string;
  totalSessions: number;
  hadirCount: number;
  izinCount: number;
  sakitCount: number;
  alpaCount: number;
  pendingCount: number;
  effectivePresent: number;
  attendancePercentage: number;
}

export interface StudentOpenSessionRow {
  sessionId: number;
  courseId: number;
  courseCode: string;
  courseName: string;
  lecturerName: string | null;
  room: string;
  startTime: string;
  endTime: string;
  meetingNumber: number;
  sessionDate: string;
  topic: string;
  openedAt: string;
  myRecord: {
    id: number;
    status: AttendanceStatus;
    notes: string;
    verificationStatus: VerificationStatus;
    submittedAt: string;
  } | null;
}
