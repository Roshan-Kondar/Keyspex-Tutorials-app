import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { teacherApi } from '@/services/teacherApi';
import { useAuthStore } from '@/store/authStore';
import type {
  AssessmentStatus,
  DayOfWeek,
  ExamType,
  FeedbackCategory,
  FeedbackSentiment,
  FeedbackVisibility,
  LectureStatus,
  MaterialType
} from '@/types/api';

export const teacherQueryKeys = {
  profile: ['teacher', 'profile'] as const,
  home: ['teacher', 'home'] as const,
  timetable: (params: Record<string, unknown>) => ['teacher', 'timetable', params] as const,
  lectures: (params: Record<string, unknown>) => ['teacher', 'lectures', params] as const,
  progress: (params: Record<string, unknown>) => ['teacher', 'progress', params] as const,
  studentProgress: (studentId: string, subjectId?: string) =>
    ['teacher', 'student', studentId, subjectId ?? 'ALL'] as const,
  assessments: (params: Record<string, unknown>) => ['teacher', 'assessments', params] as const,
  assessmentDetail: (assessmentId: string) => ['teacher', 'assessment', assessmentId] as const,
  materials: (params: Record<string, unknown>) => ['teacher', 'materials', params] as const
};

function useTeacherEnabled() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const role = useAuthStore((s) => s.user?.role);
  return isAuthenticated && role === 'TEACHER';
}

export function useTeacherProfile() {
  const enabled = useTeacherEnabled();
  return useQuery({
    queryKey: teacherQueryKeys.profile,
    queryFn: () => teacherApi.getProfile(),
    enabled
  });
}

export function useTeacherHome() {
  const enabled = useTeacherEnabled();
  return useQuery({
    queryKey: teacherQueryKeys.home,
    queryFn: () => teacherApi.getHome(),
    enabled
  });
}

export function useTeacherTimetable(params?: {
  dayOfWeek?: DayOfWeek;
  classBatchId?: string;
  dateKey?: string;
}) {
  const enabled = useTeacherEnabled();
  const qp = params ?? {};
  return useQuery({
    queryKey: teacherQueryKeys.timetable(qp),
    queryFn: () => teacherApi.getTimetable(qp),
    enabled
  });
}

export function useTeacherLectures(params?: {
  month?: string;
  classBatchId?: string;
  subjectId?: string;
  status?: LectureStatus | 'ALL';
  page?: number;
}) {
  const enabled = useTeacherEnabled();
  const qp = params ?? {};
  return useQuery({
    queryKey: teacherQueryKeys.lectures(qp),
    queryFn: () => teacherApi.listLectures(qp),
    enabled
  });
}

export function useTeacherProgress(params: {
  classBatchId: string;
  subjectId: string;
  search?: string;
}) {
  const enabled = useTeacherEnabled() && Boolean(params.classBatchId && params.subjectId);
  return useQuery({
    queryKey: teacherQueryKeys.progress(params),
    queryFn: () => teacherApi.getProgress(params),
    enabled
  });
}

export function useTeacherStudentDetail(studentId: string, subjectId?: string) {
  const enabled = useTeacherEnabled() && Boolean(studentId);
  return useQuery({
    queryKey: teacherQueryKeys.studentProgress(studentId, subjectId),
    queryFn: () => teacherApi.getStudentProgress(studentId, subjectId),
    enabled
  });
}

export function useTeacherAssessments(params?: {
  classBatchId?: string;
  subjectId?: string;
  examType?: ExamType | 'ALL';
  status?: AssessmentStatus | 'ALL';
}) {
  const enabled = useTeacherEnabled();
  const qp = params ?? {};
  return useQuery({
    queryKey: teacherQueryKeys.assessments(qp),
    queryFn: () => teacherApi.listAssessments(qp),
    enabled
  });
}

export function useTeacherAssessmentDetail(assessmentId: string) {
  const enabled = useTeacherEnabled() && Boolean(assessmentId);
  return useQuery({
    queryKey: teacherQueryKeys.assessmentDetail(assessmentId),
    queryFn: () => teacherApi.getAssessmentDetail(assessmentId),
    enabled
  });
}

export function useTeacherMaterials(params?: {
  classBatchId?: string;
  subjectId?: string;
  materialType?: MaterialType | 'ALL';
  search?: string;
}) {
  const enabled = useTeacherEnabled();
  const qp = params ?? {};
  return useQuery({
    queryKey: teacherQueryKeys.materials(qp),
    queryFn: () => teacherApi.listMaterials(qp),
    enabled
  });
}

export function useTeacherMutations() {
  const qc = useQueryClient();

  const invalidateTeacherAll = async () => {
    await qc.invalidateQueries({ queryKey: ['teacher'] });
  };

  const createLecture = useMutation({
    mutationFn: teacherApi.createLecture,
    onSuccess: invalidateTeacherAll
  });

  const updateLecture = useMutation({
    mutationFn: ({
      lectureId,
      body
    }: {
      lectureId: string;
      body: {
        topicCovered?: string;
        notes?: string;
        durationMinutes?: number;
        status?: LectureStatus;
      };
    }) => teacherApi.updateLecture(lectureId, body),
    onSuccess: invalidateTeacherAll
  });

  const createAssessment = useMutation({
    mutationFn: teacherApi.createAssessment,
    onSuccess: invalidateTeacherAll
  });

  const saveAssessmentMarks = useMutation({
    mutationFn: ({
      assessmentId,
      body
    }: {
      assessmentId: string;
      body: {
        status?: AssessmentStatus;
        entries: {
          studentId: string;
          obtainedMarks: number | null;
          isAbsent: boolean;
          remarks?: string;
        }[];
      };
    }) => teacherApi.saveAssessmentMarks(assessmentId, body),
    onSuccess: invalidateTeacherAll
  });

  const createStudentFeedback = useMutation({
    mutationFn: ({
      studentId,
      body
    }: {
      studentId: string;
      body: {
        subjectId?: string;
        category: FeedbackCategory;
        sentiment: FeedbackSentiment;
        title: string;
        comment: string;
        visibility: FeedbackVisibility;
        periodLabel?: string;
        ratings?: { discipline?: number; participation?: number; homework?: number };
      };
    }) => teacherApi.createStudentFeedback(studentId, body),
    onSuccess: (_data, vars) =>
      qc.invalidateQueries({ queryKey: ['teacher', 'student', vars.studentId] })
  });

  const uploadMaterial = useMutation({
    mutationFn: teacherApi.uploadMaterial,
    onSuccess: invalidateTeacherAll
  });

  const archiveMaterial = useMutation({
    mutationFn: teacherApi.archiveMaterial,
    onSuccess: invalidateTeacherAll
  });

  return {
    createLecture,
    updateLecture,
    createAssessment,
    saveAssessmentMarks,
    createStudentFeedback,
    uploadMaterial,
    archiveMaterial
  };
}
