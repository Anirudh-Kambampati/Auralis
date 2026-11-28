// Is the database we just restored actually the database we meant to restore?
//
// Three questions, in this order: does every table exist and answer, does it have the migrations the
// backup was taken with, and does it hold the same number of rows as the source. A count check is not
// a checksum, but combined with the backup's own sha256 it catches a truncated or partial restore,
// which is the failure that matters here.
import { TABLES } from '../schema.js';
import { safeMessage } from './errors.js';

/**
 * @param {{connect?: (url: string) => Promise<any>, logger?: Console}} options
 */
export function createInspector({ connect, logger = console } = {}) {
  const clientFor = async (url) => {
    if (connect) return connect(url);
    const pg = (await import('pg')).default ?? (await import('pg'));
    const client = new pg.Client({
      connectionString: String(url).replace(/sslmode=(require|prefer|verify-ca)/, 'sslmode=verify-full'),
      connectionTimeoutMillis: 15_000,
      query_timeout: 30_000,
      application_name: 'auralis-verify',
    });
    await client.connect();
    return client;
  };

  async function inspect(url, { tables = TABLES.map((t) => t.name) } = {}) {
    const client = await clientFor(url);
    try {
      const versions = (await client.query('select version from schema_migrations order by version')).rows.map((r) => r.version);
      const counts = {};
      for (const name of tables) {
        const row = (await client.query(`select count(*) as n from ${name}`)).rows[0];
        counts[name] = Number(row?.n ?? 0);
      }
      return { ok: true, versions, counts };
    } catch (err) {
      return { ok: false, versions: [], counts: {}, error: safeMessage(err) };
    } finally {
      await Promise.resolve(client.end?.()).catch(() => {});
    }
  }

  async function verifyRestore({ targetUrl, expected, ignoreTables = [] }) {
    const actual = await inspect(targetUrl);
    if (!actual.ok) return { ok: false, error: actual.error, missingVersions: [], mismatches: [] };
    return compare(expected, actual, { ignoreTables });
  }

  return { inspect, verifyRestore, compare };
}

/**
 * @param {{migrations?: string[], counts?: Record<string, number>}} expected
 * @param {{versions?: string[], counts?: Record<string, number>}} actual
 */
export function compare(expected, actual, { ignoreTables = [] } = {}) {
  const versions = new Set(actual?.versions ?? []);
  const missingVersions = (expected?.migrations ?? []).filter((v) => !versions.has(v));
  const mismatches = [];
  for (const [table, count] of Object.entries(expected?.counts ?? {})) {
    if (ignoreTables.includes(table)) continue;
    if (!(table in (actual?.counts ?? {}))) { mismatches.push({ table, reason: 'missing' }); continue; }
    const got = Number(actual.counts[table]);
    if (got !== Number(count)) mismatches.push({ table, expected: Number(count), actual: got });
  }
  return { ok: missingVersions.length === 0 && mismatches.length === 0, missingVersions, mismatches };
}
