// The failover manager, end to end, against in-memory storage and fake databases.
// Each test names the failure it covers in the scenario list from the brief.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createFailoverManager, FailoverBlockedError } from './manager.js';
import { createBackupService } from './backup.js';
import { createStateStore, DB_STATE } from './state.js';
import { createHealthMonitor } from './monitor.js';
import { memoryStorage, fileDumper, fakeStore, fakeInspector, clock, deferred, silent } from './fakes.js';

const PRIMARY = 'postgresql://u:p@ep-neon-1.aws.neon.tech/auralis?sslmode=require';
const FALLBACK = 'postgresql://u:p@db.cyznwhoqrjpgviilrubu.supabase.co:5432/postgres';

function harness({ verify = () => true, dumper = fileDumper(), clock: c = clock(), stateFile = null } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'auralis-manager-test-'));
  const file = stateFile ?? path.join(dir, 'failover-state.json');
  const config = {
    failoverEnabled: true,
    autoFailover: true,
    provider: 'neon',
    primaryUrl: PRIMARY,
    fallbackUrl: FALLBACK,
    backupMaxAgeHours: 48,
    backupPath: dir,
    stateFile: file,
    defaults: { stateFile: 'failover-state.json' },
    retention: 7,
    encryptionKey: 'test-passphrase',
    adminToken: 'test-token',
    storage: 'local',
  };
  const storage = memoryStorage();
  const backups = createBackupService({
    storage, dumper, primaryUrl: PRIMARY, fallbackUrl: FALLBACK,
    encryptionKey: config.encryptionKey, retention: 7, now: c.now, logger: silent,
  });
  const inspector = fakeInspector({ verify });
  const opened = [];
  const openStore = async (url, provider) => {
    const store = fakeStore(provider, { url });
    opened.push({ url, provider, store });
    return store;
  };
  const events = { resumed: 0, switched: [] };
  const manager = createFailoverManager({
    config,
    stateStore: createStateStore({ file, now: c.now }),
    backups,
    inspector,
    openStore,
    logger: silent,
    now: c.now,
    onWritesResumed: () => { events.resumed += 1; },
    onSwitched: (event) => events.switched.push(event.provider),
  });
  return { manager, backups, dumper, inspector, storage, opened, config, clock: c, events, stateFile: file };
}

test('1. normal operation: Neon is the only authoritative database', async () => {
  const h = harness();
  const store = await h.manager.bootstrap();
  assert.equal(h.manager.activeProvider, 'neon');
  assert.equal(h.manager.state, DB_STATE.PRIMARY_NEON);
  assert.equal(store.provider, 'neon');
  assert.equal(h.manager.assertWritable(), true);
  assert.equal(h.opened.length, 1);
  assert.equal(h.dumper.restores.length, 0, 'nothing is restored while Neon is healthy');
});

test('2. a scheduled backup runs and is the one a failover would use', async () => {
  const h = harness();
  await h.manager.bootstrap();
  const made = await h.backups.createBackup({ reason: 'scheduled' });
  assert.equal(made.ok, true);
  assert.equal((await h.backups.latest()).id, made.id);
});

test('4. Neon stops answering: failover restores the backup and switches to Supabase', async () => {
  const h = harness();
  await h.manager.bootstrap();
  const seeded = await h.backups.createBackup({ reason: 'pre-failover' });

  const result = await h.manager.failover('auto:network', { auto: true });
  assert.equal(result.ok, true, result.error);
  assert.equal(result.provider, 'supabase');
  assert.equal(h.manager.state, DB_STATE.ACTIVE_SUPABASE);
  assert.equal(h.manager.activeProvider, 'supabase');

  // 6. the restore went into Supabase, from the backup that was validated.
  assert.equal(h.dumper.restores.length, 1);
  assert.equal(h.dumper.restores[0].url, FALLBACK);
  assert.equal(result.backupId, seeded.id);

  // safe pool replacement: the old store is closed, exactly one is open
  const neon = h.opened.find((o) => o.provider === 'neon').store;
  const supa = h.opened.find((o) => o.provider === 'supabase').store;
  assert.equal(neon.closed, true);
  assert.equal(h.manager.store, supa);
  assert.deepEqual(h.events.switched, ['neon', 'supabase']);
});

test('5. quota exhaustion (SQLSTATE 53000) is what moves the app, after the threshold', async () => {
  const h = harness();
  await h.manager.bootstrap();
  await h.backups.createBackup({ reason: 'pre-failover' });

  let pending = null;
  let kind = null;
  const monitor = createHealthMonitor({
    probe: async () => { const err = new Error('insufficient resources'); err.code = '53000'; throw err; },
    threshold: 3,
    logger: silent,
    onOutage: (event) => {
      kind = event.kind;
      pending = h.manager.failover(`auto:${event.kind}`, { auto: true });
    },
  });
  await monitor.check();
  await monitor.check();
  assert.equal(pending, null, 'two failures are not an outage');
  await monitor.check();
  assert.equal(kind, 'quota');
  const failedOver = await pending;
  assert.equal(failedOver?.ok, true);
  assert.equal(h.manager.activeProvider, 'supabase');
});

test('8. writes continue while Supabase is authoritative', async () => {
  const h = harness();
  await h.manager.bootstrap();
  await h.backups.createBackup({ reason: 'pre-failover' });
  await h.manager.failover('auto:timeout');

  assert.equal(h.manager.writesFrozen, false);
  assert.equal(h.manager.assertWritable(), true);
  await h.manager.store.saveAll();
  assert.equal(h.manager.store.saves, 1);
});

test('9. Neon answering again does not switch back on its own', async () => {
  const h = harness();
  await h.manager.bootstrap();
  await h.backups.createBackup({ reason: 'pre-failover' });
  await h.manager.failover('auto:network');
  const before = h.manager.store;

  // The active provider (Supabase) is healthy; Neon's recovery is not even observed by the manager.
  const monitor = createHealthMonitor({ probe: () => h.manager.store.ping(), threshold: 1, logger: silent });
  await monitor.check();
  assert.equal(h.manager.activeProvider, 'supabase');
  assert.equal(h.manager.state, DB_STATE.ACTIVE_SUPABASE);
  assert.equal(h.manager.store, before);
});

test('10 & 11. failback needs approval, preserves Supabase writes and blocks concurrent switches', async () => {
  const h = harness();
  await h.manager.bootstrap();
  await h.backups.createBackup({ reason: 'pre-failover' });
  await h.manager.failover('auto:network');

  // A write that only exists in the fallback.
  await h.manager.store.saveAll();
  const supa = h.manager.store;

  const unapproved = await h.manager.recoverToNeon({});
  assert.equal(unapproved.ok, false);
  assert.equal(unapproved.requiresApproval, true);
  assert.equal(h.manager.state, DB_STATE.RECOVERY_PENDING);
  assert.equal(h.manager.activeProvider, 'supabase', 'an unapproved attempt does not move traffic');

  const result = await h.manager.recoverToNeon({ approve: true, operator: 'test' });
  assert.equal(result.ok, true, result.error);
  assert.equal(h.manager.activeProvider, 'neon');
  assert.equal(h.manager.state, DB_STATE.PRIMARY_NEON);

  // The export came from Supabase, the restore went into Neon with explicit permission, and it was verified.
  assert.equal(h.dumper.dumps.at(-1).url, FALLBACK);
  assert.equal(h.dumper.restores.at(-1).url, PRIMARY);
  assert.equal(h.dumper.restores.at(-1).opts.allowSchemaMismatch, false);
  assert.equal(h.inspector.calls.some((c) => c.kind === 'verify' && c.targetUrl === PRIMARY), true);
  assert.equal(supa.closed, true);
  assert.equal(h.manager.store.provider, 'neon');
});

test('11. a switch in progress freezes writes and refuses a second switch', async () => {
  const gate = deferred();
  const h = harness({ dumper: fileDumper({ gate }) });
  await h.manager.bootstrap();
  await h.backups.createBackup({ reason: 'pre-failover' });

  const first = h.manager.failover('manual');
  for (let i = 0; i < 50 && !h.manager.writesFrozen; i += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(h.manager.writesFrozen, true);
  assert.throws(() => h.manager.assertWritable(), FailoverBlockedError);
  const second = await h.manager.failover('manual');
  assert.equal(second.ok, false);
  assert.equal(second.error, 'operation-in-progress');

  gate.resolve();
  const done = await first;
  assert.equal(done.ok, true);
  assert.equal(h.manager.writesFrozen, false);
  assert.equal(h.events.resumed, 1, 'writes resume exactly once, after the switch');
});

test('12. a recovery that fails validation never becomes the live database', async () => {
  // Verification passes for the switch into the fallback and fails for the failback into Neon.
  const h = harness({ verify: (url) => url === FALLBACK });
  await h.manager.bootstrap();
  await h.backups.createBackup({ reason: 'pre-failover' });
  await h.manager.failover('auto:network');
  const supa = h.manager.store;

  const result = await h.manager.recoverToNeon({ approve: true });
  assert.equal(result.ok, false);
  assert.equal(result.requiresManual, true);
  assert.equal(h.manager.state, DB_STATE.RECOVERY_VALIDATION);
  assert.equal(h.manager.activeProvider, 'supabase', 'Supabase stays authoritative');
  assert.equal(h.manager.store, supa);
  assert.equal(supa.closed, false);
  assert.match(h.manager.lastError, /validation/i);
});

test('13. restarting the backend while Supabase is active resumes on Supabase', async () => {
  const h = harness();
  await h.manager.bootstrap();
  await h.backups.createBackup({ reason: 'pre-failover' });
  await h.manager.failover('auto:network');
  assert.equal(h.manager.activeProvider, 'supabase');

  const restarted = harness({ stateFile: h.stateFile });
  const store = await restarted.manager.bootstrap();
  assert.equal(restarted.manager.activeProvider, 'supabase');
  assert.equal(restarted.manager.state, DB_STATE.ACTIVE_SUPABASE);
  assert.equal(store.provider, 'supabase');
  assert.equal(restarted.dumper.restores.length, 0, 'a restart restores nothing');
});

test('an interrupted switch fails closed until an operator resolves it', async () => {
  const h = harness();
  createStateStore({ file: h.stateFile }).save({ state: DB_STATE.RESTORING_SUPABASE, activeProvider: 'neon' });
  const h2 = harness({ stateFile: h.stateFile });
  await h2.manager.bootstrap();
  assert.equal(h2.manager.blocked, true);
  assert.throws(() => h2.manager.assertWritable(), FailoverBlockedError);
  const resolved = await h2.manager.resolveInterrupted({ provider: 'supabase', note: 'checked' });
  assert.equal(resolved.ok, true);
  assert.equal(h2.manager.activeProvider, 'supabase');
  assert.equal(h2.manager.blocked, false);
});

test('a switch that cannot restore stays on Neon and says so', async () => {
  const h = harness({ dumper: fileDumper({ failRestore: true }) });
  await h.manager.bootstrap();
  await h.backups.createBackup({ reason: 'pre-failover' });
  const result = await h.manager.failover('manual');
  assert.equal(result.ok, false);
  assert.equal(h.manager.activeProvider, 'neon');
  assert.equal(h.manager.state, DB_STATE.PRIMARY_NEON);
  assert.equal(h.manager.writesFrozen, false, 'writes were resumed on the database still in use');
  assert.match(h.manager.lastError, /restore/i);
});

test('with no usable backup at all, failover refuses rather than opening an empty Supabase', async () => {
  const h = harness({ dumper: fileDumper({ failDump: true }) });
  await h.manager.bootstrap();
  const result = await h.manager.failover('auto:network');
  assert.equal(result.ok, false);
  assert.equal(h.dumper.restores.length, 0);
  assert.equal(h.manager.activeProvider, 'neon');
  assert.equal(h.opened.length, 1, 'no fallback store was opened');
});

test('a bucket-kept state survives a restart: a switch to supabase is remembered', async () => {
  const { createBucketStateStore, DB_STATE } = await import('./state.js');
  const objects = new Map();
  const bucket = {
    async head(k) { return objects.has(k) ? { key: k } : null; },
    async get(k) { return objects.get(k); },
    async put(k, b) { objects.set(k, b); },
  };
  const first = createBucketStateStore({ storage: bucket, logger: {} });
  assert.equal((await first.preload()).activeProvider, 'neon'); // nothing kept yet: the primary
  first.save({ state: DB_STATE.ACTIVE_SUPABASE, activeProvider: 'supabase' });
  assert.equal(await first.flush(), true);
  const restarted = createBucketStateStore({ storage: bucket, logger: {} });
  await restarted.preload();
  assert.equal(restarted.load().activeProvider, 'supabase');
  // a switch caught half-way is reported as interrupted, so writes stay stopped until a person decides
  restarted.save({ state: DB_STATE.RESTORING_SUPABASE });
  await restarted.flush();
  const again = createBucketStateStore({ storage: bucket, logger: {} });
  await again.preload();
  assert.equal(again.load().interrupted, true);
});
