// The single place that decides which database is authoritative.
//
// Invariants, in the order they matter:
//   1. exactly one provider is writable at a time;
//   2. no write happens between "freeze" and "resume" — the in-memory world is the buffer, and it is
//      flushed to whichever database becomes authoritative when writes resume;
//   3. a switch to Supabase happens only after a backup has restored and validated;
//   4. coming back to Neon happens only on explicit approval, and only after the *fallback's* data has
//      been exported, restored into Neon and validated there;
//   5. if any of that cannot be established, stop: leave the last known-good provider active and say so.
import path from 'node:path';
import { DB_STATE } from './state.js';
import { safeMessage } from './errors.js';

export class FailoverBlockedError extends Error {
  constructor(message) {
    super(message);
    this.name = 'FailoverBlockedError';
    this.code = 'WRITES_FROZEN';
  }
}

const TRANSIENT = new Set([DB_STATE.FAILOVER_PENDING, DB_STATE.RESTORING_SUPABASE, DB_STATE.RESTORING_NEON]);

function describeMismatch(verification) {
  if (!verification) return 'unknown';
  const parts = [];
  if (verification.error) parts.push(verification.error);
  if (verification.missingVersions?.length) parts.push(`missing migrations ${verification.missingVersions.join(',')}`);
  for (const m of verification.mismatches ?? []) parts.push(`${m.table}: expected ${m.expected ?? '?'} got ${m.actual ?? 'missing'}`);
  return parts.join('; ') || 'schema or row counts differ';
}

/**
 * @param {{
 *   config: any,
 *   stateStore: any,
 *   backups: any,
 *   inspector: any,
 *   openStore: (url: string, provider: 'neon'|'supabase') => Promise<any>,
 *   logger?: Console,
 *   now?: () => number,
 *   onWritesResumed?: () => void,
 *   onSwitched?: (event: { store: any, provider: 'neon'|'supabase' }) => void,
 * }} options
 */
export function createFailoverManager({
  config,
  stateStore,
  backups,
  inspector,
  openStore,
  logger = console,
  now = Date.now,
  onWritesResumed = () => {},
  onSwitched = () => {},
}) {
  let persisted;
  let state;
  let activeProvider;
  let blocked = false;
  let frozen = false;
  let store = null;
  let lock = null;
  let lastError = null;

  function loadState() {
  blocked = false;
  lastError = null;
  try {
    persisted = stateStore.load();
    state = persisted.state;
    activeProvider = persisted.activeProvider;
    if (persisted.interrupted) {
      blocked = true;
      logger.error?.(`database state ${state} means a switch was interrupted; refusing writes until an operator resolves it`);
    }
  } catch (err) {
    // No trustworthy state: fail closed rather than guess which database is authoritative.
    blocked = true;
    lastError = safeMessage(err);
    persisted = { state: DB_STATE.PRIMARY_NEON, activeProvider: 'neon', generation: 0 };
    state = persisted.state;
    activeProvider = persisted.activeProvider;
    logger.error?.(`failover state is unusable: ${lastError}`);
  }
  }
  // A bucket-kept state is read at boot, before anything else: until then the manager stays closed.
  if (stateStore.preload) { blocked = true; persisted = { state: DB_STATE.PRIMARY_NEON, activeProvider: 'neon', generation: 0 }; state = persisted.state; activeProvider = 'neon'; }
  else loadState();

  const urlFor = (provider) => (provider === 'supabase' ? config.fallbackUrl : config.primaryUrl);

  function persist(patch = {}) {
    persisted = stateStore.save({ ...persisted, state, activeProvider, ...patch });
    return persisted;
  }

  function withLock(name, fn) {
    if (lock) return Promise.resolve({ ok: false, error: 'operation-in-progress', operation: lock });
    lock = name;
    // A lock held across an await is the only thing preventing two switches running at once.
    return Promise.resolve()
      .then(fn)
      .finally(() => { lock = null; });
  }

  async function freeze() {
    if (frozen) return;
    frozen = true;
    // Let the save that is already in flight land before the pool closes, so it is not lost.
    await Promise.resolve(store?.idle?.()).catch(() => {});
  }

  function unfreeze() {
    if (!frozen) return;
    frozen = false;
    // In-memory changes made while frozen were never written; they go to the new provider now.
    try { onWritesResumed(); } catch (err) { logger.error?.(`could not resume writes: ${safeMessage(err)}`); }
  }

  async function switchTo(provider) {
    const url = urlFor(provider);
    if (!url) throw new Error(`no connection string configured for ${provider}`);
    // The new pool is opened and hydrated *before* the old one is closed, so a failed open leaves the
    // running database untouched. Writes are frozen throughout, so the overlap cannot split writes.
    const next = await openStore(url, provider);
    const previous = store;
    store = next;
    activeProvider = provider;
    state = provider === 'supabase' ? DB_STATE.ACTIVE_SUPABASE : DB_STATE.PRIMARY_NEON;
    if (previous) await Promise.resolve(previous.close?.()).catch(() => {});
    persist({ interrupted: false });
    if (stateStore.flush && !(await stateStore.flush())) logger.error?.('[database] the switch is live but the bucket did not take its state: a restart would stop writes until an operator resolves it');
    onSwitched({ store: next, provider });
    return next;
  }

  async function verifyTarget({ targetUrl, metadata }) {
    if (metadata?.counts) {
      const compared = await inspector.verifyRestore({
        targetUrl,
        expected: { migrations: metadata.migrations ?? [], counts: metadata.counts },
      });
      if (!compared.ok) return compared;
    }
    // A pg_dump backup carries no per-table counts; prove the schema answers and the core tables exist.
    const actual = await inspector.inspect(targetUrl);
    if (!actual.ok) return { ok: false, error: actual.error };
    const missing = (metadata?.tables ?? []).filter((t) => !(t in actual.counts));
    if (missing.length) return { ok: false, error: `missing tables: ${missing.join(', ')}` };
    return { ok: true };
  }

  async function bootstrap() {
    if (stateStore.preload) {
      // Unreachable bucket: fail the boot (it is retried) rather than run without knowing which database is in charge.
      await stateStore.preload();
      loadState();
    }
    if (blocked) {
      // Read-only boot from the provider the state names, so operators can see the data and decide.
      store = await openStore(urlFor(activeProvider), activeProvider);
      onSwitched({ store, provider: activeProvider });
      return store;
    }
    const provider = activeProvider === 'supabase' ? 'supabase' : 'neon';
    store = await openStore(urlFor(provider), provider);
    state = provider === 'supabase' ? DB_STATE.ACTIVE_SUPABASE : DB_STATE.PRIMARY_NEON;
    persist({ interrupted: false });
    onSwitched({ store, provider });
    return store;
  }

  /**
   * Move the application onto the fallback. Automatic when the health monitor reports an outage; also
   * callable by an operator. Never runs concurrently with another switch.
   */
  async function failover(reason = 'manual', { auto = false } = {}) {
    return withLock('failover', async () => {
      if (blocked) return { ok: false, error: 'blocked: a previous switch was interrupted', requiresManual: true };
      // Without a state file a switch would be forgotten on the next restart, which would then boot on the old database.
      if (!stateStore.durable) return { ok: false, error: 'failover is off: there is nowhere to remember a switch across restarts (set BACKUP_S3_BUCKET, DATABASE_STATE_FILE or BACKUP_STORAGE_PATH)' };
      if (activeProvider === 'supabase') return { ok: false, error: 'supabase is already active', state };
      if (!config.fallbackUrl) return { ok: false, error: 'SUPABASE_DATABASE_URL is not configured', state };

      state = DB_STATE.FAILOVER_PENDING;
      persist({ lastFailoverReason: reason, lastError: null });
      await freeze();
      let switched = false;
      try {
        // The latest valid backup, and its age: a restore can only ever bring back what was in it.
        const fresh = await backups.ensureFresh({ maxAgeHours: config.backupMaxAgeHours, reason: `pre-failover:${reason}` });
        if (!fresh.ok || !fresh.latest) throw new Error(fresh.error ?? 'there is no valid backup to restore');

        state = DB_STATE.RESTORING_SUPABASE;
        persist({ backupId: fresh.latest.id });
        const restored = await backups.restore(fresh.latest.id, { targetUrl: config.fallbackUrl, confirm: fresh.latest.id });
        if (!restored.ok) throw new Error(restored.error ?? 'restore failed');

        const verified = await verifyTarget({ targetUrl: config.fallbackUrl, metadata: fresh.latest });
        if (!verified.ok) throw new Error(`restore verification failed: ${describeMismatch(verified)}`);

        await switchTo('supabase');
        switched = true;
        persist({ lastFailoverAt: now(), lastError: null, pendingApproval: false });
        logger.log?.(`failover complete: supabase is authoritative (backup ${fresh.latest.id})`);
        return {
          ok: true,
          state,
          provider: 'supabase',
          backupId: fresh.latest.id,
          backupAgeHours: fresh.ageHours,
          // Anything written after this backup is not in the restored copy. Never call that zero loss.
          dataLossWindow: fresh.stale ? fresh.dataLossWindow : (fresh.dataLossWindow ?? null),
          staleBackup: Boolean(fresh.stale),
          auto,
        };
      } catch (err) {
        const error = safeMessage(err);
        lastError = error;
        // If we never moved, Neon stays primary (it may recover). If we did move, it stays authoritative.
        state = switched ? DB_STATE.ACTIVE_SUPABASE : DB_STATE.PRIMARY_NEON;
        persist({ lastError: error, pendingApproval: !switched });
        logger.error?.(`failover failed${auto ? ' (automatic)' : ''}: ${error}`);
        return { ok: false, state, provider: activeProvider, error, requiresManual: !switched, auto };
      } finally {
        unfreeze();
      }
    });
  }

  /** First half of a failback: ask, and remember that the answer is pending. */
  async function requestRecovery(reason = 'manual') {
    return withLock('request-recovery', async () => {
      if (activeProvider !== 'supabase') return { ok: false, error: 'neon is already primary' };
      state = DB_STATE.RECOVERY_PENDING;
      persist({ pendingApproval: true, lastFailoverReason: reason });
      return { ok: true, state, requiresApproval: true };
    });
  }

  /**
   * Move back to Neon. Requires `approve` from a person: automatic failback is deliberately not a
   * thing here, because the fallback has been collecting writes that Neon has never seen.
   */
  async function recoverToNeon({ approve = false, operator = null, reason = 'manual' } = {}) {
    return withLock('recover', async () => {
      if (blocked) return { ok: false, error: 'blocked: a previous switch was interrupted', requiresManual: true };
      if (activeProvider !== 'supabase') return { ok: false, error: 'neon is already primary' };
      if (!approve) {
        state = DB_STATE.RECOVERY_PENDING;
        persist({ pendingApproval: true });
        return {
          ok: false,
          requiresApproval: true,
          state,
          error: 'failback needs explicit approval (POST /api/db/recover with {"approve":true})',
        };
      }

      // Neon must be answering before anything is written to it.
      const health = await inspector.inspect(config.primaryUrl).catch((err) => ({ ok: false, error: safeMessage(err) }));
      if (!health.ok) {
        return { ok: false, state, error: `primary is not reachable: ${health.error ?? 'no answer'}`, requiresManual: true };
      }

      state = DB_STATE.RESTORING_NEON;
      persist({ pendingApproval: false });
      await freeze();
      try {
        // Export the live fallback — this is the copy that holds every write made during the outage.
        const exported = await backups.createBackup({
          reason: `pre-failback:${reason}`,
          sourceUrl: config.fallbackUrl,
          sourceName: 'supabase',
        });
        if (!exported.ok) throw new Error(`could not export the fallback: ${exported.error}`);

        const restored = await backups.restore(exported.id, {
          targetUrl: config.primaryUrl,
          confirm: exported.id,
          allowPrimary: true, // the explicit approval above is what allows this
        });
        if (!restored.ok) throw new Error(restored.error ?? 'restore into neon failed');

        state = DB_STATE.RECOVERY_VALIDATION;
        persist({ backupId: exported.id });
        const verified = await verifyTarget({ targetUrl: config.primaryUrl, metadata: exported.metadata });
        if (!verified.ok) throw new Error(`neon failed validation: ${describeMismatch(verified)}`);

        await switchTo('neon');
        persist({ lastRecoveryAt: now(), lastError: null, pendingApproval: false });
        logger.log?.(`failback complete: neon is authoritative (${operator ? `approved by ${operator}` : 'approved'}${reason ? `, ${reason}` : ''})`);
        return { ok: true, state, provider: 'neon', backupId: exported.id };
      } catch (err) {
        const error = safeMessage(err);
        lastError = error;
        // Supabase stays authoritative. Neon may be half restored; it must not receive traffic.
        state = DB_STATE.RECOVERY_VALIDATION;
        persist({ lastError: error, lastRecoveryAt: null, pendingApproval: false });
        logger.error?.(`failback aborted, supabase stays authoritative: ${error}`);
        return { ok: false, state, provider: activeProvider, error, requiresManual: true };
      } finally {
        unfreeze();
      }
    });
  }

  /** An operator says which database is authoritative after an interrupted switch. */
  async function resolveInterrupted({ provider, note = null } = {}) {
    return withLock('resolve', async () => {
      if (!blocked) return { ok: false, error: 'there is no interrupted switch to resolve' };
      if (provider !== 'neon' && provider !== 'supabase') return { ok: false, error: 'provider must be neon or supabase' };
      stateStore.resolveInterrupted({ provider, note });
      blocked = false;
      await switchTo(provider);
      logger.warn?.(`interrupted switch resolved by operator: ${provider} is authoritative`);
      return { ok: true, provider, state };
    });
  }

  function assertWritable() {
    if (blocked) throw new FailoverBlockedError('database provider is not established; writes are stopped');
    if (frozen) throw new FailoverBlockedError('a database switch is in progress; writes are frozen');
    return true;
  }

  async function status() {
    return {
      state,
      provider: activeProvider,
      blocked,
      writesFrozen: frozen,
      operation: lock,
      generation: persisted?.generation ?? 0,
      updatedAt: persisted?.updatedAt ?? null,
      lastFailoverAt: persisted?.lastFailoverAt ?? null,
      lastFailoverReason: persisted?.lastFailoverReason ?? null,
      lastRecoveryAt: persisted?.lastRecoveryAt ?? null,
      pendingApproval: Boolean(persisted?.pendingApproval),
      lastError,
      backupId: persisted?.backupId ?? null,
      backups: await backups.status().catch(() => null),
    };
  }

  return {
    bootstrap,
    failover,
    requestRecovery,
    recoverToNeon,
    resolveInterrupted,
    assertWritable,
    freeze,
    unfreeze,
    status,
    get store() { return store; },
    get state() { return state; },
    get activeProvider() { return activeProvider; },
    get writesFrozen() { return frozen; },
    get blocked() { return blocked; },
    get operation() { return lock; },
    get lastError() { return lastError; },
    isTransient: () => TRANSIENT.has(state),
  };
}

// The state file lives beside the backups when it is not named explicitly: durable if the backups are.
export function stateFilePath(config) {
  if (config.stateFile) return config.stateFile;
  if (config.backupPath) return path.join(config.backupPath, config.defaults.stateFile);
  return null;
}
