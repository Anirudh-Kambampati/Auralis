// Versioned, validated, compressed backups of the primary database.
//
// Rules this file exists to keep:
//   - a new backup never replaces the last known good one until it has been validated;
//   - a broken download is refused before it is restored anywhere;
//   - retention never deletes the newest valid backup;
//   - metadata records every attempt, including the failures;
//   - nothing here logs a connection string.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describeTarget, sameTarget } from './config.js';
import { encryptBackup, decryptBackup, isEncrypted, StorageError } from './storage.js';
import { DumpError, tempDir } from './dump.js';
import { safeMessage } from './errors.js';

export const BACKUP_PREFIX = 'backups';
export const LATEST_KEY = 'latest.json';

export class BackupError extends Error {
  constructor(message, { code = 'BACKUP_FAILED', details = null } = {}) {
    super(message);
    this.name = 'BackupError';
    this.code = code;
    this.details = details;
  }
}

const sha256 = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');
const stampFor = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z').replace(/:/g, '-');
const hoursBetween = (from, to) => Math.max(0, (to - from) / 3_600_000);

/**
 * @param {{
 *   storage: ReturnType<typeof import('./storage.js').createStorage>,
 *   dumper: any,
 *   primaryUrl?: string,
 *   fallbackUrl?: string,
 *   encryptionKey?: string,
 *   retention?: number,
 *   now?: () => number,
 *   logger?: Console,
 * }} options
 */
export function createBackupService({
  storage,
  dumper,
  primaryUrl,
  fallbackUrl,
  encryptionKey = '',
  retention = 7,
  now = Date.now,
  logger = console,
} = {}) {
  if (!storage) throw new StorageError('backup storage is not configured', { code: 'NO_STORAGE' });

  const metaKey = (id) => `${BACKUP_PREFIX}/${id}.json`;
  const blobKey = (id) => `${BACKUP_PREFIX}/${id}.bin`;

  async function putJson(key, value) {
    await storage.put(key, Buffer.from(`${JSON.stringify(value, null, 2)}\n`));
  }

  async function readJson(key) {
    try {
      return JSON.parse((await storage.get(key)).toString('utf8'));
    } catch (err) {
      if (err instanceof StorageError && err.code === 'NOT_FOUND') return null;
      throw err;
    }
  }

  /**
   * One backup attempt. Writes a record for a failure too, and only moves `latest.json` after the new
   * file has passed validation.
   */
  async function createBackup({ reason = 'manual', sourceUrl = primaryUrl, sourceName = null } = {}) {
    if (!sourceUrl) return recordFailure({ reason, error: 'no source database configured', code: 'NO_SOURCE' });
    const started = now();
    const source = describeTarget(sourceUrl);
    const id = `${stampFor(started)}-${sourceName ?? (sourceUrl === fallbackUrl ? 'supabase' : 'neon')}-${crypto.randomBytes(3).toString('hex')}`;
    const dir = tempDir('auralis-backup-');
    const file = path.join(dir, 'payload.bin');
    try {
      const dumped = await dumper.dump(sourceUrl, file);
      const raw = fs.readFileSync(file);
      if (!raw.length) throw new BackupError('the dump is empty', { code: 'EMPTY_DUMP' });

      // Validate before anything is promoted.
      const inspected = await dumper.inspect(file);
      if (!inspected?.ok) {
        throw new BackupError(`backup failed validation${inspected?.error ? `: ${inspected.error}` : ''}`, { code: 'INVALID_BACKUP' });
      }
      if (inspected.counts && Object.keys(inspected.counts).some((t) => inspected.counts[t] > 0) === false) {
        throw new BackupError('backup holds no rows at all', { code: 'EMPTY_BACKUP' });
      }

      const plaintextHash = sha256(raw);
      const payload = encryptionKey ? encryptBackup(raw, encryptionKey) : raw;

      // The payload goes to storage first, then is read back and hashed: a truncated upload never
      // becomes a backup.
      await storage.put(blobKey(id), payload);
      const stored = await storage.get(blobKey(id));
      if (sha256(stored) !== sha256(payload)) throw new BackupError('stored backup does not match what was written', { code: 'INTEGRITY' });

      const record = {
        id,
        status: 'valid',
        createdAt: started,
        reason,
        source: { host: source.host, database: source.database, port: source.port },
        provider: sourceName ?? (sourceUrl === fallbackUrl ? 'supabase' : 'neon'),
        format: inspected.format ?? dumper.format ?? 'unknown',
        tool: dumper.name ?? 'unknown',
        size: payload.length,
        plaintextSize: raw.length,
        sha256: sha256(payload),
        plaintextSha256: plaintextHash,
        encrypted: Boolean(encryptionKey),
        tables: inspected.tables ?? [],
        counts: inspected.counts ?? null,
        migrations: inspected.migrations ?? null,
        durationMs: Math.max(0, now() - started),
      };

      await putJson(metaKey(id), record);
      // Promotion: the pointer moves only now, once this file has been read back and validated.
      await putJson(LATEST_KEY, { id, createdAt: started, sha256: record.sha256, encrypted: record.encrypted });
      await prune({ keepId: id });
      logger.log?.(`backup ${id} written (${record.size} bytes, ${record.encrypted ? 'encrypted' : 'unencrypted'})`);
      return { ok: true, id, metadata: record };
    } catch (err) {
      const error = safeMessage(err);
      logger.error?.(`backup failed: ${error}`);
      return recordFailure({ id, reason, error, code: err?.code ?? 'BACKUP_FAILED', source });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  async function recordFailure({ id, reason, error, code, source = null }) {
    const at = now();
    const record = {
      id: id ?? `${stampFor(at)}-failed-${crypto.randomBytes(3).toString('hex')}`,
      status: 'failed',
      createdAt: at,
      reason,
      source: source ? { host: source.host, database: source.database, port: source.port } : null,
      error,
      code,
    };
    try { await putJson(metaKey(record.id), record); } catch { /* storage itself may be down */ }
    return { ok: false, id: record.id, error, code, metadata: record };
  }

  async function listBackups({ includeFailed = false } = {}) {
    let entries = [];
    try { entries = await storage.list(`${BACKUP_PREFIX}/`); } catch (err) {
      logger.error?.(`backup list failed: ${safeMessage(err)}`);
      return [];
    }
    const records = [];
    for (const entry of entries) {
      if (!entry.key.endsWith('.json') || !entry.key.startsWith(`${BACKUP_PREFIX}/`)) continue;
      const record = await readJson(entry.key).catch(() => null);
      if (!record?.id) continue;
      if (!includeFailed && record.status !== 'valid') continue;
      records.push(record);
    }
    return records.sort((a, b) => b.createdAt - a.createdAt);
  }

  async function getBackup(id) {
    if (!id || !/^[A-Za-z0-9._-]+$/.test(String(id))) throw new BackupError('invalid backup id', { code: 'BAD_ID' });
    const record = await readJson(metaKey(id));
    if (!record) throw new BackupError(`backup ${id} does not exist`, { code: 'NOT_FOUND' });
    return record;
  }

  async function latest() {
    const pointer = await readJson(LATEST_KEY).catch(() => null);
    if (pointer?.id) {
      const record = await readJson(metaKey(pointer.id)).catch(() => null);
      if (record?.status === 'valid') return record;
    }
    const [newest] = await listBackups();
    return newest ?? null;
  }

  /** Freshness against the configured RPO, plus the window of writes a restore of it would lose. */
  async function freshness({ maxAgeHours = 48 } = {}) {
    const record = await latest();
    if (!record) return { ok: false, error: 'no valid backup exists', stale: true, latest: null, ageHours: null, dataLossWindow: null };
    const ageHours = hoursBetween(record.createdAt, now());
    return {
      ok: true,
      latest: record,
      ageHours,
      stale: ageHours > maxAgeHours,
      // Everything written after the backup was taken is unknown to it. Never claim zero loss.
      dataLossWindow: ageHours > 0 ? { from: record.createdAt, to: now(), hours: ageHours } : null,
      maxAgeHours,
    };
  }

  /**
   * Restore one backup into `targetUrl`. Refuses to touch the primary unless the caller is the
   * explicitly approved failback path, and refuses a download whose hash does not match its record.
   */
  async function restore(id, { targetUrl, confirm, allowPrimary = false } = {}) {
    if (!targetUrl) return { ok: false, error: 'no target database', code: 'NO_TARGET' };
    if (!confirm || confirm !== id) return { ok: false, error: 'restore needs confirm set to the backup id', code: 'NOT_CONFIRMED' };
    const target = describeTarget(targetUrl);
    if (primaryUrl && sameTarget(targetUrl, primaryUrl) && !allowPrimary) {
      return { ok: false, error: 'refusing to overwrite the primary database', code: 'PRIMARY_PROTECTED' };
    }
    if (fallbackUrl && sameTarget(targetUrl, fallbackUrl) && primaryUrl && sameTarget(targetUrl, primaryUrl)) {
      return { ok: false, error: 'primary and fallback are the same database', code: 'SAME_DATABASE' };
    }

    const record = await getBackup(id);
    if (record.status !== 'valid') return { ok: false, error: 'that backup is marked failed', code: 'INVALID_BACKUP' };

    let payload;
    try { payload = await storage.get(blobKey(id)); }
    catch (err) { return { ok: false, error: safeMessage(err), code: 'NOT_FOUND' }; }
    if (sha256(payload) !== record.sha256) {
      return { ok: false, error: 'backup is corrupt (checksum mismatch)', code: 'CHECKSUM_MISMATCH' };
    }

    let raw;
    try {
      raw = record.encrypted || isEncrypted(payload) ? decryptBackup(payload, encryptionKey) : payload;
    } catch (err) {
      return { ok: false, error: safeMessage(err), code: err?.code ?? 'BAD_DECRYPT' };
    }
    if (record.plaintextSha256 && sha256(raw) !== record.plaintextSha256) {
      return { ok: false, error: 'backup is corrupt (decrypted checksum mismatch)', code: 'CHECKSUM_MISMATCH' };
    }

    const dir = tempDir('auralis-restore-');
    const file = path.join(dir, 'payload.bin');
    try {
      fs.writeFileSync(file, raw, { mode: 0o600 });
      const inspected = await dumper.inspect(file);
      if (!inspected?.ok) return { ok: false, error: 'backup failed validation before restore', code: 'INVALID_BACKUP' };
      await dumper.restore(targetUrl, file, { allowSchemaMismatch: false });
      logger.log?.(`backup ${id} restored into ${target.host ?? 'postgres'}/${target.database ?? ''}`);
      return { ok: true, id, metadata: record, target: { host: target.host, database: target.database } };
    } catch (err) {
      return { ok: false, error: safeMessage(err), code: err?.code ?? 'RESTORE_FAILED' };
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  /** Keeps the newest `retention` valid backups; the newest one is never removed. */
  async function prune({ keepId } = {}) {
    const valid = await listBackups();
    if (!valid.length) return { removed: 0, kept: 0 };
    const keep = Math.max(1, retention);
    const protectedId = keepId ?? valid[0]?.id;
    const doomed = valid.filter((r, index) => index >= keep && r.id !== protectedId);
    for (const record of doomed) {
      try {
        await storage.delete(blobKey(record.id));
        await storage.delete(metaKey(record.id));
      } catch (err) {
        logger.warn?.(`could not prune backup ${record.id}: ${safeMessage(err)}`);
      }
    }
    return { removed: doomed.length, kept: valid.length - doomed.length };
  }

  async function ensureFresh({ maxAgeHours = 48, reason = 'pre-failover' } = {}) {
    const fresh = await freshness({ maxAgeHours });
    if (fresh.ok) return fresh;
    // No backup at all: take one now if the primary still answers.
    if (primaryUrl) {
      const made = await createBackup({ reason });
      if (made.ok) return freshness({ maxAgeHours });
    }
    return fresh;
  }

  const status = async () => {
    const fresh = await freshness({ maxAgeHours: 48 });
    return {
      storage: storage.kind,
      durable: storage.durable,
      encrypted: Boolean(encryptionKey),
      latest: fresh.latest ? { id: fresh.latest.id, createdAt: fresh.latest.createdAt, size: fresh.latest.size, status: fresh.latest.status } : null,
      ageHours: fresh.ageHours,
      stale: fresh.stale,
    };
  };

  return { createBackup, listBackups, getBackup, latest, freshness, ensureFresh, restore, prune, status, storage };
}
