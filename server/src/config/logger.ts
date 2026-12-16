import pino from 'pino';

const isTest = process.env.NODE_ENV === 'test';
const isProd = process.env.NODE_ENV === 'production';

export const logger = pino({
  level: isTest ? 'silent' : isProd ? 'info' : 'debug',
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      '*.password',
      '*.passwordHash',
      '*.encryptedPassword',
      '*.temporaryPassword',
      '*.CREDENTIAL_VAULT_SECRET',
      '*.token',
      '*.refreshToken',
      '*.accessToken',
      '*.JWT_ACCESS_SECRET',
      '*.JWT_REFRESH_SECRET',
      '*.WHATSAPP_API_KEY',
      '*.SMS_API_KEY'
    ],
    censor: '[REDACTED]'
  }
});
