// Configuration validation, safe descriptions, storage encryption and the failover state file.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig, validateConfig, describeTarget, sameTarget, projectRefOf, redactedConfig, withSslMode, pgConnection, pgToolUrl } from './config.js';
import { createLocalStorage, encryptBackup, decryptBackup, isEncrypted, createStorage, StorageError } from './storage.js';
import { createStateStore, DB_STATE, StateError } from './state.js';

const NEON = 'postgresql://auralis:neon-secret@ep-cool-1.ap-southeast-1.aws.neon.tech/auralis?sslmode=require';
const SUPA = 'postgresql://postgres:supa-secret@db.cyznwhoqrjpgviilrubu.supabase.co:5432/postgres';
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'auralis-db-test-'));

test('the Supabase project URL is never treated as a connection string', () => {
  const config = loadConfig({
    DATABASE_URL: NEON,
    SUPABASE_URL: 'https://cyznwhoqrjpgviilrubu.supabase.co',
    DATABASE_FAILOVER_ENABLED: '1',
    BACKUP_STORAGE_PATH: tmp(),
  });
  assert.equal(config.fallbackUrl, '');
  const { errors } = validateConfig(config);
  assert.ok(errors.some((e) => e.includes('SUPABASE_DATABASE_URL')));
});

test('failover without backup storage is refused, not silently degraded', () => {
  const config = loadConfig({
    DATABASE_URL: NEON,
    SUPABASE_DATABASE_URL: SUPA,
    DATABASE_FAILOVER_ENABLED: '1',
  });
  const { ok, errors } = validateConfig(config);
  assert.equal(ok, false);
  assert.ok(errors.some((e) => e.includes('BACKUP_STORAGE_PATH') || e.includes('BACKUP_S3_BUCKET')));
  assert.throws(() => createStorage(config), StorageError);
});

test('primary and fallback cannot be the same database', () => {
  const config = loadConfig({
    DATABASE_URL: NEON,
    SUPABASE_DATABASE_URL: NEON,
    DATABASE_FAILOVER_ENABLED: '1',
    BACKUP_STORAGE_PATH: tmp(),
  });
  assert.ok(validateConfig(config).errors.some((e) => e.includes('same database')));
  assert.equal(sameTarget(NEON, NEON), true);
  assert.equal(sameTarget(NEON, SUPA), false);
});

test('a valid setup passes and warns about what it cannot guarantee', () => {
  const config = loadConfig({
    DATABASE_URL: NEON,
    SUPABASE_DATABASE_URL: SUPA,
    SUPABASE_URL: 'https://cyznwhoqrjpgviilrubu.supabase.co',
    DATABASE_FAILOVER_ENABLED: '1',
    BACKUP_STORAGE_PATH: tmp(),
    BACKUP_INTERVAL_HOURS: '6',
    DATABASE_HEALTH_CHECK_INTERVAL_SECONDS: '60',
  });
  const { ok, warnings } = validateConfig(config);
  assert.equal(ok, true);
  assert.equal(config.backupIntervalHours, 6);
  assert.equal(config.healthIntervalSeconds, 60);
  assert.ok(warnings.some((w) => w.includes('unencrypted')));
  assert.ok(warnings.some((w) => w.includes('this machine')));
  assert.ok(warnings.some((w) => w.includes('ADMIN_TOKEN')));
});

test('bad numbers and a bad provider are configuration errors', () => {
  const config = loadConfig({ DATABASE_PROVIDER: 'mysql', BACKUP_INTERVAL_HOURS: '-2' });
  assert.ok(config.problems.some((p) => p.includes('DATABASE_PROVIDER')));
  assert.ok(config.problems.some((p) => p.includes('BACKUP_INTERVAL_HOURS')));
});

test('a Postgres URL is always encrypted, and loopback is left alone', () => {
  const supa = 'postgresql://postgres.cyznwhoqrjpgviilrubu:secret@aws-1-ap-southeast-1.pooler.supabase.com:5432/postgres';
  // The Supabase dashboard hands this out with no query string at all.
  assert.equal(withSslMode(supa), `${supa}?sslmode=verify-full`);
  assert.equal(withSslMode(`${supa}?sslmode=require`), `${supa}?sslmode=verify-full`);
  assert.equal(withSslMode(`${supa}?application_name=auralis`), `${supa}?application_name=auralis&sslmode=verify-full`);
  // A local Postgres has no certificate to verify.
  assert.equal(withSslMode('postgresql://u:p@localhost:5432/auralis'), 'postgresql://u:p@localhost:5432/auralis');
  assert.equal(withSslMode('postgresql://u:p@127.0.0.1/auralis'), 'postgresql://u:p@127.0.0.1/auralis');
  // A libpq key=value string is not a URL and keeps its own rules.
  assert.equal(withSslMode('host=localhost dbname=auralis'), 'host=localhost dbname=auralis');
});

test('Supabase is encrypted without a chain check, Neon is verified in full', () => {
  const supa = 'postgresql://postgres.cyznwhoqrjpgviilrubu:secret@aws-1-ap-southeast-1.pooler.supabase.com:5432/postgres';
  // Its pooler presents a chain signed by Supabase's own CA, so verify-full can never pass there.
  const options = pgConnection(supa);
  assert.deepEqual(options.ssl, { rejectUnauthorized: false });
  assert.equal(options.connectionString, supa);
  assert.ok(!options.connectionString.includes('sslmode='));

  const neon = 'postgresql://u:p@ep-cool-1.ap-southeast-1.aws.neon.tech/auralis';
  assert.deepEqual(pgConnection(neon), { connectionString: `${neon}?sslmode=verify-full` });

  // The client tools follow libpq's own meaning of require: encrypt, do not verify.
  assert.ok(pgToolUrl(supa).endsWith('sslmode=require'));
  assert.ok(pgToolUrl(neon).endsWith('sslmode=verify-full'));
  assert.equal(pgToolUrl('postgresql://u:p@localhost:5432/auralis'), 'postgresql://u:p@localhost:5432/auralis');
});

test('descriptions never contain the password', () => {
  const { redacted, host, database, port } = describeTarget(NEON);
  assert.equal(host, 'ep-cool-1.ap-southeast-1.aws.neon.tech');
  assert.equal(database, 'auralis');
  assert.equal(port, '5432');
  assert.ok(!redacted.includes('neon-secret'));
  assert.ok(redacted.includes('<redacted>'));
  const publicConfig = JSON.stringify(redactedConfig(loadConfig({ DATABASE_URL: NEON })));
  assert.ok(!publicConfig.includes('neon-secret'));
  assert.equal(projectRefOf(SUPA), 'cyznwhoqrjpgviilrubu');
  // A pooler host is shared, so the reference comes from the `postgres.<ref>` user name.
  assert.equal(
    projectRefOf('postgresql://postgres.cyznwhoqrjpgviilrubu:supa-secret@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres'),
    'cyznwhoqrjpgviilrubu',
  );
  assert.equal(projectRefOf('postgresql://postgres:supa-secret@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres'), null);
});

test('local storage round-trips and keeps keys inside the directory', async () => {
  const dir = tmp();
  const storage = createLocalStorage(dir);
  assert.equal(storage.durable, false);
  await storage.put('backups/a.bin', Buffer.from('hello'));
  assert.equal((await storage.get('backups/a.bin')).toString(), 'hello');
  assert.equal((await storage.list('backups/')).length, 1);
  await storage.delete('backups/a.bin');
  assert.equal(await storage.head('backups/a.bin'), null);
  await assert.rejects(() => storage.put('../escape.bin', Buffer.from('x')), StorageError);
});

test('backups are encrypted at rest and a wrong key is refused', () => {
  const plain = Buffer.from('a whole database');
  const sealed = encryptBackup(plain, 'correct horse battery staple');
  assert.ok(isEncrypted(sealed));
  assert.ok(!sealed.includes(plain));
  assert.equal(decryptBackup(sealed, 'correct horse battery staple').toString(), 'a whole database');
  assert.throws(() => decryptBackup(sealed, 'wrong key'), StorageError);
});

test('the failover state survives a restart and cannot be guessed when corrupt', () => {
  const dir = tmp();
  const file = path.join(dir, 'failover-state.json');
  const store = createStateStore({ file });
  assert.equal(store.load().state, DB_STATE.PRIMARY_NEON);
  store.save({ state: DB_STATE.ACTIVE_SUPABASE, activeProvider: 'supabase' });
  const reread = createStateStore({ file });
  const loaded = reread.load();
  assert.equal(loaded.state, DB_STATE.ACTIVE_SUPABASE);
  assert.equal(loaded.activeProvider, 'supabase');

  fs.writeFileSync(file, '{not json');
  assert.throws(() => createStateStore({ file }).load(), (err) => err instanceof StateError && err.corrupt);
});

test('an interrupted switch is flagged and needs an operator to resolve it', () => {
  const dir = tmp();
  const file = path.join(dir, 'failover-state.json');
  const store = createStateStore({ file });
  store.save({ state: DB_STATE.RESTORING_NEON, activeProvider: 'supabase' });
  const reloaded = createStateStore({ file });
  assert.equal(reloaded.load().interrupted, true);
  const resolved = reloaded.resolveInterrupted({ provider: 'supabase', note: 'checked by hand' });
  assert.equal(resolved.state, DB_STATE.ACTIVE_SUPABASE);
  assert.equal(resolved.interrupted, false);
});
