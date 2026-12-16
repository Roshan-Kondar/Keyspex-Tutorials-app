import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { getOwnerAuth, requireOwnerContext } from '../../middleware/authorize.js';
import {
  getValidatedBody,
  getValidatedParams,
  getValidatedQuery,
  validateRequest
} from '../../middleware/validate.js';
import { ACCOUNT_STATUSES } from '../../models/enums.js';
import {
  assignTeacherSubjects,
  createTeacher,
  getTeacherDetail,
  listTeachers,
  removeTeacherAssignment,
  resetTeacherCredentials,
  updateTeacher
} from './teacher.service.js';

const listQuerySchema = z.object({
  branchId: z.string().optional().default('ALL'),
  status: z.enum([...ACCOUNT_STATUSES, 'ALL']).optional().default('ALL'),
  search: z.string().trim().max(100).optional()
});

const teacherParamsSchema = z.object({
  teacherId: z.string().min(1)
});

const assignmentParamsSchema = z.object({
  teacherId: z.string().min(1),
  assignmentId: z.string().min(1)
});

const createTeacherSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.email(),
  phone: z.string().trim().min(7).max(20).optional(),
  qualification: z.string().trim().max(160).optional(),
  branchIds: z.array(z.string().min(1)).min(1),
  temporaryPassword: z.string().min(8).max(128).optional()
});

const updateTeacherSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().min(7).max(20).optional(),
  qualification: z.string().trim().max(160).optional(),
  branchIds: z.array(z.string().min(1)).min(1).optional(),
  status: z.enum(ACCOUNT_STATUSES).optional()
});

const assignSchema = z.object({
  assignments: z
    .array(
      z.object({
        branchId: z.string().min(1),
        classBatchId: z.string().min(1),
        subjectId: z.string().min(1)
      })
    )
    .min(1)
});

export const teacherRouter = Router();

teacherRouter.use(authenticate, requireOwnerContext);

teacherRouter.get('/', validateRequest({ query: listQuerySchema }), async (req, res) => {
  const auth = getOwnerAuth(req);
  const query = getValidatedQuery<z.infer<typeof listQuerySchema>>(req);
  const teachers = await listTeachers({
    instituteId: auth.instituteId,
    branchId: query.branchId,
    status: query.status,
    search: query.search
  });
  res.status(200).json({ success: true, data: teachers });
});

teacherRouter.post('/', validateRequest({ body: createTeacherSchema }), async (req, res) => {
  const auth = getOwnerAuth(req);
  const body = getValidatedBody<z.infer<typeof createTeacherSchema>>(req);
  const result = await createTeacher({
    instituteId: auth.instituteId,
    actorUserId: auth.userId,
    ...body
  });
  res.status(201).json({ success: true, data: result });
});

teacherRouter.get(
  '/:teacherId',
  validateRequest({ params: teacherParamsSchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const params = getValidatedParams<z.infer<typeof teacherParamsSchema>>(req);
    const teacher = await getTeacherDetail(auth.instituteId, params.teacherId);
    res.status(200).json({ success: true, data: teacher });
  }
);

teacherRouter.patch(
  '/:teacherId',
  validateRequest({ params: teacherParamsSchema, body: updateTeacherSchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const params = getValidatedParams<z.infer<typeof teacherParamsSchema>>(req);
    const body = getValidatedBody<z.infer<typeof updateTeacherSchema>>(req);
    const teacher = await updateTeacher({
      instituteId: auth.instituteId,
      actorUserId: auth.userId,
      teacherId: params.teacherId,
      ...body
    });
    res.status(200).json({ success: true, data: teacher });
  }
);

teacherRouter.post(
  '/:teacherId/credentials',
  validateRequest({ params: teacherParamsSchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const params = getValidatedParams<z.infer<typeof teacherParamsSchema>>(req);
    const data = await resetTeacherCredentials({
      instituteId: auth.instituteId,
      actorUserId: auth.userId,
      teacherId: params.teacherId
    });
    res.status(200).json({ success: true, data });
  }
);

teacherRouter.post(
  '/:teacherId/assignments',
  validateRequest({ params: teacherParamsSchema, body: assignSchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const params = getValidatedParams<z.infer<typeof teacherParamsSchema>>(req);
    const body = getValidatedBody<z.infer<typeof assignSchema>>(req);
    const updated = await assignTeacherSubjects({
      instituteId: auth.instituteId,
      actorUserId: auth.userId,
      teacherId: params.teacherId,
      assignments: body.assignments
    });
    res.status(201).json({ success: true, data: updated });
  }
);

teacherRouter.delete(
  '/:teacherId/assignments/:assignmentId',
  validateRequest({ params: assignmentParamsSchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const params = getValidatedParams<z.infer<typeof assignmentParamsSchema>>(req);
    const updated = await removeTeacherAssignment({
      instituteId: auth.instituteId,
      actorUserId: auth.userId,
      teacherId: params.teacherId,
      assignmentId: params.assignmentId
    });
    res.status(200).json({ success: true, data: updated });
  }
);
