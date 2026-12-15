import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { parentApi } from '@/services/parentApi';
import { resolveActiveChild, useAuthStore } from '@/store/authStore';
import type {
  AttendanceStatus,
  DayOfWeek,
  ExamType,
  FeedbackCategory
} from '@/types/api';

export { resolveActiveChild };

export const parentQueryKeys = {
  children: ['parent', 'children'] as const,
  profile: ['parent', 'profile'] as const,
  childHome: (studentId: string) => ['parent', 'child', studentId, 'home'] as const,
  childCalendar: (studentId: string, params: Record<string, unknown>) =>
    ['parent', 'child', studentId, 'calendar', params] as const,
  childMarks: (studentId: string, params: Record<string, unknown>) =>
    ['parent', 'child', studentId, 'marks', params] as const,
  childReviews: (studentId: string, params: Record<string, unknown>) =>
    ['parent', 'child', studentId, 'reviews', params] as const,
  childTimetable: (studentId: string, dayOfWeek: DayOfWeek | 'ALL' = 'ALL') =>
    ['parent', 'child', studentId, 'timetable', dayOfWeek] as const,
  childFees: (studentId: string) => ['parent', 'child', studentId, 'fees'] as const,
  receipt: (studentId: string, paymentId: string) =>
    ['parent', 'child', studentId, 'receipt', paymentId] as const,
  notifications: (params: Record<string, unknown>) => ['parent', 'notifications', params] as const
};

function useParentQueryEnabled(): boolean {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const user = useAuthStore((s) => s.user);
  return isAuthenticated && user?.role === 'PARENT' && !user.mustChangePassword;
}

export function useParentChildren() {
  const enabled = useParentQueryEnabled();
  const selectedChildId = useAuthStore((s) => s.selectedChildId);
  const setSelectedChildId = useAuthStore((s) => s.setSelectedChildId);

  const query = useQuery({
    queryKey: parentQueryKeys.children,
    queryFn: () => parentApi.getChildren(),
    enabled
  });

  const children = useMemo(() => query.data?.children ?? [], [query.data?.children]);
  const activeChild = useMemo(
    () => resolveActiveChild(children, selectedChildId),
    [children, selectedChildId]
  );

  useEffect(() => {
    if (activeChild && activeChild.id !== selectedChildId) {
      setSelectedChildId(activeChild.id);
    }
  }, [activeChild, selectedChildId, setSelectedChildId]);

  return {
    ...query,
    children,
    activeChild,
    unreadNotificationsCount: query.data?.unreadNotificationsCount ?? 0,
    setSelectedChildId
  };
}

export function useParentProfile() {
  const enabled = useParentQueryEnabled();
  return useQuery({
    queryKey: parentQueryKeys.profile,
    queryFn: () => parentApi.getProfile(),
    enabled
  });
}

export function useParentChildHome(studentId?: string | null) {
  const enabled = useParentQueryEnabled() && Boolean(studentId);
  return useQuery({
    queryKey: parentQueryKeys.childHome(studentId ?? ''),
    queryFn: () => parentApi.getChildHome(studentId!),
    enabled
  });
}

export function useParentChildCalendar(
  studentId?: string | null,
  params: {
    month?: string;
    date?: string;
    status?: AttendanceStatus | 'ALL';
    filter?: 'ALL' | 'ATTENDANCE' | 'EXAMS';
  } = {}
) {
  const enabled = useParentQueryEnabled() && Boolean(studentId);
  return useQuery({
    queryKey: parentQueryKeys.childCalendar(studentId ?? '', params),
    queryFn: () => parentApi.getChildCalendar(studentId!, params),
    enabled
  });
}

export function useParentChildMarks(
  studentId?: string | null,
  params: {
    subjectId?: string;
    examType?: ExamType | 'ALL';
    page?: number;
    limit?: number;
  } = {}
) {
  const enabled = useParentQueryEnabled() && Boolean(studentId);
  return useQuery({
    queryKey: parentQueryKeys.childMarks(studentId ?? '', params),
    queryFn: () => parentApi.getChildMarks(studentId!, params),
    enabled
  });
}

export function useParentChildReviews(
  studentId?: string | null,
  params: {
    category?: FeedbackCategory | 'ALL';
    subjectId?: string;
    page?: number;
    limit?: number;
  } = {}
) {
  const enabled = useParentQueryEnabled() && Boolean(studentId);
  return useQuery({
    queryKey: parentQueryKeys.childReviews(studentId ?? '', params),
    queryFn: () => parentApi.getChildReviews(studentId!, params),
    enabled
  });
}

export function useParentChildTimetable(
  studentId?: string | null,
  dayOfWeek: DayOfWeek | 'ALL' = 'ALL'
) {
  const enabled = useParentQueryEnabled() && Boolean(studentId);
  return useQuery({
    queryKey: parentQueryKeys.childTimetable(studentId ?? '', dayOfWeek),
    queryFn: () => parentApi.getChildTimetable(studentId!, dayOfWeek),
    enabled
  });
}

export function useParentChildFees(studentId?: string | null) {
  const enabled = useParentQueryEnabled() && Boolean(studentId);
  return useQuery({
    queryKey: parentQueryKeys.childFees(studentId ?? ''),
    queryFn: () => parentApi.getChildFees(studentId!),
    enabled
  });
}

export function useParentPaymentReceipt(studentId?: string | null, paymentId?: string | null) {
  const enabled = useParentQueryEnabled() && Boolean(studentId) && Boolean(paymentId);
  return useQuery({
    queryKey: parentQueryKeys.receipt(studentId ?? '', paymentId ?? ''),
    queryFn: () => parentApi.getPaymentReceipt(studentId!, paymentId!),
    enabled
  });
}

export function useParentNotifications(
  params: {
    studentId?: string;
    unreadOnly?: boolean;
    page?: number;
    limit?: number;
  } = {}
) {
  const enabled = useParentQueryEnabled();
  return useQuery({
    queryKey: parentQueryKeys.notifications(params),
    queryFn: () => parentApi.getNotifications(params),
    enabled
  });
}

export function useParentNotificationMutations() {
  const qc = useQueryClient();

  const invalidateAlerts = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: parentQueryKeys.children }),
      qc.invalidateQueries({ queryKey: ['parent', 'child'] }),
      qc.invalidateQueries({ queryKey: ['parent', 'notifications'] })
    ]);
  };

  const markRead = useMutation({
    mutationFn: (notificationId: string) => parentApi.markNotificationRead(notificationId),
    onSuccess: invalidateAlerts
  });

  const markAllRead = useMutation({
    mutationFn: () => parentApi.markAllNotificationsRead(),
    onSuccess: invalidateAlerts
  });

  return { markRead, markAllRead };
}
