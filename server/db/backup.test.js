// Backups: taking them, refusing broken ones, retention, freshness, restore guards.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBackupService, LATEST_KEY } from './backup.js';
import { isEncrypted } from './storage.js';
import { memoryStorage, fileDumper, clock, silent } from './fakes.js';

const PRIMARY = 'postgresql://u:p@neon.example.com/auralis?sslmode=require';
const FALLBACK = 'postgresql://u:p@db.cyznwhoqrjpgviilrubu.supabase.co:5432/postgres';

function service(overrides = {}) {
  const storage = overrides.storage ?? memoryStorage();
  const dumper = overrides.dumper ?? fileDumper();
  const c = overrides.clock ?? clock();
  const backups = createBackupService({
    storage,
    dumper,
    primaryUrl: PRIMARY,
    fallbackUrl: FALLBACK,
    encryptionKey: overrides.encryptionKey ?? 'test-passphrase',
    retention: overrides.retention ?? 7,
    now: c.now,
    logger: silent,
  });
  return { storage, dumper, clock: c, backups };
}

test('a backup is versioned, recorded, validated and promoted', async () => {
  const { storage, backups } = service();
  const result = await backups.createBackup({ reason: 'scheduled' });
  assert.equal(result.ok, true);
  assert.match(result.id, /^2026-11-28T12-00-00Z-neon-[0-9a-f]{6}$/);
  assert.equal(result.metadata.status, 'valid');
  assert.equal(result.metadata.source.host, 'neon.example.com');
  assert.equal(result.metadata.counts.players, 3);
  assert.equal(result.metadata.encrypted, true);

  // The payload is encrypted at rest and the pointer names exactly this backup.
  const blob = await storage.get(`backups/${result.id}.bin`);
  assert.ok(isEncrypted(blob));
  assert.ok(!blob.toString('latin1').includes('fake dump'));
  const pointer = JSON.parse((await storage.get(LATEST_KEY)).toString());
  assert.equal(pointer.id, result.id);

  const listed = await backups.listBackups();
  assert.equal(listed.length, 1);
  assert.equal((await backups.latest()).id, result.id);
});

test('a failed backup is recorded and never replaces the last good one', async () => {
  const { storage, backups } = service();
  const good = await backups.createBackup({ reason: 'scheduled' });
  assert.equal(good.ok, true);

  const broken = service({ storage, dumper: fileDumper({ failInspect: true }), clock: clock(Date.UTC(2026, 10, 28, 13)) });
  const bad = await broken.backups.createBackup({ reason: 'scheduled' });
  assert.equal(bad.ok, false);
  assert.equal(bad.code, 'INVALID_BACKUP');

  const pointer = JSON.parse((await storage.get(LATEST_KEY)).toString());
  assert.equal(pointer.id, good.id, 'latest still points at the last validated backup');
  assert.equal((await backups.latest()).id, good.id);
  const all = await backups.listBackups({ includeFailed: true });
  assert.ok(all.some((r) => r.status === 'failed'), 'the failure is recorded for the operator');
});

test('a corrupted backup is refused before it can be restored', async () => {
  const { storage, backups, dumper } = service();
  const { id } = await backups.createBackup({ reason: 'manual' });
  const key = `backups/${id}.bin`;
  const original = await storage.get(key);
  const tampered = Buffer.from(original);
  tampered[tampered.length - 1] ^= 0xff;
  storage._map.set(key, tampered);

  const result = await backups.restore(id, { targetUrl: FALLBACK, confirm: id });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'CHECKSUM_MISMATCH');
  assert.equal(dumper.restores.length, 0, 'nothing was restored');
});

test('restore needs the id as confirmation and refuses to overwrite the primary', async () => {
  const { backups } = service();
  const { id } = await backups.createBackup({ reason: 'manual' });
  assert.equal((await backups.restore(id, { targetUrl: FALLBACK, confirm: 'something else' })).code, 'NOT_CONFIRMED');
  const guarded = await backups.restore(id, { targetUrl: PRIMARY, confirm: id });
  assert.equal(guarded.code, 'PRIMARY_PROTECTED');
  assert.equal((await backups.restore(id, { targetUrl: FALLBACK, confirm: id })).ok, true);
});

test('a wrong encryption key cannot restore', async () => {
  const { storage, dumper, backups } = service();
  const { id } = await backups.createBackup({ reason: 'manual' });
  const wrong = createBackupService({
    storage, dumper, primaryUrl: PRIMARY, fallbackUrl: FALLBACK, encryptionKey: 'other', logger: silent,
  });
  const result = await wrong.restore(id, { targetUrl: FALLBACK, confirm: id });
  assert.equal(result.ok, false);
  assert.match(result.error, /decrypt/i);
});

test('retention keeps the newest backups and never prunes the one just written', async () => {
  const c = clock();
  const storage = memoryStorage();
  const backups = createBackupService({
    storage, dumper: fileDumper(), primaryUrl: PRIMARY, fallbackUrl: FALLBACK,
    encryptionKey: '', retention: 2, now: c.now, logger: silent,
  });
  for (let i = 0; i < 4; i += 1) {
    const made = await backups.createBackup({ reason: `test-${i}` });
    assert.equal(made.ok, true);
    c.advance(3_600_000);
  }
  const listed = await backups.listBackups();
  assert.equal(listed.length, 2);
  assert.equal(listed[0].reason, 'test-3');
});

test('a stale backup is reported with the window of writes it cannot restore', async () => {
  const c = clock();
  const { backups } = service({ clock: c });
  await backups.createBackup({ reason: 'scheduled' });
  c.advance(30 * 3_600_000);
  const fresh = await backups.freshness({ maxAgeHours: 24 });
  assert.equal(fresh.stale, true);
  assert.equal(Math.round(fresh.ageHours), 30);
  assert.equal(fresh.dataLossWindow.hours, 30);
  assert.equal(fresh.dataLossWindow.from < fresh.dataLossWindow.to, true);
});

test('without any backup, freshness says so instead of pretending', async () => {
  const { backups } = service();
  const fresh = await backups.freshness({ maxAgeHours: 24 });
  assert.equal(fresh.ok, false);
  assert.equal(fresh.stale, true);
  assert.equal(fresh.latest, null);
});

test('a backup with no rows at all is rejected', async () => {
  const dumper = fileDumper();
  dumper.inspect = async () => ({ ok: true, tables: ['players'], counts: { players: 0 }, migrations: [], format: 'fake-1' });
  const { backups } = service({ dumper });
  const result = await backups.createBackup({ reason: 'manual' });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'EMPTY_BACKUP');
});
