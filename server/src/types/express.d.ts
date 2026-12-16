import type { Role } from '../models/enums.js';

export interface AuthContext {
  userId: string;
  role: Role;
  instituteId: string | null;
  email?: string;
  loginId?: string;
  name: string;
}

export interface StudentAuthContext extends AuthContext {
  role: 'STUDENT';
  instituteId: string;
  studentId: string;
  branchId: string;
  classBatchId: string | null;
  studentCode: string;
}

export interface ParentAuthContext extends AuthContext {
  role: 'PARENT';
  instituteId: string;
  linkedStudentIds: string[];
}

export interface TeacherAssignmentScope {
  assignmentId: string;
  branchId: string;
  classBatchId: string;
  subjectId: string;
}

export interface TeacherAuthContext extends AuthContext {
  role: 'TEACHER';
  instituteId: string;
  teacherId: string;
  branchIds: string[];
  assignments: TeacherAssignmentScope[];
}

export type PortalAuthContext = StudentAuthContext | ParentAuthContext;

export interface ValidatedRequestData {
  body?: unknown;
  query?: unknown;
  params?: unknown;
}

declare module 'express-serve-static-core' {
  interface Request {
    auth?: AuthContext;
    studentAuth?: StudentAuthContext;
    parentAuth?: ParentAuthContext;
    portalAuth?: PortalAuthContext;
    teacherAuth?: TeacherAuthContext;
    validated?: ValidatedRequestData;
  }
}