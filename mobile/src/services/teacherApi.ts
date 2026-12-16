import { Platform } from 'react-native';
import { apiClient, getApiBaseUrl } from '@/lib/apiClient';
import { credentialStorage } from '@/lib/storage';
import type { ImportJobResult } from '@/services/ownerApi';
import type {
  ApiSuccessResponse,
  AssessmentStatus,
  DayOfWeek,
  ExamType,
  FeedbackCategory,
  FeedbackSentiment,
  FeedbackVisibility,
  LectureLogItem,
  LectureStatus,
  MaterialType,
  PaginatedResponse,
  TeacherAssessmentDetail,
  TeacherAssessmentItem,
  TeacherBatchSubjectProgress,
  TeacherLecturesResponse,
  TeacherMaterialItem,
  TeacherPortalHomeData,
  TeacherPortalProfileData,
  TeacherStudentProgressDetail,
  TeacherTimetableSlot
} from '@/types/api';

export const teacherApi = {
  async getProfile(): Promise<TeacherPortalProfileData> {
    const res =
      await apiClient.get<ApiSuccessResponse<TeacherPortalProfileData>>('/teacher/profile');
    return res.data.data;
  },

  async getHome(): Promise<TeacherPortalHomeData> {
    const res = await apiClient.get<ApiSuccessResponse<TeacherPortalHomeData>>('/teacher/home');
    return res.data.data;
  },

  async getTimetable(params?: {
    dayOfWeek?: DayOfWeek;
    classBatchId?: string;
    dateKey?: string;
  }): Promise<{ dateKey: string; items: TeacherTimetableSlot[] }> {
    const res = await apiClient.get<
      ApiSuccessResponse<{ dateKey: string; items: TeacherTimetableSlot[] }>
    >('/teacher/timetable', { params });
    return res.data.data;
  },

  async listLectures(params?: {
    month?: string;
    classBatchId?: string;
    subjectId?: string;
    status?: LectureStatus | 'ALL';
    page?: number;
    limit?: number;
  }): Promise<TeacherLecturesResponse> {
    const res = await apiClient.get<ApiSuccessResponse<TeacherLecturesResponse>>(
      '/teacher/lectures',
      { params }
    );
    return res.data.data;
  },

  async createLecture(body: {
    classBatchId: string;
    subjectId: string;
    timetableEntryId?: string | null;
    dateKey: string;
    startTime?: string;
    endTime?: string;
    durationMinutes?: number;
    topicCovered: string;
    notes?: string;
  }): Promise<LectureLogItem> {
    const res = await apiClient.post<ApiSuccessResponse<LectureLogItem>>('/teacher/lectures', body);
    return res.data.data;
  },

  async updateLecture(
    lectureId: string,
    body: {
      topicCovered?: string;
      notes?: string;
      durationMinutes?: number;
      status?: LectureStatus;
    }
  ): Promise<{ id: string; topicCovered: string; notes?: string; durationMinutes: number; status: LectureStatus }> {
    const res = await apiClient.patch<
      ApiSuccessResponse<{
        id: string;
        topicCovered: string;
        notes?: string;
        durationMinutes: number;
        status: LectureStatus;
      }>
    >(`/teacher/lectures/${lectureId}`, body);
    return res.data.data;
  },

  async getProgress(params: {
    classBatchId: string;
    subjectId: string;
    search?: string;
  }): Promise<TeacherBatchSubjectProgress> {
    const res = await apiClient.get<ApiSuccessResponse<TeacherBatchSubjectProgress>>(
      '/teacher/progress',
      { params }
    );
    return res.data.data;
  },

  async getStudentProgress(
    studentId: string,
    subjectId?: string
  ): Promise<TeacherStudentProgressDetail> {
    const res = await apiClient.get<ApiSuccessResponse<TeacherStudentProgressDetail>>(
      `/teacher/students/${studentId}/progress`,
      { params: { subjectId: subjectId ?? 'ALL' } }
    );
    return res.data.data;
  },

  async createStudentFeedback(
    studentId: string,
    body: {
      subjectId?: string;
      category: FeedbackCategory;
      sentiment: FeedbackSentiment;
      title: string;
      comment: string;
      visibility: FeedbackVisibility;
      periodLabel?: string;
      ratings?: { discipline?: number; participation?: number; homework?: number };
    }
  ) {
    const res = await apiClient.post(`/teacher/students/${studentId}/feedback`, body);
    return res.data.data;
  },

  async listAssessments(params?: {
    classBatchId?: string;
    subjectId?: string;
    examType?: ExamType | 'ALL';
    status?: AssessmentStatus | 'ALL';
    page?: number;
    limit?: number;
  }): Promise<PaginatedResponse<TeacherAssessmentItem>> {
    const res = await apiClient.get<ApiSuccessResponse<PaginatedResponse<TeacherAssessmentItem>>>(
      '/teacher/assessments',
      { params }
    );
    return res.data.data;
  },

  async createAssessment(body: {
    classBatchId: string;
    subjectId: string;
    title: string;
    examType: ExamType;
    examDate: string;
    maxMarks: number;
    passingMarks?: number;
    remarks?: string;
    status?: AssessmentStatus;
  }): Promise<{ id: string }> {
    const res = await apiClient.post<ApiSuccessResponse<{ id: string }>>(
      '/teacher/assessments',
      body
    );
    return res.data.data;
  },

  async getAssessmentDetail(assessmentId: string): Promise<TeacherAssessmentDetail> {
    const res = await apiClient.get<ApiSuccessResponse<TeacherAssessmentDetail>>(
      `/teacher/assessments/${assessmentId}`
    );
    return res.data.data;
  },

  async saveAssessmentMarks(
    assessmentId: string,
    body: {
      status?: AssessmentStatus;
      entries: {
        studentId: string;
        obtainedMarks: number | null;
        isAbsent: boolean;
        remarks?: string;
      }[];
    }
  ): Promise<TeacherAssessmentDetail> {
    const res = await apiClient.put<ApiSuccessResponse<TeacherAssessmentDetail>>(
      `/teacher/assessments/${assessmentId}/marks`,
      body
    );
    return res.data.data;
  },

  async listMaterials(params?: {
    classBatchId?: string;
    subjectId?: string;
    materialType?: MaterialType | 'ALL';
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<PaginatedResponse<TeacherMaterialItem>> {
    const res = await apiClient.get<ApiSuccessResponse<PaginatedResponse<TeacherMaterialItem>>>(
      '/teacher/materials',
      { params }
    );
    return res.data.data;
  },

  async uploadMaterial(body: {
    classBatchId: string;
    subjectId: string;
    title: string;
    description?: string;
    materialType: MaterialType;
    externalUrl?: string;
    contentText?: string;
    file?: { uri: string; name: string; type: string };
  }): Promise<TeacherMaterialItem> {
    if (body.materialType === 'LINK' || body.materialType === 'NOTE') {
      const res = await apiClient.post<ApiSuccessResponse<TeacherMaterialItem>>(
        '/teacher/materials',
        {
          classBatchId: body.classBatchId,
          subjectId: body.subjectId,
          title: body.title,
          description: body.description,
          materialType: body.materialType,
          externalUrl: body.externalUrl,
          contentText: body.contentText
        }
      );
      return res.data.data;
    }

    const formData = new FormData();
    formData.append('classBatchId', body.classBatchId);
    formData.append('subjectId', body.subjectId);
    formData.append('title', body.title);
    if (body.description?.trim()) {
      formData.append('description', body.description.trim());
    }
    formData.append('materialType', body.materialType);

    if (body.file) {
      if (Platform.OS === 'web') {
        const fetched = await fetch(body.file.uri);
        const blob = await fetched.blob();
        formData.append('file', blob, body.file.name);
      } else {
        formData.append('file', {
          uri: body.file.uri,
          name: body.file.name,
          type: body.file.type
        } as unknown as Blob);
      }
    }

    const res = await apiClient.post<ApiSuccessResponse<TeacherMaterialItem>>(
      '/teacher/materials',
      formData,
      {
        headers: { 'Content-Type': 'multipart/form-data' }
      }
    );
    return res.data.data;
  },

  async archiveMaterial(materialId: string): Promise<{ id: string; status: 'ARCHIVED' }> {
    const res = await apiClient.delete<ApiSuccessResponse<{ id: string; status: 'ARCHIVED' }>>(
      `/teacher/materials/${materialId}`
    );
    return res.data.data;
  },

  async getDownloadRequestInfo(materialId: string): Promise<{
    url: string;
    headers: Record<string, string>;
  }> {
    const { accessToken } = await credentialStorage.getTokens();
    const headers: Record<string, string> = {};
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
    return {
      url: `${getApiBaseUrl()}/teacher/materials/${materialId}/download`,
      headers
    };
  },

  async fetchMaterialBlobUrl(materialId: string): Promise<string> {
    const res = await apiClient.get<Blob>(`/teacher/materials/${materialId}/download`, {
      responseType: 'blob'
    });
    return URL.createObjectURL(res.data);
  },

  // Teacher Scoped Student Bulk Import (CSV / XLSX)
  async getStudentImportTemplateInfo(format: 'csv' | 'xlsx'): Promise<{
    url: string;
    headers: Record<string, string>;
  }> {
    const { accessToken } = await credentialStorage.getTokens();
    const headers: Record<string, string> = {};
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
    return {
      url: `${getApiBaseUrl()}/teacher/students/import/template?format=${format}`,
      headers
    };
  },

  async getStudentImportTemplateBlob(format: 'csv' | 'xlsx'): Promise<Blob> {
    const res = await apiClient.get<Blob>('/teacher/students/import/template', {
      params: { format },
      responseType: 'blob'
    });
    return res.data;
  },

  async previewStudentImport(params: {
    classBatchId: string;
    mode: 'TEMPLATE' | 'FLEXIBLE_MAPPING';
    importBehavior: 'CREATE_ONLY' | 'UPDATE_EXISTING';
    file: { uri: string; name: string; type: string };
  }): Promise<ImportJobResult> {
    const formData = new FormData();
    formData.append('classBatchId', params.classBatchId);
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
      '/teacher/students/import/preview',
      formData,
      {
        headers: { 'Content-Type': 'multipart/form-data' }
      }
    );
    return res.data.data;
  },

  async updateStudentImportMapping(
    jobId: string,
    body: {
      columnMapping: Record<string, string>;
      importBehavior?: 'CREATE_ONLY' | 'UPDATE_EXISTING';
    }
  ): Promise<ImportJobResult> {
    const res = await apiClient.patch<ApiSuccessResponse<ImportJobResult>>(
      `/teacher/students/import/${jobId}/mapping`,
      body
    );
    return res.data.data;
  },

  async confirmStudentImport(jobId: string, idempotencyKey: string): Promise<ImportJobResult> {
    const res = await apiClient.post<ApiSuccessResponse<ImportJobResult>>(
      '/teacher/students/import/confirm',
      { jobId },
      { headers: { 'Idempotency-Key': idempotencyKey } }
    );
    return res.data.data;
  },

  async getStudentImportErrorsInfo(jobId: string): Promise<{
    url: string;
    headers: Record<string, string>;
  }> {
    const { accessToken } = await credentialStorage.getTokens();
    const headers: Record<string, string> = {};
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
    return {
      url: `${getApiBaseUrl()}/teacher/students/import/${jobId}/errors.csv`,
      headers
    };
  },

  async getStudentImportErrorsBlob(jobId: string): Promise<Blob> {
    const res = await apiClient.get<Blob>(`/teacher/students/import/${jobId}/errors.csv`, {
      responseType: 'blob'
    });
    return res.data;
  }
};
