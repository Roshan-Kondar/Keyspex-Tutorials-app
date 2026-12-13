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
  email: string;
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
  phone?: string;
  qualification?: string;
  status: AccountStatus;
  branchIds: string[];
  branches?: { id: string; name: string; code: string }[];
  assignments: TeacherAssignmentItem[];
  createdAt: string;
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
