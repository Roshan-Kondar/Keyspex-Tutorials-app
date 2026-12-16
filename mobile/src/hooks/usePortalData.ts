import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { portalApi } from '@/services/portalApi';
import { resolveActiveChild, useAuthStore } from '@/store/authStore';
import type {
  AttendanceStatus,
  DayOfWeek,
  ExamType,
  FeedbackCategory,
  MaterialType
} from '@/types/api';

export { resolveActiveChild };

export const portalQueryKeys = {
  context: ['portal', 'context'] as const,
  profile: (scopeKey: string) => ['portal', 'profile', scopeKey] as const,
  home: (scopeKey: string) => ['portal', 'home', scopeKey] as const,
  calendar: (scopeKey: string, params: Record<string, unknown>) =>
    ['portal', 'calendar', scopeKey, params] as const,
  marks: (scopeKey: string, params: Record<string, unknown>) =>
    ['portal', 'marks', scopeKey, params] as const,
  reviews: (scopeKey: string, params: Record<string, unknown>) =>
    ['portal', 'reviews', scopeKey, params] as const,
  timetable: (scopeKey: string, dayOfWeek: DayOfWeek | 'ALL' = 'ALL') =>
    ['portal', 'timetable', scopeKey, dayOfWeek] as const,
  materials: (scopeKey: string, params: Record<string, unknown>) =>
    ['portal', 'materials', scopeKey, params] as const,
  fees: (scopeKey: string) => ['portal', 'fees', scopeKey] as const,
  receipt: (scopeKey: string, paymentId: string) =>
    ['portal', 'receipt', scopeKey, paymentId] as const,
  notifications: (params: Record<string, unknown>) => ['portal', 'notifications', params] as const
};

/**
 * Encapsulates portal role detection, capability flags (`canPayFees`, `hasChildSwitcher`),
 * and active child selection across both Student and Parent sessions.
 */
export function usePortalSession() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const user = useAuthStore((s) => s.user);
  const selectedChildId = useAuthStore((s) => s.selectedChildId);
  const setSelectedChildId = useAuthStore((s) => s.setSelectedChildId);

  const isStudent = user?.role === 'STUDENT';
  const isParent = user?.role === 'PARENT';
  const enabled = isAuthenticated && (isStudent || isParent) && !user?.mustChangePassword;

  const contextQuery = useQuery({
    queryKey: portalQueryKeys.context,
    queryFn: () => portalApi.getContext(),
    enabled
  });

  const children = useMemo(
    () => (isParent ? contextQuery.data?.children ?? [] : []),
    [contextQuery.data?.children, isParent]
  );

  const activeChild = useMemo(
    () => (isParent ? resolveActiveChild(children, selectedChildId) : null),
    [children, isParent, selectedChildId]
  );

  useEffect(() => {
    if (isParent && activeChild && activeChild.id !== selectedChildId) {
      setSelectedChildId(activeChild.id);
    }
  }, [activeChild, isParent, selectedChildId, setSelectedChildId]);

  const activeStudentId = isParent ? activeChild?.id ?? null : null;
  const scopeKey = isParent ? activeChild?.id ?? 'none' : user?.id ?? 'student';
  const hasScopedTarget = isStudent || Boolean(activeChild?.id);

  return {
    user,
    role: isParent ? ('PARENT' as const) : ('STUDENT' as const),
    isParent,
    isStudent,
    canPayFees: isParent,
    hasChildSwitcher: isParent,
    enabled,
    hasScopedTarget,
    scopeKey,
    activeStudentId,
    children,
    activeChild,
    setSelectedChildId,
    unreadNotificationsCount: contextQuery.data?.unreadNotificationsCount ?? 0,
    contextQuery
  };
}

export function usePortalProfile() {
  const session = usePortalSession();
  return useQuery({
    queryKey: portalQueryKeys.profile(session.scopeKey),
    queryFn: () => portalApi.getProfile(session.activeStudentId),
    enabled: session.enabled
  });
}

export function usePortalHome() {
  const session = usePortalSession();
  return useQuery({
    queryKey: portalQueryKeys.home(session.scopeKey),
    queryFn: () => portalApi.getHome(session.activeStudentId),
    enabled: session.enabled && session.hasScopedTarget
  });
}

export function usePortalCalendar(
  params: {
    month?: string;
    date?: string;
    status?: AttendanceStatus | 'ALL';
    filter?: 'ALL' | 'ATTENDANCE' | 'EXAMS' | 'TASKS' | 'TIMETABLE';
  } = {}
) {
  const session = usePortalSession();
  return useQuery({
    queryKey: portalQueryKeys.calendar(session.scopeKey, params),
    queryFn: () => portalApi.getCalendar(session.activeStudentId, params),
    enabled: session.enabled && session.hasScopedTarget
  });
}

export function usePortalMarks(
  params: {
    subjectId?: string;
    examType?: ExamType | 'ALL';
    page?: number;
    limit?: number;
  } = {}
) {
  const session = usePortalSession();
  return useQuery({
    queryKey: portalQueryKeys.marks(session.scopeKey, params),
    queryFn: () => portalApi.getMarks(session.activeStudentId, params),
    enabled: session.enabled && session.hasScopedTarget
  });
}

export function usePortalReviews(
  params: {
    category?: FeedbackCategory | 'ALL';
    subjectId?: string;
    page?: number;
    limit?: number;
  } = {}
) {
  const session = usePortalSession();
  return useQuery({
    queryKey: portalQueryKeys.reviews(session.scopeKey, params),
    queryFn: () => portalApi.getReviews(session.activeStudentId, params),
    enabled: session.enabled && session.hasScopedTarget
  });
}

export function usePortalTimetable(dayOfWeek: DayOfWeek | 'ALL' = 'ALL') {
  const session = usePortalSession();
  return useQuery({
    queryKey: portalQueryKeys.timetable(session.scopeKey, dayOfWeek),
    queryFn: () => portalApi.getTimetable(session.activeStudentId, dayOfWeek),
    enabled: session.enabled && session.hasScopedTarget
  });
}

export function usePortalMaterials(
  params: {
    subjectId?: string;
    materialType?: MaterialType | 'ALL';
    search?: string;
    page?: number;
    limit?: number;
  } = {}
) {
  const session = usePortalSession();
  return useQuery({
    queryKey: portalQueryKeys.materials(session.scopeKey, params),
    queryFn: () => portalApi.getMaterials(session.activeStudentId, params),
    enabled: session.enabled && session.hasScopedTarget
  });
}

export function usePortalFees() {
  const session = usePortalSession();
  return useQuery({
    queryKey: portalQueryKeys.fees(session.scopeKey),
    queryFn: () => portalApi.getFees(session.activeStudentId),
    enabled: session.enabled && session.canPayFees && session.hasScopedTarget
  });
}

export function usePortalPaymentReceipt(paymentId?: string | null) {
  const session = usePortalSession();
  return useQuery({
    queryKey: portalQueryKeys.receipt(session.scopeKey, paymentId ?? ''),
    queryFn: () => portalApi.getPaymentReceipt(paymentId!, session.activeStudentId),
    enabled: session.enabled && session.canPayFees && session.hasScopedTarget && Boolean(paymentId)
  });
}

export function usePortalNotifications(
  params: {
    studentId?: string;
    unreadOnly?: boolean;
    page?: number;
    limit?: number;
  } = {}
) {
  const session = usePortalSession();
  return useQuery({
    queryKey: portalQueryKeys.notifications(params),
    queryFn: () => portalApi.getNotifications(params),
    enabled: session.enabled
  });
}

export function usePortalNotificationMutations() {
  const qc = useQueryClient();

  const invalidateAlerts = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: portalQueryKeys.context }),
      qc.invalidateQueries({ queryKey: ['portal', 'home'] }),
      qc.invalidateQueries({ queryKey: ['portal', 'notifications'] })
    ]);
  };

  const markRead = useMutation({
    mutationFn: (notificationId: string) => portalApi.markNotificationRead(notificationId),
    onSuccess: invalidateAlerts
  });

  const markAllRead = useMutation({
    mutationFn: () => portalApi.markAllNotificationsRead(),
    onSuccess: invalidateAlerts
  });

  return { markRead, markAllRead };
}
