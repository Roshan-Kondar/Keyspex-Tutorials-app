import crypto from 'node:crypto';
import { AppError } from '../middleware/errorHandler.js';
import { IdempotencyRecordModel } from '../models/IdempotencyRecord.js';

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (value && typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      sorted[key] = canonicalize((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
}

export function hashRequestPayload(payload: unknown): string {
  const canonical = JSON.stringify(canonicalize(payload));
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

export async function runIdempotent<T>(params: {
  instituteId: string;
  scope: string;
  idempotencyKey?: string;
  payload: unknown;
  execute: () => Promise<{ statusCode: number; body: T }>;
}): Promise<{ statusCode: number; body: T; replayed: boolean }> {
  const key = params.idempotencyKey?.trim();
  if (!key) {
    const result = await params.execute();
    return { ...result, replayed: false };
  }

  const requestHash = hashRequestPayload(params.payload);
  const existing = await IdempotencyRecordModel.findOne({
    instituteId: params.instituteId,
    scope: params.scope,
    idempotencyKey: key
  }).lean();

  if (existing) {
    if (existing.requestHash !== requestHash) {
      throw new AppError(
        409,
        'IDEMPOTENCY_KEY_CONFLICT',
        'Idempotency-Key was already used with different request parameters'
      );
    }
    return {
      statusCode: existing.statusCode,
      body: existing.responseBody as T,
      replayed: true
    };
  }

  const result = await params.execute();

  try {
    await IdempotencyRecordModel.create({
      instituteId: params.instituteId,
      scope: params.scope,
      idempotencyKey: key,
      requestHash,
      statusCode: result.statusCode,
      responseBody: result.body,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
    });
  } catch (err) {
    // Handle concurrent duplicate race gracefully
    const isDuplicate =
      typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000;
    if (!isDuplicate) {
      throw err;
    }
  }

  return { ...result, replayed: false };
}
