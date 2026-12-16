import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { getOwnerAuth, requireOwnerContext } from '../../middleware/authorize.js';
import { AppError } from '../../middleware/errorHandler.js';
import {
  getValidatedBody,
  getValidatedParams,
  getValidatedQuery,
  validateRequest
} from '../../middleware/validate.js';
import {
  buildImportCredentialsCsv,
  buildImportErrorCsv,
  confirmImportJob,
  createImportPreview,
  generateImportTemplate,
  getImportJob,
  updateImportMapping
} from './import.service.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }
});

const templateQuerySchema = z.object({
  format: z.enum(['csv', 'xlsx']).optional().default('csv'),
  importType: z.enum(['STUDENT', 'TEACHER']).optional().default('STUDENT')
});

const previewBodySchema = z.object({
  branchId: z.string().min(1),
  defaultClassBatchId: z.string().optional(),
  importType: z.enum(['STUDENT', 'TEACHER']).optional().default('STUDENT'),
  mode: z.enum(['TEMPLATE', 'FLEXIBLE_MAPPING']).optional().default('FLEXIBLE_MAPPING'),
  importBehavior: z.enum(['CREATE_ONLY', 'UPDATE_EXISTING']).optional().default('CREATE_ONLY'),
  columnMapping: z.string().optional()
});

const updateMappingSchema = z.object({
  columnMapping: z.record(z.string(), z.string()),
  importBehavior: z.enum(['CREATE_ONLY', 'UPDATE_EXISTING']).optional()
});

const confirmBodySchema = z.object({
  jobId: z.string().min(1)
});

const jobParamsSchema = z.object({
  jobId: z.string().min(1)
});

export const importRouter = Router();

importRouter.use(authenticate, requireOwnerContext);

importRouter.get(
  '/template',
  validateRequest({ query: templateQuerySchema }),
  async (req, res) => {
    const query = getValidatedQuery<z.infer<typeof templateQuerySchema>>(req);
    const template = await generateImportTemplate(query.format, query.importType);
    res.setHeader('Content-Type', template.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${template.fileName}"`);
    res.status(200).send(template.data);
  }
);

importRouter.post('/preview', upload.single('file'), async (req, res) => {
  const auth = getOwnerAuth(req);
  if (!req.file) {
    throw new AppError(400, 'FILE_REQUIRED', 'Spreadsheet file (.csv or .xlsx) is required');
  }

  const parsedBody = previewBodySchema.parse(req.body);
  let parsedMapping: Record<string, string> | undefined;
  if (parsedBody.columnMapping) {
    try {
      const rawJson: unknown = JSON.parse(parsedBody.columnMapping);
      parsedMapping = z.record(z.string(), z.string()).parse(rawJson);
    } catch {
      throw new AppError(400, 'INVALID_COLUMN_MAPPING', 'columnMapping must be valid JSON object');
    }
  }

  const preview = await createImportPreview({
    instituteId: auth.instituteId,
    actorUserId: auth.userId,
    actorRole: 'OWNER',
    importType: parsedBody.importType,
    branchId: parsedBody.branchId,
    defaultClassBatchId: parsedBody.defaultClassBatchId,
    mode: parsedBody.mode,
    importBehavior: parsedBody.importBehavior,
    columnMapping: parsedMapping,
    file: req.file
  });

  res.status(201).json({ success: true, data: preview });
});

importRouter.patch(
  '/:jobId/mapping',
  validateRequest({ params: jobParamsSchema, body: updateMappingSchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const params = getValidatedParams<z.infer<typeof jobParamsSchema>>(req);
    const body = getValidatedBody<z.infer<typeof updateMappingSchema>>(req);
    const updated = await updateImportMapping({
      instituteId: auth.instituteId,
      actorUserId: auth.userId,
      actorRole: 'OWNER',
      jobId: params.jobId,
      columnMapping: body.columnMapping,
      importBehavior: body.importBehavior
    });
    res.status(200).json({ success: true, data: updated });
  }
);

importRouter.post(
  '/confirm',
  validateRequest({ body: confirmBodySchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const body = getValidatedBody<z.infer<typeof confirmBodySchema>>(req);
    const idempotencyKey = req.header('Idempotency-Key') ?? req.header('idempotency-key');
    const result = await confirmImportJob({
      instituteId: auth.instituteId,
      actorUserId: auth.userId,
      actorRole: 'OWNER',
      jobId: body.jobId,
      idempotencyKey
    });
    res.status(result.statusCode).json(result.body);
  }
);

importRouter.get(
  '/:jobId',
  validateRequest({ params: jobParamsSchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const params = getValidatedParams<z.infer<typeof jobParamsSchema>>(req);
    const job = await getImportJob(auth.instituteId, params.jobId);
    res.status(200).json({ success: true, data: job });
  }
);

importRouter.get(
  '/:jobId/errors.csv',
  validateRequest({ params: jobParamsSchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const params = getValidatedParams<z.infer<typeof jobParamsSchema>>(req);
    const csv = await buildImportErrorCsv(auth.instituteId, params.jobId);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="import-errors-${params.jobId}.csv"`
    );
    res.status(200).send(csv);
  }
);

importRouter.get(
  '/:jobId/credentials.csv',
  validateRequest({ params: jobParamsSchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const params = getValidatedParams<z.infer<typeof jobParamsSchema>>(req);
    const csv = await buildImportCredentialsCsv({
      instituteId: auth.instituteId,
      actorUserId: auth.userId,
      jobId: params.jobId
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="import-credentials-${params.jobId}.csv"`
    );
    res.status(200).send(csv);
  }
);
