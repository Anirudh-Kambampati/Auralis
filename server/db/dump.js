// Dumping and restoring a whole PostgreSQL database.
//
// Two backends, one interface `{ name, dump, restore, inspect, available }`:
//   - pg_dump/pg_restore (PostgreSQL's own tools, custom compressed format) when the binaries exist
//   - a portable logical dump built from server/schema.js when they do not
//
// Render's native Node runtime does not ship `pg_dump`, so the portable path is what makes the
// system work on the free plan; the pg_dump path is used wherever the client tools are installed.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawn as nodeSpawn } from 'node:child_process';
import { pgConnection, pgToolUrl } from './config.js';
import { TABLES, MIGRATIONS } from '../schema.js';
import { safeMessage } from './errors.js';

export class DumpError extends Error {
  constructor(message, { code = 'DUMP_FAILED', details = null } = {}) {
    super(message);
    this.name = 'DumpError';
    this.code = code;
    this.details = details;
  }
}

export const REQUIRED_TABLES = ['players', 'houses', 'accounts'];

// The URL handed to the client tools. Same TLS rule as the store, but expressed as a URL the
// binary understands (see pgToolUrl in server/db/config.js).
const pgUrl = pgToolUrl;

function tempDir(prefix = 'auralis-dump-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

// ---------------------------------------------------------------------------------------------
// pg_dump / pg_restore
// ---------------------------------------------------------------------------------------------

/**
 * The native tools. `pg_dump` is invoked with the connection string as an argument (the only way the
 * binary accepts it); see docs/database-recovery.md for that limitation. Nothing here logs it.
 */
export function createPgDumpDumper({
  pgDumpBin = process.env.PG_DUMP_BIN || 'pg_dump',
  pgRestoreBin = process.env.PG_RESTORE_BIN || 'pg_restore',
  spawnFn = nodeSpawn,
  timeoutMs = 15 * 60_000,
} = {}) {
  function run(bin, args) {
    return new Promise((resolve, reject) => {
      let child;
      try {
        child = spawnFn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
      } catch (err) {
        reject(new DumpError(`${path.basename(bin)} could not be started`, { code: 'TOOL_MISSING', details: safeMessage(err) }));
        return;
      }
      let stdout = '';
      let stderr = '';
      const timer = setTimeout(() => {
        child.kill?.('SIGKILL');
        reject(new DumpError(`${path.basename(bin)} timed out`, { code: 'TOOL_TIMEOUT' }));
      }, timeoutMs);
      child.stdout?.on('data', (d) => { stdout += d; });
      child.stderr?.on('data', (d) => { stderr += d; });
      child.on('error', (err) => {
        clearTimeout(timer);
        const missing = err?.code === 'ENOENT';
        reject(new DumpError(missing ? `${path.basename(bin)} is not installed` : `${path.basename(bin)} failed`,
          { code: missing ? 'TOOL_MISSING' : 'TOOL_FAILED', details: safeMessage(err) }));
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        if (code === 0) return resolve({ stdout, stderr });
        reject(new DumpError(`${path.basename(bin)} exited with ${code}`, { code: 'TOOL_FAILED', details: safeMessage(stderr.trim().slice(0, 800)) }));
      });
    });
  }

  let availableCache = null;
  return {
    name: 'pg_dump',
    format: 'pg_dump-custom',
    async available() {
      if (availableCache !== null) return availableCache;
      try { await run(pgDumpBin, ['--version']); availableCache = true; }
      catch { availableCache = false; }
      return availableCache;
    },
    async dump(url, outFile) {
      // -Fc: custom format (compressed by default, --compress makes the level explicit).
      // --no-owner/--no-privileges: a restore into Supabase must not reference Neon's roles.
      await run(pgDumpBin, ['--format=custom', '--compress=9', '--no-owner', '--no-privileges', '--file', outFile, '--dbname', pgUrl(url)]);
      const stat = fs.statSync(outFile);
      if (!stat.size) throw new DumpError('pg_dump produced an empty file', { code: 'EMPTY_DUMP' });
      return { bytes: stat.size, sha256: sha256File(outFile) };
    },
    async inspect(file) {
      const { stdout } = await run(pgRestoreBin, ['--list', file]);
      const tables = TABLES.map((t) => t.name).filter((name) => new RegExp(`TABLE DATA public ${name}\\b`).test(stdout));
      return { ok: REQUIRED_TABLES.every((name) => tables.includes(name)), tables, migrations: null, format: 'pg_dump-custom' };
    },
    async restore(url, file) {
      // --clean --if-exists: the database being restored into must end up exactly like the dump.
      // --exit-on-error: a half-restored database is reported, not mistaken for a good one.
      await run(pgRestoreBin, ['--clean', '--if-exists', '--no-owner', '--no-privileges', '--exit-on-error', '--dbname', pgUrl(url), file]);
      return { ok: true };
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Portable logical dump
// ---------------------------------------------------------------------------------------------

/**
 * A versioned JSON document (gzipped) holding every row of every table in server/schema.js plus the
 * migration versions that were applied when it was taken. Restoring recreates the schema through the
 * same migrations, then replaces the data inside one transaction.
 */
export function createLogicalDumper({ connect, now = Date.now } = {}) {
  const clientFor = async (url) => {
    if (connect) return connect(url);
    const pg = (await import('pg')).default ?? (await import('pg'));
    const client = new pg.Client({
      ...pgConnection(url),
      connectionTimeoutMillis: 15_000,
      query_timeout: 60_000,
      application_name: 'auralis-backup',
    });
    await client.connect();
    return client;
  };

  return {
    name: 'logical',
    format: 'auralis-logical-1',
    async available() { return true; },
    async dump(url, outFile) {
      const client = await clientFor(url);
      try {
        const migrations = (await client.query('select version from schema_migrations order by version')).rows.map((r) => r.version);
        const tables = {};
        for (const table of TABLES) {
          tables[table.name] = (await client.query(`select * from ${table.name}`)).rows;
        }
        const doc = { format: 'auralis-logical-1', createdAt: now(), migrations, tables };
        const gz = zlib.gzipSync(Buffer.from(JSON.stringify(doc)), { level: 9 });
        fs.writeFileSync(outFile, gz, { mode: 0o600 });
        return { bytes: gz.length, sha256: crypto.createHash('sha256').update(gz).digest('hex') };
      } finally {
        await Promise.resolve(client.end?.()).catch(() => {});
      }
    },
    async inspect(file) {
      let doc;
      try {
        doc = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString('utf8'));
      } catch (err) {
        return { ok: false, tables: [], migrations: null, format: 'auralis-logical-1', error: safeMessage(err) };
      }
      if (doc?.format !== 'auralis-logical-1' || !doc.tables || typeof doc.tables !== 'object') {
        return { ok: false, tables: [], migrations: null, format: 'auralis-logical-1', error: 'not an Auralis logical dump' };
      }
      const tables = Object.keys(doc.tables);
      const counts = Object.fromEntries(Object.entries(doc.tables).map(([name, rows]) => [name, Array.isArray(rows) ? rows.length : 0]));
      return {
        ok: REQUIRED_TABLES.every((name) => tables.includes(name)),
        tables,
        counts,
        migrations: doc.migrations ?? [],
        format: 'auralis-logical-1',
      };
    },
    async restore(url, file, { allowSchemaMismatch = false } = {}) {
      const doc = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString('utf8'));
      if (doc?.format !== 'auralis-logical-1') throw new DumpError('not an Auralis logical dump', { code: 'BAD_BACKUP' });
      const client = await clientFor(url);
      const { migratePg } = await import('../schema.js');
      try {
        await client.query('begin');
        // The migrations are the only thing allowed to create the schema, on either provider.
        await migratePg(client);
        const current = new Set((await client.query('select version from schema_migrations')).rows.map((r) => r.version));
        const missing = (doc.migrations ?? []).filter((v) => !current.has(v));
        if (missing.length && !allowSchemaMismatch) {
          throw new DumpError(`the backup needs migrations this database does not have: ${missing.join(', ')}`, { code: 'SCHEMA_MISMATCH' });
        }
        for (const table of TABLES) await client.query(`delete from ${table.name}`);
        const CHUNK = 100;
        for (const table of TABLES) {
          const rows = doc.tables?.[table.name] ?? [];
          const columns = table.columns.map(([name]) => name);
          const kinds = new Map(table.columns.map(([name, kind]) => [name, kind]));
          for (let i = 0; i < rows.length; i += CHUNK) {
            const slice = rows.slice(i, i + CHUNK);
            const params = [];
            const groups = slice.map((row, rowIndex) => `(${columns.map((_, colIndex) => `$${rowIndex * columns.length + colIndex + 1}`).join(', ')})`);
            for (const row of slice) {
              for (const column of columns) {
                const value = row?.[column];
                params.push(value === undefined ? null : kinds.get(column) === 'json' && value !== null ? JSON.stringify(value) : value);
              }
            }
            await client.query(`insert into ${table.name} (${columns.join(', ')}) values ${groups.join(', ')}`, params);
          }
        }
        // Identity columns must continue after the ids the dump already used.
        for (const [table, column] of [['messages', 'id'], ['sessions', 'id']]) {
          await client.query(`select setval(pg_get_serial_sequence($1, $2), greatest((select coalesce(max(${column}), 0) from ${table}), 1))`, [table, column]);
        }
        await client.query('commit');
        return { ok: true, tables: Object.keys(doc.tables ?? {}), migrations: doc.migrations ?? [] };
      } catch (err) {
        await client.query('rollback').catch(() => {});
        throw err instanceof DumpError ? err : new DumpError('restore failed', { code: 'RESTORE_FAILED', details: safeMessage(err) });
      } finally {
        await Promise.resolve(client.end?.()).catch(() => {});
      }
    },
  };
}

/**
 * `auto` prefers the PostgreSQL-native tools and falls back to the portable dump, saying so once.
 */
export function createDumper({ mode = process.env.BACKUP_TOOL || 'auto', logger = console, ...options } = {}) {
  if (mode === 'logical') return createLogicalDumper(options);
  const native = createPgDumpDumper(options);
  if (mode === 'pg_dump') return native;
  const logical = createLogicalDumper(options);
  let chosen = null;
  const pick = async () => {
    if (chosen) return chosen;
    chosen = (await native.available()) ? native : logical;
    if (chosen === logical) logger.warn?.('pg_dump is not installed; using the portable logical backup format');
    return chosen;
  };
  return {
    name: 'auto',
    async available() { return (await pick()).available(); },
    async dump(url, outFile) { return (await pick()).dump(url, outFile); },
    async inspect(file) { return (await pick()).inspect(file); },
    async restore(url, file, opts) { return (await pick()).restore(url, file, opts); },
    async resolvedName() { return (await pick()).name; },
  };
}

export { tempDir, sha256File };
