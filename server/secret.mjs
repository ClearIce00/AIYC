import crypto from 'node:crypto';

const deriveKey = secret => crypto.createHash('sha256').update(String(secret)).digest();

export function newSecret() {
  return crypto.randomBytes(32).toString('hex');
}

export function encryptText(plain, secret) {
  const key = deriveKey(secret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return {
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64'),
  };
}

export function decryptText(payload, secret) {
  if (!payload || !payload.data || !payload.iv || !payload.tag) {
    throw new Error('密文数据不完整');
  }
  const key = deriveKey(secret);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(payload.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(payload.tag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(payload.data, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}
