import argon2 from 'argon2';
import crypto from 'node:crypto';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { runInTransaction } from '../../config/db.js';
import { getEnv } from '../../config/env.js';
import { AppError } from '../../middleware/errorHandler.js';
import { BranchModel } from '../../models/Branch.js';
import { InstituteModel } from '../../models/Institute.js';
import { RefreshTokenModel } from '../../models/RefreshToken.js';
import { UserModel } from '../../models/User.js';
import { encryptCredentialSecret } from '../../utils/credentialVault.js';
import { recordAuditLog } from '../audit/audit.service.js';

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function signAccessToken(userId: string): string {
  const env = getEnv();
  const options: SignOptions = {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions['expiresIn']
  };
  return jwt.sign({ sub: userId, typ: 'access' }, env.JWT_ACCESS_SECRET, options);
}

function generateRefreshToken(): { raw: string; hash: string } {
  const raw = crypto.randomBytes(48).toString('base64url');
  return { raw, hash: hashToken(raw) };
}

export interface ProvisionOwnerInput {
  actorUserId: string;
  ownerName: string;
  ownerEmail: string;
  ownerPhone?: string;
  password: string;
  instituteName: string;
  instituteAddress?: string;
  initialBranch?: {
    name: string;
    code: string;
    address: string;
    city?: string;
    phone?: string;
  };
}

export async function provisionOwnerAccount(input: ProvisionOwnerInput) {
  const normalizedEmail = input.ownerEmail.trim().toLowerCase();
  const existingUser = await UserModel.exists({ email: normalizedEmail });
  if (existingUser) {
    throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists');
  }

  const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });

  return runInTransaction(async (session) => {
    const [owner] = await UserModel.create(
      [
        {
          name: input.ownerName.trim(),
          email: normalizedEmail,
          phone: input.ownerPhone?.trim(),
          passwordHash,
          role: 'OWNER',
          instituteId: null,
          status: 'ACTIVE',
          mustChangePassword: false
        }
      ],
      session ? { session } : undefined
    );

    if (!owner) {
      throw new Error('Failed to create owner user');
    }

    const [institute] = await InstituteModel.create(
      [
        {
          name: input.instituteName.trim(),
          ownerUserId: owner._id,
          contactEmail: normalizedEmail,
          contactPhone: input.ownerPhone?.trim(),
          address: input.instituteAddress?.trim(),
          currency: getEnv().DEFAULT_CURRENCY,
          status: 'ACTIVE',
          settings: {
            studentCodePrefix: 'KSPX',
            studentCodeNextSeq: 1,
            parentCodeNextSeq: 1,
            teacherCodeNextSeq: 1,
            duplicateMatchStrategy: 'CODE_OR_PHONE_NAME',
            upiMerchantVpa: getEnv().UPI_MERCHANT_VPA || undefined,
            upiMerchantName: input.instituteName.trim() || getEnv().UPI_MERCHANT_NAME,
            reminderPolicy: {
              enabled: false,
              daysBeforeDue: 3,
              repeatIntervalDays: 7
            }
          }
        }
      ],
      session ? { session } : undefined
    );

    if (!institute) {
      throw new Error('Failed to create institute');
    }

    owner.instituteId = institute._id;
    await owner.save(session ? { session } : undefined);

    let branch = null;
    if (input.initialBranch) {
      const [createdBranch] = await BranchModel.create(
        [
          {
            instituteId: institute._id,
            name: input.initialBranch.name.trim(),
            code: input.initialBranch.code.trim().toUpperCase(),
            address: input.initialBranch.address.trim(),
            city: input.initialBranch.city?.trim(),
            phone: input.initialBranch.phone?.trim(),
            status: 'ACTIVE'
          }
        ],
        session ? { session } : undefined
      );
      branch = createdBranch ?? null;
    }

    await recordAuditLog({
      instituteId: institute._id.toString(),
      branchId: branch ? branch._id.toString() : null,
      actorUserId: input.actorUserId,
      actorRole: 'SUPER_ADMIN',
      action: 'OWNER_PROVISIONED',
      targetType: 'User',
      targetId: owner._id.toString(),
      metadata: {
        instituteId: institute._id.toString(),
        instituteName: institute.name,
        hasInitialBranch: Boolean(branch)
      },
      session
    });

    return {
      owner: {
        id: owner._id.toString(),
        name: owner.name,
        email: owner.email,
        phone: owner.phone,
        role: owner.role,
        instituteId: institute._id.toString(),
        status: owner.status
      },
      institute: {
        id: institute._id.toString(),
        name: institute.name,
        currency: institute.currency,
        status: institute.status
      },
      initialBranch: branch
        ? {
            id: branch._id.toString(),
            name: branch.name,
            code: branch.code,
            status: branch.status
          }
        : null
    };
  });
}

export async function loginWithPassword(identifier: string, password: string) {
  const trimmed = identifier.trim();
  const isEmail = trimmed.includes('@');
  const query = isEmail
    ? { email: trimmed.toLowerCase() }
    : { loginId: trimmed.toUpperCase() };

  const user = await UserModel.findOne(query).select('+passwordHash');

  if (!user) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid login ID/email or password');
  }

  const valid = await argon2.verify(user.passwordHash, password);
  if (!valid) {
    await recordAuditLog({
      instituteId: user.instituteId ? user.instituteId.toString() : null,
      actorUserId: user._id.toString(),
      actorRole: user.role,
      action: 'LOGIN_FAILED',
      targetType: 'User',
      targetId: user._id.toString()
    });
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid login ID/email or password');
  }

  if (user.status !== 'ACTIVE') {
    throw new AppError(403, 'ACCOUNT_INACTIVE', 'Account is inactive or suspended');
  }

  let instituteName: string | null = null;
  let currency = getEnv().DEFAULT_CURRENCY;
  if (user.instituteId) {
    const institute = await InstituteModel.findById(user.instituteId).lean();
    if (!institute || institute.status !== 'ACTIVE') {
      throw new AppError(403, 'INSTITUTE_INACTIVE', 'Institute account is inactive');
    }
    instituteName = institute.name;
    currency = institute.currency;
  }

  const refresh = generateRefreshToken();
  const familyId = crypto.randomUUID();
  const expiresAt = new Date(
    Date.now() + getEnv().JWT_REFRESH_EXPIRES_DAYS * 24 * 60 * 60 * 1000
  );

  await runInTransaction(async (session) => {
    await RefreshTokenModel.create(
      [
        {
          userId: user._id,
          familyId,
          tokenHash: refresh.hash,
          expiresAt
        }
      ],
      session ? { session } : undefined
    );

    user.lastLoginAt = new Date();
    await user.save(session ? { session } : undefined);

    await recordAuditLog({
      instituteId: user.instituteId ? user.instituteId.toString() : null,
      actorUserId: user._id.toString(),
      actorRole: user.role,
      action: 'LOGIN_SUCCESS',
      targetType: 'User',
      targetId: user._id.toString(),
      session
    });
  });

  const accessToken = signAccessToken(user._id.toString());

  return {
    accessToken,
    refreshToken: refresh.raw,
    user: {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
       loginId: user.loginId,
      role: user.role,
      instituteId: user.instituteId ? user.instituteId.toString() : null,
      instituteName,
      currency,
      mustChangePassword: user.mustChangePassword
    }
  };
}

export async function rotateRefreshToken(rawRefreshToken: string) {
  const tokenHash = hashToken(rawRefreshToken);
  const existing = await RefreshTokenModel.findOne({ tokenHash });

  if (!existing) {
    throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Session refresh token is invalid');
  }

  // Reuse / replay detection: if a rotated token is presented again, revoke its entire family.
  if (existing.revokedAt) {
    await RefreshTokenModel.updateMany(
      { familyId: existing.familyId, revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date() } }
    );
    throw new AppError(
      401,
      'REFRESH_TOKEN_REUSED',
      'Session invalidated for security. Please sign in again.'
    );
  }

  if (existing.expiresAt.getTime() <= Date.now()) {
    existing.revokedAt = new Date();
    await existing.save();
    throw new AppError(401, 'REFRESH_TOKEN_EXPIRED', 'Session expired. Please sign in again.');
  }

  const user = await UserModel.findById(existing.userId).lean();
  if (!user || user.status !== 'ACTIVE') {
    throw new AppError(401, 'ACCOUNT_INACTIVE', 'Account is inactive');
  }

  let instituteName: string | null = null;
  let currency = getEnv().DEFAULT_CURRENCY;
  if (user.instituteId) {
    const institute = await InstituteModel.findById(user.instituteId).lean();
    if (!institute || institute.status !== 'ACTIVE') {
      throw new AppError(403, 'INSTITUTE_INACTIVE', 'Institute account is inactive');
    }
    instituteName = institute.name;
    currency = institute.currency;
  }

  const nextRefresh = generateRefreshToken();
  const expiresAt = new Date(
    Date.now() + getEnv().JWT_REFRESH_EXPIRES_DAYS * 24 * 60 * 60 * 1000
  );

  await runInTransaction(async (session) => {
    const updated = await RefreshTokenModel.findOneAndUpdate(
      { _id: existing._id, revokedAt: { $exists: false } },
      {
        $set: {
          revokedAt: new Date(),
          replacedByHash: nextRefresh.hash
        }
      },
      { session: session ?? undefined, returnDocument: 'after' }
    );

    if (!updated) {
      throw new AppError(401, 'REFRESH_TOKEN_REUSED', 'Session already rotated');
    }

    await RefreshTokenModel.create(
      [
        {
          userId: existing.userId,
          familyId: existing.familyId,
          tokenHash: nextRefresh.hash,
          expiresAt
        }
      ],
      session ? { session } : undefined
    );
  });

  const accessToken = signAccessToken(user._id.toString());

  return {
    accessToken,
    refreshToken: nextRefresh.raw,
    user: {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      loginId: user.loginId,
      role: user.role,
      instituteId: user.instituteId ? user.instituteId.toString() : null,
      instituteName,
      currency,
      mustChangePassword: user.mustChangePassword
    }
  };
}

export async function logoutSession(params: {
  userId?: string;
  refreshToken?: string;
  allSessions?: boolean;
}) {
  if (params.allSessions && params.userId) {
    await RefreshTokenModel.updateMany(
      { userId: params.userId, revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date() } }
    );
    return;
  }

  if (params.refreshToken) {
    const tokenHash = hashToken(params.refreshToken);
    await RefreshTokenModel.updateOne(
      { tokenHash, revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date() } }
    );
  }
}

export async function changeUserPassword(params: {
  userId: string;
  currentPassword: string;
  newPassword: string;
}) {
  if (params.currentPassword === params.newPassword) {
    throw new AppError(
      400,
      'SAME_PASSWORD',
      'New password must be different from your current password'
    );
  }

  const user = await UserModel.findById(params.userId).select('+passwordHash');
  if (!user || user.status !== 'ACTIVE') {
    throw new AppError(401, 'ACCOUNT_INACTIVE', 'Account is inactive or no longer exists');
  }

  const valid = await argon2.verify(user.passwordHash, params.currentPassword);
  if (!valid) {
    throw new AppError(401, 'INVALID_CURRENT_PASSWORD', 'Current password is incorrect');
  }

  let instituteName: string | null = null;
  let currency = getEnv().DEFAULT_CURRENCY;
  if (user.instituteId) {
    const institute = await InstituteModel.findById(user.instituteId).lean();
    if (!institute || institute.status !== 'ACTIVE') {
      throw new AppError(403, 'INSTITUTE_INACTIVE', 'Institute account is inactive');
    }
    instituteName = institute.name;
    currency = institute.currency;
  }

  const nextHash = await argon2.hash(params.newPassword, { type: argon2.argon2id });
  const encryptedPassword = encryptCredentialSecret(params.newPassword);
  const refresh = generateRefreshToken();
  const familyId = crypto.randomUUID();
  const expiresAt = new Date(
    Date.now() + getEnv().JWT_REFRESH_EXPIRES_DAYS * 24 * 60 * 60 * 1000
  );

  await runInTransaction(async (session) => {
    user.passwordHash = nextHash;
    user.encryptedPassword = encryptedPassword;
    user.mustChangePassword = false;
    await user.save(session ? { session } : undefined);

    await RefreshTokenModel.updateMany(
      { userId: user._id, revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date() } },
      session ? { session } : undefined
    );

    await RefreshTokenModel.create(
      [
        {
          userId: user._id,
          familyId,
          tokenHash: refresh.hash,
          expiresAt
        }
      ],
      session ? { session } : undefined
    );

    await recordAuditLog({
      instituteId: user.instituteId ? user.instituteId.toString() : null,
      actorUserId: user._id.toString(),
      actorRole: user.role,
      action: 'PASSWORD_CHANGED',
      targetType: 'User',
      targetId: user._id.toString(),
      session
    });
  });

  const accessToken = signAccessToken(user._id.toString());

  return {
    accessToken,
    refreshToken: refresh.raw,
    user: {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      loginId: user.loginId,
      role: user.role,
      instituteId: user.instituteId ? user.instituteId.toString() : null,
      instituteName,
      currency,
      mustChangePassword: false
    }
  };
}