import { apiClient, getApiBaseUrl } from '@/lib/apiClient';
import { credentialStorage } from '@/lib/storage';
import type {
  ApiSuccessResponse,
  DayOfWeek,
  ExamType,
  MaterialType,
  StudentCalendarResponse,
  StudentFeesResponse,
  StudentHomeData,
  StudentMarksResponse,
  StudentMaterialsResponse,
  StudentNotificationItem,
  StudentNotificationsResponse,
  StudentProfileData,
  StudentTimetableItem
} from '@/types/api';

export const studentApi = {
  async getHome(): Promise<StudentHomeData> {
    const res = await apiClient.get<ApiSuccessResponse<StudentHomeData>>('/student/home');
    return res.data.data;
  },

  async getProfile(): Promise<StudentProfileData> {
    const res = await apiClient.get<ApiSuccessResponse<StudentProfileData>>('/student/profile');
    return res.data.data;
  },

  async getCalendar(month?: string): Promise<StudentCalendarResponse> {
    const res = await apiClient.get<ApiSuccessResponse<StudentCalendarResponse>>(
      '/student/calendar',
      { params: month ? { month } : undefined }
    );
    return res.data.data;
  },

  async getTimetable(dayOfWeek: DayOfWeek | 'ALL' = 'ALL'): Promise<StudentTimetableItem[]> {
    const res = await apiClient.get<ApiSuccessResponse<StudentTimetableItem[]>>(
      '/student/timetable',
      { params: { dayOfWeek } }
    );
    return res.data.data;
  },

  async getMarks(params?: {
    subjectId?: string;
    examType?: ExamType | 'ALL';
    page?: number;
    limit?: number;
  }): Promise<StudentMarksResponse> {
    const res = await apiClient.get<ApiSuccessResponse<StudentMarksResponse>>('/student/marks', {
      params
    });
    return res.data.data;
  },

  async getMaterials(params?: {
    subjectId?: string;
    materialType?: MaterialType | 'ALL';
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<StudentMaterialsResponse> {
    const res = await apiClient.get<ApiSuccessResponse<StudentMaterialsResponse>>(
      '/student/materials',
      { params }
    );
    return res.data.data;
  },

  async getMaterialDownloadRequest(
    materialId: string,
    disposition: 'attachment' | 'inline' = 'attachment'
  ): Promise<{ url: string; headers: Record<string, string> }> {
    const { accessToken } = await credentialStorage.getTokens();
    const headers: Record<string, string> = {};
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
    return {
      url: `${getApiBaseUrl()}/student/materials/${materialId}/download?disposition=${disposition}`,
      headers
    };
  },

  async getFees(): Promise<StudentFeesResponse> {
    const res = await apiClient.get<ApiSuccessResponse<StudentFeesResponse>>('/student/fees');
    return res.data.data;
  },

  async getNotifications(params?: {
    unreadOnly?: boolean;
    page?: number;
    limit?: number;
  }): Promise<StudentNotificationsResponse> {
    const res = await apiClient.get<ApiSuccessResponse<StudentNotificationsResponse>>(
      '/student/notifications',
      { params }
    );
    return res.data.data;
  },

  async markNotificationRead(notificationId: string): Promise<StudentNotificationItem> {
    const res = await apiClient.patch<ApiSuccessResponse<StudentNotificationItem>>(
      `/student/notifications/${notificationId}/read`
    );
    return res.data.data;
  },

  async markAllNotificationsRead(): Promise<{ modifiedCount: number }> {
    const res = await apiClient.post<ApiSuccessResponse<{ modifiedCount: number }>>(
      '/student/notifications/read-all'
    );
    return res.data.data;
  }
};
