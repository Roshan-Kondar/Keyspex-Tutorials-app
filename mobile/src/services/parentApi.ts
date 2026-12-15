import { apiClient } from '@/lib/apiClient';
import type {
  ApiSuccessResponse,
  AttendanceStatus,
  DayOfWeek,
  ExamType,
  FeedbackCategory,
  ParentCalendarResponse,
  ParentChildHomeData,
  ParentChildrenResponse,
  ParentNotificationItem,
  ParentNotificationsResponse,
  ParentPaymentReceiptData,
  ParentProfileData,
  ParentReviewsResponse,
  StudentFeesResponse,
  StudentMarksResponse,
  StudentTimetableItem
} from '@/types/api';

export const parentApi = {
  async getChildren(): Promise<ParentChildrenResponse> {
    const res = await apiClient.get<ApiSuccessResponse<ParentChildrenResponse>>('/parent/children');
    return res.data.data;
  },

  async getProfile(): Promise<ParentProfileData> {
    const res = await apiClient.get<ApiSuccessResponse<ParentProfileData>>('/parent/profile');
    return res.data.data;
  },

  async getChildHome(studentId: string): Promise<ParentChildHomeData> {
    const res = await apiClient.get<ApiSuccessResponse<ParentChildHomeData>>(
      `/parent/children/${studentId}/home`
    );
    return res.data.data;
  },

  async getChildCalendar(
    studentId: string,
    params?: {
      month?: string;
      date?: string;
      status?: AttendanceStatus | 'ALL';
      filter?: 'ALL' | 'ATTENDANCE' | 'EXAMS';
    }
  ): Promise<ParentCalendarResponse> {
    const res = await apiClient.get<ApiSuccessResponse<ParentCalendarResponse>>(
      `/parent/children/${studentId}/calendar`,
      { params }
    );
    return res.data.data;
  },

  async getChildMarks(
    studentId: string,
    params?: {
      subjectId?: string;
      examType?: ExamType | 'ALL';
      page?: number;
      limit?: number;
    }
  ): Promise<StudentMarksResponse> {
    const res = await apiClient.get<ApiSuccessResponse<StudentMarksResponse>>(
      `/parent/children/${studentId}/academics/marks`,
      { params }
    );
    return res.data.data;
  },

  async getChildReviews(
    studentId: string,
    params?: {
      category?: FeedbackCategory | 'ALL';
      subjectId?: string;
      page?: number;
      limit?: number;
    }
  ): Promise<ParentReviewsResponse> {
    const res = await apiClient.get<ApiSuccessResponse<ParentReviewsResponse>>(
      `/parent/children/${studentId}/academics/reviews`,
      { params }
    );
    return res.data.data;
  },

  async getChildTimetable(
    studentId: string,
    dayOfWeek: DayOfWeek | 'ALL' = 'ALL'
  ): Promise<StudentTimetableItem[]> {
    const res = await apiClient.get<ApiSuccessResponse<StudentTimetableItem[]>>(
      `/parent/children/${studentId}/academics/timetable`,
      { params: { dayOfWeek } }
    );
    return res.data.data;
  },

  async getChildFees(studentId: string): Promise<StudentFeesResponse> {
    const res = await apiClient.get<ApiSuccessResponse<StudentFeesResponse>>(
      `/parent/children/${studentId}/fees`
    );
    return res.data.data;
  },

  async getPaymentReceipt(studentId: string, paymentId: string): Promise<ParentPaymentReceiptData> {
    const res = await apiClient.get<ApiSuccessResponse<ParentPaymentReceiptData>>(
      `/parent/children/${studentId}/payments/${paymentId}/receipt`
    );
    return res.data.data;
  },

  async getNotifications(params?: {
    studentId?: string;
    unreadOnly?: boolean;
    page?: number;
    limit?: number;
  }): Promise<ParentNotificationsResponse> {
    const res = await apiClient.get<ApiSuccessResponse<ParentNotificationsResponse>>(
      '/parent/notifications',
      { params }
    );
    return res.data.data;
  },

  async markNotificationRead(notificationId: string): Promise<ParentNotificationItem> {
    const res = await apiClient.patch<ApiSuccessResponse<ParentNotificationItem>>(
      `/parent/notifications/${notificationId}/read`
    );
    return res.data.data;
  },

  async markAllNotificationsRead(): Promise<{ modifiedCount: number }> {
    const res = await apiClient.post<ApiSuccessResponse<{ modifiedCount: number }>>(
      '/parent/notifications/read-all'
    );
    return res.data.data;
  }
};
