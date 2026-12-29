import { describe, expect, it } from 'vitest';
import {
  decryptDiaryContent,
  deriveDiaryEncryptionKey,
  encryptDiaryContent,
  extractPlainTextFromTiptap,
  generateEncryptionSalt,
  hashDiaryPin,
  sealDiarySessionCookie,
  unsealDiarySessionCookie,
  verifyDiaryPin,
} from '@/lib/crypto/diary';

describe('diary PIN hashing, AES-256-GCM encryption, and Tiptap text extraction', () => {
  it('hashes and verifies diary PIN without storing plaintext', () => {
    const hash = hashDiaryPin('4829');
    expect(hash).not.toContain('4829');
    expect(verifyDiaryPin('4829', hash)).toBe(true);
    expect(verifyDiaryPin('9999', hash)).toBe(false);
  });

  it('encrypts and decrypts journal content at rest using derived key & sealed cookie', () => {
    const salt = generateEncryptionSalt();
    const key = deriveDiaryEncryptionKey('secret-passphrase', salt);
    const doc = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Private reflection' }] }],
    };

    const envelope = encryptDiaryContent(doc, key);
    expect(envelope.__encrypted).toBe(true);
    expect(JSON.stringify(envelope)).not.toContain('Private reflection');

    const cookie = sealDiarySessionCookie('user-123', key);
    const unsealed = unsealDiarySessionCookie(cookie, 'user-123');
    expect(unsealed.valid).toBe(true);
    expect(unsealed.encryptionKey).toBeDefined();

    const decrypted = decryptDiaryContent(envelope, unsealed.encryptionKey!);
    expect(decrypted).toEqual(doc);

    // Wrong user cannot unseal cookie
    expect(unsealDiarySessionCookie(cookie, 'other-user').valid).toBe(false);
  });

  it('extracts plain text cleanly from Tiptap JSON', () => {
    const text = extractPlainTextFromTiptap({
      type: 'doc',
      content: [
        { type: 'heading', content: [{ type: 'text', text: 'Evening Thoughts' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Stayed calm and focused.' }] },
      ],
    });
    expect(text).toContain('Evening Thoughts');
    expect(text).toContain('Stayed calm and focused.');
  });
});
