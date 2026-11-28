// Test doubles. Nothing here touches a real database: the failover paths are exercised against
// in-memory storage and a dumper that writes a file but never asks Postgres anything.
import fs from 'node:fs';
import { StorageError } from './storage.js';

export function memoryStorage() {
  const map = new Map();
  return {
    kind: 'memory',
    durable: true,
    _map: map,
    async put(key, buffer) {
      map.set(key, Buffer.from(buffer));
      return { key, size: buffer.length };
    },
    async get(key) {
      if (!map.has(key)) throw new StorageError(`backup ${key} not found`, { code: 'NOT_FOUND' });
      return map.get(key);
    },
    async head(key) {
      return map.has(key) ? { key, size: map.get(key).length, modifiedAt: 0 } : null;
    },
    async list(prefix = '') {
      return [...map.keys()]
        .filter((key) => key.startsWith(prefix))
        .map((key) => ({ key, size: map.get(key).length, modifiedAt: 0 }))
        .sort((a, b) => b.key.localeCompare(a.key));
    },
    async delete(key) { map.delete(key); },
  };
}

export function fileDumper({ failInspect = false, failDump = false, failRestore = false, gate = null } = {}) {
  const restores = [];
  const dumps = [];
  return {
    name: 'fake',
    format: 'fake-1',
    restores,
    dumps,
    async dump(url, file) {
      if (failDump) throw Object.assign(new Error('dump failed'), { code: 'DUMP_FAILED' });
      const body = `fake dump of ${url} at ${Date.now()}`;
      fs.writeFileSync(file, body);
      dumps.push({ url, file });
      return { bytes: body.length, sha256: 'not-used' };
    },
    async inspect() {
      if (failInspect) return { ok: false, error: 'truncated or unreadable dump', tables: [], migrations: null };
      return {
        ok: true,
        tables: ['players', 'houses', 'accounts', 'messages'],
        counts: { players: 3, houses: 1, accounts: 3, messages: 10 },
        migrations: ['001-baseline'],
        format: 'fake-1',
      };
    },
    async restore(url, file, opts) {
      if (gate) await gate.promise;
      if (failRestore) throw Object.assign(new Error('restore failed'), { code: 'RESTORE_FAILED' });
      restores.push({ url, file, opts });
      return { ok: true };
    },
  };
}

export function fakeStore(provider, { ping = true, url = null } = {}) {
  return {
    provider,
    url,
    pings: 0,
    saves: 0,
    closed: false,
    closedAt: null,
    async ping() { this.pings += 1; return ping; },
    saveAll() { this.saves += 1; return Promise.resolve(); },
    async idle() {},
    async close() { this.closed = true; this.closedAt = Date.now(); },
  };
}

// `verify(url)` decides per target: a failover into the fallback can validate while a failback into
// the primary does not, which is exactly the asymmetry scenario 12 needs.
export function fakeInspector({ verify = () => true, inspectOk = true } = {}) {
  const calls = [];
  return {
    calls,
    async inspect(url) {
      calls.push({ kind: 'inspect', url });
      return inspectOk
        ? { ok: true, versions: ['001-baseline'], counts: { players: 3, houses: 1, accounts: 3, messages: 10 } }
        : { ok: false, versions: [], counts: {}, error: 'unreachable' };
    },
    async verifyRestore({ targetUrl, expected }) {
      calls.push({ kind: 'verify', targetUrl, expected });
      return verify(targetUrl)
        ? { ok: true, missingVersions: [], mismatches: [] }
        : { ok: false, missingVersions: [], mismatches: [{ table: 'players', expected: 3, actual: 0 }] };
    },
  };
}

export function clock(start = Date.UTC(2026, 10, 28, 12, 0, 0)) {
  let now = start;
  return {
    now: () => now,
    advance: (ms) => { now += ms; return now; },
    set: (value) => { now = value; return now; },
  };
}

export function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

export const silent = { log() {}, warn() {}, error() {} };
