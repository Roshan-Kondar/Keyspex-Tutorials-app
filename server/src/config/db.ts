import mongoose from 'mongoose';
import { logger } from './logger.js';

export async function connectDatabase(uri: string): Promise<typeof mongoose> {
  mongoose.set('strictQuery', true);
  const connection = await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000
  });
  logger.info('Connected to MongoDB');
  return connection;
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    logger.info('Disconnected from MongoDB');
  }
}

export function isDatabaseHealthy(): boolean {
  return mongoose.connection.readyState === 1;
}

function isStandaloneTransactionUnsupported(err: unknown): boolean {
  if (!(err instanceof Error)) {
    return false;
  }
  const message = err.message;
  return (
    message.includes('Transaction numbers are only allowed on a replica set member') ||
    message.includes('Sessions are not supported')
  );
}

/**
 * Executes an operation inside a MongoDB multi-document transaction when
 * running on a replica set or Atlas cluster. Falls back to sequential sessionless
 * execution only when connected to a standalone dev server without replica set.
 */
export async function runInTransaction<T>(
  work: (session: mongoose.ClientSession | null) => Promise<T>
): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } catch (error) {
    if (isStandaloneTransactionUnsupported(error)) {
      logger.warn(
        'MongoDB standalone server does not support transactions; falling back to non-transactional execution'
      );
      return work(null);
    }
    throw error;
  } finally {
    await session.endSession();
  }
}
