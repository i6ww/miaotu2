import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import { readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { AlipayConfig } from '@/types';
import type { DatabaseAdapter } from './db-adapter';

const filename = path.join(process.env.DATA_DIR || './data', 'private', 'alipay.json');
const context = Buffer.from('system_config:1:alipay_config:v1');
const prefix = 'v1:';

export const emptyAlipay: AlipayConfig = {
  enabled: false,
  appId: '',
  sellerId: '',
  privateKey: '',
  alipayPublicKey: '',
  mobileWeb: false,
  desktopWeb: true,
  precreate: false,
  priority: 'web',
};

export function hasPaymentKey() {
  return /^[0-9a-f]{64}$/i.test(process.env.PAYMENT_ENCRYPTION_KEY || '');
}

function paymentKey() {
  if (!hasPaymentKey()) throw new Error('\u8bf7\u8bbe\u7f6e PAYMENT_ENCRYPTION_KEY\uff0864 \u4f4d\u5341\u516d\u8fdb\u5236\uff09');
  return Buffer.from(process.env.PAYMENT_ENCRYPTION_KEY!, 'hex');
}

export function encryptAlipay(config: AlipayConfig): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', paymentKey(), iv);
  cipher.setAAD(context);
  const data = Buffer.concat([cipher.update(JSON.stringify(config), 'utf8'), cipher.final()]);
  return prefix + Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
}

function parseSettings(text: string): AlipayConfig {
  const data = JSON.parse(text);
  if (typeof data?.enabled !== 'boolean' || typeof data.mobileWeb !== 'boolean' ||
      !['appId', 'sellerId', 'privateKey', 'alipayPublicKey'].every(k => typeof data[k] === 'string')) {
    throw new Error('Invalid Alipay settings');
  }
  return {
    ...data,
    desktopWeb: data.desktopWeb !== false,
    precreate: data.precreate === true,
    priority: data.priority === 'qr' ? 'qr' : 'web',
  };
}

function decryptAlipay(value: string): AlipayConfig {
  const key = paymentKey();
  try {
    if (!value.startsWith(prefix)) throw new Error();
    const payload = Buffer.from(value.slice(prefix.length), 'base64');
    const decipher = createDecipheriv('aes-256-gcm', key, payload.subarray(0, 12));
    decipher.setAAD(context);
    decipher.setAuthTag(payload.subarray(12, 28));
    return parseSettings(Buffer.concat([decipher.update(payload.subarray(28)), decipher.final()]).toString('utf8'));
  } catch {
    throw new Error('\u652f\u4ed8\u5b9d\u914d\u7f6e\u89e3\u5bc6\u5931\u8d25\uff0c\u8bf7\u68c0\u67e5 PAYMENT_ENCRYPTION_KEY \u548c\u6570\u636e\u5e93\u5907\u4efd');
  }
}

async function storedValue(db: DatabaseAdapter): Promise<string | null> {
  const [rows] = await db.execute('SELECT alipay_config FROM system_config WHERE id = 1');
  if (!Array.isArray(rows) || !rows.length) throw new Error('Missing system configuration');
  return (rows[0] as { alipay_config: string | null }).alipay_config;
}

async function protectLegacyFile(original: string, encrypted: string) {
  const temp = filename + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temp, encrypted, { flag: 'wx', mode: 0o600 });
    if (await readFile(filename, 'utf8') === original) {
      await rename(temp, filename);
      return;
    }
  } catch {
    console.warn('[Alipay] Database migration succeeded. Secure the legacy file manually.');
  }
  await unlink(temp).catch(() => undefined);
}

export async function loadAlipay(db: DatabaseAdapter): Promise<AlipayConfig> {
  const stored = await storedValue(db);
  if (stored !== null) return decryptAlipay(stored);

  let original: string;
  try {
    original = await readFile(filename, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return emptyAlipay;
    throw new Error('Cannot read legacy Alipay settings');
  }

  let config: AlipayConfig;
  try {
    config = original.startsWith(prefix) ? decryptAlipay(original) : parseSettings(original);
  } catch {
    throw new Error('\u65e0\u6cd5\u5bfc\u5165\u65e7\u7248\u652f\u4ed8\u5b9d\u914d\u7f6e\uff0c\u8bf7\u68c0\u67e5\u539f\u6587\u4ef6\u548c PAYMENT_ENCRYPTION_KEY');
  }
  const encrypted = encryptAlipay(config);
  // Only the first instance can import. Never overwrite an administrator's newer settings.
  await db.execute('UPDATE system_config SET alipay_config = ? WHERE id = 1 AND alipay_config IS NULL', [encrypted]);
  const saved = await storedValue(db);
  if (!saved) throw new Error('Alipay migration failed');
  const verified = decryptAlipay(saved);
  if (saved === encrypted && !original.startsWith(prefix)) await protectLegacyFile(original, saved);
  return verified;
}
