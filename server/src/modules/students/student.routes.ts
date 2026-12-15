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
import { ENROLLMENT_STATUSES } from '../../models/enums.js';
import { importRouter } from '../imports/import.routes.js';
import {
  createStudent,
  getStudentDetail,
  issueParentCredentials,
  issueStudentCredentials,
  listStudents,
  updateStudent
} from './student.service.js';

const listStudentsQuerySchema = z.object({
  branchId: z.string().optional(),
  classBatchId: z.string().optional(),
  enrollmentStatus: z.enum([...ENROLLMENT_STATUSES, 'ALL']).optional().default('ALL'),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20)
});

const studentParamsSchema = z.object({
  studentId: z.string().min(1)
});

const createStudentSchema = z.object({
  branchId: z.string().min(1),
  classBatchId: z.string().nullable().optional(),
  studentCode: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .regex(/^[A-Za-z0-9_-]+$/, 'Student code must be alphanumeric (- or _ allowed)')
    .optional(),
  fullName: z.string().trim().min(2).max(140),
  phone: z.string().trim().min(7).max(20),
  email: z.email().optional(),
  guardianName: z.string().trim().min(2).max(140),
  guardianPhone: z.string().trim().min(7).max(20),
  guardianRelation: z.string().trim().max(40).optional(),
  enrollmentStatus: z.enum(ENROLLMENT_STATUSES).optional(),
  admissionDate: z.coerce.date().optional(),
  notes: z.string().trim().max(1000).optional()
});

const updateStudentSchema = z.object({
  branchId: z.string().min(1).optional(),
  classBatchId: z.string().nullable().optional(),
  fullName: z.string().trim().min(2).max(140).optional(),
  phone: z.string().trim().min(7).max(20).optional(),
  email: z.email().optional(),
  guardianName: z.string().trim().min(2).max(140).optional(),
  guardianPhone: z.string().trim().min(7).max(20).optional(),
  guardianRelation: z.string().trim().max(40).optional(),
  enrollmentStatus: z.enum(ENROLLMENT_STATUSES).optional(),
  admissionDate: z.coerce.date().optional(),
  notes: z.string().trim().max(1000).optional()
});

const issueCredentialsSchema = z.object({
  sendVia: z.enum(['NONE', 'SMS', 'WHATSAPP']).optional().default('NONE')
});

export const studentRouter = Router();

// Mount import endpoints BEFORE /:studentId so /import/* is not captured as a studentId
studentRouter.use('/import', importRouter);

studentRouter.use(authenticate, requireOwnerContext);

studentRouter.get(
  '/',
  validateRequest({ query: listStudentsQuerySchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const query = getValidatedQuery<z.infer<typeof listStudentsQuerySchema>>(req);
    const data = await listStudents({
      instituteId: auth.instituteId,
      ...query
    });
    res.status(200).json({ success: true, data });
  }
);

studentRouter.post(
  '/',
  validateRequest({ body: createStudentSchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const body = getValidatedBody<z.infer<typeof createStudentSchema>>(req);
    const student = await createStudent({
      instituteId: auth.instituteId,
      actorUserId: auth.userId,
      ...body
    });
    res.status(201).json({ success: true, data: student });
  }
);

studentRouter.get(
  '/:studentId',
  validateRequest({ params: studentParamsSchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const params = getValidatedParams<z.infer<typeof studentParamsSchema>>(req);
    const detail = await getStudentDetail(auth.instituteId, params.studentId);
    res.status(200).json({ success: true, data: detail });
  }
);

studentRouter.patch(
  '/:studentId',
  validateRequest({ params: studentParamsSchema, body: updateStudentSchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const params = getValidatedParams<z.infer<typeof studentParamsSchema>>(req);
    const body = getValidatedBody<z.infer<typeof updateStudentSchema>>(req);
    const updated = await updateStudent({
      instituteId: auth.instituteId,
      actorUserId: auth.userId,
      studentId: params.studentId,
      ...body
    });
    res.status(200).json({ success: true, data: updated });
  }
);

studentRouter.post(
  '/:studentId/credentials',
  validateRequest({ params: studentParamsSchema, body: issueCredentialsSchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const params = getValidatedParams<z.infer<typeof studentParamsSchema>>(req);
    const body = getValidatedBody<z.infer<typeof issueCredentialsSchema>>(req);
    const data = await issueStudentCredentials({
      instituteId: auth.instituteId,
      actorUserId: auth.userId,
      studentId: params.studentId,
      sendVia: body.sendVia
    });
    res.status(200).json({ success: true, data });
  }
);

studentRouter.post(
  '/:studentId/parent-credentials',
  validateRequest({ params: studentParamsSchema, body: issueCredentialsSchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const params = getValidatedParams<z.infer<typeof studentParamsSchema>>(req);
    const body = getValidatedBody<z.infer<typeof issueCredentialsSchema>>(req);
    const data = await issueParentCredentials({
      instituteId: auth.instituteId,
      actorUserId: auth.userId,
      studentId: params.studentId,
      sendVia: body.sendVia
    });
    res.status(200).json({ success: true, data });
  }
);