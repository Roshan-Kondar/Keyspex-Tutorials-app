import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ownerApi } from '@/services/ownerApi';
import { useAuthStore } from '@/store/authStore';
import type {
  BranchStatus,
  DayOfWeek,
  EnrollmentStatus,
  FeeMode,
  FeeSourceType,
  ManagedCredentialStatus,
  ManagedUserRole,
  PaymentMethod
} from '@/types/api';
import { createIdempotencyKey, getDateRangeFromPreset } from '@/utils/format';

export const queryKeys = {
  profile: ['owner', 'profile'] as const,
  branches: (status: BranchStatus | 'ALL' = 'ALL') => ['branches', status] as const,
  branch: (id: string) => ['branches', 'detail', id] as const,
  dashboard: (branchId: string, preset: string) => ['dashboard', branchId, preset] as const,
  students: (params: Record<string, unknown>) => ['students', params] as const,
  student: (id: string) => ['students', 'detail', id] as const,
  subjects: ['subjects'] as const,
  classes: (branchId: string) => ['classes', branchId] as const,
  teachers: (branchId: string) => ['teachers', branchId] as const,
  teacher: (id: string) => ['teachers', 'detail', id] as const,
  timetable: (branchId: string, dayOfWeek?: DayOfWeek) => ['timetable', branchId, dayOfWeek ?? 'ALL'] as const,
  feePlans: (branchId: string) => ['feePlans', branchId] as const,
  fees: (params: Record<string, unknown>) => ['fees', params] as const,
  analytics: (branchId: string, preset: string) => ['analytics', branchId, preset] as const,
  managedUsers: (params: Record<string, unknown>) => ['owner', 'users', params] as const
};

export function useOwnerProfile() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return useQuery({
    queryKey: queryKeys.profile,
    queryFn: () => ownerApi.getOwnerProfile(),
    enabled: isAuthenticated
  });
}

export function useBranches(status: BranchStatus | 'ALL' = 'ALL') {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return useQuery({
    queryKey: queryKeys.branches(status),
    queryFn: () => ownerApi.listBranches(status),
    enabled: isAuthenticated
  });
}

export function useBranchDetail(branchId: string) {
  return useQuery({
    queryKey: queryKeys.branch(branchId),
    queryFn: () => ownerApi.getBranch(branchId),
    enabled: Boolean(branchId)
  });
}

export function useDashboardOverview() {
  const branchId = useAuthStore((s) => s.selectedBranchId);
  const datePreset = useAuthStore((s) => s.datePreset);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const { fromDate, toDate } = getDateRangeFromPreset(datePreset);

  return useQuery({
    queryKey: queryKeys.dashboard(branchId, datePreset),
    queryFn: () => ownerApi.getDashboardOverview({ branchId, fromDate, toDate }),
    enabled: isAuthenticated
  });
}

export function useStudents(params: {
  search?: string;
  enrollmentStatus?: EnrollmentStatus | 'ALL';
  page?: number;
}) {
  const branchId = useAuthStore((s) => s.selectedBranchId);
  const queryParams = { branchId, ...params, limit: 30 };
  return useQuery({
    queryKey: queryKeys.students(queryParams),
    queryFn: () => ownerApi.listStudents(queryParams)
  });
}

export function useStudentDetail(studentId: string) {
  return useQuery({
    queryKey: queryKeys.student(studentId),
    queryFn: () => ownerApi.getStudentDetail(studentId),
    enabled: Boolean(studentId)
  });
}

export function useSubjects() {
  return useQuery({
    queryKey: queryKeys.subjects,
    queryFn: () => ownerApi.listSubjects()
  });
}

export function useClasses(branchIdOverride?: string) {
  const selectedBranchId = useAuthStore((s) => s.selectedBranchId);
  const branchId = branchIdOverride ?? selectedBranchId;
  return useQuery({
    queryKey: queryKeys.classes(branchId),
    queryFn: () => ownerApi.listClasses(branchId)
  });
}

export function useTeachers(branchIdOverride?: string) {
  const selectedBranchId = useAuthStore((s) => s.selectedBranchId);
  const branchId = branchIdOverride ?? selectedBranchId;
  return useQuery({
    queryKey: queryKeys.teachers(branchId),
    queryFn: () => ownerApi.listTeachers(branchId)
  });
}

export function useTeacherDetail(teacherId: string) {
  return useQuery({
    queryKey: queryKeys.teacher(teacherId),
    queryFn: () => ownerApi.getTeacher(teacherId),
    enabled: Boolean(teacherId)
  });
}

export function useTimetable(dayOfWeek?: DayOfWeek) {
  const branchId = useAuthStore((s) => s.selectedBranchId);
  return useQuery({
    queryKey: queryKeys.timetable(branchId, dayOfWeek),
    queryFn: () => ownerApi.listTimetable({ branchId, dayOfWeek })
  });
}

export function useFeePlans(branchIdOverride?: string) {
  const selectedBranchId = useAuthStore((s) => s.selectedBranchId);
  const branchId = branchIdOverride ?? selectedBranchId;
  return useQuery({
    queryKey: queryKeys.feePlans(branchId),
    queryFn: () => ownerApi.listFeePlans(branchId)
  });
}

export function useFeesList(status: 'PENDING' | 'PARTIAL' | 'PAID' | 'OVERDUE' | 'ALL' = 'ALL') {
  const branchId = useAuthStore((s) => s.selectedBranchId);
  const params = { branchId, status, limit: 40 };
  return useQuery({
    queryKey: queryKeys.fees(params),
    queryFn: () => ownerApi.listFees(params)
  });
}

export function useAnalyticsOverview() {
  const branchId = useAuthStore((s) => s.selectedBranchId);
  const datePreset = useAuthStore((s) => s.datePreset);
  const { fromDate, toDate } = getDateRangeFromPreset(datePreset);
  return useQuery({
    queryKey: queryKeys.analytics(branchId, datePreset),
    queryFn: () => ownerApi.getAnalyticsOverview({ branchId, fromDate, toDate })
  });
}

export function useManagedUsers(params: {
  role?: ManagedUserRole | 'ALL';
  classBatchId?: string;
  status?: ManagedCredentialStatus | 'ALL';
  search?: string;
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}) {
  const branchId = useAuthStore((s) => s.selectedBranchId);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const queryParams = {
    branchId,
    role: params.role ?? 'ALL',
    classBatchId: params.classBatchId ?? 'ALL',
    status: params.status ?? 'ALL',
    search: params.search?.trim() || undefined,
    sortOrder: params.sortOrder ?? 'asc',
    page: params.page ?? 1,
    limit: params.limit ?? 200
  };
  return useQuery({
    queryKey: queryKeys.managedUsers(queryParams),
    queryFn: () => ownerApi.listManagedUsers(queryParams),
    enabled: isAuthenticated
  });
}

export function useOwnerMutations() {
  const qc = useQueryClient();

  const invalidateAllOperational = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['dashboard'] }),
      qc.invalidateQueries({ queryKey: ['analytics'] }),
      qc.invalidateQueries({ queryKey: ['branches'] }),
      qc.invalidateQueries({ queryKey: ['students'] }),
      qc.invalidateQueries({ queryKey: ['fees'] })
    ]);
  };

  const createBranch = useMutation({
    mutationFn: ownerApi.createBranch,
    onSuccess: invalidateAllOperational
  });

  const updateBranch = useMutation({
    mutationFn: ({ branchId, body }: { branchId: string; body: Parameters<typeof ownerApi.updateBranch>[1] }) =>
      ownerApi.updateBranch(branchId, body),
    onSuccess: invalidateAllOperational
  });

  const createStudent = useMutation({
    mutationFn: ownerApi.createStudent,
    onSuccess: invalidateAllOperational
  });

  const createSubject = useMutation({
    mutationFn: ownerApi.createSubject,
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.subjects })
  });

  const createClassBatch = useMutation({
    mutationFn: ownerApi.createClassBatch,
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['classes'] });
      await qc.invalidateQueries({ queryKey: ['branches'] });
    }
  });

  const createTeacher = useMutation({
    mutationFn: ownerApi.createTeacher,
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['teachers'] });
      await qc.invalidateQueries({ queryKey: ['dashboard'] });
    }
  });

  const assignTeacher = useMutation({
    mutationFn: ({
      teacherId,
      assignments
    }: {
      teacherId: string;
      assignments: { branchId: string; classBatchId: string; subjectId: string }[];
    }) => ownerApi.assignTeacher(teacherId, assignments),
    onSuccess: async (_, vars) => {
      await qc.invalidateQueries({ queryKey: ['teachers'] });
      await qc.invalidateQueries({ queryKey: queryKeys.teacher(vars.teacherId) });
    }
  });

  const createTimetableEntry = useMutation({
    mutationFn: ownerApi.createTimetableEntry,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['timetable'] })
  });

  const createFeePlan = useMutation({
    mutationFn: ownerApi.createFeePlan,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['feePlans'] })
  });

  const assignStudentFee = useMutation({
    mutationFn: ({
      studentId,
      body
    }: {
      studentId: string;
      body: {
        sourceType: FeeSourceType;
        feePlanId?: string;
        title?: string;
        totalAmountPaise?: number;
        paymentMode: FeeMode;
        dueDate?: string;
        installments?: { label: string; dueDate: string; amountPaise: number }[];
        notes?: string;
      };
    }) => ownerApi.assignStudentFee(studentId, body),
    onSuccess: invalidateAllOperational
  });

  const recordPayment = useMutation({
    mutationFn: (body: {
      studentFeeId: string;
      installmentId?: string;
      amountPaise: number;
      method: PaymentMethod;
      referenceNumber?: string;
      notes?: string;
    }) => ownerApi.recordPayment(body, createIdempotencyKey('pay')),
    onSuccess: invalidateAllOperational
  });

  const reversePayment = useMutation({
    mutationFn: ({ paymentId, reason }: { paymentId: string; reason: string }) =>
      ownerApi.reversePayment(paymentId, reason),
    onSuccess: invalidateAllOperational
  });

  const issueStudentCredentials = useMutation({
    mutationFn: ({
      studentId,
      sendVia = 'NONE'
    }: {
      studentId: string;
      sendVia?: 'NONE' | 'SMS' | 'WHATSAPP';
    }) => ownerApi.issueStudentCredentials(studentId, sendVia),
    onSuccess: (_data, vars) =>
      Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.student(vars.studentId) }),
        qc.invalidateQueries({ queryKey: ['owner', 'users'] })
      ])
  });

  const issueParentCredentials = useMutation({
    mutationFn: ({
      studentId,
      sendVia = 'NONE'
    }: {
      studentId: string;
      sendVia?: 'NONE' | 'SMS' | 'WHATSAPP';
    }) => ownerApi.issueParentCredentials(studentId, sendVia),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['students'] }),
        qc.invalidateQueries({ queryKey: ['owner', 'users'] })
      ])
  });

  const issueOrResetUserCredentials = useMutation({
    mutationFn: (body: {
      role: ManagedUserRole;
      userId?: string;
      studentId?: string;
      teacherId?: string;
      sendVia?: 'NONE' | 'SMS' | 'WHATSAPP';
      customPassword?: string;
    }) => ownerApi.issueOrResetManagedUserCredentials(body),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['owner', 'users'] }),
        qc.invalidateQueries({ queryKey: ['students'] }),
        qc.invalidateQueries({ queryKey: ['teachers'] })
      ])
  });

  const updateUserStatus = useMutation({
    mutationFn: ({ userId, status }: { userId: string; status: 'ACTIVE' | 'INACTIVE' }) =>
      ownerApi.updateManagedUserStatus(userId, status),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['owner', 'users'] }),
        qc.invalidateQueries({ queryKey: ['teachers'] }),
        qc.invalidateQueries({ queryKey: ['students'] }),
        qc.invalidateQueries({ queryKey: ['dashboard'] })
      ])
  });

  return {
    createBranch,
    updateBranch,
    createStudent,
    createSubject,
    createClassBatch,
    createTeacher,
    assignTeacher,
    createTimetableEntry,
    createFeePlan,
    assignStudentFee,
    recordPayment,
    reversePayment,
    issueStudentCredentials,
    issueParentCredentials,
    issueOrResetUserCredentials,
    updateUserStatus
  };
}
