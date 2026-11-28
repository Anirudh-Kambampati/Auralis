// What a database error actually means.
//
// Not every failure is a reason to move the game onto another database. A wrong password, a missing
// column or a typo in a migration is a fault in the deployment or the code, and failing over would
// only hide it behind a second, equally broken database. Only *availability* faults are eligible:
// the network, a timeout, a full/suspended/quota-exhausted server.
//
// Kinds: network, timeout, auth, quota, suspended, schema, unknown.
// Postgres SQLSTATE classes live at https://www.postgresql.org/docs/current/errcodes-appendix.html

const NETWORK_CODES = new Set([
  '08000', '08001', '08003', '08004', '08006', '08007', '08P01', // connection exceptions
  'ECONNREFUSED', 'ECONNRESET', 'ECONNABORTED', 'ENOTFOUND', 'EAI_AGAIN',
  'EHOSTUNREACH', 'ENETUNREACH', 'ENETDOWN', 'EPIPE', 'ENOTCONN',
]);

const TIMEOUT_CODES = new Set(['ETIMEDOUT', 'ESOCKETTIMEDOUT', 'PROTOCOL_SEQUENCE_TIMEOUT']);

// 53000 insufficient_resources, 53100 disk_full, 53200 out_of_memory, 53300 too_many_connections.
// A free-tier project that ran out of compute or storage answers with one of these.
const QUOTA_CODES = new Set(['53000', '53100', '53200', '53300']);

// A database that is paused, restoring, shutting down or cannot accept connections right now.
const SUSPENDED_CODES = new Set(['57P01', '57P02', '57P03', '57P05']);

// Authentication/authorisation and "that database does not exist": a configuration fault, never a failover.
const AUTH_CODES = new Set(['28P01', '28000', '42501', '3D000']);

// Bad SQL, a missing table/column, a type mismatch, a broken migration.
const SCHEMA_CODES = new Set(['42P01', '42703', '42702', '42804', '42883', '42601', '42P07', '42710', '42P10']);

const AUTH_MESSAGE = /password authentication failed|no pg_hba\.conf entry|role ".+" does not exist|SASL|authentication failed/i;
const SUSPENDED_MESSAGE = /project .*?(is )?(paused|suspended|sleeping)|endpoint .*?(is )?(not available|not ready|disabled)|database system is (starting up|shutting down)|the database system is in recovery mode/i;
const QUOTA_MESSAGE = /too many connections|remaining connection slots|disk (is )?full|out of memory|insufficient resources|storage (limit|quota) exceeded/i;
const TIMEOUT_MESSAGE = /timeout expired|timed out|timeout/i;
const NETWORK_MESSAGE = /connection terminated|connection closed|connection refused|socket hang up|getaddrinfo|network is unreachable|server closed the connection/i;

// Kinds that may, after enough consecutive failures, move the app to the fallback database.
export const FAILOVER_KINDS = new Set(['network', 'timeout', 'quota', 'suspended']);

// A statement that only reads. Probing with this never mutates anything.
export const HEALTH_QUERY = 'select 1 as ok';

/**
 * @param {any} err
 * @returns {{kind: string, code: string|null, failoverEligible: boolean, resourceExhaustion: boolean, message: string}}
 */
export function classifyDbError(err) {
  const code = err?.code == null ? null : String(err.code);
  const message = String(err?.message ?? err ?? '');
  let kind = 'unknown';
  if (code && NETWORK_CODES.has(code)) kind = 'network';
  else if (code && TIMEOUT_CODES.has(code)) kind = 'timeout';
  else if (code && QUOTA_CODES.has(code)) kind = 'quota';
  else if (code && SUSPENDED_CODES.has(code)) kind = 'suspended';
  else if (code && AUTH_CODES.has(code)) kind = 'auth';
  else if (code && SCHEMA_CODES.has(code)) kind = 'schema';
  // Drivers do not always carry a SQLSTATE (a dead socket, a refused connect), so the message decides.
  else if (AUTH_MESSAGE.test(message)) kind = 'auth';
  else if (SUSPENDED_MESSAGE.test(message)) kind = 'suspended';
  else if (QUOTA_MESSAGE.test(message)) kind = 'quota';
  else if (TIMEOUT_MESSAGE.test(message)) kind = 'timeout';
  else if (NETWORK_MESSAGE.test(message)) kind = 'network';
  return {
    kind,
    code,
    failoverEligible: FAILOVER_KINDS.has(kind),
    resourceExhaustion: kind === 'quota',
    message: safeMessage(err),
  };
}

export const isFailoverEligible = (err) => classifyDbError(err).failoverEligible;

// Logging an error must never print a connection string, a password or a token. Callers log this
// instead of `err.message`; the raw error stays out of the log.
export function safeMessage(err) {
  const message = String(err?.message ?? err ?? 'unknown error');
  return redactSecrets(message);
}

export function redactSecrets(text) {
  return String(text)
    // postgres://user:pass@host/db and postgresql://…
    .replace(/\b(postgres(?:ql)?:\/\/)[^\s"'<>]+/gi, '$1<redacted>')
    .replace(/(password\s*[=:]\s*)\S+/gi, '$1<redacted>')
    .replace(/(service_role[^=:]*[=:]\s*)\S+/gi, '$1<redacted>');
}
