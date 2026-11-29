// Environment configuration for the Neon primary / Supabase fallback setup.
//
// The Supabase *project* URL is not a Postgres connection string and is never turned into one. The
// fallback connection string is read from SUPABASE_DATABASE_URL only.
import path from 'node:path';
import { redactSecrets } from './errors.js';

export class ConfigError extends Error {
  constructor(problems) {
    super(`database configuration is invalid: ${problems.join('; ')}`);
    this.name = 'ConfigError';
    this.problems = problems;
  }
}

export const PROVIDERS = new Set(['neon', 'supabase']);

const DEFAULTS = {
  provider: 'neon',
  intervalHours: 24,
  healthSeconds: 60,
  retention: 7,
  threshold: 3,
  maxAgeHours: 48,
  stateFile: 'failover-state.json',
  dumpFile: 'current.dump',
};

const truthy = (v) => /^(1|true|yes|on)$/i.test(String(v ?? '').trim());

function number(text, fallback) {
  if (text === '' || text == null) return fallback;
  const n = Number(text);
  return Number.isFinite(n) && n > 0 ? n : NaN;
}

/**
 * Reads the environment. Never throws: `problems` lists what is wrong and `validateConfig` decides
 * whether that is fatal (failover enabled) or only a warning (failover off).
 */
export function loadConfig(env = process.env) {
  const text = (key) => String(env[key] ?? '').trim();
  const problems = [];

  const provider = (text('DATABASE_PROVIDER') || DEFAULTS.provider).toLowerCase();
  if (!PROVIDERS.has(provider)) problems.push(`DATABASE_PROVIDER must be neon or supabase (got "${provider}")`);

  const intervalHours = number(text('BACKUP_INTERVAL_HOURS'), DEFAULTS.intervalHours);
  if (Number.isNaN(intervalHours)) problems.push('BACKUP_INTERVAL_HOURS must be a positive number');

  const healthSeconds = number(text('DATABASE_HEALTH_CHECK_INTERVAL_SECONDS'), DEFAULTS.healthSeconds);
  if (Number.isNaN(healthSeconds)) problems.push('DATABASE_HEALTH_CHECK_INTERVAL_SECONDS must be a positive number');

  const retention = number(text('BACKUP_RETENTION_COUNT'), DEFAULTS.retention);
  if (Number.isNaN(retention)) problems.push('BACKUP_RETENTION_COUNT must be a positive number');

  const threshold = number(text('DATABASE_FAILURE_THRESHOLD'), DEFAULTS.threshold);
  if (Number.isNaN(threshold)) problems.push('DATABASE_FAILURE_THRESHOLD must be a positive number');

  const maxAgeHours = number(text('BACKUP_MAX_AGE_HOURS'), DEFAULTS.maxAgeHours);
  if (Number.isNaN(maxAgeHours)) problems.push('BACKUP_MAX_AGE_HOURS must be a positive number');

  const primaryUrl = text('DATABASE_URL');
  const fallbackUrl = text('SUPABASE_DATABASE_URL');
  const supabaseUrl = text('SUPABASE_URL');
  if (supabaseUrl && !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(supabaseUrl)) {
    problems.push('SUPABASE_URL must be the project https address (e.g. https://<ref>.supabase.co)');
  }

  const localPath = text('BACKUP_STORAGE_PATH');
  const bucket = text('BACKUP_S3_BUCKET');
  const failoverEnabled = truthy(env.DATABASE_FAILOVER_ENABLED);
  // Automatic failover is the point of the feature, but an operator may want to be the one to decide.
  // Failback is never automatic, whatever this says.
  const autoFailover = env.DATABASE_AUTO_FAILOVER == null || env.DATABASE_AUTO_FAILOVER === ''
    ? true
    : truthy(env.DATABASE_AUTO_FAILOVER);
  const storage = bucket ? 's3' : localPath ? 'local' : 'none';

  return {
    failoverEnabled,
    autoFailover,
    provider,
    primaryUrl,
    fallbackUrl,
    // Kept only to validate the setup and to document which project the fallback belongs to.
    // It is never sent to a browser and never logged.
    supabaseUrl,
    supabaseServiceRoleKey: text('SUPABASE_SERVICE_ROLE_KEY'),
    storage,
    backupPath: localPath ? path.resolve(localPath) : null,
    backupS3Bucket: bucket || null,
    backupS3Prefix: text('BACKUP_S3_PREFIX') || 'auralis/backups',
    backupIntervalHours: intervalHours,
    healthIntervalSeconds: healthSeconds,
    retention,
    failureThreshold: threshold,
    backupMaxAgeHours: maxAgeHours,
    encryptionKey: text('BACKUP_ENCRYPTION_KEY'),
    adminToken: text('ADMIN_TOKEN'),
    stateFile: text('DATABASE_STATE_FILE') ? path.resolve(text('DATABASE_STATE_FILE')) : null,
    dumpFile: text('PG_DUMP_BIN') || null,
    restoreFile: text('PG_RESTORE_BIN') || null,
    logger: env.NODE_ENV === 'test' ? 'silent' : 'console',
    defaults: DEFAULTS,
    problems,
  };
}

/**
 * Decides whether the environment can run as configured.
 * - errors block startup of the failover subsystem (fail closed, never serve from an unknown source)
 * - warnings are documented limitations, never silent
 */
export function validateConfig(config) {
  const errors = [...(config.problems ?? [])];
  const warnings = [];
  const enabled = config.failoverEnabled;

  if (!config.primaryUrl) {
    if (enabled) errors.push('DATABASE_URL is required');
    else warnings.push('DATABASE_URL is unset; the server will use local SQLite');
  }

  if (enabled) {
    if (!config.fallbackUrl) errors.push('SUPABASE_DATABASE_URL is required for failover');
    if (!config.primaryUrl) errors.push('failover needs a Postgres primary (DATABASE_URL)');
    if (config.storage === 'none') errors.push('BACKUP_STORAGE_PATH or BACKUP_S3_BUCKET is required for failover');
    if (config.primaryUrl && config.fallbackUrl && sameTarget(config.primaryUrl, config.fallbackUrl)) {
      errors.push('DATABASE_URL and SUPABASE_DATABASE_URL point at the same database');
    }
    if (!config.adminToken) warnings.push('ADMIN_TOKEN is unset; manual backup, restore and failover endpoints stay disabled');
    if (!config.encryptionKey) warnings.push('BACKUP_ENCRYPTION_KEY is unset; backups are stored unencrypted');
    if (config.storage === 'local') {
      warnings.push('backups are stored on this machine; set BACKUP_S3_BUCKET for storage independent of the host');
    }
    if (config.healthIntervalSeconds < 5) warnings.push('DATABASE_HEALTH_CHECK_INTERVAL_SECONDS is very low; it will cost database compute');
  }

  // Only warn when the reference is certain: a pooler host does not carry it in one place.
  const fallbackRef = projectRefOf(config.fallbackUrl);
  if (config.supabaseUrl && fallbackRef && !config.supabaseUrl.includes(fallbackRef)) {
    warnings.push('SUPABASE_URL and SUPABASE_DATABASE_URL look like different projects');
  }
  if (config.supabaseServiceRoleKey && config.failoverEnabled) {
    warnings.push('SUPABASE_SERVICE_ROLE_KEY is not used by the server; it must never be sent to a browser');
  }
  if (config.provider === 'supabase') {
    warnings.push('DATABASE_PROVIDER=supabase: the server starts on the fallback database (recovery mode)');
  }

  return { ok: errors.length === 0, errors, warnings };
}

// The host and database a URL points at, for an equality check and for metadata. Never the full URL.
export function describeTarget(url) {
  const raw = String(url ?? '');
  try {
    const u = new URL(raw);
    const database = decodeURIComponent(u.pathname.replace(/^\/+/, '')) || null;
    const port = u.port || '5432';
    return {
      protocol: u.protocol.replace(':', ''),
      host: u.hostname,
      port,
      database,
      // What may be logged or put in a backup's metadata.
      redacted: `${u.protocol}//<redacted>@${u.hostname}:${port}/${database ?? ''}`,
    };
  } catch {
    // A libpq key=value string. Nothing about it is safe to print; only note its shape.
    return { protocol: 'postgres', host: null, port: null, database: null, redacted: 'postgres://<redacted>' };
  }
}

const LOOPBACK_HOST = /^(localhost|127\.0\.0\.1|::1|\[::1\])$/i;

/**
 * Puts SSL into a Postgres URL. Both providers refuse an unencrypted connection, and the Supabase
 * dashboard hands out a URI with no `sslmode` at all, so a copied string used to connect in plaintext
 * (and be refused). Spell out verify-full when the URL is silent and upgrade the weaker modes the
 * dashboards use. Loopback is left alone so a local Postgres with no certificate keeps working.
 */
export function withSslMode(url) {
  const raw = String(url ?? '');
  if (!/^postgres(ql)?:\/\//i.test(raw)) return raw;
  if (/[?&]sslmode=/i.test(raw)) {
    return raw.replace(/([?&]sslmode=)(require|prefer|verify-ca)\b/i, '$1verify-full');
  }
  let host;
  try {
    host = new URL(raw).hostname;
  } catch {
    return raw;
  }
  if (LOOPBACK_HOST.test(host)) return raw;
  return `${raw}${raw.includes('?') ? '&' : '?'}sslmode=verify-full`;
}

const SUPABASE_HOST = /(^|\.)(supabase\.co|supabase\.com)$/i;

function parsePostgresUrl(url) {
  const raw = String(url ?? '');
  if (!/^postgres(ql)?:\/\//i.test(raw)) return null;
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

export function isSupabaseUrl(url) {
  const parsed = parsePostgresUrl(url);
  return Boolean(parsed && SUPABASE_HOST.test(parsed.hostname));
}

/**
 * Options for `pg`. `pg` 8 treats sslmode=require as verify-full, and Supabase's pooler presents a
 * chain signed by its own CA, so verification can never pass there; Supabase's own guidance is to
 * encrypt without checking identity. Neon's certificate is publicly trusted and is verified in full.
 */
export function pgConnection(url) {
  const raw = String(url ?? '');
  const parsed = parsePostgresUrl(raw);
  if (!parsed || !SUPABASE_HOST.test(parsed.hostname)) return { connectionString: withSslMode(raw) };
  parsed.searchParams.delete('sslmode');
  return { connectionString: parsed.toString(), ssl: { rejectUnauthorized: false } };
}

/** The same rule for binaries that take a URL (pg_dump/pg_restore), where libpq owns the semantics. */
export function pgToolUrl(url) {
  const raw = String(url ?? '');
  const parsed = parsePostgresUrl(raw);
  if (!parsed || !SUPABASE_HOST.test(parsed.hostname)) return withSslMode(raw);
  parsed.searchParams.set('sslmode', 'require');
  return parsed.toString();
}

export function sameTarget(a, b) {
  const x = describeTarget(a);
  const y = describeTarget(b);
  if (!x.host || !y.host) return false;
  return x.host === y.host && x.port === y.port && x.database === y.database;
}

// The Supabase project reference (`abcd…`) from a direct host or from the pooler user name.
export function projectRefOf(url) {
  let parsed;
  try {
    parsed = new URL(String(url ?? ''));
  } catch {
    return null;
  }
  const host = parsed.hostname || '';
  const direct = /^db\.([a-z0-9]+)\.supabase\.(?:co|com)$/i.exec(host);
  if (direct) return direct[1];
  // Supavisor hosts are shared (`aws-0-<region>.pooler.supabase.com`), so the host says nothing
  // about the project: the reference is the user name, `postgres.<ref>`.
  if (!/(^|\.)pooler\.supabase\.(?:co|com)$/i.test(host)) return null;
  const user = decodeURIComponent(parsed.username || '');
  const pooled = /^postgres\.([a-z0-9]+)$/i.exec(user);
  return pooled ? pooled[1] : null;
}

// What is safe to return over HTTP or write to a log.
export function redactedConfig(config) {
  return {
    failoverEnabled: config.failoverEnabled,
    provider: config.provider,
    primary: config.primaryUrl ? describeTarget(config.primaryUrl) : null,
    fallback: config.fallbackUrl ? describeTarget(config.fallbackUrl) : null,
    storage: config.storage,
    backupIntervalHours: config.backupIntervalHours,
    healthIntervalSeconds: config.healthIntervalSeconds,
    retention: config.retention,
    failureThreshold: config.failureThreshold,
    backupMaxAgeHours: config.backupMaxAgeHours,
    encrypted: Boolean(config.encryptionKey),
    adminEnabled: Boolean(config.adminToken),
  };
}

export const redact = redactSecrets;
