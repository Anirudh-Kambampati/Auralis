// Health of whichever database is authoritative *right now*.
//
// Deliberately not a poller of both databases: Supabase stays dormant and is never queried while Neon
// is primary. A single cheap `select 1` on the active provider is all this does.
//
// One failed query is noise. Only a configured number of *consecutive, availability-related* failures
// raises an outage, and authentication or schema errors never raise one at all.
import { classifyDbError, HEALTH_QUERY, FAILOVER_KINDS, safeMessage } from './errors.js';

export function withTimeout(promise, ms, { code = 'ETIMEDOUT' } = {}) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => {
        const err = new Error(`operation timed out after ${ms} ms`);
        err.code = code;
        reject(err);
      }, ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

/**
 * @param {{
 *   probe: () => Promise<{ok: boolean}>,
 *   threshold?: number,
 *   intervalMs?: number,
 *   timeoutMs?: number,
 *   now?: () => number,
 *   logger?: Console,
 *   onOutage?: (event: any) => void,
 *   onRecovered?: (event: any) => void,
 * }} options
 */
export function createHealthMonitor({
  probe,
  threshold = 3,
  intervalMs = 60_000,
  timeoutMs = 15_000,
  now = Date.now,
  logger = console,
  onOutage = () => {},
  onRecovered = () => {},
} = {}) {
  const limit = Math.max(1, Number(threshold) || 1);
  let failures = 0;
  let outage = false;
  let last = null;
  let timer = null;
  let running = null;
  let stopped = true;

  async function check() {
    const started = now();
    let result;
    try {
      const answer = await withTimeout(Promise.resolve().then(() => probe()), timeoutMs);
      result = { ok: answer !== false && answer?.ok !== false };
      if (answer && typeof answer === 'object') result = { ...answer, ok: result.ok };
    } catch (err) {
      result = { ok: false, ...classifyDbError(err) };
    }
    result.latencyMs = Math.max(0, now() - started);
    result.at = started;
    last = result;

    if (result.ok) {
      failures = 0;
      if (outage) {
        outage = false;
        onRecovered({ at: started, latencyMs: result.latencyMs });
      }
      return { ...result, failures, outage };
    }

    failures += 1;
    // A bad password or a missing table is a deployment fault: retrying the same broken thing on
    // another database would lose writes and hide the bug. Only availability faults count.
    const eligible = result.failoverEligible ?? FAILOVER_KINDS.has(result.kind);
    if (!eligible) {
      logger.warn?.(`database health check failed (${result.kind ?? 'unknown'}), not eligible for failover: ${safeMessage(result.message)}`);
      return { ...result, failures, outage };
    }
    if (!outage && failures >= limit) {
      outage = true;
      logger.error?.(`database outage after ${failures} consecutive ${result.kind} failures`);
      onOutage({ at: started, failures, kind: result.kind, code: result.code ?? null });
    }
    return { ...result, failures, outage };
  }

  // A tick never overlaps itself: a probe still waiting on a dead socket is not joined by a second.
  function poll() {
    if (running) return running;
    running = check().finally(() => { running = null; });
    return running;
  }

  function start() {
    if (!stopped) return;
    stopped = false;
    void poll();
    timer = setInterval(() => void poll(), intervalMs);
    timer.unref?.();
  }

  function stop() {
    stopped = true;
    if (timer) clearInterval(timer);
    timer = null;
  }

  // Called after a switch: the failure streak belonged to the database we left.
  function reset() {
    failures = 0;
    outage = false;
    last = null;
  }

  return {
    check,
    poll,
    start,
    stop,
    reset,
    healthQuery: HEALTH_QUERY,
    get failures() { return failures; },
    get outage() { return outage; },
    get last() { return last; },
    status: () => ({ failures, outage, threshold: limit, last }),
  };
}
