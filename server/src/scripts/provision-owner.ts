import argon2 from 'argon2';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { loadEnv } from '../config/env.js';
import { UserModel } from '../models/User.js';
import { provisionOwnerAccount } from '../modules/auth/auth.service.js';

/**
 * CLI bootstrap utility for Super Admin to provision an Owner account,
 * Institute, and initial Branch without exposing public Owner self-signup.
 */
async function main() {
  const env = loadEnv();
  await connectDatabase(env.MONGODB_URI);

  const superAdminEmail = process.env.SUPER_ADMIN_EMAIL ?? 'superadmin@keyspex.local';
  const superAdminPassword = process.env.SUPER_ADMIN_PASSWORD ?? 'ChangeMeSuperAdmin!2026';

  let superAdmin = await UserModel.findOne({ email: superAdminEmail.toLowerCase() });
  if (!superAdmin) {
    const passwordHash = await argon2.hash(superAdminPassword, { type: argon2.argon2id });
    superAdmin = await UserModel.create({
      name: 'Keyspex Super Admin',
      email: superAdminEmail.toLowerCase(),
      passwordHash,
      role: 'SUPER_ADMIN',
      instituteId: null,
      status: 'ACTIVE'
    });
  }

  const ownerEmail = process.env.PROVISION_OWNER_EMAIL ?? 'owner@keyspex.local';
  const ownerPassword = process.env.PROVISION_OWNER_PASSWORD ?? 'OwnerStrongPass!2026';
  const ownerName = process.env.PROVISION_OWNER_NAME ?? 'Keyspex Owner';
  const instituteName = process.env.PROVISION_INSTITUTE_NAME ?? 'Keyspex Tutorials';

  const existingOwner = await UserModel.findOne({ email: ownerEmail.toLowerCase() });
  if (existingOwner) {
    console.warn(`Owner ${ownerEmail} already exists — skipping creation.`);
    await disconnectDatabase();
    return;
  }

  const result = await provisionOwnerAccount({
    actorUserId: superAdmin._id.toString(),
    ownerName,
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

  console.warn(
    `Provisioned Owner (${result.owner.email}) for ${result.institute.name} with branch ${result.initialBranch?.code ?? 'none'}`
  );
  await disconnectDatabase();
}

main().catch(async (err) => {
  console.error(err);
  await disconnectDatabase();
  process.exit(1);
});
