import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { loadEnv } from '../src/config/env.js';

let replSet: MongoMemoryReplSet | null = null;

export async function setupTestDatabase(): Promise<void> {
  loadEnv({
    NODE_ENV: 'test',
    PORT: '4001',
    JWT_ACCESS_SECRET: 'test-access-secret-minimum-32-characters-long',
    JWT_REFRESH_SECRET: 'test-refresh-secret-minimum-32-characters-long',
    UPI_MERCHANT_VPA: 'keyspex@icici',
    UPI_MERCHANT_NAME: 'Keyspex Tutorials'
  });

  replSet = await MongoMemoryReplSet.create({
    replSet: {
      count: 1,
      storageEngine: 'wiredTiger'
    }
  });

  const uri = replSet.getUri();
  await connectDatabase(uri);
}

export async function clearTestDatabase(): Promise<void> {
  const collections = mongoose.connection.collections;
  for (const key of Object.keys(collections)) {
    const collection = collections[key];
    if (collection) {
      await collection.deleteMany({});
    }
  }
}

export async function teardownTestDatabase(): Promise<void> {
  await disconnectDatabase();
  if (replSet) {
    await replSet.stop();
    replSet = null;
  }
}
