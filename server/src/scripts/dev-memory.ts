import argon2 from 'argon2';
import os from 'node:os';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { loadEnv } from '../config/env.js';
import { logger } from '../config/logger.js';
import { UserModel } from '../models/User.js';
import { createApp } from '../app.js';
import { provisionOwnerAccount } from '../modules/auth/auth.service.js';

/**
 * Development-only launcher using an in-memory MongoDB replica set so the
 * full Express API and Expo mobile/web client can be previewed without Docker
 * or an external MongoDB Atlas cluster. Data resets when the process stops.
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

async function startInMemoryDevServer() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('dev:memory cannot run when NODE_ENV=production');
  }

  const { MongoMemoryReplSet } = await import('mongodb-memory-server');

  const replSet = await MongoMemoryReplSet.create({
    replSet: {
      count: 1,
      storageEngine: 'wiredTiger'
    }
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
    UPI_MERCHANT_VPA: process.env.UPI_MERCHANT_VPA || 'keyspex@icici',
    UPI_MERCHANT_NAME: process.env.UPI_MERCHANT_NAME || 'Keyspex Tutorials'
  });

  await connectDatabase(env.MONGODB_URI);

  const superAdminHash = await argon2.hash('ChangeMeSuperAdmin!2026', {
    type: argon2.argon2id
  });
  const superAdmin = await UserModel.create({
    name: 'Keyspex Super Admin',
    email: 'superadmin@keyspex.local',
    passwordHash: superAdminHash,
    role: 'SUPER_ADMIN',
    instituteId: null,
    status: 'ACTIVE'
  });

  const ownerEmail = process.env.PROVISION_OWNER_EMAIL ?? 'owner@keyspex.local';
  const ownerPassword = process.env.PROVISION_OWNER_PASSWORD ?? 'OwnerStrongPass!2026';

  await provisionOwnerAccount({
    actorUserId: superAdmin._id.toString(),
    ownerName: process.env.PROVISION_OWNER_NAME ?? 'Keyspex Owner',
    ownerEmail,
    password: ownerPassword,
    instituteName: process.env.PROVISION_INSTITUTE_NAME ?? 'Keyspex Tutorials',
    instituteAddress: 'Main Campus, Pune',
    initialBranch: {
      name: 'Main Branch',
      code: 'MAIN',
      address: 'FC Road, Pune',
      city: 'Pune'
    }
  });

  const app = createApp();
  const server = app.listen(env.PORT, env.HOST, () => {
    logger.info({ port: env.PORT, host: env.HOST }, 'Keyspex Tutorials dev:memory API listening');
    const lanIps = getLanAddresses();
    console.warn('\n============================================================');
    console.warn('Keyspex Tutorials Dev API running (in-memory MongoDB)');
    console.warn(`Local URL:   http://localhost:${env.PORT}/api/v1/health`);
    for (const net of lanIps.slice(0, 3)) {
      console.warn(`LAN (${net.name}): http://${net.address}:${env.PORT}/api/v1`);
    }
    console.warn(`Owner Login: ${ownerEmail} / ${ownerPassword}`);
    console.warn('Branch:      Main Branch (MAIN)');
    console.warn('Note:        In-memory data resets when this process stops.');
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
