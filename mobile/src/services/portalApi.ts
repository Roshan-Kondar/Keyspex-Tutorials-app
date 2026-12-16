import { apiClient, getApiBaseUrl } from '@/lib/apiClient';
import { credentialStorage } from '@/lib/storage';
import type {
  ApiSuccessResponse,
  AttendanceStatus,
  DayOfWeek,
  ExamType,
  FeedbackCategory,
  MaterialType,
  ParentPaymentReceiptData,
  ParentReviewsResponse,
  PortalCalendarResponse,
  PortalContextData,
  PortalHomeData,
  PortalNotificationItem,
  PortalNotificationsResponse,
  PortalProfileData,
  StudentFeesResponse,
  StudentMarksResponse,
  StudentMaterialsResponse,
  StudentTimetableItem
} from '@/types/api';

/**
 * Encapsulates all Student & Parent portal API calls behind one unified client.
 * Parent requests optionally scope by `studentId`; Student requests ignore/omit it.
 */
class PortalApiService {
  private withStudentParam(
    studentId?: string | null,
    params?: Record<string, unknown>
  ): Record<string, unknown> | undefined {
    const merged: Record<string, unknown> = { ...(params ?? {}) };
    if (studentId) {
      merged.studentId = studentId;
    }
    return Object.keys(merged).length > 0 ? merged : undefined;
  }

  async getContext(): Promise<PortalContextData> {
    const res = await apiClient.get<ApiSuccessResponse<PortalContextData>>('/portal/context');
    return res.data.data;
  }

  async getProfile(studentId?: string | null): Promise<PortalProfileData> {
    const res = await apiClient.get<ApiSuccessResponse<PortalProfileData>>('/portal/profile', {
      params: this.withStudentParam(studentId)
    });
    return res.data.data;
  }

  async getHome(studentId?: string | null): Promise<PortalHomeData> {
    const res = await apiClient.get<ApiSuccessResponse<PortalHomeData>>('/portal/home', {
      params: this.withStudentParam(studentId)
    });
    return res.data.data;
  }

  async getCalendar(
    studentId?: string | null,
    params?: {
      month?: string;
      date?: string;
      status?: AttendanceStatus | 'ALL';
      filter?: 'ALL' | 'ATTENDANCE' | 'EXAMS' | 'TASKS' | 'TIMETABLE';
    }
  ): Promise<PortalCalendarResponse> {
    const res = await apiClient.get<ApiSuccessResponse<PortalCalendarResponse>>('/portal/calendar', {
      params: this.withStudentParam(studentId, params)
    });
    return res.data.data;
  }

  async getMarks(
    studentId?: string | null,
    params?: {
      subjectId?: string;
      examType?: ExamType | 'ALL';
      page?: number;
      limit?: number;
    }
  ): Promise<StudentMarksResponse> {
    const res = await apiClient.get<ApiSuccessResponse<StudentMarksResponse>>('/portal/marks', {
      params: this.withStudentParam(studentId, params)
    });
    return res.data.data;
  }

  async getReviews(
    studentId?: string | null,
    params?: {
      category?: FeedbackCategory | 'ALL';
      subjectId?: string;
      page?: number;
      limit?: number;
    }
  ): Promise<ParentReviewsResponse> {
    const res = await apiClient.get<ApiSuccessResponse<ParentReviewsResponse>>('/portal/reviews', {
      params: this.withStudentParam(studentId, params)
    });
    return res.data.data;
  }

  async getTimetable(
    studentId?: string | null,
    dayOfWeek: DayOfWeek | 'ALL' = 'ALL'
  ): Promise<StudentTimetableItem[]> {
    const res = await apiClient.get<ApiSuccessResponse<StudentTimetableItem[]>>(
      '/portal/timetable',
      {
        params: this.withStudentParam(studentId, { dayOfWeek })
      }
    );
    return res.data.data;
  }

  async getMaterials(
    studentId?: string | null,
    params?: {
      subjectId?: string;
      materialType?: MaterialType | 'ALL';
      search?: string;
      page?: number;
      limit?: number;
    }
  ): Promise<StudentMaterialsResponse> {
    const res = await apiClient.get<ApiSuccessResponse<StudentMaterialsResponse>>(
      '/portal/materials',
      {
        params: this.withStudentParam(studentId, params)
      }
    );
    return res.data.data;
  }

  async getMaterialDownloadRequest(
    materialId: string,
    disposition: 'attachment' | 'inline' = 'attachment',
    studentId?: string | null
  ): Promise<{ url: string; headers: Record<string, string> }> {
    const { accessToken } = await credentialStorage.getTokens();
    const headers: Record<string, string> = {};
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
    const query = new URLSearchParams({ disposition });
    if (studentId) {
      query.set('studentId', studentId);
    }
    return {
      url: `${getApiBaseUrl()}/portal/materials/${materialId}/download?${query.toString()}`,
      headers
    };
  }

  async getFees(studentId?: string | null): Promise<StudentFeesResponse> {
    const res = await apiClient.get<ApiSuccessResponse<StudentFeesResponse>>('/portal/fees', {
      params: this.withStudentParam(studentId)
    });
    return res.data.data;
  }

  async getPaymentReceipt(
    paymentId: string,
    studentId?: string | null
  ): Promise<ParentPaymentReceiptData> {
    const res = await apiClient.get<ApiSuccessResponse<ParentPaymentReceiptData>>(
      `/portal/payments/${paymentId}/receipt`,
      {
        params: this.withStudentParam(studentId)
      }
    );
    return res.data.data;
  }

  async getNotifications(params?: {
    studentId?: string;
    unreadOnly?: boolean;
    page?: number;
    limit?: number;
  }): Promise<PortalNotificationsResponse> {
    const res = await apiClient.get<ApiSuccessResponse<PortalNotificationsResponse>>(
      '/portal/notifications',
      { params }
    );
    return res.data.data;
  }

  async markNotificationRead(notificationId: string): Promise<PortalNotificationItem> {
    const res = await apiClient.patch<ApiSuccessResponse<PortalNotificationItem>>(
      `/portal/notifications/${notificationId}/read`
    );
    return res.data.data;
  }

  async markAllNotificationsRead(): Promise<{ modifiedCount: number }> {
    const res = await apiClient.post<ApiSuccessResponse<{ modifiedCount: number }>>(
      '/portal/notifications/read-all'
    );
    return res.data.data;
  }
}

export const portalApi = new PortalApiService();
