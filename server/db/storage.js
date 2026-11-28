// Where backups live. Independent of Neon and Supabase by design: a backup inside the database that
// failed is not a backup.
//
// Two implementations, one interface:
//   put(key, buffer) / get(key) / head(key) / list(prefix) / delete(key)
//   { kind, durable }
//
// `durable` is honest: a Render free instance has an ephemeral disk, so a local directory is not
// durable across a redeploy and the manager says so at startup and in /api/db/status.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export class StorageError extends Error {
  constructor(message, { code = 'STORAGE_FAILED' } = {}) {
    super(message);
    this.name = 'StorageError';
    this.code = code;
  }
}

function safeKey(key) {
  const k = String(key).replace(/\\/g, '/');
  if (!k || k.startsWith('/') || k.split('/').includes('..') || k.includes('\u0000')) {
    throw new StorageError('invalid backup key', { code: 'BAD_KEY' });
  }
  return k;
}

/**
 * Local directory. Files are 0600 and directories 0700, written to a temp name and renamed so a
 * reader never sees a half-written backup.
 */
export function createLocalStorage(root, { fsImpl = fs } = {}) {
  if (!root) throw new StorageError('BACKUP_STORAGE_PATH is not configured', { code: 'NO_STORAGE' });
  const base = path.resolve(root);
  fsImpl.mkdirSync(base, { recursive: true, mode: 0o700 });

  const fileFor = (key) => path.join(base, ...safeKey(key).split('/'));

  return {
    kind: 'local',
    // A directory on the app host is only as durable as the host: a free Render service loses it.
    durable: false,
    root: base,
    async put(key, buffer) {
      const file = fileFor(key);
      fsImpl.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      const tmp = `${file}.${process.pid}.tmp`;
      fsImpl.writeFileSync(tmp, buffer, { mode: 0o600 });
      try {
        fsImpl.renameSync(tmp, file);
      } catch (err) {
        if (err?.code !== 'EEXIST' && err?.code !== 'EPERM') throw err;
        fsImpl.rmSync(file, { force: true });
        fsImpl.renameSync(tmp, file);
      }
      return { key: safeKey(key), size: buffer.length };
    },
    async get(key) {
      const file = fileFor(key);
      if (!fsImpl.existsSync(file)) throw new StorageError(`backup ${key} not found`, { code: 'NOT_FOUND' });
      return fsImpl.readFileSync(file);
    },
    async head(key) {
      const file = fileFor(key);
      if (!fsImpl.existsSync(file)) return null;
      const stat = fsImpl.statSync(file);
      return { key: safeKey(key), size: stat.size, modifiedAt: Number(stat.mtimeMs) };
    },
    async list(prefix = '') {
      const dir = fileFor(prefix || '.');
      const out = [];
      const walk = (current) => {
        if (!fsImpl.existsSync(current)) return;
        for (const entry of fsImpl.readdirSync(current, { withFileTypes: true })) {
          const full = path.join(current, entry.name);
          if (entry.isDirectory()) { walk(full); continue; }
          if (entry.name.endsWith('.tmp')) continue;
          const rel = path.relative(base, full).split(path.sep).join('/');
          const stat = fsImpl.statSync(full);
          out.push({ key: rel, size: stat.size, modifiedAt: Number(stat.mtimeMs) });
        }
      };
      walk(path.join(base, ...safeKey(prefix || '.').split('/')));
      return out.sort((a, b) => b.key.localeCompare(a.key));
    },
    async delete(key) {
      fsImpl.rmSync(fileFor(key), { force: true });
    },
  };
}

/**
 * S3-compatible object storage (Neon Object Storage, AWS, R2), reusing the credentials this project
 * already sets for room snapshots. Imported lazily so a deployment without it pays nothing.
 */
export function createS3Storage({
  bucket,
  prefix = 'auralis/backups',
  endpoint = process.env.AWS_ENDPOINT_URL_S3,
  region = process.env.AWS_REGION,
  accessKeyId = process.env.AWS_ACCESS_KEY_ID,
  secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY,
} = {}) {
  if (!bucket) throw new StorageError('BACKUP_S3_BUCKET is not configured', { code: 'NO_STORAGE' });
  const root = String(prefix).replace(/\/+$/, '');
  let clientPromise = null;

  const client = async () => {
    if (!clientPromise) {
      clientPromise = import('@aws-sdk/client-s3').then(({ S3Client }) => new S3Client({
        region,
        endpoint: endpoint || undefined,
        forcePathStyle: Boolean(endpoint),
        credentials: accessKeyId && secretAccessKey ? { accessKeyId, secretAccessKey } : undefined,
      }));
    }
    return clientPromise;
  };
  const fullKey = (key) => `${root}/${safeKey(key)}`;

  return {
    kind: 's3',
    durable: true,
    bucket,
    async put(key, buffer) {
      const { PutObjectCommand } = await import('@aws-sdk/client-s3');
      const s3 = await client();
      await s3.send(new PutObjectCommand({ Bucket: bucket, Key: fullKey(key), Body: buffer, ContentType: 'application/octet-stream' }));
      return { key: safeKey(key), size: buffer.length };
    },
    async get(key) {
      const { GetObjectCommand } = await import('@aws-sdk/client-s3');
      const s3 = await client();
      const res = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: fullKey(key) }));
      const chunks = [];
      for await (const chunk of res.Body) chunks.push(chunk);
      return Buffer.concat(chunks);
    },
    async head(key) {
      const { HeadObjectCommand } = await import('@aws-sdk/client-s3');
      const s3 = await client();
      try {
        const res = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: fullKey(key) }));
        return { key: safeKey(key), size: Number(res.ContentLength ?? 0), modifiedAt: Number(res.LastModified?.getTime?.() ?? 0) };
      } catch { return null; }
    },
    async list(prefix = '') {
      const { ListObjectsV2Command } = await import('@aws-sdk/client-s3');
      const s3 = await client();
      const out = [];
      let token;
      do {
        const res = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: `${root}/${prefix}`, ContinuationToken: token }));
        for (const item of res.Contents ?? []) {
          out.push({ key: item.Key.slice(root.length + 1), size: Number(item.Size ?? 0), modifiedAt: Number(item.LastModified?.getTime?.() ?? 0) });
        }
        token = res.IsTruncated ? res.NextContinuationToken : undefined;
      } while (token);
      return out.sort((a, b) => b.key.localeCompare(a.key));
    },
    async delete(key) {
      const { DeleteObjectCommand } = await import('@aws-sdk/client-s3');
      const s3 = await client();
      await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: fullKey(key) }));
    },
  };
}

export function createStorage(config) {
  if (config.storage === 's3') {
    return createS3Storage({ bucket: config.backupS3Bucket, prefix: config.backupS3Prefix });
  }
  if (config.storage === 'local') return createLocalStorage(config.backupPath);
  throw new StorageError('no backup storage configured (BACKUP_STORAGE_PATH or BACKUP_S3_BUCKET)', { code: 'NO_STORAGE' });
}

// AES-256-GCM with a scrypt-derived key. The envelope carries only what decryption needs; the
// passphrase itself is never stored.
const MAGIC = Buffer.from('AURAENC1');
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 32 };

export function encryptBackup(buffer, passphrase) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(String(passphrase), salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(buffer), cipher.final()]);
  return Buffer.concat([MAGIC, salt, iv, cipher.getAuthTag(), body]);
}

export function decryptBackup(buffer, passphrase) {
  if (!Buffer.isBuffer(buffer) || buffer.length < MAGIC.length + 28 || !buffer.subarray(0, MAGIC.length).equals(MAGIC)) {
    throw new StorageError('backup is not an encrypted Auralis backup', { code: 'BAD_BACKUP' });
  }
  const salt = buffer.subarray(MAGIC.length, MAGIC.length + 16);
  const iv = buffer.subarray(MAGIC.length + 16, MAGIC.length + 28);
  const tag = buffer.subarray(MAGIC.length + 28, MAGIC.length + 44);
  const body = buffer.subarray(MAGIC.length + 44);
  const key = crypto.scryptSync(String(passphrase), salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  try {
    return Buffer.concat([decipher.update(body), decipher.final()]);
  } catch {
    throw new StorageError('backup could not be decrypted (wrong key or corrupt file)', { code: 'BAD_DECRYPT' });
  }
}

export const isEncrypted = (buffer) => Buffer.isBuffer(buffer) && buffer.length >= MAGIC.length && buffer.subarray(0, MAGIC.length).equals(MAGIC);
