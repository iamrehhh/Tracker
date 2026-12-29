import crypto from 'node:crypto';

declare global {
  var __aimEphemeralCookieKey: Buffer | undefined;
}

function getCookieSecretKey(): Buffer {
  const raw =
    process.env.DIARY_COOKIE_SECRET ||
    process.env.CRON_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (raw) {
    return crypto.createHash('sha256').update(raw).digest();
  }
  if (!globalThis.__aimEphemeralCookieKey) {
    globalThis.__aimEphemeralCookieKey = crypto.randomBytes(32);
  }
  return globalThis.__aimEphemeralCookieKey;
}

/**
 * Hashes a diary PIN/password using scrypt with a 16-byte random salt.
 */
export function hashDiaryPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

/**
 * Timing-safe PIN verification against stored scrypt hash.
 */
export function verifyDiaryPin(pin: string, storedHash: string): boolean {
  const [salt, hexHash] = storedHash.split(':');
  if (!salt || !hexHash) return false;
  const expected = Buffer.from(hexHash, 'hex');
  const actual = crypto.scryptSync(pin, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function generateEncryptionSalt(): string {
  return crypto.randomBytes(16).toString('hex');
}

export function deriveDiaryEncryptionKey(pin: string, saltHex: string): Buffer {
  return crypto.scryptSync(pin, saltHex, 32);
}

export interface EncryptedEnvelope {
  __encrypted: true;
  v: 1;
  iv: string;
  tag: string;
  ciphertext: string;
}

export function isEncryptedEnvelope(value: unknown): value is EncryptedEnvelope {
  return (
    typeof value === 'object' &&
    value !== null &&
    '__encrypted' in value &&
    (value as { __encrypted?: unknown }).__encrypted === true
  );
}

export function encryptDiaryContent(
  contentJson: Record<string, unknown>,
  key: Buffer,
): EncryptedEnvelope {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = JSON.stringify(contentJson);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    __encrypted: true,
    v: 1,
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
  };
}

export function decryptDiaryContent(
  envelope: EncryptedEnvelope,
  key: Buffer,
): Record<string, unknown> {
  const iv = Buffer.from(envelope.iv, 'base64');
  const tag = Buffer.from(envelope.tag, 'base64');
  const ciphertext = Buffer.from(envelope.ciphertext, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  return JSON.parse(decrypted) as Record<string, unknown>;
}

export function sealDiarySessionCookie(
  userId: string,
  encryptionKey?: Buffer,
  ttlSeconds = 1800,
): string {
  const secretKey = getCookieSecretKey();
  const payload = JSON.stringify({
    uid: userId,
    exp: Date.now() + ttlSeconds * 1000,
    dk: encryptionKey ? encryptionKey.toString('base64') : null,
  });
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', secretKey, iv);
  const enc = Buffer.concat([cipher.update(payload, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${enc.toString('base64url')}`;
}

export function unsealDiarySessionCookie(
  token: string,
  expectedUserId: string,
): { valid: boolean; encryptionKey?: Buffer } {
  try {
    const [ivStr, tagStr, encStr] = token.split('.');
    if (!ivStr || !tagStr || !encStr) return { valid: false };
    const secretKey = getCookieSecretKey();
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      secretKey,
      Buffer.from(ivStr, 'base64url'),
    );
    decipher.setAuthTag(Buffer.from(tagStr, 'base64url'));
    const jsonStr = Buffer.concat([
      decipher.update(Buffer.from(encStr, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
    const parsed = JSON.parse(jsonStr) as { uid: string; exp: number; dk: string | null };
    if (parsed.uid !== expectedUserId || Date.now() > parsed.exp) {
      return { valid: false };
    }
    return {
      valid: true,
      encryptionKey: parsed.dk ? Buffer.from(parsed.dk, 'base64') : undefined,
    };
  } catch {
    return { valid: false };
  }
}

/**
 * Recursively extracts plain text from Tiptap JSON document for search & Markdown export.
 */
export function extractPlainTextFromTiptap(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  const record = node as { text?: unknown; content?: unknown; type?: unknown };
  const parts: string[] = [];

  if (typeof record.text === 'string') {
    parts.push(record.text);
  }
  if (Array.isArray(record.content)) {
    for (const child of record.content) {
      const childText = extractPlainTextFromTiptap(child);
      if (childText) parts.push(childText);
    }
  }

  const separator =
    record.type === 'paragraph' ||
    record.type === 'heading' ||
    record.type === 'listItem' ||
    record.type === 'taskItem' ||
    record.type === 'blockquote'
      ? '\n'
      : ' ';

  return parts.join(separator).replace(/\n{3,}/g, '\n\n').trim();
}
