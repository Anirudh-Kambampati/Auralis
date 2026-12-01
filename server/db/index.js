// The database runtime: configuration, backups, the state file, the monitor and the manager, wired
// together once at boot.
//
// `DATABASE_FAILOVER_ENABLED=1` turns it on. Without it the server behaves exactly as it always has:
// one Neon pool, no extra query, no scheduled dump, no state file.
import { loadConfig, validateConfig, redactedConfig, ConfigError } from './config.js';
import { createStorage } from './storage.js';
import { createDumper } from './dump.js';
import { createBackupService } from './backup.js';
import { createStateStore, createBucketStateStore } from './state.js';
import { createInspector } from './verify.js';
import { createFailoverManager, stateFilePath } from './manager.js';
import { createHealthMonitor } from './monitor.js';
import { createDbAdmin } from './admin.js';
import { safeMessage } from './errors.js';

export { DB_STATE } from './state.js';
export { ConfigError } from './config.js';

/**
 * @param {{
 *   env?: NodeJS.ProcessEnv,
 *   openPgStore: (url: string, legacy: string, opts: { lazy: boolean, db?: any }) => Promise<any>,
 *   legacy?: string,
 *   lazy?: boolean,
 *   logger?: Console,
 *   onSwitched?: (event: { store: any, provider: string }) => void,
 *   now?: () => number,
 * }} options
 */
export async function createDbRuntime({
  env = process.env,
  openPgStore,
  legacy,
  lazy = false,
  logger = console,
  onSwitched = () => {},
  now = Date.now,
} = {}) {
  const config = loadConfig(env);
  const validation = validateConfig(config);

  if (!config.failoverEnabled) {
    return {
      enabled: false,
      config,
      db: { players: {}, houses: {} },
      warnings: validation.warnings,
      writesFrozen: () => false,
      assertWritable: () => true,
      publicConfig: () => redactedConfig(config),
      monitorStatus: () => null,
      storageStatus: () => null,
      start: () => {},
      stop: () => {},
      admin: null,
      status: async () => ({ disabled: true, reason: 'DATABASE_FAILOVER_ENABLED is not set', config: redactedConfig(config) }),
    };
  }

  // Fail closed: a service that claims failover but cannot take or restore a backup is worse than one
  // that never offered it, so a broken configuration stops the boot with the exact problems listed.
  if (!validation.ok) throw new ConfigError(validation.errors);
  for (const warning of validation.warnings) logger.warn?.(`[database] ${warning}`);

  let onWritesResumed = () => {};
  const storage = createStorage(config);
  const dumper = createDumper({ logger, ...(config.dumpFile ? { pgDumpBin: config.dumpFile } : {}), ...(config.restoreFile ? { pgRestoreBin: config.restoreFile } : {}) });
  const canonical = { players: {}, houses: {} };

  const backups = createBackupService({
    storage,
    dumper,
    primaryUrl: config.primaryUrl,
    fallbackUrl: config.fallbackUrl,
    encryptionKey: config.encryptionKey,
    retention: config.retention,
    now,
    logger,
  });

  // Where the note of which database is in charge lives. A configured file wins; otherwise, with backups going to S3,
  // the note goes in the same bucket, because a host like Render's free plan wipes its disk on every restart.
  const stateFile = stateFilePath(config);
  const stateStore = !stateFile && storage.kind === 's3'
    ? createBucketStateStore({ storage, now, logger })
    : createStateStore({ file: stateFile, now });
  const inspector = createInspector({ logger });

  const manager = createFailoverManager({
    config,
    stateStore,
    backups,
    inspector,
    logger,
    now,
    onSwitched: (event) => onSwitched(event),
    onWritesResumed: () => {
      try { onWritesResumed(); } catch (err) { logger.error?.(`[database] resume failed: ${safeMessage(err)}`); }
    },
    // The store is always Postgres here: failover is between two Postgres databases.
    openStore: (url) => openPgStore(url, legacy, { lazy, db: canonical }),
  });

  const monitor = createHealthMonitor({
    // Only the database that is authoritative right now. Supabase is never polled while dormant.
    probe: async () => {
      const current = manager.store;
      if (!current?.ping) return { ok: false, kind: 'unknown' };
      const ok = await current.ping();
      return ok ? { ok: true } : { ok: false, kind: 'unknown' };
    },
    threshold: config.failureThreshold,
    intervalMs: config.healthIntervalSeconds * 1000,
    logger,
    onOutage: (event) => {
      // An outage of the fallback has nowhere to fail over to; it is reported, not acted on.
      if (manager.activeProvider !== 'neon') return;
      if (!config.autoFailover) {
        logger.error?.(`[database] neon is down (${event.kind}); automatic failover is disabled — POST /api/db/failover`);
        return;
      }
      void manager.failover(`auto:${event.kind}`, { auto: true }).then((result) => {
        if (!result.ok) logger.error?.(`[database] automatic failover did not complete: ${result.error}`);
      });
    },
    // Recovery of Neon is never a reason to switch back: the fallback has newer writes.
    onRecovered: (event) => logger.log?.(`[database] provider answers again after ${event.latencyMs} ms; failback still needs approval`),
  });

  let backupTimer = null;
  let started = false;

  const runtime = {
    enabled: true,
    config,
    db: canonical,
    backups,
    manager,
    stateStore,
    monitor,
    storage,
    warnings: validation.warnings,
    writesFrozen: () => manager.writesFrozen || manager.blocked,
    assertWritable: () => manager.assertWritable(),
    publicConfig: () => redactedConfig(config),
    storageStatus: () => ({ kind: storage.kind, durable: storage.durable }),
    monitorStatus: () => monitor.status(),
    status: async () => ({ enabled: true, config: redactedConfig(config), ...(await manager.status()) }),
    async bootstrap() {
      const store = await manager.bootstrap();
      return store;
    },
    start(session = {}) {
      if (started) return;
      started = true;
      const resume = session.onWritesResumed ?? (() => {});
      onWritesResumed = resume;
      monitor.start();
      // A daily dump against a free Neon branch is a handful of seconds of compute; the interval is
      // configurable and 0 turns the scheduler off (manual backups still work).
      if (config.backupIntervalHours > 0) {
        backupTimer = setInterval(() => {
          void backups.createBackup({ reason: 'scheduled' }).then((result) => {
            if (!result.ok) logger.error?.(`[database] scheduled backup failed: ${result.error}`);
          });
        }, config.backupIntervalHours * 3_600_000);
        backupTimer.unref?.();
      }
      logger.log?.(`[database] failover enabled: primary neon, fallback ${config.fallbackUrl ? 'configured' : 'missing'}, backups ${storage.kind}${storage.durable ? '' : ' (not durable across a redeploy)'}`);
    },
    stop() {
      monitor.stop();
      if (backupTimer) clearInterval(backupTimer);
      backupTimer = null;
      started = false;
    },
  };

  if (config.adminToken) runtime.admin = createDbAdmin({ runtime, adminToken: config.adminToken, logger });

  return runtime;
}
