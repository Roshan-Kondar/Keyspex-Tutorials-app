import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { studentApi } from '@/services/studentApi';
import { useAuthStore } from '@/store/authStore';
import type { DayOfWeek, ExamType, MaterialType } from '@/types/api';

export const studentQueryKeys = {
  home: ['student', 'home'] as const,
  profile: ['student', 'profile'] as const,
  calendar: (month?: string) => ['student', 'calendar', month ?? 'current'] as const,
  timetable: (dayOfWeek: DayOfWeek | 'ALL' = 'ALL') => ['student', 'timetable', dayOfWeek] as const,
  marks: (params: Record<string, unknown>) => ['student', 'marks', params] as const,
  materials: (params: Record<string, unknown>) => ['student', 'materials', params] as const,
  fees: ['student', 'fees'] as const,
  notifications: (params: Record<string, unknown>) => ['student', 'notifications', params] as const
};

function useStudentQueryEnabled(): boolean {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const user = useAuthStore((s) => s.user);
  return isAuthenticated && user?.role === 'STUDENT' && !user.mustChangePassword;
}

export function useStudentHome() {
  const enabled = useStudentQueryEnabled();
  return useQuery({
    queryKey: studentQueryKeys.home,
    queryFn: () => studentApi.getHome(),
    enabled
  });
}

export function useStudentProfile() {
  const enabled = useStudentQueryEnabled();
  return useQuery({
    queryKey: studentQueryKeys.profile,
    queryFn: () => studentApi.getProfile(),
    enabled
  });
}

export function useStudentCalendar(month?: string) {
  const enabled = useStudentQueryEnabled();
  return useQuery({
    queryKey: studentQueryKeys.calendar(month),
    queryFn: () => studentApi.getCalendar(month),
    enabled
  });
}

export function useStudentTimetable(dayOfWeek: DayOfWeek | 'ALL' = 'ALL') {
  const enabled = useStudentQueryEnabled();
  return useQuery({
    queryKey: studentQueryKeys.timetable(dayOfWeek),
    queryFn: () => studentApi.getTimetable(dayOfWeek),
    enabled
  });
}

export function useStudentMarks(params: {
  subjectId?: string;
  examType?: ExamType | 'ALL';
  page?: number;
  limit?: number;
} = {}) {
  const enabled = useStudentQueryEnabled();
  return useQuery({
    queryKey: studentQueryKeys.marks(params),
    queryFn: () => studentApi.getMarks(params),
    enabled
  });
}

export function useStudentMaterials(params: {
  subjectId?: string;
  materialType?: MaterialType | 'ALL';
  search?: string;
  page?: number;
  limit?: number;
} = {}) {
  const enabled = useStudentQueryEnabled();
  return useQuery({
    queryKey: studentQueryKeys.materials(params),
    queryFn: () => studentApi.getMaterials(params),
    enabled
  });
}

export function useStudentFees() {
  const enabled = useStudentQueryEnabled();
  return useQuery({
    queryKey: studentQueryKeys.fees,
    queryFn: () => studentApi.getFees(),
    enabled
  });
}

export function useStudentNotifications(params: {
  unreadOnly?: boolean;
  page?: number;
  limit?: number;
} = {}) {
  const enabled = useStudentQueryEnabled();
  return useQuery({
    queryKey: studentQueryKeys.notifications(params),
    queryFn: () => studentApi.getNotifications(params),
    enabled
  });
}

export function useStudentNotificationMutations() {
  const qc = useQueryClient();

  const invalidateAlerts = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: studentQueryKeys.home }),
      qc.invalidateQueries({ queryKey: ['student', 'notifications'] })
    ]);
  };

  const markRead = useMutation({
    mutationFn: (notificationId: string) => studentApi.markNotificationRead(notificationId),
    onSuccess: invalidateAlerts
  });

  const markAllRead = useMutation({
    mutationFn: () => studentApi.markAllNotificationsRead(),
    onSuccess: invalidateAlerts
  });

  return { markRead, markAllRead };
}
