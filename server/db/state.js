// Which database is authoritative, kept *outside* both databases.
//
// A failover state that lived in the database it is about would be unreadable exactly when it is
// needed. This is a small JSON file next to the backups (or on durable storage), written atomically
// and readable by every restart.
import fs from 'node:fs';
import path from 'node:path';

export const DB_STATE = Object.freeze({
  PRIMARY_NEON: 'PRIMARY_NEON',
  FAILOVER_PENDING: 'FAILOVER_PENDING',
  RESTORING_SUPABASE: 'RESTORING_SUPABASE',
  ACTIVE_SUPABASE: 'ACTIVE_SUPABASE',
  RECOVERY_PENDING: 'RECOVERY_PENDING',
  RESTORING_NEON: 'RESTORING_NEON',
  RECOVERY_VALIDATION: 'RECOVERY_VALIDATION',
});

export const STATES = Object.values(DB_STATE);
const PROVIDERS = new Set(['neon', 'supabase']);

// A switch that was interrupted by a crash or a deploy. On the next boot we cannot know whether the
// target database finished restoring, so the manager fails closed (writes stop) and asks a person.
export const TRANSIENT_STATES = new Set([
  DB_STATE.FAILOVER_PENDING,
  DB_STATE.RESTORING_SUPABASE,
  DB_STATE.RESTORING_NEON,
]);

export const initialState = () => ({
  state: DB_STATE.PRIMARY_NEON,
  activeProvider: 'neon',
  generation: 0,
  updatedAt: null,
  lastFailoverAt: null,
  lastFailoverReason: null,
  lastRecoveryAt: null,
  lastError: null,
  pendingApproval: false,
  backupId: null,
  // Set when a switch was interrupted: the manager refuses writes until an operator resolves it.
  interrupted: false,
});

export class StateError extends Error {
  constructor(message, { corrupt = false } = {}) {
    super(message);
    this.name = 'StateError';
    this.corrupt = corrupt;
  }
}

// A state read back from wherever it is kept: anything that is not a known state and provider is refused, never guessed.
function checkedState(raw, where) {
  if (!raw || typeof raw !== 'object' || !STATES.includes(raw.state) || !PROVIDERS.has(raw.activeProvider)) {
    throw new StateError(`${where} is not a valid state`, { corrupt: true });
  }
  return { ...initialState(), ...raw };
}
// The next state from the current one and a change: checked, stamped and numbered. Shared by both stores.
function nextState(current, patch, now) {
  const next = { ...current, ...patch };
  if (!STATES.includes(next.state)) throw new StateError(`refusing to persist unknown state ${next.state}`);
  if (!PROVIDERS.has(next.activeProvider)) throw new StateError(`refusing to persist unknown provider ${next.activeProvider}`);
  next.updatedAt = now();
  next.generation = (Number(current.generation) || 0) + 1;
  return next;
}
const resolvedPatch = ({ provider, note }) => {
  if (!PROVIDERS.has(provider)) throw new StateError('provider must be neon or supabase');
  return {
    state: provider === 'supabase' ? DB_STATE.ACTIVE_SUPABASE : DB_STATE.PRIMARY_NEON,
    activeProvider: provider,
    interrupted: false,
    pendingApproval: false,
    lastError: note ? String(note).slice(0, 500) : null,
  };
};

/**
 * The state kept in the backup bucket (S3), for hosts whose disk is wiped on every restart (Render's free plan).
 * `preload()` reads it once at boot; after that the running process works from its copy, and every change is
 * written back in order. `flush()` waits for those writes, so a switch is only finished once the bucket has it.
 * @param {{storage: {get: Function, put: Function, head: Function}, key?: string, now?: () => number, logger?: any}} options
 */
export function createBucketStateStore({ storage, key = 'state/failover-state.json', now = Date.now, logger = console }) {
  let cached = null;
  let writes = Promise.resolve();
  let lastWriteError = null;

  async function preload() {
    // No object yet means this deployment has never switched: it starts on the primary.
    const exists = await storage.head(key);
    if (!exists) { cached = initialState(); return { ...cached }; }
    let raw;
    try {
      raw = JSON.parse((await storage.get(key)).toString('utf8'));
    } catch {
      throw new StateError(`failover state ${key} in the bucket is unreadable`, { corrupt: true });
    }
    cached = checkedState(raw, `failover state ${key} in the bucket`);
    return { ...cached };
  }

  function load() {
    if (!cached) throw new StateError('failover state has not been read from the bucket yet', { corrupt: true });
    const next = { ...cached };
    if (TRANSIENT_STATES.has(next.state)) next.interrupted = true;
    return next;
  }

  function save(patch) {
    if (!cached) throw new StateError('failover state has not been read from the bucket yet');
    const next = nextState(cached, patch, now);
    cached = next;
    const body = Buffer.from(`${JSON.stringify(next, null, 2)}\n`);
    writes = writes.then(() => storage.put(key, body)).then(
      () => { lastWriteError = null; },
      (err) => { lastWriteError = err; logger.error?.(`[database] could not save the failover state to the bucket: ${err?.message ?? err}`); },
    );
    return { ...next };
  }

  /** Waits for every change so far to reach the bucket; false when the last write failed. */
  async function flush() {
    await writes;
    return !lastWriteError;
  }

  const resolveInterrupted = (args) => save(resolvedPatch(args));

  return { load, save, flush, preload, resolveInterrupted, durable: true, file: `bucket:${key}` };
}

/**
 * @param {{file: string, fsImpl?: typeof fs, now?: () => number}} options
 */
export function createStateStore({ file, fsImpl = fs, now = Date.now }) {
  let cached = null;

  function readFromDisk() {
    // No file to remember a switch in: the state lives in memory, on the primary. That is safe only because the
    // manager refuses to switch providers without a file (a restart would forget the switch and boot on stale data).
    if (!file) return initialState();
    if (!fsImpl.existsSync(file)) return initialState();
    let raw;
    try {
      raw = JSON.parse(fsImpl.readFileSync(file, 'utf8'));
    } catch {
      // An unreadable state file is not "no state": guessing would let two databases think they are
      // both primary. Fail closed.
      throw new StateError(`failover state file ${file} is unreadable`, { corrupt: true });
    }
    return checkedState(raw, `failover state file ${file}`);
  }

  // The file is authoritative across restarts; this is the copy the running process holds.
  function load({ force = false } = {}) {
    if (!force && cached) return { ...cached };
    const next = readFromDisk();
    if (TRANSIENT_STATES.has(next.state)) next.interrupted = true;
    cached = next;
    return { ...next };
  }

  function save(patch) {
    const current = cached ?? readFromDisk();
    const next = nextState(current, patch, now);
    if (file) {
      fsImpl.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      const tmp = `${file}.${process.pid}.tmp`;
      // 0600: the file records which database is authoritative, not credentials, but it is still
      // operational data and nobody else on the host needs to read it.
      fsImpl.writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 });
      try {
        fsImpl.renameSync(tmp, file);
      } catch (err) {
        // Windows cannot always rename over an existing file.
        if (err?.code !== 'EEXIST' && err?.code !== 'EPERM') throw err;
        fsImpl.rmSync(file, { force: true });
        fsImpl.renameSync(tmp, file);
      }
    }
    cached = next;
    return { ...next };
  }

  // Only a person may clear an interrupted switch, and they must say which database is authoritative.
  function resolveInterrupted({ provider, note }) {
    if (!PROVIDERS.has(provider)) throw new StateError('provider must be neon or supabase');
    const state = provider === 'supabase' ? DB_STATE.ACTIVE_SUPABASE : DB_STATE.PRIMARY_NEON;
    return save({
      state,
      activeProvider: provider,
      interrupted: false,
      pendingApproval: false,
      lastError: note ? String(note).slice(0, 500) : null,
    });
  }

  return { load, save, resolveInterrupted, file, durable: !!file };
}
