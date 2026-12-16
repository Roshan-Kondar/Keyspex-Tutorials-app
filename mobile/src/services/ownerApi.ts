import { Platform } from 'react-native';
import { apiClient, getApiBaseUrl } from '@/lib/apiClient';
import { credentialStorage } from '@/lib/storage';
import type {
  AccountStatus,
  AnalyticsOverview,
  ApiSuccessResponse,
  BranchItem,
  BranchStatus,
  ClassBatchItem,
  DashboardOverview,
  DayOfWeek,
  EnrollmentStatus,
  FeeMode,
  FeePlanItem,
  FeeSourceType,
  LoginResult,
  ManagedCredentialStatus,
  ManagedUserResetResult,
  ManagedUserRole,
  ManagedUsersResponse,
  OwnerProfile,
  PaginatedResponse,
  ParentCredentialsResult,
  PaymentItem,
  PaymentMethod,
  StudentFeeItem,
  StudentItem,
  SubjectItem,
  TeacherItem,
  StudentCredentialsResult,
  TimetableEntryItem
} from '@/types/api';

export interface ImportRowPreviewItem {
  rowNumber: number;
  raw: Record<string, string>;
  normalized: {
    studentCode?: string;
    fullName?: string;
    phone?: string;
    email?: string;
    guardianName?: string;
    guardianPhone?: string;
    guardianRelation?: string;
    classBatchCode?: string;
    admissionDate?: string;
    notes?: string;
    qualification?: string;
    branchCodes?: string;
  };
  status: 'VALID' | 'INVALID' | 'DUPLICATE';
  rowErrors: string[];
  duplicateReason?: string;
}

export interface ImportJobResult {
  jobId: string;
  importType?: 'STUDENT' | 'TEACHER';
  status: 'PREVIEW' | 'CONFIRMED' | 'FAILED';
  mode: 'TEMPLATE' | 'FLEXIBLE_MAPPING';
  importBehavior: 'CREATE_ONLY' | 'UPDATE_EXISTING';
  detectedHeaders: string[];
  suggestedMapping?: Record<string, string>;
  columnMapping: Record<string, string>;
  classesToCreate?: { code: string; name: string }[];
  summary: {
    total: number;
    valid: number;
    invalid: number;
    duplicate: number;
    created: number;
    updated: number;
    skipped: number;
    failed: number;
    classesCreated?: number;
    studentCredentialsCreated?: number;
    parentCredentialsCreated?: number;
    teacherCredentialsCreated?: number;
  };
  rows: ImportRowPreviewItem[];
}

export const ownerApi = {
  // Auth & Profile
    async login(identifier: string, password: string): Promise<LoginResult> {
    const res = await apiClient.post<ApiSuccessResponse<LoginResult>>('/auth/login', {
      identifier,
      password
    });
    return res.data.data;
  },

  async refresh(refreshToken: string): Promise<LoginResult> {
    const res = await apiClient.post<ApiSuccessResponse<LoginResult>>('/auth/refresh', {
      refreshToken
    });
    return res.data.data;
  },

  async logout(refreshToken?: string): Promise<void> {
    await apiClient.post('/auth/logout', { refreshToken });
  },

  async changePassword(currentPassword: string, newPassword: string): Promise<LoginResult> {
    const res = await apiClient.post<ApiSuccessResponse<LoginResult>>('/auth/change-password', {
      currentPassword,
      newPassword
    });
    return res.data.data;
  },

  async getOwnerProfile(): Promise<OwnerProfile> {
    const res = await apiClient.get<ApiSuccessResponse<OwnerProfile>>('/owner/profile');
    return res.data.data;
  },

  // Dashboard
  async getDashboardOverview(params: {
    branchId: string | 'ALL';
    fromDate: string;
    toDate: string;
  }): Promise<DashboardOverview> {
    const res = await apiClient.get<ApiSuccessResponse<DashboardOverview>>('/dashboard/overview', {
      params
    });
    return res.data.data;
  },

  // Branches
  async listBranches(status: BranchStatus | 'ALL' = 'ALL'): Promise<BranchItem[]> {
    const res = await apiClient.get<ApiSuccessResponse<BranchItem[]>>('/branches', {
      params: { status }
    });
    return res.data.data;
  },

  async getBranch(branchId: string): Promise<BranchItem> {
    const res = await apiClient.get<ApiSuccessResponse<BranchItem>>(`/branches/${branchId}`);
    return res.data.data;
  },

  async createBranch(body: {
    name: string;
    code: string;
    address: string;
    city?: string;
    phone?: string;
    email?: string;
  }): Promise<BranchItem> {
    const res = await apiClient.post<ApiSuccessResponse<BranchItem>>('/branches', body);
    return res.data.data;
  },

  async updateBranch(
    branchId: string,
    body: {
      name?: string;
      code?: string;
      address?: string;
      city?: string;
      phone?: string;
      email?: string;
      status?: BranchStatus;
    }
  ): Promise<BranchItem> {
    const res = await apiClient.patch<ApiSuccessResponse<BranchItem>>(
      `/branches/${branchId}`,
      body
    );
    return res.data.data;
  },

  // Students & Bulk Import
  async listStudents(params: {
    branchId?: string;
    classBatchId?: string;
    enrollmentStatus?: EnrollmentStatus | 'ALL';
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<PaginatedResponse<StudentItem>> {
    const res = await apiClient.get<ApiSuccessResponse<PaginatedResponse<StudentItem>>>(
      '/students',
      { params }
    );
    return res.data.data;
  },

  async createStudent(body: {
    branchId: string;
    classBatchId?: string | null;
    studentCode?: string;
    fullName: string;
    phone: string;
    email?: string;
    guardianName: string;
    guardianPhone: string;
    guardianRelation?: string;
    notes?: string;
  }): Promise<StudentItem> {
    const res = await apiClient.post<ApiSuccessResponse<StudentItem>>('/students', body);
    return res.data.data;
  },

  async getStudentDetail(studentId: string): Promise<{
    student: StudentItem;
    fees: StudentFeeItem[];
    payments: PaymentItem[];
  }> {
    const res = await apiClient.get<
      ApiSuccessResponse<{
        student: StudentItem;
        fees: StudentFeeItem[];
        payments: PaymentItem[];
      }>
    >(`/students/${studentId}`);
    return res.data.data;
  },

  async updateStudent(
    studentId: string,
    body: Partial<{
      fullName: string;
      phone: string;
      email: string;
      guardianName: string;
      guardianPhone: string;
      enrollmentStatus: EnrollmentStatus;
      classBatchId: string | null;
      notes: string;
    }>
  ): Promise<{ student: StudentItem }> {
    const res = await apiClient.patch<ApiSuccessResponse<{ student: StudentItem }>>(
      `/students/${studentId}`,
      body
    );
    return res.data.data;
  },

  async issueStudentCredentials(
    studentId: string,
    sendVia: 'NONE' | 'SMS' | 'WHATSAPP' = 'NONE'
  ): Promise<StudentCredentialsResult> {
    const res = await apiClient.post<ApiSuccessResponse<StudentCredentialsResult>>(
      `/students/${studentId}/credentials`,
      { sendVia }
    );
    return res.data.data;
  },

  async issueParentCredentials(
    studentId: string,
    sendVia: 'NONE' | 'SMS' | 'WHATSAPP' = 'NONE'
  ): Promise<ParentCredentialsResult> {
    const res = await apiClient.post<ApiSuccessResponse<ParentCredentialsResult>>(
      `/students/${studentId}/parent-credentials`,
      { sendVia }
    );
    return res.data.data;
  },

  async getTemplateDownloadInfo(
    format: 'csv' | 'xlsx',
    importType: 'STUDENT' | 'TEACHER' = 'STUDENT'
  ): Promise<{
    url: string;
    headers: Record<string, string>;
  }> {
    const { accessToken } = await credentialStorage.getTokens();
    const headers: Record<string, string> = {};
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
    return {
      url: `${getApiBaseUrl()}/students/import/template?format=${format}&importType=${importType}`,
      headers
    };
  },

  async getImportTemplateBuffer(
    format: 'csv' | 'xlsx',
    importType: 'STUDENT' | 'TEACHER' = 'STUDENT'
  ): Promise<Blob> {
    const res = await apiClient.get<Blob>('/students/import/template', {
      params: { format, importType },
      responseType: 'blob'
    });
    return res.data;
  },

  async getImportCredentialsCsvText(jobId: string): Promise<string> {
    const res = await apiClient.get<string>(`/students/import/${jobId}/credentials.csv`, {
      responseType: 'text'
    });
    return res.data;
  },

  async getImportCredentialsDownloadInfo(jobId: string): Promise<{
    url: string;
    headers: Record<string, string>;
  }> {
    const { accessToken } = await credentialStorage.getTokens();
    const headers: Record<string, string> = {};
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
    return {
      url: `${getApiBaseUrl()}/students/import/${jobId}/credentials.csv`,
      headers
    };
  },

  async previewStudentImport(params: {
    branchId: string;
    defaultClassBatchId?: string;
    importType?: 'STUDENT' | 'TEACHER';
    mode: 'TEMPLATE' | 'FLEXIBLE_MAPPING';
    importBehavior: 'CREATE_ONLY' | 'UPDATE_EXISTING';
    file: { uri: string; name: string; type: string };
  }): Promise<ImportJobResult> {
    const formData = new FormData();
    formData.append('branchId', params.branchId);
    if (params.importType) {
      formData.append('importType', params.importType);
    }
    if (params.defaultClassBatchId) {
      formData.append('defaultClassBatchId', params.defaultClassBatchId);
    }
    formData.append('mode', params.mode);
    formData.append('importBehavior', params.importBehavior);

    if (Platform.OS === 'web') {
      const resp = await fetch(params.file.uri);
      const blob = await resp.blob();
      formData.append('file', blob, params.file.name);
    } else {
      formData.append('file', {
        uri: params.file.uri,
        name: params.file.name,
        type: params.file.type
      } as unknown as Blob);
    }

    const res = await apiClient.post<ApiSuccessResponse<ImportJobResult>>(
      '/students/import/preview',
      formData,
      {
        headers: { 'Content-Type': 'multipart/form-data' }
      }
    );
    return res.data.data;
  },

  async updateImportMapping(
    jobId: string,
    body: {
      columnMapping: Record<string, string>;
      importBehavior?: 'CREATE_ONLY' | 'UPDATE_EXISTING';
    }
  ): Promise<ImportJobResult> {
    const res = await apiClient.patch<ApiSuccessResponse<ImportJobResult>>(
      `/students/import/${jobId}/mapping`,
      body
    );
    return res.data.data;
  },

  async confirmStudentImport(jobId: string, idempotencyKey: string): Promise<ImportJobResult> {
    const res = await apiClient.post<ApiSuccessResponse<ImportJobResult>>(
      '/students/import/confirm',
      { jobId },
      { headers: { 'Idempotency-Key': idempotencyKey } }
    );
    return res.data.data;
  },

  // Subjects & Classes
  async listSubjects(): Promise<SubjectItem[]> {
    const res = await apiClient.get<ApiSuccessResponse<SubjectItem[]>>('/subjects');
    return res.data.data;
  },

  async createSubject(body: {
    name: string;
    code: string;
    description?: string;
  }): Promise<SubjectItem> {
    const res = await apiClient.post<ApiSuccessResponse<SubjectItem>>('/subjects', body);
    return res.data.data;
  },

  async listClasses(branchId?: string): Promise<ClassBatchItem[]> {
    const res = await apiClient.get<ApiSuccessResponse<ClassBatchItem[]>>('/classes', {
      params: { branchId: branchId ?? 'ALL' }
    });
    return res.data.data;
  },

  async createClassBatch(body: {
    branchId: string;
    name: string;
    code: string;
    academicYear?: string;
    capacity?: number;
  }): Promise<ClassBatchItem> {
    const res = await apiClient.post<ApiSuccessResponse<ClassBatchItem>>('/classes', body);
    return res.data.data;
  },

  // Teachers
  async listTeachers(branchId?: string): Promise<TeacherItem[]> {
    const res = await apiClient.get<ApiSuccessResponse<TeacherItem[]>>('/teachers', {
      params: { branchId: branchId ?? 'ALL' }
    });
    return res.data.data;
  },

  async getTeacher(teacherId: string): Promise<TeacherItem> {
    const res = await apiClient.get<ApiSuccessResponse<TeacherItem>>(`/teachers/${teacherId}`);
    return res.data.data;
  },

  async createTeacher(body: {
    name: string;
    email: string;
    phone?: string;
    qualification?: string;
    branchIds: string[];
  }): Promise<{
    teacher: TeacherItem;
    temporaryCredentialNotice: {
      loginId?: string;
      email: string;
      temporaryPassword: string;
      mustChangePassword: boolean;
      deliveryTodo: string;
    };
  }> {
    const res = await apiClient.post<
      ApiSuccessResponse<{
        teacher: TeacherItem;
        temporaryCredentialNotice: {
          loginId?: string;
          email: string;
          temporaryPassword: string;
          mustChangePassword: boolean;
          deliveryTodo: string;
        };
      }>
    >('/teachers', body);
    return res.data.data;
  },

  async assignTeacher(
    teacherId: string,
    assignments: { branchId: string; classBatchId: string; subjectId: string }[]
  ): Promise<TeacherItem> {
    const res = await apiClient.post<ApiSuccessResponse<TeacherItem>>(
      `/teachers/${teacherId}/assignments`,
      { assignments }
    );
    return res.data.data;
  },

  async updateTeacherStatus(
    teacherId: string,
    status: 'ACTIVE' | 'INACTIVE'
  ): Promise<TeacherItem> {
    const res = await apiClient.patch<ApiSuccessResponse<TeacherItem>>(
      `/teachers/${teacherId}`,
      { status }
    );
    return res.data.data;
  },

  // Timetable
  async listTimetable(params: {
    branchId?: string;
    dayOfWeek?: DayOfWeek;
    classBatchId?: string;
  }): Promise<TimetableEntryItem[]> {
    const res = await apiClient.get<ApiSuccessResponse<TimetableEntryItem[]>>('/timetable', {
      params
    });
    return res.data.data;
  },

  async createTimetableEntry(body: {
    branchId: string;
    classBatchId: string;
    subjectId: string;
    teacherId: string;
    dayOfWeek: DayOfWeek;
    startTime: string;
    endTime: string;
    room?: string;
    periodLabel?: string;
  }): Promise<TimetableEntryItem> {
    const res = await apiClient.post<ApiSuccessResponse<TimetableEntryItem>>('/timetable', body);
    return res.data.data;
  },

  // Fees & Payments
  async listFeePlans(branchId?: string): Promise<FeePlanItem[]> {
    const res = await apiClient.get<ApiSuccessResponse<FeePlanItem[]>>('/fees/plans', {
      params: { branchId: branchId ?? 'ALL' }
    });
    return res.data.data;
  },

  async createFeePlan(body: {
    branchId?: string | null;
    classBatchId?: string | null;
    name: string;
    description?: string;
    amountPaise: number;
    defaultMode: FeeMode;
  }): Promise<FeePlanItem> {
    const res = await apiClient.post<ApiSuccessResponse<FeePlanItem>>('/fees/plans', body);
    return res.data.data;
  },

  async listFees(params: {
    branchId?: string;
    status?: 'PENDING' | 'PARTIAL' | 'PAID' | 'OVERDUE' | 'ALL';
    page?: number;
    limit?: number;
  }): Promise<PaginatedResponse<StudentFeeItem & { studentName?: string; studentCode?: string; branchName?: string; status?: string }>> {
    const res = await apiClient.get<
      ApiSuccessResponse<
        PaginatedResponse<
          StudentFeeItem & {
            studentName?: string;
            studentCode?: string;
            branchName?: string;
            status?: string;
          }
        >
      >
    >('/fees', { params });
    return res.data.data;
  },

  async assignStudentFee(
    studentId: string,
    body: {
      sourceType: FeeSourceType;
      feePlanId?: string;
      title?: string;
      totalAmountPaise?: number;
      paymentMode: FeeMode;
      dueDate?: string;
      installments?: { label: string; dueDate: string; amountPaise: number }[];
      notes?: string;
    }
  ): Promise<StudentFeeItem> {
    const res = await apiClient.post<ApiSuccessResponse<StudentFeeItem>>(
      `/students/${studentId}/fees`,
      body
    );
    return res.data.data;
  },

  async recordPayment(
    body: {
      studentFeeId: string;
      installmentId?: string;
      amountPaise: number;
      method: PaymentMethod;
      referenceNumber?: string;
      notes?: string;
    },
    idempotencyKey: string
  ): Promise<PaymentItem> {
    const res = await apiClient.post<ApiSuccessResponse<PaymentItem>>('/payments', body, {
      headers: { 'Idempotency-Key': idempotencyKey }
    });
    return res.data.data;
  },

  async reversePayment(paymentId: string, reason: string) {
    const res = await apiClient.post<
      ApiSuccessResponse<{ reversalId: string; receiptNumber: string }>
    >(`/payments/${paymentId}/reverse`, { reason });
    return res.data.data;
  },

  async sendPaymentReminder(studentFeeId: string) {
    const res = await apiClient.post<
      ApiSuccessResponse<{
        studentFeeId: string;
        outstandingPaise: number;
        upiLink?: string;
        isPaymentConfirmed: boolean;
        note: string;
        deliveries: {
          id: string;
          recipientType: string;
          recipientName: string;
          channel: string;
          status: string;
          deduplicated: boolean;
        }[];
      }>
    >('/notifications/payment-reminders', {
      studentFeeId,
      channels: ['WHATSAPP'],
      recipientTargets: ['STUDENT', 'GUARDIAN']
    });
    return res.data.data;
  },

  // Analytics
  async getAnalyticsOverview(params: {
    branchId: string | 'ALL';
    fromDate: string;
    toDate: string;
  }): Promise<AnalyticsOverview> {
    const res = await apiClient.get<ApiSuccessResponse<AnalyticsOverview>>('/analytics/overview', {
      params
    });
    return res.data.data;
  },

  // Owner User Management & Credential Vault
  async listManagedUsers(params: {
    role?: ManagedUserRole | 'ALL';
    branchId?: string;
    classBatchId?: string;
    status?: ManagedCredentialStatus | 'ALL';
    search?: string;
    sortOrder?: 'asc' | 'desc';
    page?: number;
    limit?: number;
  }): Promise<ManagedUsersResponse> {
    const res = await apiClient.get<ApiSuccessResponse<ManagedUsersResponse>>('/owner/users', {
      params
    });
    return res.data.data;
  },

  async issueOrResetManagedUserCredentials(body: {
    role: ManagedUserRole;
    userId?: string;
    studentId?: string;
    teacherId?: string;
    sendVia?: 'NONE' | 'SMS' | 'WHATSAPP';
    customPassword?: string;
  }): Promise<ManagedUserResetResult> {
    const res = await apiClient.post<ApiSuccessResponse<ManagedUserResetResult>>(
      '/owner/users/credentials',
      body
    );
    return res.data.data;
  },

  async updateManagedUserStatus(
    userId: string,
    status: 'ACTIVE' | 'INACTIVE'
  ): Promise<{ userId: string; role: ManagedUserRole; status: AccountStatus }> {
    const res = await apiClient.patch<
      ApiSuccessResponse<{ userId: string; role: ManagedUserRole; status: AccountStatus }>
    >(`/owner/users/${userId}/status`, { status });
    return res.data.data;
  },

  async exportManagedUsersCsvText(params: {
    role?: ManagedUserRole | 'ALL';
    branchId?: string;
    classBatchId?: string;
    status?: ManagedCredentialStatus | 'ALL';
    search?: string;
    sortOrder?: 'asc' | 'desc';
  }): Promise<string> {
    const res = await apiClient.get<string>('/owner/users/export.csv', {
      params,
      responseType: 'text'
    });
    return res.data;
  },

  async getManagedUsersExportInfo(params: {
    role?: ManagedUserRole | 'ALL';
    branchId?: string;
    classBatchId?: string;
    status?: ManagedCredentialStatus | 'ALL';
    search?: string;
    sortOrder?: 'asc' | 'desc';
  }): Promise<{ url: string; headers: Record<string, string> }> {
    const { accessToken } = await credentialStorage.getTokens();
    const headers: Record<string, string> = {};
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
    const qs = new URLSearchParams();
    if (params.role) qs.set('role', params.role);
    if (params.branchId) qs.set('branchId', params.branchId);
    if (params.classBatchId) qs.set('classBatchId', params.classBatchId);
    if (params.status) qs.set('status', params.status);
    if (params.search?.trim()) qs.set('search', params.search.trim());
    if (params.sortOrder) qs.set('sortOrder', params.sortOrder);
    return {
      url: `${getApiBaseUrl()}/owner/users/export.csv?${qs.toString()}`,
      headers
    };
  }
};
