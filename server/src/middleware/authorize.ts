import { StudentModel } from '../models/Student.js';
import { GuardianLinkModel } from '../models/GuardianLink.js';
import { TeacherAssignmentModel } from '../models/TeacherAssignment.js';
import { TeacherProfileModel } from '../models/TeacherProfile.js';
import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { BranchModel, type IBranch } from '../models/Branch.js';
import type { Role } from '../models/enums.js';
import type {
  AuthContext,
  ParentAuthContext,
  PortalAuthContext,
  StudentAuthContext,
  TeacherAssignmentScope,
  TeacherAuthContext
} from '../types/express.js';
import { AppError } from './errorHandler.js';

export interface OwnerAuthContext extends AuthContext {
  role: 'OWNER';
  instituteId: string;
}

export function requireRoles(...allowedRoles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }
    if (!allowedRoles.includes(req.auth.role)) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action');
    }
    next();
  };
}

export function getOwnerAuth(req: Request): OwnerAuthContext {
  if (!req.auth) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  if (req.auth.role !== 'OWNER' || !req.auth.instituteId) {
    throw new AppError(403, 'FORBIDDEN', 'Owner access with an active institute is required');
  }
  return req.auth as OwnerAuthContext;
}

export function requireOwnerContext(req: Request, _res: Response, next: NextFunction): void {
  getOwnerAuth(req);
  next();
}

export async function requireStudentContext(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  if (req.auth.role !== 'STUDENT' || !req.auth.instituteId) {
    throw new AppError(403, 'FORBIDDEN', 'Student access with an active institute is required');
  }

  const student = await StudentModel.findOne({
    userId: req.auth.userId,
    instituteId: req.auth.instituteId
  })
    .select('_id branchId classBatchId studentCode fullName enrollmentStatus')
    .lean();

  if (!student) {
    throw new AppError(403, 'STUDENT_PROFILE_NOT_LINKED', 'Student profile not found for this account');
  }

  if (student.enrollmentStatus === 'DROPPED' || student.enrollmentStatus === 'INACTIVE') {
    throw new AppError(403, 'STUDENT_ENROLLMENT_INACTIVE', 'Student enrollment is inactive');
  }

  req.studentAuth = {
    ...req.auth,
    role: 'STUDENT',
    instituteId: req.auth.instituteId,
    studentId: student._id.toString(),
    branchId: student.branchId.toString(),
    classBatchId: student.classBatchId ? student.classBatchId.toString() : null,
    studentCode: student.studentCode,
    name: student.fullName
  };

  next();
}

export function getStudentAuth(req: Request): StudentAuthContext {
  if (!req.studentAuth) {
    throw new AppError(403, 'FORBIDDEN', 'Student context is required');
  }
  return req.studentAuth;
}

export async function requireParentContext(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  if (req.auth.role !== 'PARENT' || !req.auth.instituteId) {
    throw new AppError(403, 'FORBIDDEN', 'Parent access with an active institute is required');
  }

  const links = await GuardianLinkModel.find({
    instituteId: req.auth.instituteId,
    parentUserId: req.auth.userId,
    status: 'ACTIVE'
  })
    .select('studentId')
    .lean();

  if (links.length === 0) {
    throw new AppError(
      403,
      'PARENT_NO_LINKED_STUDENTS',
      'No active students are linked to this parent account'
    );
  }

  req.parentAuth = {
    ...req.auth,
    role: 'PARENT',
    instituteId: req.auth.instituteId,
    linkedStudentIds: links.map((l) => l.studentId.toString())
  };

  next();
}

export function getParentAuth(req: Request): ParentAuthContext {
  if (!req.parentAuth) {
    throw new AppError(403, 'FORBIDDEN', 'Parent context is required');
  }
  return req.parentAuth;
}

export async function requirePortalContext(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }

  if (req.auth.role === 'STUDENT') {
    await requireStudentContext(req, res, () => {
      req.portalAuth = req.studentAuth;
      next();
    });
    return;
  }

  if (req.auth.role === 'PARENT') {
    await requireParentContext(req, res, () => {
      req.portalAuth = req.parentAuth;
      next();
    });
    return;
  }

  throw new AppError(403, 'FORBIDDEN', 'Student or Parent portal access is required');
}

export function getPortalAuth(req: Request): PortalAuthContext {
  if (!req.portalAuth) {
    throw new AppError(403, 'FORBIDDEN', 'Portal context is required');
  }
  return req.portalAuth;
}

export async function assertParentChildAccess(
  auth: ParentAuthContext,
  studentId: string
): Promise<{
  instituteId: string;
  studentId: string;
  branchId: string;
  classBatchId: string | null;
  studentCode: string;
  fullName: string;
  relationship: string;
}> {
  assertValidObjectId(studentId, 'studentId');

  const link = await GuardianLinkModel.findOne({
    instituteId: auth.instituteId,
    parentUserId: auth.userId,
    studentId,
    status: 'ACTIVE'
  })
    .select('relationship')
    .lean();

  if (!link) {
    throw new AppError(
      403,
      'PARENT_CHILD_ACCESS_DENIED',
      'You do not have access to this student record'
    );
  }

  const student = await StudentModel.findOne({
    _id: studentId,
    instituteId: auth.instituteId
  })
    .select('_id branchId classBatchId studentCode fullName enrollmentStatus')
    .lean();

  if (!student) {
    throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found in this institute');
  }

  if (student.enrollmentStatus === 'DROPPED' || student.enrollmentStatus === 'INACTIVE') {
    throw new AppError(403, 'STUDENT_ENROLLMENT_INACTIVE', 'Student enrollment is inactive');
  }

  return {
    instituteId: auth.instituteId,
    studentId: student._id.toString(),
    branchId: student.branchId.toString(),
    classBatchId: student.classBatchId ? student.classBatchId.toString() : null,
    studentCode: student.studentCode,
    fullName: student.fullName,
    relationship: link.relationship
  };
}

export function assertValidObjectId(id: string, fieldName = 'id'): mongoose.Types.ObjectId {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(400, 'INVALID_IDENTIFIER', `Invalid identifier for ${fieldName}`);
  }
  return new mongoose.Types.ObjectId(id);
}

export async function requireTeacherContext(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  if (!req.auth) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  if (req.auth.role !== 'TEACHER' || !req.auth.instituteId) {
    throw new AppError(403, 'FORBIDDEN', 'Teacher access with an active institute is required');
  }

  const profile = await TeacherProfileModel.findOne({
    userId: req.auth.userId,
    instituteId: req.auth.instituteId
  })
    .select('_id branchIds status')
    .lean();

  if (!profile) {
    throw new AppError(
      403,
      'TEACHER_PROFILE_NOT_LINKED',
      'Teacher profile not found for this account'
    );
  }

  if (profile.status !== 'ACTIVE') {
    throw new AppError(403, 'TEACHER_INACTIVE', 'Teacher account is inactive');
  }

  const activeAssignments = await TeacherAssignmentModel.find({
    instituteId: req.auth.instituteId,
    teacherId: profile._id,
    status: 'ACTIVE'
  })
    .select('_id branchId classBatchId subjectId')
    .lean();

  req.teacherAuth = {
    ...req.auth,
    role: 'TEACHER',
    instituteId: req.auth.instituteId,
    teacherId: profile._id.toString(),
    branchIds: profile.branchIds.map((b) => b.toString()),
    assignments: activeAssignments.map((a) => ({
      assignmentId: a._id.toString(),
      branchId: a.branchId.toString(),
      classBatchId: a.classBatchId.toString(),
      subjectId: a.subjectId.toString()
    }))
  };

  next();
}

export function getTeacherAuth(req: Request): TeacherAuthContext {
  if (!req.teacherAuth) {
    throw new AppError(403, 'FORBIDDEN', 'Teacher context is required');
  }
  return req.teacherAuth;
}

export function assertTeacherAssignmentAccess(
  auth: TeacherAuthContext,
  params: { classBatchId: string; subjectId: string; branchId?: string }
): TeacherAssignmentScope {
  assertValidObjectId(params.classBatchId, 'classBatchId');
  assertValidObjectId(params.subjectId, 'subjectId');
  if (params.branchId) {
    assertValidObjectId(params.branchId, 'branchId');
  }

  const match = auth.assignments.find(
    (a) =>
      a.classBatchId === params.classBatchId &&
      a.subjectId === params.subjectId &&
      (!params.branchId || a.branchId === params.branchId)
  );

  if (!match) {
    throw new AppError(
      403,
      'TEACHER_ASSIGNMENT_DENIED',
      'You are not assigned to teach this subject in the selected class/batch'
    );
  }

  return match;
}

/**
 * Verifies that branchId exists and belongs to the authenticated institute.
 * Never reveals whether a branch exists in another institute.
 */
export async function assertInstituteBranch(
  instituteId: string,
  branchId: string,
  options?: { requireActive?: boolean; session?: mongoose.ClientSession | null }
): Promise<IBranch> {
  assertValidObjectId(branchId, 'branchId');
  const branch = await BranchModel.findOne({ _id: branchId, instituteId })
    .session(options?.session ?? null)
    .lean();

  if (!branch) {
    throw new AppError(404, 'BRANCH_NOT_FOUND', 'Branch not found in your institute');
  }

  if (options?.requireActive && branch.status !== 'ACTIVE') {
    throw new AppError(
      409,
      'BRANCH_ARCHIVED',
      'Cannot create or assign active operations in an archived branch'
    );
  }

  return branch;
}
