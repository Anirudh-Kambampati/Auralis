# Database backups, failover and recovery

Neon is the one active database. Supabase is a dormant second Postgres that is touched only when Neon
cannot serve, and only after a validated backup has been restored into it. There is **no continuous
replication and no dual write** — that is a deliberate trade to stay inside the free tiers, and it is
why this document talks about a data-loss window instead of zero data loss.

```
                     ┌──────────────────────────── backups (S3 or a disk) ───────────────────────────┐
                     │  timestamped · compressed · encrypted · validated · retained                  │
                     └───────────────────────────────▲───────────────────────────────────────────────┘
                                                     │ pg_dump / logical dump
 players ──▶ Render (server/index.js) ──▶ Neon  ────┘
                    │  freeze writes while switching
                    ▼
              Supabase (restored backup) ──▶ newer writes ──▶ export ──▶ restore into Neon ──▶ verify ──▶ switch back
```

Code lives in `server/db/`:

| File | Role |
| --- | --- |
| `config.js` | Reads and validates the environment; describes a target as host/database only. |
| `errors.js` | Classifies a database error (network, timeout, auth, quota, suspended, schema) and redacts secrets. |
| `dump.js` | `pg_dump`/`pg_restore` when the binaries exist, otherwise a portable logical dump built from `server/schema.js`. |
| `backup.js` | Takes, validates, stores, lists, prunes and restores backups; metadata for every attempt. |
| `storage.js` | Backup storage: local directory or S3-compatible bucket, plus AES-256-GCM encryption. |
| `state.js` | The authoritative-provider state file, kept outside both databases. |
| `monitor.js` | Health checks with a consecutive-failure threshold. |
| `manager.js` | The failover/failback state machine, write freeze and pool replacement. |
| `admin.js` | Operator-only HTTP routes. |
| `index.js` | Wires it together; disabled unless `DATABASE_FAILOVER_ENABLED=1`. |

## States

| State | Meaning |
| --- | --- |
| `PRIMARY_NEON` | Normal. Neon is the only writable database. |
| `FAILOVER_PENDING` | An outage was accepted; writes are frozen and a backup is being chosen. |
| `RESTORING_SUPABASE` | A backup is being restored and verified in Supabase. |
| `ACTIVE_SUPABASE` | Supabase is authoritative. All reads and writes go there. |
| `RECOVERY_PENDING` | Neon answers again. Nothing moves until a person approves. |
| `RESTORING_NEON` | Supabase has been exported and is being restored into Neon. |
| `RECOVERY_VALIDATION` | The failback restore did not validate. Supabase stays authoritative; manual action required. |

If the process stops mid-switch, the state file says so, the next boot opens the named provider
**read-only** and refuses writes until an operator resolves it:

```bash
curl -X POST "$SERVER/api/db/resolve" \
  -H "authorization: Bearer $ADMIN_TOKEN" -H "content-type: application/json" \
  -d '{"provider":"supabase","note":"checked row counts by hand"}'
```

## Environment

| Variable | Default | Notes |
| --- | --- | --- |
| `DATABASE_URL` | — | Neon connection string. Unchanged by this feature. |
| `SUPABASE_DATABASE_URL` | — | Supabase **Postgres** connection string. Never built from `SUPABASE_URL`. |
| `SUPABASE_URL` | — | Project URL (`https://<ref>.supabase.co`); used for validation/documentation only. |
| `SUPABASE_SERVICE_ROLE_KEY` | — | Unused by the server. Never send it to a browser. |
| `DATABASE_PROVIDER` | `neon` | `neon` or `supabase` (the latter boots in recovery mode). |
| `DATABASE_FAILOVER_ENABLED` | off | `1` turns the whole subsystem on. |
| `DATABASE_AUTO_FAILOVER` | `1` | `0` makes failover operator-only. Failback is *never* automatic. |
| `BACKUP_STORAGE_PATH` | — | Local directory. Ephemeral on a Render free instance. |
| `BACKUP_S3_BUCKET` | — | S3-compatible bucket (Neon Object Storage, R2, S3). Takes precedence. |
| `BACKUP_S3_PREFIX` | `auralis/backups` | Key prefix inside the bucket. |
| `BACKUP_INTERVAL_HOURS` | `24` | Scheduled dump interval; `0` disables the scheduler. |
| `BACKUP_RETENTION_COUNT` | `7` | Valid backups kept; the newest is never pruned. |
| `BACKUP_MAX_AGE_HOURS` | `48` | A backup older than this is reported as stale. |
| `BACKUP_ENCRYPTION_KEY` | — | Passphrase for AES-256-GCM at rest. Unset means unencrypted, with a startup warning. |
| `DATABASE_HEALTH_CHECK_INTERVAL_SECONDS` | `60` | Probe interval for the active database only. |
| `DATABASE_FAILURE_THRESHOLD` | `3` | Consecutive eligible failures before an outage is declared. |
| `DATABASE_STATE_FILE` | `<backup dir>/failover-state.json` | Where the authoritative-provider state lives. |
| `ADMIN_TOKEN` | — | Enables the `/api/db/*` operator routes. Unset means they do not exist. |
| `PG_DUMP_BIN` / `PG_RESTORE_BIN` | `pg_dump` / `pg_restore` | Paths to the client tools, when installed. |
| `BACKUP_TOOL` | `auto` | `auto`, `pg_dump` or `logical`. |

Startup validation is strict on purpose: with failover enabled, a missing `SUPABASE_DATABASE_URL`,
missing backup storage, or both URLs pointing at the same database stops the boot with the exact
problems listed. Warnings (unencrypted backups, non-durable storage, no `ADMIN_TOKEN`) are logged and
reported in `GET /api/db/status`.

## What each failure does

| Failure | Classified as | Failover? |
| --- | --- | --- |
| `ECONNREFUSED`, `ENOTFOUND`, socket reset, `57P0x` shutdown | network / suspended | yes, after the threshold |
| Connect or query timeout | timeout | yes, after the threshold |
| `53000`, `53100`, `53200`, `53300` | quota | yes, after the threshold |
| `28P01`, `28000`, `42501`, `3D000` | auth | **no** — a deployment fault |
| `42P01`, `42703`, `42601`, `42804` | schema | **no** — a code or migration fault |

Supabase is **never polled while dormant**. The monitor probes only the currently authoritative
database. A fallback outage is reported (`/api/db/status`) but has nowhere to fail over to, so it is
not acted on.

## RPO, RTO and the data-loss window

- **RPO (recovery point objective)** = the backup interval. With the default 24 h and a backup taken at
  midnight, everything written between midnight and a 06:00 failure is gone. The failover result reports
  `dataLossWindow: { from, to, hours }` and `staleBackup: true` when the restored backup is older than
  `BACKUP_MAX_AGE_HOURS`. The system never calls this zero loss.
- **RTO (recovery time objective)** = the time to pick a backup, restore it, verify it and open a pool.
  For a database this size that is minutes, plus however long the health threshold takes to trip
  (`threshold × interval`, three minutes by default) and however long a paused Supabase project takes to
  wake.
- **During failback** the RPO is zero for the fallback side: the live Supabase database is exported
  immediately before the restore, so every write made during the outage is carried into Neon. If that
  export, restore or verification fails, Neon does not become authoritative.

Writes are **frozen** (not dropped) from `FAILOVER_PENDING` until the switch completes: the in-memory
world keeps the changes, `saveCount` skips the database, and the first save after the switch writes them
into the new provider. Split-brain is prevented by a single in-flight operation lock, one authoritative
provider recorded in the state file, and a write gate that answers `503`/`WRITES_FROZEN` while frozen or
blocked.

## Manual operations

All operator routes require `Authorization: Bearer $ADMIN_TOKEN` and answer `404` when `ADMIN_TOKEN` is
unset, so a misconfigured service never exposes database administration.

```bash
# State, last backup, RPO age, monitor health (never contains connection strings)
curl -s "$SERVER/api/db/status" -H "authorization: Bearer $ADMIN_TOKEN"

# Take a backup now
curl -s -X POST "$SERVER/api/db/backup" -H "authorization: Bearer $ADMIN_TOKEN" \
  -H "content-type: application/json" -d '{"reason":"before a risky change"}'

# List backups (add ?failed=1 to see failed attempts and why)
curl -s "$SERVER/api/db/backups" -H "authorization: Bearer $ADMIN_TOKEN"

# Restore a backup into the fallback (the primary is protected unless allowPrimary is set)
curl -s -X POST "$SERVER/api/db/restore" -H "authorization: Bearer $ADMIN_TOKEN" \
  -H "content-type: application/json" \
  -d '{"id":"2026-11-28T13-30-00Z-neon-a1b2c3","confirm":"2026-11-28T13-30-00Z-neon-a1b2c3"}'

# Move to Supabase now (normally automatic)
curl -s -X POST "$SERVER/api/db/failover" -H "authorization: Bearer $ADMIN_TOKEN" \
  -H "content-type: application/json" -d '{"reason":"neon quota exhausted"}'

# Ask for a failback, then approve it
curl -s -X POST "$SERVER/api/db/request-recovery" -H "authorization: Bearer $ADMIN_TOKEN" -d '{}'
curl -s -X POST "$SERVER/api/db/recover" -H "authorization: Bearer $ADMIN_TOKEN" \
  -H "content-type: application/json" -d '{"approve":true,"operator":"you"}'
```

Outside the service, with the client tools installed:

```bash
# A one-off dump straight to a file you control (compressed, no owner/privileges)
pg_dump --format=custom --compress=9 --no-owner --no-privileges \
  --file auralis-$(date -u +%Y%m%dT%H%M%SZ).dump "$DATABASE_URL"

# Inspect a dump before restoring it
pg_restore --list auralis-20261128T133000Z.dump | less

# Restore into Supabase (destructive: the target is replaced)
pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error \
  --dbname "$SUPABASE_DATABASE_URL" auralis-20261128T133000Z.dump

# Then confirm the migration versions and row counts match what the dump recorded
psql "$SUPABASE_DATABASE_URL" -c 'select version from schema_migrations order by version'
```

## Render setup

1. **Backup storage first.** Either create an S3-compatible bucket (Neon Object Storage, Cloudflare R2,
   AWS S3) and set `BACKUP_S3_BUCKET` plus the existing `AWS_*` values, or attach a Render disk (paid
   plan) and point `BACKUP_STORAGE_PATH` at it. Without one of these, failover refuses to start.
2. Add to the Render service: `SUPABASE_DATABASE_URL`, `BACKUP_S3_BUCKET` (or `BACKUP_STORAGE_PATH`),
   `BACKUP_ENCRYPTION_KEY`, `ADMIN_TOKEN`, and `DATABASE_FAILOVER_ENABLED=1`.
3. Deploy. `/api/health` now reports `{ ok, storage, db: { state, provider, blocked } }`.
4. Take a first backup (`POST /api/db/backup`) and confirm it in `GET /api/db/backups`.
5. Render's native Node runtime has **no `pg_dump`**. The service detects that and uses the portable
   logical dump (`BACKUP_TOOL=auto`). If you install the client tools in a custom image, `pg_dump` is
   used automatically.

## Supabase setup

1. Create the project. Leave it empty: the application creates every table through
   `server/schema.js` migrations during a restore.
2. **Copy the Postgres connection string** from *Project Settings → Database → Connection string → URI*.
   That is `SUPABASE_DATABASE_URL`. The project URL `https://<ref>.supabase.co` is **not** it and this
   code never derives one from the other.
3. Prefer the **session pooler** (port `5432`) or the direct connection. The transaction pooler
   (port `6543`) does not support everything a restore needs.
4. Paste the URI exactly as the dashboard shows it. It has no `sslmode`, which is fine: the server adds
   `sslmode=verify-full` when it is missing (`require`, `prefer` and `verify-ca` are upgraded to it too),
   the same as it does for Neon. A loopback URL is left alone so a local Postgres without a certificate
   still works.
5. Add it to Render as a secret. Do not put it in the website's environment: the front end never talks
   to Postgres.
6. Free Supabase projects pause after a week of inactivity. A paused fallback cannot accept a restore
   until it is woken; the failover then fails safely, stays on Neon and reports why.

## Limitations and remaining manual steps

- **RPO is the backup interval.** There is no WAL archiving and no replication. Writes between the last
  backup and the failure are lost; the amount is reported, never hidden.
- **Failback is manual by design.** Neon answering again only sets `RECOVERY_PENDING`. A human must
  approve, because the fallback holds writes Neon has never seen.
- **A local backup directory is not durable.** A free Render service keeps no disk between deploys; the
  startup log and `/api/db/status` say `durable: false` in that case.
- **No `pg_dump` on Render's default runtime.** The logical dump is complete but is a JSON document, not
  a `pg_dump` archive; it is restored only by this service, not by `pg_restore`.
- **Connection strings appear in `pg_dump`'s argv** when that backend is used. On a single-tenant host
  that is acceptable; do not run it on a shared machine.
- **The state file follows the backup storage.** With S3 storage it lives beside the backups; with a
  local path it can be lost on redeploy, which only costs an interrupted-switch prompt, not data.
- **Auth and schema failures do not fail over**, by design. Fix the credential or the migration.
- **`SUPABASE_SERVICE_ROLE_KEY` is not used server-side.** It exists in the environment only because the
  brief asks for it; nothing reads it, and it must never reach a browser.
- **Migrations are not run against both databases at boot.** Only the active provider is migrated. A
  restore carries the backup's recorded migration set, and a backup whose versions the target lacks is
  refused (`SCHEMA_MISMATCH`).
- **Verification is structural plus row counts**, not a byte-for-byte checksum of every row. Backups are
  checksummed (sha256) end to end, and a restore that is missing migrations, tables or rows fails.

## Tests

`server/db/*.test.js` (part of `npm test`) cover, without touching a real database:

1. normal Neon operation · 2. scheduled backup · 3. corrupted backup refused · 4. Neon connection failure
· 5. quota exhaustion (`53000`) · 6. restoration into Supabase · 7. switch to Supabase · 8. writes while
Supabase is active · 9. Neon recovery does not switch back · 10. Supabase → Neon reconciliation ·
11. split-brain / concurrent-switch prevention · 12. failed recovery keeps Supabase live · 13. restart
while Supabase is active · 14. missing backup storage · 15. stale backup detection. Plus error
classification, redaction, encryption round-trip, retention and interrupted-switch handling.
