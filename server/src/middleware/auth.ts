import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { getEnv } from '../config/env.js';
import { InstituteModel } from '../models/Institute.js';
import { UserModel } from '../models/User.js';
import { AppError } from './errorHandler.js';

interface AccessTokenPayload {
  sub: string;
  typ: string;
}

function isAccessTokenPayload(value: unknown): value is AccessTokenPayload {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as AccessTokenPayload).sub === 'string' &&
    (value as AccessTokenPayload).typ === 'access'
  );
}

/**
 * Verifies the Bearer access token and hydrates req.auth from authoritative
 * database records so deactivated accounts or institutes are rejected immediately.
 */
export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication token is required');
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication token is required');
  }

  let decoded: unknown;
  try {
    decoded = jwt.verify(token, getEnv().JWT_ACCESS_SECRET);
  } catch {
    throw new AppError(401, 'INVALID_TOKEN', 'Authentication token is invalid or expired');
  }

  if (!isAccessTokenPayload(decoded)) {
    throw new AppError(401, 'INVALID_TOKEN', 'Malformed authentication token');
  }

  const user = await UserModel.findById(decoded.sub).lean();
  if (!user || user.status !== 'ACTIVE') {
    throw new AppError(401, 'ACCOUNT_INACTIVE', 'Account is inactive or no longer exists');
  }

  if (user.instituteId) {
    const institute = await InstituteModel.findById(user.instituteId).select('status').lean();
    if (!institute || institute.status !== 'ACTIVE') {
      throw new AppError(403, 'INSTITUTE_INACTIVE', 'Institute account is inactive');
    }
  }

  req.auth = {
    userId: user._id.toString(),
    role: user.role,
    instituteId: user.instituteId ? user.instituteId.toString() : null,
    email: user.email,
    loginId: user.loginId,
    name: user.name
  };

  next();
}
