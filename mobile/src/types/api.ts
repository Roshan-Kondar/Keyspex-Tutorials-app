export type Role = 'SUPER_ADMIN' | 'OWNER' | 'TEACHER' | 'STUDENT' | 'PARENT';
export type AccountStatus = 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
export type BranchStatus = 'ACTIVE' | 'ARCHIVED';
export type EnrollmentStatus = 'ACTIVE' | 'INACTIVE' | 'COMPLETED' | 'DROPPED';
export type FeeMode = 'FULL' | 'INSTALLMENT';
export type FeeSourceType = 'STANDARD_PLAN' | 'CUSTOM';
export type InstallmentStatus = 'PENDING' | 'PARTIAL' | 'PAID' | 'OVERDUE';
export type PaymentEntryType = 'PAYMENT' | 'REVERSAL';
export type PaymentMethod = 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CHEQUE' | 'CARD' | 'OTHER';
export type DayOfWeek =
  | 'MONDAY'
  | 'TUESDAY'
  | 'WEDNESDAY'
  | 'THURSDAY'
  | 'FRIDAY'
  | 'SATURDAY'
  | 'SUNDAY';

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: { path?: string; message: string }[];
  };
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  pagination: PaginationMeta;
}

export interface AuthUser {
  id: string;
  name: string;
  email?: string;
  loginId?: string;
  role: Role;
  instituteId: string | null;
  instituteName: string | null;
  currency: string;
  mustChangePassword: boolean;
}

export interface LoginResult {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
}

export interface InstituteSettings {
  studentCodePrefix: string;
  studentCodeNextSeq: number;
  duplicateMatchStrategy: 'CODE_OR_PHONE_NAME' | 'CODE_ONLY';
  upiMerchantVpa?: string;
  upiMerchantName: string;
  reminderPolicy: {
    enabled: boolean;
    daysBeforeDue: number;
    repeatIntervalDays: number;
  };
}

export interface OwnerProfile {
  owner: {
    id: string;
    name: string;
    email: string;
    phone?: string;
    role: Role;
    lastLoginAt?: string;
  };
  institute: {
    id: string;
    name: string;
    contactEmail?: string;
    contactPhone?: string;
    address?: string;
    currency: string;
    status: AccountStatus;
    settings: InstituteSettings;
  };
  branchSummary: {
    active: number;
    total: number;
  };
}

export interface BranchItem {
  id: string;
  instituteId: string;
  name: string;
  code: string;
  address: string;
  city?: string;
  phone?: string;
  email?: string;
  status: BranchStatus;
  archivedAt?: string;
  createdAt: string;
  updatedAt: string;
  stats?: {
    activeStudents: number;
    teachers: number;
    classes: number;
    outstandingPaise: number;
  };
}

export interface SubjectItem {
  id: string;
  instituteId: string;
  name: string;
  code: string;
  description?: string;
  status: AccountStatus;
}

export interface ClassBatchItem {
  id: string;
  instituteId: string;
  branchId: string;
  branchName?: string;
  name: string;
  code: string;
  academicYear?: string;
  capacity?: number;
  status: AccountStatus;
  studentCount?: number;
}

export interface TeacherAssignmentItem {
  id: string;
  teacherId: string;
  branchId: string;
  branchName?: string;
  classBatchId: string;
  classBatchName?: string;
  subjectId: string;
  subjectName?: string;
  subjectCode?: string;
  status: AccountStatus;
}

export interface TeacherItem {
  id: string;
  userId: string;
  name: string;
  email: string;
  loginId?: string;
  phone?: string;
  qualification?: string;
  status: AccountStatus;
  branchIds: string[];
  branches?: { id: string; name: string; code: string }[];
  assignments: TeacherAssignmentItem[];
  createdAt: string;
}

export interface StudentCredentialStatus {
  provisioned: boolean;
  loginId: string;
  accountStatus: AccountStatus | null;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
}

export interface ParentCredentialStatus {
  provisioned: boolean;
  loginId: string | null;
  accountStatus: AccountStatus | null;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  linkedChildrenCount: number;
}

export interface StudentCredentialsResult {
  studentId: string;
  userId: string;
  isReset: boolean;
  temporaryCredentialNotice: {
    loginId: string;
    temporaryPassword: string;
    mustChangePassword: boolean;
    deliveryChannel: 'NONE' | 'SMS' | 'WHATSAPP';
    deliveryStatus: string;
  };
}

export interface ParentCredentialsResult {
  studentId: string;
  parentUserId: string;
  linkedChildrenCount: number;
  isReset: boolean;
  temporaryCredentialNotice: {
    loginId: string;
    temporaryPassword: string;
    mustChangePassword: boolean;
    deliveryChannel: 'NONE' | 'SMS' | 'WHATSAPP';
    deliveryStatus: string;
  };
}

export interface StudentItem {
  id: string;
  instituteId: string;
  branchId: string;
  branchName?: string;
  classBatchId?: string | null;
  classBatchName?: string | null;
  studentCode: string;
  fullName: string;
  phone: string;
  email?: string;
  guardianName: string;
  guardianPhone: string;
  guardianRelation?: string;
  enrollmentStatus: EnrollmentStatus;
  admissionDate: string;
  notes?: string;
  credentialStatus?: StudentCredentialStatus;
  parentCredentialStatus?: ParentCredentialStatus;
  feeSummary?: {
    totalPayablePaise: number;
    totalPaidPaise: number;
    outstandingPaise: number;
    overduePaise: number;
  };
}

export interface TimetableEntryItem {
  id: string;
  branchId: string;
  branchName?: string;
  classBatchId: string;
  classBatchName?: string;
  subjectId: string;
  subjectName?: string;
  teacherId: string;
  teacherName?: string;
  dayOfWeek: DayOfWeek;
  specificDate?: string;
  startTime: string;
  endTime: string;
  room?: string;
  periodLabel: string;
  effectiveFrom: string;
  effectiveTo?: string;
  status: 'ACTIVE' | 'REVISED' | 'ARCHIVED';
}

export interface FeePlanItem {
  id: string;
  branchId?: string | null;
  branchName?: string | null;
  classBatchId?: string | null;
  classBatchName?: string | null;
  name: string;
  description?: string;
  amountPaise: number;
  currency: string;
  defaultMode: FeeMode;
  status: AccountStatus;
}

export interface InstallmentItem {
  id: string;
  studentFeeId: string;
  sequenceNumber: number;
  label: string;
  dueDate: string;
  amountPaise: number;
  paidPaise: number;
  remainingPaise: number;
  status: InstallmentStatus;
}

export interface StudentFeeItem {
  id: string;
  studentId: string;
  branchId: string;
  feePlanId?: string | null;
  sourceType: FeeSourceType;
  title: string;
  currency: string;
  totalAmountPaise: number;
  paidAmountPaise: number;
  outstandingPaise: number;
  overduePaise: number;
  paymentMode: FeeMode;
  dueDate?: string;
  installments: InstallmentItem[];
  createdAt: string;
}

export interface PaymentItem {
  id: string;
  studentId: string;
  studentName?: string;
  studentCode?: string;
  studentFeeId: string;
  installmentId?: string | null;
  branchId: string;
  branchName?: string;
  entryType: PaymentEntryType;
  amountPaise: number;
  currency: string;
  method: PaymentMethod;
  referenceNumber?: string;
  receiptNumber: string;
  paidAt: string;
  notes?: string;
  reversesPaymentId?: string | null;
  isReversed?: boolean;
}

export interface DashboardOverview {
  filters: {
    branchId: string | 'ALL';
    branchName: string;
    fromDate: string;
    toDate: string;
  };
  metrics: {
    totalActiveStudents: number;
    totalTeachers: number;
    totalActiveBranches: number;
    feesCollectedInPeriodPaise: number;
    outstandingBalancePaise: number;
    overdueBalancePaise: number;
    totalExpectedPaise: number;
  };
  recentPayments: PaymentItem[];
  upcomingDues: {
    installmentId?: string;
    studentFeeId: string;
    studentId: string;
    studentName: string;
    studentCode: string;
    branchName: string;
    title: string;
    dueDate: string;
    amountDuePaise: number;
    isOverdue: boolean;
  }[];
  recentActivity: {
    id: string;
    action: string;
    targetType: string;
    actorRole: Role;
    createdAt: string;
    summary: string;
  }[];
}

export interface AnalyticsOverview {
  filters: {
    branchId: string | 'ALL';
    fromDate: string;
    toDate: string;
  };
  totals: {
    expectedPaise: number;
    collectedPaise: number;
    outstandingPaise: number;
    overduePaise: number;
  };
  collectionTrend: {
    date: string;
    collectedPaise: number;
    count: number;
  }[];
  branchBreakdown: {
    branchId: string;
    branchName: string;
    branchCode: string;
    studentCount: number;
    expectedPaise: number;
    collectedPaise: number;
    outstandingPaise: number;
    overduePaise: number;
  }[];
  studentCountsByBatch: {
    classBatchId: string;
    classBatchName: string;
    branchName: string;
    count: number;
  }[];
  paymentStatusDistribution: {
    paid: number;
    partial: number;
    pending: number;
    overdue: number;
  };
  recentTransactions: PaymentItem[];
}

// --- Student Portal Types ---

export type ExamType = 'CLASS_TEST' | 'QUIZ' | 'MIDTERM' | 'FINAL' | 'ASSIGNMENT';
export type MaterialType = 'PDF' | 'IMAGE' | 'LINK' | 'NOTE';
export type StudentNotificationType =
  | 'FEE_DUE'
  | 'FEE_OVERDUE'
  | 'MARKS_PUBLISHED'
  | 'NOTE_ADDED'
  | 'TIMETABLE_UPDATED';

export interface StudentProfileData {
  student: {
    id: string;
    studentCode: string;
    fullName: string;
    phone: string;
    email?: string;
    enrollmentStatus: EnrollmentStatus;
    admissionDate: string;
    guardianName: string;
    guardianPhone: string;
    guardianRelation?: string;
  };
  institute: {
    id: string;
    name: string;
    currency: string;
    contactPhone?: string;
    address?: string;
  };
  branch: {
    id: string;
    name: string;
    code: string;
    address: string;
    city?: string;
    phone?: string;
  };
  classBatch: {
    id: string;
    name: string;
    code: string;
    academicYear?: string;
  } | null;
}

export interface StudentTimetableItem {
  id: string;
  dayOfWeek: DayOfWeek;
  startTime: string;
  endTime: string;
  startMinute: number;
  endMinute: number;
  room?: string;
  periodLabel: string;
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  teacherName: string;
}

export interface StudentMarkItem {
  id: string;
  assessmentId: string;
  title: string;
  examType: ExamType;
  examDate: string;
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  maxMarks: number;
  passingMarks: number | null;
  obtainedMarks: number | null;
  isAbsent: boolean;
  percent: number | null;
  remarks?: string;
}

export interface StudentSubjectOption {
  id: string;
  name: string;
  code: string;
}

export interface StudentSubjectAverage {
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  testsCount: number;
  averagePercent: number;
}

export interface StudentMarkTrendPoint {
  assessmentId: string;
  title: string;
  examDate: string;
  subjectName: string;
  percent: number;
  obtainedMarks: number;
  maxMarks: number;
}

export interface StudentMarksResponse extends PaginatedResponse<StudentMarkItem> {
  summary: {
    totalTests: number;
    attendedTests: number;
    averagePercent: number;
    highestPercent: number;
    subjectAverages: StudentSubjectAverage[];
    trend: StudentMarkTrendPoint[];
  };
  subjects: StudentSubjectOption[];
}

export interface StudentMaterialItem {
  id: string;
  title: string;
  description?: string;
  materialType: MaterialType;
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  teacherName: string;
  externalUrl?: string;
  fileName?: string;
  mimeType?: string;
  fileSizeBytes?: number;
  contentText?: string;
  downloadable: boolean;
  createdAt: string;
}

export interface StudentMaterialsResponse extends PaginatedResponse<StudentMaterialItem> {
  subjects: StudentSubjectOption[];
}

export interface StudentFeeSummary {
  currency: string;
  totalPayablePaise: number;
  totalPaidPaise: number;
  outstandingPaise: number;
  overduePaise: number;
  nextDueDate: string | null;
  primaryUpiLink?: string;
}

export interface StudentFeeInstallment {
  id: string;
  sequenceNumber: number;
  label: string;
  dueDate: string;
  amountPaise: number;
  paidPaise: number;
  remainingPaise: number;
  status: InstallmentStatus;
}

export interface StudentFeeObligation {
  id: string;
  title: string;
  sourceType: FeeSourceType;
  paymentMode: FeeMode;
  currency: string;
  totalAmountPaise: number;
  paidAmountPaise: number;
  outstandingPaise: number;
  overduePaise: number;
  dueDate: string | null;
  status: 'PENDING' | 'PARTIAL' | 'PAID' | 'OVERDUE' | 'CANCELLED';
  upiLink?: string;
  installments: StudentFeeInstallment[];
  createdAt: string;
}

export interface StudentPaymentItem {
  id: string;
  studentFeeId: string;
  entryType: PaymentEntryType;
  amountPaise: number;
  currency: string;
  method: PaymentMethod;
  receiptNumber: string;
  paidAt: string;
  notes?: string;
  isReversed: boolean;
}

export interface StudentFeesResponse {
  summary: StudentFeeSummary;
  fees: StudentFeeObligation[];
  payments: StudentPaymentItem[];
}

export interface StudentNotificationItem {
  id: string;
  type: StudentNotificationType;
  title: string;
  body: string;
  referenceType?: 'STUDENT_FEE' | 'ASSESSMENT' | 'STUDY_MATERIAL' | 'TIMETABLE';
  referenceId?: string;
  upiLink?: string;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface StudentNotificationsResponse extends PaginatedResponse<StudentNotificationItem> {
  unreadCount: number;
}

export interface StudentHomeData {
  student: StudentProfileData['student'];
  institute: StudentProfileData['institute'];
  branch: StudentProfileData['branch'];
  classBatch: StudentProfileData['classBatch'];
  todayDayOfWeek: DayOfWeek;
  todayTimetable: StudentTimetableItem[];
  feeSummary: StudentFeeSummary;
  marksSummary: {
    averagePercent: number;
    totalTests: number;
  };
  recentMarks: StudentMarkItem[];
  recentMaterials: StudentMaterialItem[];
  totalMaterialsCount: number;
  unreadNotificationsCount: number;
}

export type ClassworkTaskType = 'CLASSWORK' | 'HOMEWORK';

export interface StudentCalendarExam {
  id: string;
  title: string;
  examType: ExamType;
  examDate: string;
  dateKey: string;
  maxMarks: number;
  passingMarks: number | null;
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  remarks?: string;
}

export interface StudentCalendarTask {
  id: string;
  taskType: ClassworkTaskType;
  title: string;
  description?: string;
  assignedDateKey: string;
  dueDateKey?: string;
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  teacherName: string;
}

export interface StudentCalendarResponse {
  month: string;
  summary: {
    examsCount: number;
    classworkCount: number;
    homeworkCount: number;
    scheduledDaysCount: number;
  };
  timetableByDay: Record<DayOfWeek, StudentTimetableItem[]>;
  exams: StudentCalendarExam[];
  tasks: StudentCalendarTask[];
}

// --- Parent Portal Types ---

export type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED';
export type FeedbackCategory = 'ACADEMIC' | 'BEHAVIOR' | 'ATTENDANCE' | 'GENERAL';
export type FeedbackSentiment = 'POSITIVE' | 'NEUTRAL' | 'NEEDS_ATTENTION';
export type FeedbackVisibility = 'PARENT_ONLY' | 'PARENT_AND_STUDENT';
export type ParentNotificationType =
  | 'FEE_DUE'
  | 'FEE_OVERDUE'
  | 'ATTENDANCE_ABSENT'
  | 'MARKS_PUBLISHED'
  | 'FEEDBACK_ADDED'
  | 'TIMETABLE_UPDATED';

export interface ParentChildSummary {
  id: string;
  studentCode: string;
  fullName: string;
  enrollmentStatus: EnrollmentStatus;
  relationship: string;
  branchId: string;
  branchName: string;
  classBatchId: string | null;
  classBatchName: string | null;
}

export interface ParentChildrenResponse {
  unreadNotificationsCount: number;
  children: ParentChildSummary[];
}

export interface ParentProfileData {
  parent: {
    id: string;
    name: string;
    loginId?: string;
    email?: string;
    phone?: string;
    lastLoginAt: string | null;
  };
  institute: {
    id: string;
    name: string;
    currency: string;
    contactPhone?: string;
    address?: string;
  };
  children: ParentChildSummary[];
}

export interface ParentAttendanceSummary {
  present: number;
  absent: number;
  late: number;
  excused: number;
  totalMarked: number;
  attendancePct: number;
}

export interface ParentAttendanceRecordItem {
  id: string;
  dateKey: string;
  sessionDate: string;
  status: AttendanceStatus;
  remarks?: string;
}

export interface ParentReviewItem {
  id: string;
  category: FeedbackCategory;
  sentiment: FeedbackSentiment;
  title: string;
  comment: string;
  periodLabel?: string;
  ratings?: {
    discipline?: number;
    participation?: number;
    homework?: number;
  };
  visibility: FeedbackVisibility;
  subjectId: string | null;
  subjectName: string | null;
  subjectCode: string | null;
  authorName: string;
  authorRole: 'OWNER' | 'TEACHER';
  publishedAt: string;
}

export interface ParentReviewsResponse extends PaginatedResponse<ParentReviewItem> {
  summary: {
    totalReviews: number;
    positiveCount: number;
    needsAttentionCount: number;
  };
  subjects: StudentSubjectOption[];
}

export interface ParentChildHomeData {
  student: StudentProfileData['student'];
  relationship: string;
  institute: StudentProfileData['institute'];
  branch: StudentProfileData['branch'];
  classBatch: StudentProfileData['classBatch'];
  todayDateKey: string;
  todayDayOfWeek: DayOfWeek;
  todayAttendance: {
    dateKey: string;
    status: AttendanceStatus;
    remarks?: string;
  } | null;
  attendanceSummary: ParentAttendanceSummary & { month: string };
  todayTimetable: StudentTimetableItem[];
  upcomingExam: {
    id: string;
    title: string;
    examType: ExamType;
    examDate: string;
    dateKey: string;
    maxMarks: number;
    subjectName: string;
  } | null;
  feeSummary: StudentFeeSummary;
  marksSummary: {
    averagePercent: number;
    totalTests: number;
  };
  recentMarks: StudentMarkItem[];
  recentReviews: ParentReviewItem[];
  unreadNotificationsCount: number;
}

export interface ParentCalendarResponse {
  month: string;
  summary: ParentAttendanceSummary & { examsCount: number };
  attendanceRecords: ParentAttendanceRecordItem[];
  exams: StudentCalendarExam[];
  selectedDateDetail?: {
    dateKey: string;
    attendance: ParentAttendanceRecordItem | null;
    exams: StudentCalendarExam[];
  };
}

export interface ParentPaymentReceiptData {
  id: string;
  receiptNumber: string;
  entryType: PaymentEntryType;
  isReversed: boolean;
  amountPaise: number;
  currency: string;
  method: PaymentMethod;
  referenceNumber?: string;
  paidAt: string;
  notes?: string;
  feeTitle: string;
  installmentLabel: string | null;
  institute: {
    name: string;
    address?: string;
    contactPhone?: string;
  };
  branch: {
    name: string;
    code: string;
    address: string;
    city?: string;
    phone?: string;
  };
  student: {
    id: string;
    studentCode: string;
    fullName: string;
    guardianName: string;
    guardianPhone: string;
  };
  issuedAt: string;
}

export interface ParentNotificationItem {
  id: string;
  studentId: string;
  studentName?: string;
  studentCode?: string;
  type: ParentNotificationType;
  title: string;
  body: string;
  referenceType?: 'STUDENT_FEE' | 'ATTENDANCE' | 'ASSESSMENT' | 'FEEDBACK' | 'TIMETABLE';
  referenceId?: string;
  upiLink?: string;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface ParentNotificationsResponse extends PaginatedResponse<ParentNotificationItem> {
  unreadCount: number;
}

// --- Unified Encapsulated Portal Types (Student + Parent) ---

export interface PortalCapabilities {
  canPayFees: boolean;
  hasChildSwitcher: boolean;
}

export interface PortalContextData {
  role: 'STUDENT' | 'PARENT';
  capabilities: PortalCapabilities;
  unreadNotificationsCount: number;
  children: ParentChildSummary[];
}

export interface PortalProfileData {
  role: 'STUDENT' | 'PARENT';
  capabilities: PortalCapabilities;
  parent: ParentProfileData['parent'] | null;
  institute: StudentProfileData['institute'];
  student: StudentProfileData['student'] | null;
  branch: StudentProfileData['branch'] | null;
  classBatch: StudentProfileData['classBatch'];
  children: ParentChildSummary[];
}

export interface PortalHomeData {
  student: StudentProfileData['student'];
  relationship?: string;
  institute: StudentProfileData['institute'];
  branch: StudentProfileData['branch'];
  classBatch: StudentProfileData['classBatch'];
  todayDateKey: string;
  todayDayOfWeek: DayOfWeek;
  todayAttendance: ParentChildHomeData['todayAttendance'];
  attendanceSummary: ParentAttendanceSummary & { month: string };
  todayTimetable: StudentTimetableItem[];
  upcomingExam: ParentChildHomeData['upcomingExam'];
  feeSummary: StudentFeeSummary | null;
  marksSummary: {
    averagePercent: number;
    totalTests: number;
  };
  recentMarks: StudentMarkItem[];
  recentReviews: ParentReviewItem[];
  recentMaterials: StudentMaterialItem[];
  totalMaterialsCount: number;
  unreadNotificationsCount: number;
}

export interface PortalCalendarResponse {
  month: string;
  summary: ParentAttendanceSummary & {
    examsCount: number;
    classworkCount: number;
    homeworkCount: number;
    scheduledDaysCount: number;
  };
  attendanceRecords: ParentAttendanceRecordItem[];
  exams: StudentCalendarExam[];
  tasks: StudentCalendarTask[];
  timetableByDay: Record<DayOfWeek, StudentTimetableItem[]>;
  selectedDateDetail?: {
    dateKey: string;
    attendance: ParentAttendanceRecordItem | null;
    exams: StudentCalendarExam[];
    tasks: StudentCalendarTask[];
  };
}

export type PortalNotificationType =
  | 'FEE_DUE'
  | 'FEE_OVERDUE'
  | 'ATTENDANCE_ABSENT'
  | 'MARKS_PUBLISHED'
  | 'FEEDBACK_ADDED'
  | 'NOTE_ADDED'
  | 'TIMETABLE_UPDATED';

export interface PortalNotificationItem {
  id: string;
  studentId?: string;
  studentName?: string;
  studentCode?: string;
  type: PortalNotificationType;
  title: string;
  body: string;
  referenceType?:
    | 'STUDENT_FEE'
    | 'ATTENDANCE'
    | 'ASSESSMENT'
    | 'FEEDBACK'
    | 'STUDY_MATERIAL'
    | 'TIMETABLE';
  referenceId?: string;
  upiLink?: string;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface PortalNotificationsResponse extends PaginatedResponse<PortalNotificationItem> {
  unreadCount: number;
}

// --- Owner User Management & Credential Vault Types ---

export type ManagedUserRole = 'STUDENT' | 'TEACHER' | 'PARENT';
export type ManagedCredentialStatus = 'ACTIVE' | 'TEMP_PASSWORD' | 'NOT_SET' | 'INACTIVE';

export interface ManagedUserItem {
  id: string;
  role: ManagedUserRole;
  userId: string | null;
  studentId?: string;
  teacherId?: string;
  name: string;
  loginId: string | null;
  email?: string;
  phone?: string;
  password: string | null;
  hasStoredPassword: boolean;
  passwordResetRequired: boolean;
  accountStatus: AccountStatus | null;
  enrollmentStatus?: EnrollmentStatus;
  credentialStatus: ManagedCredentialStatus;
  mustChangePassword: boolean;
  canProvision: boolean;
  lastLoginAt: string | null;
  branches: { id: string; name: string; code: string }[];
  classBatches: { id: string; name: string }[];
  linkedStudents?: {
    id: string;
    fullName: string;
    studentCode: string;
    branchName?: string;
    classBatchName?: string | null;
  }[];
  metaText: string;
}

export interface ManagedUsersResponse extends PaginatedResponse<ManagedUserItem> {
  summary: {
    total: number;
    byRole: {
      ALL: number;
      STUDENT: number;
      TEACHER: number;
      PARENT: number;
    };
    byStatus: {
      ALL: number;
      ACTIVE: number;
      TEMP_PASSWORD: number;
      NOT_SET: number;
      INACTIVE: number;
    };
  };
}

export interface ManagedUserResetResult {
  userId: string;
  studentId?: string;
  parentUserId?: string;
  teacherId?: string;
  isReset: boolean;
  temporaryCredentialNotice: {
    loginId: string;
    email?: string;
    temporaryPassword: string;
    mustChangePassword: boolean;
    deliveryChannel?: 'NONE' | 'SMS' | 'WHATSAPP';
    deliveryStatus?: string;
  };
}

// --- Teacher Portal Types ---

export type LectureStatus = 'CONDUCTED' | 'CANCELLED';
export type AssessmentStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';

export interface TeacherPortalAssignment {
  id: string;
  branchId: string;
  branchName: string;
  branchCode: string;
  classBatchId: string;
  classBatchName: string;
  classBatchCode: string;
  subjectId: string;
  subjectName: string;
  subjectCode: string;
}

export interface TeacherPortalProfileData {
  teacher: {
    id: string;
    userId: string;
    name: string;
    loginId?: string;
    email?: string;
    phone?: string;
    qualification?: string;
    status: AccountStatus;
    lastLoginAt: string | null;
  };
  institute: {
    id: string;
    name: string;
    contactEmail?: string;
    contactPhone?: string;
    address?: string;
    currency: string;
  };
  branches: {
    id: string;
    name: string;
    code: string;
    address: string;
    city?: string;
  }[];
  assignments: TeacherPortalAssignment[];
}

export interface TeacherTimetableSlot {
  id: string;
  branchId: string;
  branchName: string;
  classBatchId: string;
  classBatchName: string;
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  dayOfWeek: DayOfWeek;
  startTime: string;
  endTime: string;
  startMinute: number;
  endMinute: number;
  durationMinutes: number;
  room?: string;
  periodLabel: string;
  isLoggedToday?: boolean;
  isLoggedForDate?: boolean;
  lectureLogId: string | null;
}

export interface TeacherPortalHomeData {
  teacher: TeacherPortalProfileData['teacher'];
  institute: TeacherPortalProfileData['institute'];
  assignments: TeacherPortalAssignment[];
  todayDateKey: string;
  todayDayOfWeek: DayOfWeek;
  lectureStats: {
    totalConducted: number;
    thisMonthConducted: number;
    thisWeekConducted: number;
  };
  metrics: {
    assignedClassesCount: number;
    assignedSubjectsCount: number;
    totalStudentsCount: number;
  };
  todaySchedule: TeacherTimetableSlot[];
  recentAssessments: {
    id: string;
    title: string;
    examType: ExamType;
    examDate: string;
    maxMarks: number;
    status: AssessmentStatus;
    classBatchId: string;
    classBatchName: string;
    subjectId: string;
    subjectName: string;
    subjectCode: string;
  }[];
  recentMaterials: {
    id: string;
    title: string;
    materialType: MaterialType;
    fileName?: string;
    fileSizeBytes?: number;
    classBatchId: string;
    classBatchName: string;
    subjectId: string;
    subjectName: string;
    subjectCode: string;
    createdAt: string;
  }[];
}

export interface LectureLogItem {
  id: string;
  branchId: string;
  branchName: string;
  classBatchId: string;
  classBatchName: string;
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  timetableEntryId: string | null;
  dateKey: string;
  conductedAt: string;
  startTime?: string;
  endTime?: string;
  durationMinutes: number;
  topicCovered: string;
  notes?: string;
  status: LectureStatus;
}

export interface TeacherLecturesResponse extends PaginatedResponse<LectureLogItem> {
  summary: {
    totalConducted: number;
    thisMonthConducted: number;
    thisWeekConducted: number;
    totalMinutes: number;
    byBatchSubject: {
      classBatchId: string;
      classBatchName: string;
      subjectId: string;
      subjectName: string;
      subjectCode: string;
      count: number;
      totalMinutes: number;
    }[];
  };
}

export interface TeacherBatchSubjectProgress {
  classBatch: { id: string; name: string; code: string };
  subject: { id: string; name: string; code: string };
  summary: {
    studentsCount: number;
    assessmentsCount: number;
    publishedAssessmentsCount: number;
    classAveragePercent: number;
    lecturesConducted: number;
  };
  students: {
    studentId: string;
    studentCode: string;
    fullName: string;
    testsAttempted: number;
    averagePercent: number | null;
    latestScore: string | null;
    latestPercent: number | null;
    attendancePct: number | null;
    trendDirection: 'UP' | 'DOWN' | 'FLAT' | 'NONE';
  }[];
}

export interface TeacherStudentProgressDetail {
  student: {
    id: string;
    studentCode: string;
    fullName: string;
    enrollmentStatus: EnrollmentStatus;
    branchName: string;
    classBatchId: string;
    classBatchName: string;
  };
  subjects: StudentSubjectOption[];
  summary: {
    totalTests: number;
    attendedTests: number;
    averagePercent: number;
    highestPercent: number;
    attendance: ParentAttendanceSummary;
  };
  exams: {
    assessmentId: string;
    title: string;
    examType: ExamType;
    examDate: string;
    subjectId: string;
    subjectName: string;
    subjectCode: string;
    maxMarks: number;
    passingMarks: number | null;
    obtainedMarks: number | null;
    isAbsent: boolean;
    percent: number | null;
    remarks?: string;
  }[];
  trend: StudentMarkTrendPoint[];
  feedback: {
    id: string;
    category: FeedbackCategory;
    sentiment: FeedbackSentiment;
    title: string;
    comment: string;
    visibility: FeedbackVisibility;
    subjectName: string | null;
    publishedAt: string;
  }[];
}

export interface TeacherAssessmentItem {
  id: string;
  title: string;
  examType: ExamType;
  examDate: string;
  maxMarks: number;
  passingMarks: number | null;
  remarks?: string;
  status: AssessmentStatus;
  classBatchId: string;
  classBatchName: string;
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  gradedCount: number;
  totalStudentsCount: number;
  averagePercent: number | null;
}

export interface TeacherAssessmentDetail {
  assessment: {
    id: string;
    branchId: string;
    classBatchId: string;
    classBatchName: string;
    subjectId: string;
    subjectName: string;
    subjectCode: string;
    title: string;
    examType: ExamType;
    examDate: string;
    maxMarks: number;
    passingMarks: number | null;
    remarks?: string;
    status: AssessmentStatus;
  };
  roster: {
    studentId: string;
    studentCode: string;
    fullName: string;
    obtainedMarks: number | null;
    isAbsent: boolean;
    remarks: string;
  }[];
}

export interface TeacherMaterialItem {
  id: string;
  title: string;
  description?: string;
  materialType: MaterialType;
  classBatchId: string;
  classBatchName: string;
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  teacherName: string;
  externalUrl?: string;
  fileName?: string;
  mimeType?: string;
  fileSizeBytes?: number;
  contentText?: string;
  downloadable: boolean;
  createdAt: string;
}
