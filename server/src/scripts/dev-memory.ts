import argon2 from 'argon2';
import os from 'node:os';
import { createApp } from '../app.js';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { loadEnv } from '../config/env.js';
import { logger } from '../config/logger.js';
import { GuardianLinkModel } from '../models/GuardianLink.js';
import { InstituteModel } from '../models/Institute.js';
import { StudentModel } from '../models/Student.js';
import { UserModel } from '../models/User.js';
import { provisionOwnerAccount } from '../modules/auth/auth.service.js';
import { createStudent } from '../modules/students/student.service.js';
import { encryptCredentialSecret } from '../utils/credentialVault.js';

/**
 * Development-only launcher using an in-memory MongoDB replica set so the
 * Express API and Expo mobile/web client can run without an external cluster.
 * Provisions only the 3 default login accounts (Owner, Student, Parent) so every
 * portal can sign in immediately, without seeding fake operational demo data.
 */
function getLanAddresses(): { name: string; address: string }[] {
  const nets = os.networkInterfaces();
  const results: { name: string; address: string }[] = [];
  for (const [name, entries] of Object.entries(nets)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family === 'IPv4' && !entry.internal && !entry.address.startsWith('169.254.')) {
        results.push({ name, address: entry.address });
      }
    }
  }
  return results.sort((a, b) => {
    const aVirtual = /vmware|virtual|vbox|docker|vethernet|wsl/i.test(a.name) ? 1 : 0;
    const bVirtual = /vmware|virtual|vbox|docker|vethernet|wsl/i.test(b.name) ? 1 : 0;
    return aVirtual - bVirtual;
  });
}

async function seedDefaultPortalAccounts(params: {
  instituteId: string;
  ownerUserId: string;
  branchId: string;
  studentPassword: string;
  parentPassword: string;
}) {
  const defaultStudent = await createStudent({
    instituteId: params.instituteId,
    actorUserId: params.ownerUserId,
    branchId: params.branchId,
    studentCode: 'KSPX-0001',
    fullName: 'Student Account',
    phone: '+919000000001',
    guardianName: 'Parent Account',
    guardianPhone: '+919000000002',
    guardianRelation: 'Guardian'
  });

  const [studentPassHash, parentPassHash] = await Promise.all([
    argon2.hash(params.studentPassword, { type: argon2.argon2id }),
    argon2.hash(params.parentPassword, { type: argon2.argon2id })
  ]);

  const [studentUser, parentUser] = await Promise.all([
    UserModel.create({
      name: defaultStudent.fullName,
      loginId: defaultStudent.studentCode,
      phone: defaultStudent.phone,
      passwordHash: studentPassHash,
      encryptedPassword: encryptCredentialSecret(params.studentPassword),
      role: 'STUDENT',
      instituteId: params.instituteId,
      status: 'ACTIVE',
      mustChangePassword: false
    }),
    UserModel.create({
      name: defaultStudent.guardianName,
      loginId: 'KSPX-P-0001',
      phone: defaultStudent.guardianPhone,
      passwordHash: parentPassHash,
      encryptedPassword: encryptCredentialSecret(params.parentPassword),
      role: 'PARENT',
      instituteId: params.instituteId,
      status: 'ACTIVE',
      mustChangePassword: false
    })
  ]);

  await Promise.all([
    StudentModel.updateOne({ _id: defaultStudent.id }, { $set: { userId: studentUser._id } }),
    InstituteModel.updateOne(
      { _id: params.instituteId },
      { $max: { studentCodeNextSeq: 2, parentCodeNextSeq: 2 } }
    ),
    GuardianLinkModel.create({
      instituteId: params.instituteId,
      parentUserId: parentUser._id,
      studentId: defaultStudent.id,
      relationship: 'Guardian',
      verifiedAt: new Date(),
      status: 'ACTIVE'
    })
  ]);
}

async function startInMemoryDevServer() {
  const { MongoMemoryReplSet } = await import('mongodb-memory-server');
  const replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1 }
  });

  const env = loadEnv({
    NODE_ENV: 'development',
    MONGODB_URI: replSet.getUri(),
    JWT_ACCESS_SECRET:
      process.env.JWT_ACCESS_SECRET ?? 'dev-memory-access-secret-minimum-32-chars',
    JWT_REFRESH_SECRET:
      process.env.JWT_REFRESH_SECRET ?? 'dev-memory-refresh-secret-minimum-32-chars',
    CORS_ALLOWED_ORIGINS:
      process.env.CORS_ALLOWED_ORIGINS ??
      'http://localhost:8081,http://127.0.0.1:8081,http://localhost:19006,http://localhost:3000',
    UPI_MERCHANT_VPA: process.env.UPI_MERCHANT_VPA ?? '',
    UPI_MERCHANT_NAME:
      process.env.UPI_MERCHANT_NAME ?? process.env.PROVISION_INSTITUTE_NAME ?? 'Keyspex Tutorials'
  });

  await connectDatabase(env.MONGODB_URI);

  const superAdminEmail = process.env.SUPER_ADMIN_EMAIL ?? 'superadmin@keyspex.local';
  const superAdminPassword = process.env.SUPER_ADMIN_PASSWORD ?? 'ChangeMeSuperAdmin!2026';

  const superAdminHash = await argon2.hash(superAdminPassword, {
    type: argon2.argon2id
  });
  const superAdmin = await UserModel.create({
    name: 'Keyspex Super Admin',
    email: superAdminEmail.toLowerCase(),
    passwordHash: superAdminHash,
    role: 'SUPER_ADMIN',
    instituteId: null,
    status: 'ACTIVE'
  });

  const ownerEmail = process.env.PROVISION_OWNER_EMAIL ?? 'owner@keyspex.local';
  const ownerPassword = process.env.PROVISION_OWNER_PASSWORD ?? 'OwnerStrongPass!2026';
  const studentPassword = process.env.DEMO_STUDENT_PASSWORD ?? 'StudentPass!2026';
  const parentPassword = process.env.DEMO_PARENT_PASSWORD ?? 'ParentPass!2026';
  const instituteName = process.env.PROVISION_INSTITUTE_NAME ?? 'Keyspex Tutorials';

  const provisioned = await provisionOwnerAccount({
    actorUserId: superAdmin._id.toString(),
    ownerName: process.env.PROVISION_OWNER_NAME ?? 'Institute Owner',
    ownerEmail,
    password: ownerPassword,
    instituteName,
    instituteAddress: process.env.PROVISION_INSTITUTE_ADDRESS ?? '',
    initialBranch: {
      name: process.env.PROVISION_BRANCH_NAME ?? 'Main Branch',
      code: process.env.PROVISION_BRANCH_CODE ?? 'MAIN',
      address: process.env.PROVISION_BRANCH_ADDRESS ?? 'Main Campus',
      city: process.env.PROVISION_BRANCH_CITY ?? ''
    }
  });

  if (provisioned.initialBranch) {
    await seedDefaultPortalAccounts({
      instituteId: provisioned.institute.id,
      ownerUserId: provisioned.owner.id,
      branchId: provisioned.initialBranch.id,
      studentPassword,
      parentPassword
    });
  }

  const app = createApp();
  const server = app.listen(env.PORT, env.HOST, () => {
    logger.info({ port: env.PORT, host: env.HOST }, 'Keyspex Tutorials dev:memory API listening');
    const lanIps = getLanAddresses();
    console.warn('\n============================================================');
    console.warn('Keyspex Tutorials Dev API running (in-memory MongoDB — clean state)');
    console.warn(`Local URL:     http://localhost:${env.PORT}/api/v1/health`);
    for (const net of lanIps.slice(0, 3)) {
      console.warn(`LAN (${net.name}): http://${net.address}:${env.PORT}/api/v1`);
    }
    console.warn(`Owner Login:   ${ownerEmail} / ${ownerPassword}`);
    console.warn(`Student Login: KSPX-0001 / ${studentPassword}`);
    console.warn(`Parent Login:  KSPX-P-0001 / ${parentPassword}`);
    console.warn('Branch:        Main Branch (MAIN)');
    console.warn('Note:          In-memory data resets when this process stops.');
    console.warn('============================================================\n');
  });

  const shutdown = async () => {
    server.close(async () => {
      await disconnectDatabase();
      await replSet.stop();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => {
    void shutdown();
  });
  process.on('SIGTERM', () => {
    void shutdown();
  });
}

startInMemoryDevServer().catch((err) => {
  console.error('Failed to start dev:memory server:', err);
  process.exit(1);
});
