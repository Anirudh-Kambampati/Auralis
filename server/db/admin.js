// Operator endpoints. Disabled unless ADMIN_TOKEN is set, and 401 without that bearer token.
//
// Nothing here is reachable from the game UI, and no response ever includes a connection string, a
// password or a key.
import crypto from 'node:crypto';
import { safeMessage } from './errors.js';
import { sameTarget } from './config.js';

const MAX_BODY = 64 * 1024;

function reply(res, status, payload) {
  if (res.headersSent) return;
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('request body too large'), { code: 'BODY_TOO_LARGE' }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(Object.assign(new Error('body must be JSON'), { code: 'BAD_JSON' })); }
    });
    req.on('error', reject);
  });
}

const digest = (value) => crypto.createHash('sha256').update(String(value)).digest();

/**
 * @param {{ runtime: any, adminToken: string, logger?: Console }} options
 */
export function createDbAdmin({ runtime, adminToken, logger = console }) {
  const enabled = Boolean(adminToken);

  // Constant-time compare of digests: the length of the token cannot be learned from the timing.
  function authorized(req) {
    if (!enabled) return false;
    const header = String(req.headers.authorization ?? '');
    const supplied = header.replace(/^Bearer\s+/i, '').trim();
    if (!supplied) return false;
    return crypto.timingSafeEqual(digest(supplied), digest(adminToken));
  }

  async function handle(req, res) {
    const url = new URL(req.url, 'http://x');
    const path = url.pathname;
    if (!path.startsWith('/api/db/')) return false;

    // A service with no ADMIN_TOKEN has no database administration surface at all.
    if (!enabled) return reply(res, 404, { error: 'Not found' }), true;
    if (!authorized(req)) {
      res.setHeader('www-authenticate', 'Bearer realm="auralis-db"');
      return reply(res, 401, { error: 'Unauthorized' }), true;
    }

    const method = req.method ?? 'GET';
    const route = path.slice('/api/db/'.length);
    const body = method === 'POST' ? await readBody(req).catch((err) => ({ __error: safeMessage(err), code: err?.code })) : {};
    if (body?.__error) return reply(res, 400, { error: body.__error, code: body.code }), true;

    try {
      if (route === 'status' && method === 'GET') {
        return reply(res, 200, {
          ...(await runtime.manager.status()),
          config: runtime.publicConfig(),
          monitor: runtime.monitorStatus(),
          storage: runtime.storageStatus(),
        }), true;
      }

      if (route === 'backups' && method === 'GET') {
        const backups = await runtime.backups.listBackups({ includeFailed: url.searchParams.get('failed') === '1' });
        return reply(res, 200, { backups: backups.map(publicRecord) }), true;
      }

      if (route === 'backup' && method === 'POST') {
        const result = await runtime.backups.createBackup({ reason: String(body.reason ?? 'manual') });
        return reply(res, result.ok ? 200 : 500, { ...result, metadata: result.metadata ? publicRecord(result.metadata) : null }), true;
      }

      if (route === 'restore' && method === 'POST') {
        const id = String(body.id ?? '');
        const target = body.target === 'primary' ? runtime.config.primaryUrl : runtime.config.fallbackUrl;
        if (!target) return reply(res, 400, { error: 'no target database configured' }), true;
        // A restore replaces the whole database. Doing that to the one currently serving players
        // needs the same explicit opt-in as overwriting the primary.
        const activeUrl = runtime.manager.activeProvider === 'supabase' ? runtime.config.fallbackUrl : runtime.config.primaryUrl;
        if (sameTarget(target, activeUrl) && body.allowPrimary !== true) {
          return reply(res, 409, {
            error: 'refusing to overwrite the database that is currently authoritative; pass allowPrimary:true if that is intended',
            code: 'ACTIVE_DATABASE_PROTECTED',
          }), true;
        }
        const result = await runtime.backups.restore(id, {
          targetUrl: target,
          confirm: body.confirm,
          allowPrimary: body.allowPrimary === true,
        });
        return reply(res, result.ok ? 200 : 400, { ...result, metadata: result.metadata ? publicRecord(result.metadata) : null }), true;
      }

      if (route === 'failover' && method === 'POST') {
        const result = await runtime.manager.failover(String(body.reason ?? 'manual'), { auto: false });
        return reply(res, result.ok ? 200 : 409, result), true;
      }

      if (route === 'request-recovery' && method === 'POST') {
        return reply(res, 200, await runtime.manager.requestRecovery(String(body.reason ?? 'manual'))), true;
      }

      if (route === 'recover' && method === 'POST') {
        const result = await runtime.manager.recoverToNeon({
          approve: body.approve === true,
          operator: String(body.operator ?? 'admin').slice(0, 80),
          reason: String(body.reason ?? 'manual').slice(0, 200),
        });
        const status = result.ok ? 200 : result.requiresApproval ? 202 : 409;
        return reply(res, status, result), true;
      }

      if (route === 'resolve' && method === 'POST') {
        const result = await runtime.manager.resolveInterrupted({
          provider: String(body.provider ?? ''),
          note: body.note ? String(body.note).slice(0, 300) : null,
        });
        return reply(res, result.ok ? 200 : 409, result), true;
      }

      return reply(res, 404, { error: 'Not found' }), true;
    } catch (err) {
      logger.error?.(`admin db route failed: ${safeMessage(err)}`);
      return reply(res, 500, { error: 'operation failed' }), true;
    }
  }

  return { handle, enabled };
}

function publicRecord(record) {
  return {
    id: record.id,
    status: record.status,
    createdAt: record.createdAt,
    reason: record.reason ?? null,
    provider: record.provider ?? null,
    format: record.format ?? null,
    tool: record.tool ?? null,
    size: record.size ?? null,
    encrypted: Boolean(record.encrypted),
    tables: record.tables ?? null,
    counts: record.counts ?? null,
    migrations: record.migrations ?? null,
    durationMs: record.durationMs ?? null,
    error: record.error ?? null,
    source: record.source ?? null,
  };
}
