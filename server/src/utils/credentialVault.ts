import crypto from 'node:crypto';
import { getEnv } from '../config/env.js';

const VAULT_PREFIX = 'v1';

function getVaultKey(): Buffer {
  const env = getEnv();
  const rawSecret = env.CREDENTIAL_VAULT_SECRET?.trim() || env.JWT_ACCESS_SECRET;
  const derived = crypto.hkdfSync(
    'sha256',
    Buffer.from(rawSecret, 'utf8'),
    Buffer.from('keyspex-credential-vault-salt-v1', 'utf8'),
    Buffer.from('aes-256-gcm-v1', 'utf8'),
    32
  );
  return Buffer.from(derived);
}

/**
 * Encrypts a user password with AES-256-GCM so authorized institute owners
 * can view managed credentials without storing plaintext passwords in MongoDB.
 */
export function encryptCredentialSecret(plaintext: string): string {
  const key = getVaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return [
    VAULT_PREFIX,
    iv.toString('base64url'),
    authTag.toString('base64url'),
    encrypted.toString('base64url')
  ].join(':');
}

/**
 * Decrypts a credential vault payload. Returns null if absent, malformed, or tampered.
 */
export function decryptCredentialSecret(payload?: string | null): string | null {
  if (!payload) return null;
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== VAULT_PREFIX) {
    return null;
  }

  try {
    const iv = Buffer.from(parts[1]!, 'base64url');
    const authTag = Buffer.from(parts[2]!, 'base64url');
    const ciphertext = Buffer.from(parts[3]!, 'base64url');
    if (iv.length !== 12 || authTag.length !== 16) {
      return null;
    }

    const key = getVaultKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}
