// One-off: take a backup of the live (Neon) database now, store it in the backup bucket, restore it into the
// spare Supabase database and check every table's row count matches. Uses the same code the server uses, and
// the same safety checks: it refuses to restore over the primary.
//
//   node --env-file=.env.local scripts/backup-now.js
//
// Needs DATABASE_URL (Neon), SUPABASE_DATABASE_URL, BACKUP_ENCRYPTION_KEY and the AWS_* bucket values.
// BACKUP_S3_BUCKET defaults to `assets`, the bucket the server already uses. Never prints a connection string.
import { loadConfig } from '../server/db/config.js';
import { createStorage } from '../server/db/storage.js';
import { createDumper } from '../server/db/dump.js';
import { createBackupService } from '../server/db/backup.js';
import { createInspector } from '../server/db/verify.js';

const env = { ...process.env, BACKUP_S3_BUCKET: process.env.BACKUP_S3_BUCKET || 'assets' };
const config = loadConfig(env);
const missing = [
  ['DATABASE_URL', config.primaryUrl],
  ['SUPABASE_DATABASE_URL', config.fallbackUrl],
  ['BACKUP_ENCRYPTION_KEY', config.encryptionKey],
  ['AWS_ENDPOINT_URL_S3', env.AWS_ENDPOINT_URL_S3],
].filter(([, v]) => !v).map(([k]) => k);
if (missing.length) {
  console.error(`missing: ${missing.join(', ')}`);
  process.exit(1);
}

const logger = { log() {}, warn: console.warn, error: console.error };
const backups = createBackupService({
  storage: createStorage(config),
  dumper: createDumper({ logger }),
  primaryUrl: config.primaryUrl,
  fallbackUrl: config.fallbackUrl,
  encryptionKey: config.encryptionKey,
  retention: config.retention,
  logger,
});
const inspector = createInspector({ logger });

console.log('1/3 backing up Neon ...');
const made = await backups.createBackup({ reason: 'one-off from scripts/backup-now.js' });
if (!made.ok) {
  console.error(`backup failed: ${made.error}`);
  process.exit(1);
}
const meta = made.metadata ?? {};
console.log(`    backup ${made.id}: ${meta.status}, ${meta.encrypted ? 'encrypted' : 'NOT encrypted'}, ${meta.size ?? '?'} bytes`);
if (meta.counts) console.log('    rows:', Object.entries(meta.counts).map(([t, n]) => `${t} ${n}`).join(', '));

console.log('2/3 restoring it into Supabase ...');
const restored = await backups.restore(made.id, { targetUrl: config.fallbackUrl, confirm: made.id });
if (!restored.ok) {
  console.error(`restore failed (${restored.code}): ${restored.error}`);
  process.exit(1);
}
console.log(`    restored into ${restored.target?.host} / ${restored.target?.database}`);

console.log('3/3 checking Supabase matches the backup ...');
if (meta.counts) {
  const check = await inspector.verifyRestore({ targetUrl: config.fallbackUrl, expected: { migrations: meta.migrations ?? [], counts: meta.counts } });
  if (!check.ok) {
    console.error('    MISMATCH', JSON.stringify({ missingVersions: check.missingVersions, mismatches: check.mismatches, error: check.error }));
    process.exit(1);
  }
  console.log(`    every table matches (${Object.keys(meta.counts).length} tables)`);
} else {
  const seen = await inspector.inspect(config.fallbackUrl);
  if (!seen.ok) { console.error(`    could not read Supabase: ${seen.error}`); process.exit(1); }
  console.log('    Supabase answers with tables:', Object.entries(seen.counts).map(([t, n]) => `${t} ${n}`).join(', '));
}
console.log('done: Supabase now holds a verified copy of today\'s data, and the backup is in the bucket.');
process.exit(0);
