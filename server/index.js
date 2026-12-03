import http from 'node:http';
import net from 'node:net';
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import webpush from 'web-push';
import { openStore, checkPassword, dmThread, RESET_MINUTES } from './store.js';
import { sendMail, resetMail } from './mail.js';
import { openPgStore } from './store-pg.js';
import { files, isPng, isJpeg } from './files.js';
import { roomsFor, forgetRooms } from './rooms.js';
import { addConnector, connectorView, hideEvent, leetcodeTask, removeConnector, spotifyAllowed, spotifyAuthUrl, spotifyConfigured, spotifyControl, spotifyExchange, syncDue, syncPlayer } from './connectors.js';
import { focus as focusHandlers, chat as chatHandlers } from './handlers.js';
import { wakeNaps, world as worldHandlers } from './world.js';
import { social as socialHandlers } from './social.js';
import { createDbRuntime } from './db/index.js';
import {
  tail, pushTail, warm, dmView as dmViewInCache, groupsView as groupsViewInCache, mutedView, seenView, threadMuted, setMute, muting, serverThread,
  noteSeen, flushSeen, makeRefreshThread, loadPlayerThreads, noteThread as noteThreadInCache,
} from './chat-cache.js';
import {
  ITEMS, WALLPAPERS, FLOORS, SKINS, HAIRS, SHIRTS, STYLES, FACES, OUTFITS, BODIES, ACCESSORIES, isFocusLength, canPlace, placeSwaps, focusReward, quitReward, quitMinutes, focusEnd, streakDays, streakBonus,
  WALL_PATTERNS, FLOOR_STYLES, PETS, MAX_PETS, SIZES, bondLevel, NOTIFY, wantsNotify, EXPAND_COST, colorsFor, USES, PET_ACCS, MAX_ROOMS, ROOM_COST,
  GUEST_BOND_STEP, addGuestBond, guestBond, guestBondLevel, favouriteGuest,
  isPlant, TASK_COINS, TASK_REWARDS_PER_DAY, discounted, GIFT_COINS, nextRot, canRotate, sellPrice,
  SCAR_ACCS, SCAR_COLOURS, LIGHTS, DRINKS, focusStart, caffeineOverlap, caffeineMinutes,
  CLAW_COST, CLAW_COOLDOWN_MS, clawPrize, readyKey, pieceReadyAt, setPieceReady,
  CRAFT, CRAFT_COOLDOWN_MS, craftColour, craftItem, craftedPrice, craftedProblem,
} from '../shared/game.js';
import { parseVideo } from '../shared/watch.js';
import { diff } from '../shared/patch.js';
import { CHAT_KEY, DOC_TYPES, safeDocName, attachLabel, docName, usernameProblem, emailProblem, passwordProblem } from '../shared/game.js';
// The two scars are the only accessories kept to a wound palette: black, dark red, or one of the skin tones.
const SCAR_KEYS = new Set(SCAR_ACCS.map((a) => `acc:${a}`));

// Calculate next occurrence for recurring tasks
function nextOccurrence(from, repeat) {
  const d = new Date(from);
  if (repeat === 'daily') d.setDate(d.getDate() + 1);
  else if (repeat === 'weekly') d.setDate(d.getDate() + 7);
  else if (repeat === 'monthly') d.setMonth(d.getMonth() + 1);
  return d.getTime();
}

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DIST = path.join(root, 'dist');
const PORT = Number(process.env.PORT) || 8787;
// DATABASE_URL (e.g. Neon Postgres) in production; otherwise a local SQLite file for development.
const legacy = path.join(root, 'data.json');
// LAZY_PLAYERS=1 boots with a stub per player and reads the full row on demand (see
// docs/superpowers/specs/2026-11-19-lazy-player-loading.md). Off by default until it has had a release.
const LAZY_PLAYERS = process.env.LAZY_PLAYERS === '1';
// Neon stays the only active database unless a backup-verified switch moves the app to Supabase.
// Off (and free of extra queries) unless DATABASE_FAILOVER_ENABLED=1 — see docs/database-recovery.md.
let store = null;
const dbRuntime = await createDbRuntime({
  env: process.env,
  logger: console,
  lazy: LAZY_PLAYERS,
  legacy,
  openPgStore,
  // The in-memory world is the same object across a switch, so every reference to `db` stays valid.
  onSwitched: ({ store: next }) => { store = next; },
});
// Connecting to the database at boot. Render has no IPv6 route, and Node tries each of the database's addresses for
// only 250 ms before moving on, so one slow handshake (a busy network, a waking database) failed every address and
// crashed the boot. IPv4 goes first and each address gets 2 s; and a boot that still cannot connect tries again a
// few times, a little longer each time, before giving up.
dns.setDefaultResultOrder('ipv4first');
net.setDefaultAutoSelectFamilyAttemptTimeout(2000);
async function bootRetry(open, tries = 5) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await open();
    } catch (err) {
      if (attempt >= tries) throw err;
      const wait = attempt * 3000;
      console.error(`database not reachable at boot (try ${attempt} of ${tries}: ${err.code ?? err.message}); trying again in ${wait / 1000}s`);
      await new Promise((r) => setTimeout(r, wait));
    }
  }
}
if (dbRuntime.enabled) store = await bootRetry(() => dbRuntime.bootstrap());
else {
  store = process.env.DATABASE_URL
    ? await bootRetry(() => openPgStore(process.env.DATABASE_URL, legacy, { lazy: LAZY_PLAYERS }))
    : openStore(process.env.DB_FILE || path.join(root, 'auralis.db'), legacy, { lazy: LAZY_PLAYERS });
}
console.log(`Storage: ${process.env.DATABASE_URL ? 'Postgres (DATABASE_URL)' : 'local SQLite'}; files: ${files ? 'Neon Object Storage' : 'off'}${LAZY_PLAYERS ? '; players loaded on demand' : ''}${dbRuntime.enabled ? `; failover: ${dbRuntime.manager.state}` : ''}`);
const db = dbRuntime.enabled ? dbRuntime.db : store.db;

// A lazy boot keeps a stub per player (id, name, house, home) and reads the full row when it is needed.
// Hydration replaces the stub in place, so every later `db.players[id]` finds the real row.
async function hydrate(idOrPlayer) {
  const id = typeof idOrPlayer === 'string' ? idOrPlayer : idOrPlayer?.id;
  const current = id ? db.players[id] : null;
  if (!current || !current.__stub) return current;
  try {
    const row = await Promise.resolve(store.player?.(id));
    if (row) { db.players[id] = row; adoptTodos(row); return row; }
  } catch (err) { console.error('player load failed', id, err); }
  return current; // keep the stub: a thin state beats none, and the next read tries again
}
// Everyone whose data a player's screen renders: themselves, their house, and their friends.
async function hydrateFor(id) {
  const stub = db.players[id];
  await hydrate(id);
  await Promise.all((db.houses[db.players[id]?.house ?? stub?.house]?.members ?? []).map((mid) => hydrate(mid)));
  await Promise.all([...friends.values()].filter((f) => f.a === id || f.b === id)
    .map((f) => hydrate(f.a === id ? f.b : f.a)));
  claimTodos(db.players[id]); // tasks written for me while I was away name me on their own rows
  return db.players[id];
}

// A lazy boot cannot migrate rows it has not read: the one-time moves (rooms, chat, sessions) need the
// full JSON. If any row still carries pre-split data, load everything for this boot; the next is lazy.
if (LAZY_PLAYERS) {
  const legacyRows = await Promise.resolve(store.legacyRows?.()).catch(() => 0);
  if (legacyRows) {
    await Promise.all(Object.keys(db.players).map(async (id) => {
      const row = await Promise.resolve(store.player?.(id)).catch(() => null);
      if (row) db.players[id] = row;
    }));
    console.log(`Players: ${legacyRows} rows still carry pre-split data; loaded them all for the one-time move`);
  }
}

// The chat cache (tails, thread list, mutes, and the state views) lives in chat-cache.js. index.js
// keeps only the glue: it builds `refreshThread` from the live world and passes `store` to the cache
// functions that read or write the archive.

// ---------- study sessions: an append-only log, rolled up after 90 days ----------
// The newest 3000 sessions used to ride on the player row, rewritten on every save. They are a table of
// their own now: the stats panel shows the last 90 days in detail plus one entry per earlier day and
// subject, and the leaderboard sums minutes from the log and the roll-up.
const SESSION_DAYS = 90;
const sessionCutoff = () => Date.now() - SESSION_DAYS * 86_400_000;
const sessionCache = new Map(); // playerId -> their sessions, oldest first (connected players only)
const mySessions = (p) => sessionCache.get(p.id) ?? [];

// What the panel needs on connect: the detail window, and the days already folded up.
async function loadSessions(p) {
  const [recent = [], days = []] = await Promise.all([store.sessionsFor?.(p.id, sessionCutoff()), store.sessionDaysFor?.(p.id)]);
  const all = [...days, ...recent].sort((a, b) => a.at - b.at);
  sessionCache.set(p.id, all);
  return all;
}

// A finished session is appended to the log. A failed append is queued and retried, because losing the
// row while `totalMinutes` still counts it makes the panel and the leaderboard disagree forever.
const pendingSessions = new Map(); // `${playerId}|${at}|${tag}` -> [playerId, session]
const queueSession = (playerId, session) => pendingSessions.set(`${playerId}|${session.at}|${session.tag}`, [playerId, session]);
function recordSession(p, session) {
  Promise.resolve(store.addSession?.(p.id, session))
    .then(() => boardCache.clear()) // the boards are stale from this moment
    .catch((err) => { queueSession(p.id, session); console.error('session not saved; will retry', err); });
  const list = sessionCache.get(p.id) ?? [];
  list.push(session);
  sessionCache.set(p.id, list);
}
setInterval(async () => {
  for (const [key, [playerId, session]] of [...pendingSessions]) {
    try { await store.addSession?.(playerId, session); pendingSessions.delete(key); boardCache.clear(); }
    catch { return; } // still unreachable: try again next round
  }
}, 60_000).unref();

// The leaderboard sums two tables across everyone who could appear on it, and the same board is asked
// for by everyone looking at it. A short memo, dropped whenever a session is appended, is enough.
const boardCache = new Map(); // scope|period|ids -> { at, minutes }
const BOARD_MS = 30_000;
async function boardMinutes(since, ids, key) {
  const hit = boardCache.get(key);
  if (hit && Date.now() - hit.at < BOARD_MS) return hit.minutes;
  let minutes = {};
  try { minutes = (await store.sessionTotals?.(since, ids)) ?? {}; } catch (err) { console.error('leaderboard totals failed', err); }
  boardCache.set(key, { at: Date.now(), minutes });
  if (boardCache.size > 200) boardCache.clear();
  return minutes;
}

// First boot after the `threads` table exists: build everyone's conversation list from the chat the
// player and house rows still carry. Later boots find it already seeded and do nothing.
const seededThreads = await store.seedThreads?.();
if (seededThreads) console.log(`Threads: seeded ${seededThreads} conversation rows`);
// Friends, by pair key "a|b" (sorted ids). Saved straight to the friends table on every change.
const friends = new Map((await store.friends()).map((f) => [`${f.a}|${f.b}`, f]));
const pairKey = (x, y) => [x, y].sort().join('|');
const isFriend = (x, y) => friends.get(pairKey(x, y))?.status === 'accepted';
// "Can I visit?" asks, as "host|guest". shortcut: in memory only, so a restart drops open asks; save them if that matters.
const visitAsks = new Set();
const sentSessions = new Map(); // playerId -> how many sessions their client has
// Players used to have one `room`; now they have `rooms`, the first being the original.
// Every player owns at least one room, whatever a save from an older build says: a hidden room can never be the last
// one on show, so this is the one place a missing or empty list is filled in rather than left with nowhere to stand.
for (const p of Object.values(db.players)) if (!p.__stub && !p.rooms?.length) { p.rooms = [p.room ?? newRoom()]; delete p.room; }
// Plants placed before watering existed start out freshly watered.
for (const p of Object.values(db.players)) { if (p.__stub) continue; for (const r of p.rooms) for (const f of r.furniture) if (isPlant(f.item)) f.wateredAt ??= Date.now(); }
// Already rotated old objects only face forward now (except for bed).
let cleanedRot = false;
for (const p of Object.values(db.players)) {
  if (p.__stub) continue; // not loaded: nothing here to migrate, and a save never writes it back
  for (const r of p.rooms ?? []) {
    for (const f of r.furniture ?? []) {
      if (!canRotate(f.item) && f.rot !== undefined) {
        delete f.rot;
        cleanedRot = true;
      }
    }
  }
}
if (cleanedRot) store.saveAll();
// Spotify is in Development Mode and open only to a few named players: a token from before the cap is
// dropped here, so a non-allowlisted row cannot keep syncing (and 403-ing) after a restart.
let droppedSpotify = 0;
for (const p of Object.values(db.players)) {
  if (p.__stub || !p.conn?.spotify || spotifyAllowed(p)) continue;
  delete p.conn.spotify;
  if (!Object.keys(p.conn).length) delete p.conn;
  droppedSpotify++;
}
if (droppedSpotify) { store.saveAll(); console.log(`Spotify: dropped the connector from ${droppedSpotify} player(s) not on the allowlist`); }
// Skin is only ever one of the presets now, so a custom skin tint saved by an older build is dropped from every account.
let cleanedSkin = false;
for (const p of Object.values(db.players)) {
  if (p.__stub) continue; // not loaded: nothing here to migrate, and a save never writes it back
  if (!p.look?.color || !('skin' in p.look.color)) continue;
  delete p.look.color.skin;
  if (!Object.keys(p.look.color).length) delete p.look.color;
  cleanedSkin = true;
}
if (cleanedSkin) store.saveAll();
// The single accessory an older save stored becomes a list of one, and its single tint key goes with it.
let cleanedAcc = false;
for (const p of Object.values(db.players)) {
  if (p.__stub) continue; // not loaded: nothing here to migrate, and a save never writes it back
  if (p.look?.color && 'acc' in p.look.color) {
    delete p.look.color.acc;
    if (!Object.keys(p.look.color).length) delete p.look.color;
    cleanedAcc = true;
  }
  // A scar saved before it had its own wound palette may hold any colour; it falls back to the default instead.
  for (const k of SCAR_KEYS) {
    const v = p.look?.color?.[k];
    if (v === undefined || SCAR_COLOURS.includes(v) || SKINS.includes(v)) continue;
    delete p.look.color[k];
    cleanedAcc = true;
  }
  if (!('acc' in (p.look ?? {}))) continue;
  p.look.accs = p.look.acc === 'none' ? [] : [p.look.acc];
  delete p.look.acc;
  cleanedAcc = true;
}
if (cleanedAcc) store.saveAll();
// Shared to-dos used to be saved on the house row. They belong to whoever made them now (see `houseTodos`),
// so the one-time move puts each on its maker's row. A house keeps the ones whose maker is not loaded yet;
// `adoptTodos` moves those when the player is read.
let movedTodos = 0;
for (const h of Object.values(db.houses)) {
  if (!h.todos?.length) continue;
  const keep = [];
  for (const t of h.todos) {
    const makerId = t.byId ?? h.members.find((id) => db.players[id] && !db.players[id].__stub);
    const maker = makerId && db.players[makerId];
    if (!maker || maker.__stub) { keep.push(t); continue; }
    t.byId ??= makerId;
    if (!t.all && !t.to) t.all = true; // it was a house-wide task when houses owned it
    (maker.todos ??= []).push(t);
    movedTodos++;
  }
  if (keep.length !== h.todos.length) h.todos = keep;
}
if (movedTodos) { console.log(`To-dos: ${movedTodos} moved from houses onto the people who made them`); store.saveAll(); }
// Every shared to-do names the people it is for, fixed when it is written, so it still means the same people
// after anyone moves; each of them also gets a reference on their own row, which is what keeps the task on
// their list once its maker lives elsewhere. An "everyone" one made before this names its house as it stands.
let namedTodos = 0, todoRefs = 0;
for (const maker of Object.values(db.players)) {
  if (maker.__stub || !maker.todos?.length) continue;
  for (const t of maker.todos) {
    if (!t.all && !t.to?.length) continue; // private: it is only ever their own
    if (!t.to?.length) {
      const h = db.houses[maker.house];
      if (!h) continue;
      t.to = [...h.members];
      namedTodos++;
    }
    for (const id of t.to) if (addTodoRef(id, maker.id, t.id)) todoRefs++;
  }
}
if (namedTodos || todoRefs) {
  console.log(`To-dos: ${namedTodos} "everyone" tasks now name the people they were written for, ${todoRefs} references made`);
  store.saveAll();
}
let saveTimer = null;
const save = () => {
  clearTimeout(saveTimer);
  // A provider switch has frozen writes: the world in memory is the buffer, and it is flushed into
  // whichever database became authoritative when the switch resumes writes.
  if (dbRuntime.writesFrozen()) return;
  saveTimer = setTimeout(() => store.saveAll(), 500);
};

// Chat used to ride on the player and house rows. It lives only in `messages`/`threads` now, so the rows
// are cleaned once: mutes move onto `threads`, and the arrays go, which is what makes the next save stop
// writing them. Idempotent — a second boot finds nothing left to move.
for (const row of (await store.threadMutes?.()) ?? []) setMute({ id: row.playerId }, row.thread, row.until);
let movedMutes = 0;
for (const p of Object.values(db.players)) {
  if (p.__stub) continue; // not loaded: nothing here to migrate, and a save never writes it back
  for (const [thread, until] of Object.entries(p.mutedThreads ?? {})) {
    const key = serverThread(p, thread); // rows from before the split name a DM by the person
    if (muting(p, key) !== undefined) continue;
    setMute(p, key, until);
    Promise.resolve(store.setThreadMute?.(p.id, key, until)).catch((err) => console.error('mute move failed', err));
    movedMutes++;
  }
  delete p.mutedThreads;
}
if (movedMutes) console.log(`Chat: ${movedMutes} mutes moved onto the conversation list`);
store.clearMutedThreads?.(); // the old table is migrated; stop reading it back into rows

// Chat themes used to be written into the player row on every pick (and Postgres never read them back,
// so they did not survive a restart there). They are a table now: read once, kept in memory, and the
// copy on the row is dropped so saves stop writing it. Entries only on a row are moved across first.
const storedThemes = (await store.chatThemes?.()) ?? [];
const themeKeys = new Set(storedThemes.map((t) => `${t.playerId}|${t.thread}`));
for (const t of storedThemes) {
  const p = db.players[t.playerId];
  if (p) { p.chatThemes = p.chatThemes ?? {}; p.chatThemes[t.thread] = t.color; }
}
let movedThemes = 0;
for (const p of Object.values(db.players)) {
  if (p.__stub) continue; // not loaded: nothing here to migrate, and a save never writes it back
  for (const [thread, color] of Object.entries(p.chatThemes ?? {})) {
    if (themeKeys.has(`${p.id}|${thread}`)) continue;
    Promise.resolve(store.setChatTheme?.(p.id, thread, color)).catch((err) => console.error('theme move failed', err));
    movedThemes++;
  }
  delete p.chatThemes;
}
if (movedThemes) { save(); console.log(`Chat: ${movedThemes} themes moved into their own table`); }
let droppedChat = false;
for (const h of Object.values(db.houses)) if ('chat' in h) { delete h.chat; droppedChat = true; }
for (const p of Object.values(db.players)) {
  if (p.__stub) continue; // not loaded: nothing here to migrate, and a save never writes it back
  if ('dm' in p) { delete p.dm; droppedChat = true; }
  for (const g of Object.values(p.groups ?? {})) if ('msgs' in g) { delete g.msgs; droppedChat = true; }
}
if (droppedChat) { save(); console.log('Chat: conversations moved into the archive; the rows no longer carry them'); }

// Study sessions used to ride on the player row (the newest 3000 of them). They are a log in their own
// table now: move what is still on the rows across once, wait for it, then drop it so saves stop writing it.
const movingSessions = [];
let movedSessions = 0;
for (const p of Object.values(db.players)) {
  if (p.__stub) continue; // not loaded: nothing here to migrate, and a save never writes it back
  if (!Array.isArray(p.sessions)) continue;
  for (const s of p.sessions) {
    if (!Number.isFinite(s?.at) || !Number.isFinite(s?.minutes)) continue;
    movingSessions.push(Promise.resolve(store.addSession?.(p.id, s)).catch((err) => console.error('session move failed', err)));
    movedSessions++;
  }
  delete p.sessions;
}
if (movedSessions) {
  await Promise.all(movingSessions);
  save();
  console.log(`Sessions: ${movedSessions} moved into their own table`);
}
// Anything past the detail window folds into the day roll-up: once at boot, then every six hours.
const rollUp = () => Promise.resolve(store.rollUpSessions?.(sessionCutoff()))
  .then((n) => n && console.log(`Sessions: rolled up ${n} day rows`))
  .catch((err) => console.error('session roll-up failed', err));
await rollUp();
setInterval(rollUp, 6 * 3600_000).unref();
// The log is the source of truth, so a total that is behind it was a write that never landed: raise it
// (never lower it, which would erase history older than the log window).
const sessionTotals = (await Promise.resolve(store.sessionTotals?.(0)).catch(() => ({}))) ?? {};
let fixedTotals = 0;
for (const [id, minutes] of Object.entries(sessionTotals)) {
  const p = db.players[id];
  if (p && minutes > (p.totalMinutes ?? 0)) { p.totalMinutes = minutes; fixedTotals++; }
}
if (fixedTotals) { save(); console.log(`Sessions: reconciled ${fixedTotals} totals with the log`); }

// Chat history is kept two years, then pruned daily: the archive is a feature, not a promise to keep
// every byte forever. Pictures the deleted messages carried are swept up by the upload cleaner, which
// deletes any file no message refers to.
const CHAT_RETENTION_DAYS = 730;
async function pruneChat() {
  const before = Date.now() - CHAT_RETENTION_DAYS * 86_400_000;
  try {
    // The pictures go with their messages: after the delete nothing refers to them any more.
    if (files) {
      for (const key of (await Promise.resolve(store.messageImages?.(before))) ?? []) {
        await files.delete(key).catch((err) => console.error('pruned picture not deleted', key, err));
      }
    }
    const n = await Promise.resolve(store.pruneMessages?.(before));
    if (n) console.log(`Chat: pruned ${n} messages older than two years`);
  } catch (err) {
    console.error('chat prune failed', err);
  }
}
await pruneChat();
setInterval(pruneChat, 24 * 3600_000).unref();

// Read receipts are held for a moment and written once per thread (see chat-cache.js).
setInterval(() => flushSeen(store), 2000).unref();

// Pick up coins edited by hand in the accounts table. Only while someone's online, so an idle Neon database can still sleep.
setInterval(async () => {
  if (!sockets.size) return;
  const changed = await store.syncCoins();
  // Coins are private to their owner, so a change is one small frame rather than a house snapshot.
  for (const id of new Set(changed)) send(sockets.get(id), { t: 'coins', coins: db.players[id]?.coins ?? 0 });
}, 3000);

// Web Push: reminders reach people with Auralis closed. Off unless the VAPID keys are set (npx web-push generate-vapid-keys).
const PUSH_KEY = process.env.VAPID_PUBLIC_KEY ?? '', pushOn = !!(PUSH_KEY && process.env.VAPID_PRIVATE_KEY);
if (pushOn) webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:hello@auralis.app', PUSH_KEY, process.env.VAPID_PRIVATE_KEY);
// The server POSTs to a subscription's URL, so only the browsers' own push services are accepted.
const PUSH_HOSTS = ['.googleapis.com', '.mozilla.com', '.push.apple.com', '.notify.windows.com'];
function okPushSub(s) {
  try {
    const u = new URL(s?.endpoint);
    return u.protocol === 'https:' && PUSH_HOSTS.some((h) => u.hostname.endsWith(h)) && s.endpoint.length < 1000
      && typeof s.keys?.p256dh === 'string' && s.keys.p256dh.length < 200 && typeof s.keys?.auth === 'string' && s.keys.auth.length < 100;
  } catch { return false; }
}
function push(p, body, kind) {
  if (!pushOn || (kind && !wantsNotify(p.notify, kind))) return;
  for (const sub of p.pushSubs ?? []) webpush.sendNotification(sub, JSON.stringify(body), { TTL: 6 * 3600 }).catch((err) => {
    if (err.statusCode === 404 || err.statusCode === 410) { p.pushSubs = p.pushSubs.filter((x) => x.endpoint !== sub.endpoint); save(); } // unsubscribed or expired
  });
}

const sockets = new Map(); // playerId -> ws
const positions = new Map(); // playerId -> { x, y }
const lastChat = new Map(); // playerId -> ms, simple flood guard
// Coalesce full-house broadcasts: rapid minor updates to one house collapse into a single
// payload after the house goes quiet for BROADCAST_MS. Targeted messages (pos, cheer, pat,
// fetch, ...) still go out immediately, so nothing visible is delayed by more than a frame.
const BROADCAST_MS = 100;
const broadcastTimers = new Map(); // house code -> pending broadcast timeout
// house code -> the video the house is watching together: { src, by, byName, playing, pos, at }. Not saved: a restart ends it.
const watches = new Map();
// Private watch parties between two users (can be in different houses). key = pairKey(a,b) -> { src, by, byName, playing, pos, at }
const dmWatches = new Map();
// Group watch parties. key = group id -> { src, by, byName, playing, pos, at }
const groupWatches = new Map();
const houseDmWatch = (p) => {
  for (const [key, w] of dmWatches) if (key.split('|').includes(p.id)) return [key, w];
  return null;
};
const houseGroupWatch = (p) => {
  for (const gid of Object.keys(p.groups ?? {})) { const w = groupWatches.get(gid); if (w) return [gid, w]; }
  return null;
};
const dmWatchPayload = (key, w, meId) => {
  const [a, b] = key.split('|');
  const other = meId === a ? b : a;
  return { ...w, now: Date.now(), scope: 'dm', with: other, withName: db.players[other]?.name ?? null };
};
const groupWatchPayload = (gid, w) => ({ ...w, now: Date.now(), scope: 'group', g: gid, groupName: db.players[w.by]?.groups?.[gid]?.name ?? w.groupName ?? null });
const endDmWatch = (key, byId) => {
  const w = dmWatches.get(key);
  if (!w) return;
  dmWatches.delete(key);
  const [a, b] = key.split('|');
  const by = db.players[byId ?? w.by]?.name ?? 'Someone';
  const msg = { id: nextId++, from: byId ?? w.by, by, text: 'ended the watch party', at: Date.now() };
  if (db.players[a] && db.players[b]) {
    const thread = dmThread(a, b);
    store.addMessage(thread, msg);
    pushTail(thread, msg);
    noteThread(thread, msg, [a, b]);
  }
  for (const id of [a, b]) send(sockets.get(id), { t: 'watch_ended', scope: 'dm' });
  refresh(a, b);
  save();
};
const endGroupWatch = (gid, byId) => {
  const w = groupWatches.get(gid);
  if (!w) return;
  groupWatches.delete(gid);
  const by = db.players[byId ?? w.by]?.name ?? 'Someone';
  const msg = { id: nextId++, from: byId ?? w.by, by, text: 'ended the watch party', at: Date.now() };
  const g = db.players[w.by]?.groups?.[gid] ?? Object.values(db.players).map((q) => q.groups?.[gid]).find(Boolean);
  const members = g?.members ?? [];
  store.addMessage(`g:${gid}`, msg);
  noteThread(`g:${gid}`, msg, members);
  pushTail(`g:${gid}`, msg);
  for (const id of members) send(sockets.get(id), { t: 'watch_ended', scope: 'group' });
  refresh(...members);
  save();
};
const lastDm = new Map(); // playerId -> ms, same guard for private messages
  const lastCheer = new Map(); // playerId -> ms, so cheers and high fives can't be spammed
  const cheerCount = new Map(); // playerId -> number of cheers received in current focus session
  const lastInvite = new Map(); // 'from>to' -> ms: one study invite per pair every 30 s
  const MAX_EVENTS = 100; // per calendar; the earliest dates drop off first
  // A message id must never repeat: the archive ignores a duplicate and history is paged by
  // `id < before`, so a restart has to resume after the newest stored message, not at Date.now().
  let nextId = Math.max(Date.now(), (Number(await store.lastMessageId?.()) || 0) + 1);
  // A message someone is replying to, by id: history lives in the archive, so that is where the quote is read.
  const findMsg = async (thread, id) => {
    if (!Number.isFinite(id)) return null;
    try { return (await store.messageIn?.(thread, id)) ?? null; } catch (err) { console.error('reply lookup failed', err); return null; }
  };

const newCode = () => {
  let code;
  do code = crypto.randomBytes(4).toString('base64url').replace(/[^A-Za-z0-9]/g, '').slice(0, 5).toUpperCase();
  while (code.length < 5 || db.houses[code]);
  return code;
};

// Every player has a home house whose code never changes: they can visit friends and always come back to it.
// A home stays (with its to-dos and chat) while its owner is out; only ownerless houses are removed when empty.
function ensureHome(p) {
  if (!p.home) { // saves from before homes: the house you founded becomes your home
    const h = db.houses[p.house];
    if (h && !h.owner && h.members[0] === p.id) { h.owner = p.id; p.home = h.code; }
  }
  if (db.houses[p.home]?.owner === p.id) return;
  // No home yet, or it was removed under the old rules: bring it back under the same code when that's still free.
  const code = p.home && !db.houses[p.home] ? p.home : newCode();
  db.houses[code] = { code, owner: p.id, members: [], todos: [], chat: [] };
  p.home = code;
}

function goHome(p) {
  ensureHome(p);
  const h = db.houses[p.home];
  if (!h.members.includes(p.id)) h.members.push(p.id);
  p.house = p.home;
  wakeNaps(db, p); // a nap on a bed in the house we just left is over
}

// Houses you've visited, newest first, so you can go back with one click.
const MAX_VISITED = 8;
function remember(p, code) {
  if (code === p.home) return;
  p.visited = [code, ...(p.visited ?? []).filter((c) => c !== code)].slice(0, MAX_VISITED);
}
// What the House panel shows: recent houses that still exist and still let you in, and (for owners) who they removed.
function houseLists(p) {
  const visited = (p.visited ?? []).filter((c) => db.houses[c] && c !== p.home && !db.houses[c].banned?.includes(p.id)).map((c) => {
    const h = db.houses[c];
    return { code: c, ownerName: db.players[h.owner]?.name ?? null, online: h.members.filter((id) => sockets.has(id)).length };
  });
  const banned = (db.houses[p.home]?.banned ?? []).map((id) => ({ id, name: db.players[id]?.name ?? 'Someone' }));
  return { visited, banned };
}

function leaveHouse(p) {
  const h = db.houses[p.house];
  if (!h) return;
  h.members = h.members.filter((id) => id !== p.id);
  if (!h.members.length && !h.owner) { delete db.houses[h.code]; store.deleteHouse(h.code); }
  else { settleTodos(h); broadcastHouse(h.code); }
  p.house = null;
  // Anyone whose pet was asleep on this player's bed gets up: the bed has left the house.
  for (const id of h.members) wakeNaps(db, db.players[id]);
}

// "Everyone" to-dos are done once everybody in the house right now has ticked them. The first time one is finished
// with two or more people, each of them gets coins and money off their next shop buy (capped per day, so it can't be farmed).
// Who a to-do is for: the people it names, fixed when it is written (an "everyone" one names the house as it
// stood then), so it keeps meaning the same after anyone moves. An older one that only has `all` falls back to
// the members of the house it is in.
const todoFor = (t, h) => (t.to?.length ? t.to : t.all && h ? h.members : t.byId ? [t.byId] : []);
const canSee = (t, h, id) => t.byId === id || todoFor(t, h).includes(id);

// A to-do belongs to the person who made it, so it lives on their row and follows them from house to house.
// Sharing names people rather than a place, and every one of them keeps a reference on their own row
// (`todoRefs`), which is what keeps the task on their list after its maker moves out. The viewer's own
// private list still rides in `me.todos`.
function houseTodos(h, viewer) { // viewer null: every shared one (the reminder sweep wants them all)
  const out = [];
  for (const id of h.members) {
    const maker = db.players[id];
    if (!maker || maker.__stub) continue;
    for (const t of maker.todos ?? []) if ((t.all || t.to) && (viewer === null || canSee(t, h, viewer))) out.push(t);
  }
  return out;
}

// A reference is the assignee's own half of a shared task: it names the task and who made it, and `left` when
// they took it off their list. Nothing else is copied, so ticks and edits stay on the one task its maker holds.
function addTodoRef(playerId, makerId, todoId) {
  const q = db.players[playerId];
  if (!q || q.__stub || playerId === makerId) return false;
  q.todoRefs ??= [];
  if (q.todoRefs.some((r) => r.id === todoId)) return false;
  q.todoRefs.push({ id: todoId, byId: makerId });
  return true;
}
function dropTodoRef(playerId, todoId) {
  const q = db.players[playerId];
  if (!q || q.__stub || !q.todoRefs) return;
  q.todoRefs = q.todoRefs.filter((r) => r.id !== todoId);
}

// Everything the viewer can see: the shared to-dos of the house they are in, plus the ones made elsewhere that
// name them. A reference whose task has gone, or that names someone its maker has taken off it, drops itself.
function todoView(h, viewer) {
  const me = db.players[viewer];
  const resolved = new Map();
  const refs = (me?.todoRefs ?? []).filter((r) => {
    const maker = db.players[r.byId];
    if (!maker || maker.__stub) return true; // keep it: nothing to show until the maker is loaded
    const t = (maker.todos ?? []).find((x) => x.id === r.id);
    if (!t || !canSee(t, h, viewer)) return !!r.left; // gone, or no longer for me: forget it (unless I left it)
    resolved.set(r.id, t);
    return true;
  });
  if (me) me.todoRefs = refs;
  const left = new Set(refs.filter((r) => r.left).map((r) => r.id));
  const out = houseTodos(h, viewer).filter((t) => !left.has(t.id));
  const seen = new Set(out.map((t) => t.id));
  for (const [id, t] of resolved) if (!left.has(id) && !seen.has(id)) { out.push(t); seen.add(id); }
  return out;
}

// To-dos used to sit on the house row. A lazy boot only reads a player when someone needs them, so one whose
// maker is still a stub moves onto their row the moment they are loaded.
function adoptTodos(p) {
  if (!p || p.__stub) return;
  for (const h of Object.values(db.houses)) {
    const mine = (h.todos ?? []).filter((t) => t.byId === p.id);
    if (!mine.length) continue;
    h.todos = h.todos.filter((t) => t.byId !== p.id);
    p.todos = [...(p.todos ?? []), ...mine];
  }
}

// A task written while I was away still names me: its reference is made when my row is first read.
function claimTodos(p) {
  if (!p || p.__stub) return;
  for (const maker of Object.values(db.players)) {
    if (maker.__stub) continue;
    for (const t of maker.todos ?? []) if ((t.all || t.to?.length) && t.to?.includes(p.id)) addTodoRef(p.id, maker.id, t.id);
  }
}

function settleTodos(h) {
  for (const id of h.members) { // every shared to-do the house can see is on its maker's row
    const maker = db.players[id];
    if (!maker || maker.__stub) continue;
    for (const t of maker.todos ?? []) {
      if (!t.all) continue;
      const forWhom = todoFor(t, h);
      t.done = forWhom.every((mid) => t.ticks?.includes(mid));
      if (!t.done || t.rewarded || forWhom.length < 2) continue;
      t.rewarded = true;
      const day = new Date().toDateString();
      for (const mid of forWhom) { // the people it was written for, wherever they live now
        const q = db.players[mid];
        if (!q || q.__stub) continue; // not loaded: paid when they are (syncCoins) rather than erasing them
        if (q.taskDay !== day) { q.taskDay = day; q.taskRewards = 0; }
        if (q.taskRewards >= TASK_REWARDS_PER_DAY) continue;
        q.taskRewards++;
        q.coins += TASK_COINS;
        q.discount = true;
        send(sockets.get(mid), { t: 'reward', text: `Everyone finished "${t.text}"! +${TASK_COINS} coins and 10% off your next shop buy.` });
      }
    }
  }
}

const pick = (list, v, fallback) => (list.includes(v) ? v : fallback);
// Keys that come from a client must name something we actually ship. `ITEMS['__proto__']` (or 'constructor')
// is truthy, so an unchecked lookup slips past `if (!it)` and leaves the player's coins NaN.
const has = (table, key) => typeof key === 'string' && Object.hasOwn(table, key);
const cleanText = (s, max) => String(s ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, max);
const cleanName = (s) => String(s ?? '').replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 16) || 'Studier';

// How a pet answers being fussed over, read from its bond with you. The words change with the bond; the number
// itself never appears anywhere. Each bond level has several lines, some of which the pet actually acts out:
// a little hop, a spin, a flop down to sleep, a dance — chosen at random on every pat.
const PET_LINES = [
  [
    { text: 'looks up at you, curious' },
    { text: 'tilts its head at you' },
    { text: 'blinks at you, sleepy', act: 'sleep' },
    { text: 'sniffs your fingers, cautious' },
    { text: 'twitches its nose at you' },
    { text: 'peers up from under a paw' },
  ],
  [
    { text: 'is happy to see you' },
    { text: 'wags at you' },
    { text: 'nudges your hand' },
    { text: 'prances up to you' },
    { text: 'does a little bounce', act: 'dance' },
    { text: 'chirps a hello' },
  ],
  [
    { text: 'leans into your hand' },
    { text: 'purrs under your palm' },
    { text: 'does a little hop for you', act: 'trick' },
    { text: 'curls against your leg', act: 'sleep' },
    { text: 'rests its chin on your knee' },
    { text: 'nudges your palm for more' },
  ],
  [
    { text: 'trots over and does a little spin', act: 'trick' },
    { text: 'flops against your legs, delighted', act: 'sleep' },
    { text: 'brings you its favourite toy' },
    { text: 'barks a happy hello' },
    { text: 'does a tiny bow for you' },
    { text: 'shows off a happy wiggle', act: 'dance' },
  ],
];
const petWord = (pet) => pet?.name ?? `the ${PETS[pet?.kind]?.name?.toLowerCase() ?? 'pet'}`;
const petLine = (pet, bond) => {
  const lines = PET_LINES[Math.min(3, guestBondLevel(bond))];
  const line = lines[Math.floor(Math.random() * lines.length)];
  return { text: `🐾 ${petWord(pet)} ${line.text}.`, act: line.act };
};

function publicPlayer(p, viewer = null) {
  for (const r of p.rooms ?? []) for (const f of r.furniture ?? []) if (!canRotate(f.item) && f.rot !== undefined) delete f.rot;
  // Bonds never ride along as numbers: a guest gets their own bond with a pet (enough to decide whether it comes
  // over), and everyone gets the guest the pet likes most among its housemates, so its walks agree on every screen
  // and a favourite who moved out does not leave the pet waiting for someone who will never come back.
  const pets = (p.pets ?? []).map((pet) => {
    const { visitorBonds, ...rest } = pet;
    const mine = viewer && viewer !== p.id ? guestBond(pet, viewer) : undefined;
    const fav = favouriteGuest(pet, (id) => id !== p.id && db.players[id]?.house === p.house);
    return { ...rest, ...(mine !== undefined && { myBond: mine }), ...(fav && { fav }) };
  });
  return {
    id: p.id, name: p.name, look: p.look, rooms: p.rooms, focus: p.focus, pets,
    totalMinutes: p.totalMinutes, online: sockets.has(p.id), pos: positions.get(p.id) ?? null, fedAt: p.fedAt ?? 0,
    exams: p.exams ?? [],
    caffeineSince: p.caffeineSince, caffeineUntil: p.caffeineUntil, tipsyUntil: p.tipsyUntil,
    // The one connector thing the house is meant to see: what their record player is playing.
    nowPlaying: p.conn?.spotify?.data?.track ? p.conn.spotify.data : null,
    presence: p.presence ?? null,
  };
}

// My friends and friend requests, as the client shows them.
// shortcut: scans every friendship per state message; index by player if there are ever many thousands.
function friendList(p) {
  const out = [];
  for (const f of friends.values()) {
    if (f.a !== p.id && f.b !== p.id) continue;
    const q = db.players[f.a === p.id ? f.b : f.a];
    if (!q) continue;
    out.push({ id: q.id, name: q.name, look: q.look, online: sockets.has(q.id), focus: !!q.focus,
      status: f.status === 'accepted' ? 'friend' : f.asked_by === p.id ? 'outgoing' : 'incoming',
      presence: q.presence ?? null,
      here: !!p.house && q.house === p.house, visit: visitAsks.has(`${p.id}|${q.id}`), asked: visitAsks.has(`${q.id}|${p.id}`) });
  }
  return out;
}
// Re-send one player's state, now: their own lists changed (a friend, a visit, a loaded thread).
const refresh = (...ids) => { for (const id of new Set(ids)) sendState(id, true); };
// Which houses should see a thread change? A house's own, or the houses of the people in a dm or group.
// Built here because it needs the live world; the cache itself knows nothing about houses.
const refreshThread = makeRefreshThread({ broadcastHouse: (code) => broadcastHouse(code, true), refresh, db });
// The bell: things that happened to a player, kept (newest 30) so whatever they missed while away is there later.
// The same thing from the same person within 10 minutes (petting, say) folds into one entry with a count.
function inbox(q, kind, from, text) {
  const now = Date.now(), last = q.inbox?.at(-1);
  if (last?.kind === kind && last.from === from?.id && last.text === text && now - last.at < 600_000) { last.at = now; last.n = (last.n ?? 1) + 1; }
  else q.inbox = [...(q.inbox ?? []), { kind, from: from?.id, by: from?.name, text, at: now }].slice(-30);
  send(sockets.get(q.id), { t: 'inbox', inbox: q.inbox });
  save();
}

// A client that stopped reading (a phone that lost signal) would otherwise keep every broadcast
// queued inside its socket - the usual way a WebSocket server runs out of memory. Past a couple of
// megabytes, drop the socket instead: it reconnects and gets a fresh state.
const MAX_BUFFERED = 2 * 1024 * 1024;
// A snapshot is "full" when it is the first that player sees for this house (connect, join, a house change):
// it carries the chat tails and the whole conversation list. Every other snapshot leaves those out, because a
// new line travels on its own small `msg` frame — a snapshot then stays about the room.
const lastHouseState = new Map(); // playerId -> the house code their last state was for
const fullBroadcasts = new Set(); // houses whose next throttled broadcast is a full one
// Group names and members without the lines: a snapshot that is not full still has to show a new group, and
// the client keeps the messages it already has.
const groupsMeta = (p) => Object.fromEntries(Object.entries(p.groups ?? {}).map(([gid, g]) => [gid, { name: g.name, members: g.members ?? [p.id] }]));
// The cache writers, bound to the live store. Thin wrappers so call sites read the same as before.
const noteThread = (thread, msg, memberIds) => noteThreadInCache(thread, msg, memberIds, store);
const loadPlayerThreadsIn = (p) => loadPlayerThreads(p, store);
const dmView = (p) => dmViewInCache(p, store, refreshThread);
const groupsView = (p) => groupsViewInCache(p, store, refreshThread);

function send(ws, msg) {
  sendRaw(ws, JSON.stringify(msg));
}
function sendRaw(ws, json) {
  if (ws?.readyState !== 1) return;
  if (ws.bufferedAmount > MAX_BUFFERED) { ws.terminate(); return; }
  ws.send(json);
}
// Each player's last house snapshot on this socket, so the next one can go out as only what changed (see
// shared/patch.js). The client rebuilds the full snapshot from it, so it handles exactly what it would have
// been sent. A new socket, a client that cannot apply patches, or a patch no smaller than the snapshot gets the
// whole snapshot; a client that lost track asks for `resync` and gets the whole one again.
const lastSnapshot = new Map(); // playerId -> { ws, seq, state }
function sendSnapshot(id, ws, msg) {
  if (ws?.readyState !== 1) return;
  if (!ws.patches) { send(ws, msg); return; }
  const state = JSON.parse(JSON.stringify(msg)); // exactly what goes over the wire: undefined keys dropped
  const prev = lastSnapshot.get(id);
  const seq = prev?.ws === ws ? prev.seq + 1 : 1;
  let json = JSON.stringify({ ...state, seq });
  if (prev?.ws === ws) {
    const patch = JSON.stringify({ t: 'patch', base: prev.seq, seq, ops: diff(prev.state, state) });
    if (patch.length < json.length) json = patch;
  }
  lastSnapshot.set(id, { ws, seq, state });
  sendRaw(ws, json);
}

// Only a timed event is ever shared: an untimed one stays on the device that wrote it, so the state
// carries timed events alone and a legacy untimed one (saved by an older build) stops syncing too.
const timedEvents = (list) => (list ?? []).filter((e) => e.time);

function broadcastHouseNow(code, full = false, only = null) {
  const h = db.houses[code];
  if (!h) return;
  const w = watches.get(code);
  const thread = `h:${code}`;
  warm(thread, store, refreshThread); // the first state may carry no lines; the load sends another one when it lands
  // now lets clients work out how far a playing video has got without trusting their own clocks.
  const house = {
    code, owner: h.owner ?? null, ownerName: db.players[h.owner]?.name ?? null,
    events: h.events ?? [], announcements: h.announcements ?? [], order: h.order ?? [], watch: w ? { ...w, now: Date.now(), scope: 'house' } : null,
  };
  for (const id of only ? [only] : h.members) {
    const ws = sockets.get(id);
    const p = db.players[id];
    if (!ws) continue; // nobody to send to: their state is not built
    // First state for this house (or a house change), and on a full broadcast: the chat comes along.
    const f = full || lastHouseState.get(id) !== code;
    lastHouseState.set(id, code);
    // Personal to-dos ride along in `me`, which only this player receives.
    const dmw = houseDmWatch(p);
    const gw = houseGroupWatch(p);
    const privateWatch = gw ? groupWatchPayload(gw[0], gw[1]) : dmw ? dmWatchPayload(dmw[0], dmw[1], id) : null;
    sendSnapshot(id, ws, { t: 'state', house: { ...house, events: timedEvents(house.events), ...(f && { chat: tail(thread) }), members: h.members.map((mid) => { const q = db.players[mid]; return { ...publicPlayer(q, id), rooms: roomsFor(id, q, code) }; }), todos: todoView(h, id) }, me: { id: p.id, home: p.home, ...houseLists(p), coins: p.coins, discount: !!p.discount, notes: p.notes ?? [], sentNotes: p.sentNotes ?? [], scratch: p.scratch ?? [], inbox: p.inbox ?? [], inboxSeen: p.inboxSeen ?? 0, tipsSeen: p.tipsSeen ?? [], events: timedEvents(p.events), connectors: connectorView(p), spotifyOk: spotifyAllowed(p), inventory: p.inventory, crafted: p.crafted ?? [], ready: p.ready ?? {}, petAccs: p.petAccs ?? [], ...(sentSessions.get(id) !== mySessions(p).length && { sessions: mySessions(p) }), subjects: p.subjects ?? [], hiddenSubjects: p.hiddenSubjects ?? [], todos: p.todos ?? [], dm: f ? dmView(p) : undefined, groups: f ? groupsView(p) : groupsMeta(p), friends: friendList(p), notify: p.notify ?? {}, mutedThreads: mutedView(p), threadSeen: seenView(p), chatThemes: p.chatThemes ?? {}, pushKey: pushOn ? PUSH_KEY : undefined, watch: privateWatch } });
    sentSessions.set(id, mySessions(p).length);
  }
}
// Throttled full-house broadcast: repeated updates to the same house within BROADCAST_MS
// collapse into a single payload, cutting WebSocket traffic on bursts of minor changes.
function broadcastHouse(code, full = false) {
  const h = db.houses[code];
  if (!h) return;
  if (full) fullBroadcasts.add(code);
  const existing = broadcastTimers.get(code);
  if (existing) clearTimeout(existing);
  broadcastTimers.set(code, setTimeout(() => {
    broadcastTimers.delete(code);
    broadcastHouseNow(code, fullBroadcasts.delete(code));
  }, BROADCAST_MS));
}
// One player's state, now: what a connection, a house join and a freshly loaded thread need.
function sendState(id, full = true) {
  const p = db.players[id];
  if (!p?.house || !db.houses[p.house]) return;
  broadcastHouseNow(p.house, full, id);
}

// ---------- connectors ----------
// One sweep a minute; each connector asks no more often than its own `every` says. What changed is
// that player's own state, so only they are refreshed, plus a small coin frame when the balance moved.
const grantConnector = (p, minutes, tag) => recordSession(p, { at: Date.now(), minutes, tag });
// The reward frames for one connector sync: the coin balance, the milestone note, and the activity line. The
// milestone bonus is already inside `coins`, so the activity line names only what the day's work paid.
function announceConnector(p, r) {
  if (r.coins) send(sockets.get(p.id), { t: 'coins', coins: p.coins });
  if (r.note) send(sockets.get(p.id), { t: 'reward', text: `LeetCode: ${r.note}.` });
  const activityCoins = Math.max(0, (r.coins ?? 0) - (r.bonus ?? 0));
  if (activityCoins || r.minutes) {
    const bits = [activityCoins && `${activityCoins} coins`, r.minutes && `${r.minutes} study minutes`].filter(Boolean).join(' and ');
    const who = r.label ?? 'Connector';
    const why = who === 'GitHub' ? "you committed, so here's your" : 'your connected activity paid you';
    send(sockets.get(p.id), { t: 'reward', text: `${who}: ${why} ${bits}.` });
  }
}
async function runConnectorSync(p, { force = false } = {}) {
  const r = await syncPlayer(p, { record: grantConnector, force });
  const ticked = leetcodeTask(p, () => nextId++); // the daily task follows the poll, not a clock of its own
  if (!r.changed && !force && !ticked) return r; // a sweep that found nothing new must not rebuild anyone's state
  save();
  announceConnector(p, r);
  refresh(p.id);
  return r;
}
setInterval(async () => {
  try {
    const changed = await syncDue(db.players, { record: grantConnector });
    // The daily LeetCode task still rolls over on a quiet day, when there was nothing to pay and nothing changed.
    let ticked = false;
    for (const q of Object.values(db.players)) {
      if (q.__stub || !q.conn?.leetcode) continue;
      if (leetcodeTask(q, () => nextId++)) { ticked = true; refresh(q.id); }
    }
    if (!changed.length && !ticked) return;
    save();
    for (const c of changed) {
      const p = db.players[c.id];
      if (!p) continue;
      announceConnector(p, c); // the sweep pays the same way a manual sync does, milestone note included
      refresh(c.id);
    }
  } catch (err) { console.error('connector sweep failed', err); }
}, 60_000).unref();
// The record player is the one connector surface a room watches. While its owner is online, Spotify is asked
// every 5 s instead of every 2 minutes, so a song that changes on another device lands on the record player
// while it is still new. The paid ledger, the back-off and the error messages stay with the minute sweep;
// this only moves the track, and only when it really moved.
setInterval(async () => {
  if (!spotifyConfigured()) return;
  for (const id of [...sockets.keys()]) {
    const p = db.players[id];
    const entry = p?.conn?.spotify;
    if (!entry?.tokens || entry.error) continue;
    try {
      // Forced for Spotify only: the other connectors keep their own clocks and their own paid ledgers.
      const r = await syncPlayer(p, { record: grantConnector, force: 'spotify' });
      if (!r.changed) continue;
      save();
      refresh(id); // their own state: the card and the label are both drawn from it
    } catch { /* the sweep reports and backs off */ }
  }
}, 5_000).unref();

const connectorAdd = (p, kind, value) => {
  const problem = addConnector(p, kind, value);
  if (!problem) {
    // LeetCode brings its own daily task: the same connector that sees a solve is what ticks it.
    if (kind === 'leetcode') leetcodeTask(p, () => nextId++);
    save();
  }
  return problem;
};
const connectorDrop = (p, kind) => { if (removeConnector(p, kind)) save(); };
const connectorSyncNow = async (p, kind) => {
  const entry = p.conn?.[kind];
  if (entry) entry.nextAt = 0; // a person asked, so the sweep's interval does not apply
  await runConnectorSync(p, { force: true }); // a tap always repaints, even when the answer was unchanged
};

// The room a message is about: m.r picks one of the player's rooms (the first when missing).
const setTz = (p, tz) => { if (Number.isFinite(tz)) p.tz = Math.max(-840, Math.min(840, Math.round(tz))); };
const roomOf = (p, m) => (Number.isInteger(m.r ?? 0) ? p.rooms[m.r ?? 0] ?? null : null);
// Housemates studying now (not paused), or who finished in the last two minutes (so whoever ends first isn't counted out).
const buddiesOf = (p, now) => db.houses[p.house].members.filter((id) => {
  const o = db.players[id];
  return id !== p.id && ((o.focus && !o.focus.pausedAt) || now - (o.lastDoneAt ?? 0) < 120_000);
}).length;
function newRoom() { return { wallpaper: WALLPAPERS[0], floor: FLOORS[0], furniture: [] }; }

// One message budget per connection: a burst of 40, then 8 a second. The per-intent cooldowns (chat,
// pats, cheers) are separate rules; this is the backstop against a script doing something legal at
// full speed. Over budget the message is dropped and the client is told, rather than disconnected.
const RATE_BURST = 40, RATE_PER_MS = 8 / 1000;
function takeTurn(ws) {
  const now = Date.now();
  ws.tokens = Math.min(RATE_BURST, (ws.tokens ?? RATE_BURST) + (now - (ws.lastTurn ?? now)) * RATE_PER_MS);
  ws.lastTurn = now;
  if (ws.tokens < 1) return false;
  ws.tokens -= 1;
  return true;
}

async function handle(p, m) {
  const ws = sockets.get(p.id);
  if (ws && !takeTurn(ws)) {
    if (Date.now() - (ws.rateTold ?? 0) > 1000) { ws.rateTold = Date.now(); send(ws, { t: 'error', text: 'Slow down a little — too many actions at once.' }); }
    return;
  }
  const room = roomOf(p, m);
  if (['place', 'move', 'pickup', 'room', 'flip', 'restyle', 'shape', 'expand', 'curtains', 'turn'].includes(m.t) && !room) return;
  // Furniture is addressed by position. Anything but a real integer fetches a built-in
  // (`furniture['toString']`) or nothing, so those messages only run for real indices.
  if (['move', 'pickup', 'turn', 'flip', 'restyle', 'shape', 'light', 'paint', 'water', 'brew', 'claw', 'craft', 'pet_sofa'].includes(m.t) && !Number.isInteger(m.index)) return;
  if (m.t === 'water' && !Number.isInteger(m.r)) return;
  // Focus and chat live in handlers.js. Each domain is a plain object of methods with the same cases
  // the switch had, called with one context object; the switch keeps its guards, its default and its
  // save()/broadcastHouse() tail, so a domain move is byte-for-byte.
    // Every intent is handled by a domain module: focus and chat in handlers.js, the room and the
  // house in world.js and social.js. Each method returns true where its case had `break` — the
  // dispatcher then saves and rebroadcasts the house — and skips both where it returned early.
  const domain = focusHandlers[m.t] ? focusHandlers : chatHandlers[m.t] ? chatHandlers
    : worldHandlers[m.t] ? worldHandlers : socialHandlers[m.t] ? socialHandlers : null;
  if (!domain) return;
  const ctx = {
    ACCESSORIES, BODIES, CLAW_COOLDOWN_MS, CLAW_COST,
    CRAFT, CRAFT_COOLDOWN_MS, DRINKS, EXPAND_COST,
    FACES, FLOORS, FLOOR_STYLES,
    GIFT_COINS, GUEST_BOND_STEP, HAIRS, ITEMS,
    LIGHTS, MAX_EVENTS, MAX_PETS, MAX_ROOMS,
    NOTIFY, OUTFITS, PETS, PET_ACCS,
    ROOM_COST, SCAR_COLOURS, SCAR_KEYS, SHIRTS,
    SIZES, SKINS, STYLES, USES,
    WALLPAPERS, WALL_PATTERNS, addGuestBond, addTodoRef, dropTodoRef, guestBond, attachLabel,
    boardMinutes, bondLevel, broadcastHouse, buddiesOf,
    caffeineMinutes, caffeineOverlap, canPlace, canRotate,
    canSee, chatImg, cheerCount, clawPrize,
    cleanText, colorsFor, connectorAdd, connectorDrop, connectorSyncNow, craftColour, craftItem, hideEvent,
    craftedPrice, db, discounted, dmThread,
    dmWatches, endDmWatch, ensureHome, findMsg,
    focusEnd, focusReward, focusStart, friendList,
    friends, goHome, groupWatches, handle, wakeNaps,
    has, houseDmWatch, houseGroupWatch, houseTodos, inbox,
    isFocusLength, isFriend, isPlant, lastChat,
    lastCheer, lastDm, lastInvite, leaveHouse,
    m, mySessions, newId: () => nextId++, newRoom,
    nextId, nextOccurrence, nextRot, noteSeen,
    noteThread, okPushSub, p, pairKey,
    parseVideo, petLine, petWord, pick,
    pieceReadyAt, placeSwaps, positions, push,
    pushTail, quitMinutes, quitReward, readyKey,
    recordSession, refresh, remember, room,
    save, sellPrice, send, serverThread,
    setMute, setPieceReady, setTz, settleTodos,
    sockets, store, streakBonus, streakDays,
    threadMuted, todoFor, todoView, usernameProblem, visitAsks,
    wantsNotify, watches,
  };
  if (await domain[m.t](ctx)) { save(); broadcastHouse(p.house); }
  
  
}

function newPlayer(id, name) {
  return {
    id, name: cleanName(name), coins: 30, totalMinutes: 0, focus: null,
    look: { skin: SKINS[0], hair: HAIRS[0], shirt: SHIRTS[0], style: STYLES[0], face: FACES[0], outfit: OUTFITS[0], size: SIZES[1] },
    inventory: {}, pets: [],
    rooms: [{ wallpaper: WALLPAPERS[0], floor: FLOORS[0], furniture: [{ item: 'chair', x: 4, y: 3 }, { item: 'desk', x: 4, y: 4 }] }],
  };
}

// ---------- accounts (HTTP JSON API) ----------
const attempts = new Map(); // ip -> { n, since }: slows down password guessing
// When each address was last mailed a reset link, so a form that can be clicked again and again is not
// a way to send somebody a hundred mails.
const resetSentAt = new Map();
function tooMany(ip, limit) {
  const now = Date.now();
  const a = attempts.get(ip);
  if (!a || now - a.since > 10 * 60_000) { attempts.set(ip, { n: 1, since: now }); return false; }
  return ++a.n > limit;
}

// Always settles, always with an object: a truncated or oversized request, a client that hangs up
// mid-body, or a JSON payload that isn't an object must not leave the caller waiting or crashing.
function readJson(req) {
  return new Promise((resolve) => {
    let body = '', settled = false;
    const done = (v) => { if (!settled) { settled = true; resolve(v); } };
    const fail = () => { done({}); req.destroy(); };
    req.on('data', (chunk) => { body += chunk; if (body.length > 10_000) fail(); });
    req.on('end', () => {
      let v;
      try { v = JSON.parse(body); } catch { return done({}); }
      done(v && typeof v === 'object' && !Array.isArray(v) ? v : {});
    });
    req.on('error', () => done({}));
    req.on('close', () => done({}));
  });
}

function readBytes(req, max) {
  return new Promise((resolve, reject) => {
    const parts = [];
    let size = 0, settled = false;
    const fail = (err) => { if (!settled) { settled = true; reject(err); req.destroy(); } };
    req.on('data', (c) => { size += c.length; if (size > max) fail(new Error('too big')); else parts.push(c); });
    req.on('end', () => { if (!settled) { settled = true; resolve(Buffer.concat(parts)); } });
    req.on('error', fail);
    req.on('close', () => fail(new Error('aborted')));
  });
}

// Room snapshots: a logged-in player uploads a PNG of their room to object storage and gets share links back.
// The object key is stored on the player; links are short-lived presigned URLs made on each request.
async function snapshots(req, res) {
  const reply = (status, data) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data));
  if (!files) return reply(503, { error: 'File storage is not set up on this server.' });
  const id = await store.playerForToken(String(req.headers.authorization ?? '').replace(/^Bearer /, ''));
  const p = id && db.players[id];
  if (!p) return reply(401, { error: 'Please log in again.' });
  const links = async () => Promise.all((p.snapshots ?? []).map(async (key) => ({ key, url: await files.url(key, { expiresIn: 3600 }) })));
  if (req.method === 'GET') return reply(200, { snapshots: await links() });
  if (req.method !== 'POST') return reply(405, { error: 'GET or POST' });
  let body;
  try { body = await readBytes(req, 2_000_000); } catch { return reply(413, { error: 'Image is too big (2 MB max).' }); }
  if (!isPng(body)) return reply(400, { error: 'Expected a PNG image.' });
  const key = `snapshots/${p.id}/${Date.now()}.png`;
  await files.upload(key, body, { contentType: 'image/png' });
  const old = (p.snapshots ?? []).slice(5);
  p.snapshots = [key, ...(p.snapshots ?? [])].slice(0, 6);
  await Promise.all(old.map((k) => files.delete(k).catch(() => {}))); // keep the newest 6
  save();
  return reply(200, { snapshots: await links() });
}

// Pictures in chat. The client shrinks and re-encodes them as JPEG first (which also drops camera metadata such as
// location), uploads here, then sends the returned key with a chat message or DM. A link to a picture is only handed
// to someone who can see a message carrying it, and it expires within the hour.
const chatImg = (p, key) => (typeof key === 'string' && (p.chatImgs ?? []).some((x) => x.key === key) ? key : undefined); // only your own uploads
// The bytes must match the extension: PDF header, zip (docx/pptx/xlsx), old Office (doc/ppt/xls), or plain UTF-8 text.
function looksLike(name, buf) {
  const ext = name.split('.').pop(), head = (sig) => sig.every((b, i) => buf[i] === b);
  if (ext === 'pdf') return head([0x25, 0x50, 0x44, 0x46]);
  if (['docx', 'pptx', 'xlsx'].includes(ext)) return head([0x50, 0x4b, 0x03, 0x04]);
  if (['doc', 'ppt', 'xls'].includes(ext)) return head([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  try { new TextDecoder('utf-8', { fatal: true }).decode(buf); return !buf.includes(0); } catch { return false; }
}
async function chatImage(req, res) {
  const reply = (status, data) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data));
  if (!files) return reply(503, { error: 'Pictures need file storage, which is not set up on this server.' });
  const id = await store.playerForToken(String(req.headers.authorization ?? '').replace(/^Bearer /, ''));
  const p = id && db.players[id];
  if (!p) return reply(401, { error: 'Please log in again.' });
  if (req.method === 'GET') {
    const q = new URL(req.url, 'http://x').searchParams, key = q.get('key') ?? '';
    // Visible if it was sent in any conversation I can read the history of, however long ago.
    const mine = (th) => th === `h:${p.house}` || (th.startsWith('d:') && th.slice(2).split('|').includes(p.id)) || (th.startsWith('g:') && !!p.groups?.[th.slice(2)]);
    if (!CHAT_KEY.test(key) || !(await store.threadsWithImg(key)).some(mine)) return reply(404, { error: 'File not found.' });
    // ?download=1: a link that saves the file under its name instead of opening it.
    const name = docName(key) ?? 'auralis-photo.jpg';
    const disposition = q.has('download') ? { responseContentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(name)}` } : {};
    return reply(200, { url: await files.url(key, { expiresIn: 3600, ...disposition }) });
  }
  if (req.method !== 'POST') return reply(405, { error: 'GET or POST' });
  const now = Date.now();
  p.chatImgs ??= [];
  if (p.chatImgs.filter((x) => now - x.at < 3_600_000).length >= 30) return reply(429, { error: "That's a lot of files. Try again in a little while." });
  // A document comes with its name in x-file-name; without one it's a picture.
  const rawName = req.headers['x-file-name'] ? decodeURIComponent(String(req.headers['x-file-name'])) : null;
  const name = rawName && safeDocName(rawName);
  if (rawName && !name) return reply(400, { error: 'You can send PDFs, Word, PowerPoint, Excel, CSV and text files.' });
  let body;
  try { body = await readBytes(req, name ? 10_000_000 : 1_500_000); } catch { return reply(413, { error: name ? 'That file is too big (10 MB max).' : 'That picture is too big.' }); }
  if (name ? !looksLike(name, body) : !isJpeg(body)) return reply(400, { error: name ? "That file doesn't look like what its name says." : 'Expected a JPEG picture.' });
  const key = `chat/${p.id}/${now}-${crypto.randomBytes(4).toString('hex')}${name ? `/${name}` : '.jpg'}`;
  await files.upload(key, body, { contentType: name ? DOC_TYPES[name.split('.').pop()] : 'image/jpeg' });
  p.chatImgs.push({ key, at: now });
  save();
  return reply(200, { key });
}
// Reminders: when a to-do's time comes, everyone it's for who hasn't ticked it yet and is online gets a nudge.
setInterval(() => {
  const now = Date.now();
  let changed = false;
  const remind = (t, h) => {
    if (!t.at || t.reminded || t.done || t.at > now) return;
    t.reminded = true;
    changed = true;
    for (const id of todoFor(t, h)) {
      if (t.ticks?.includes(id)) continue;
      const q = db.players[id];
      inbox(q, 'remind', null, t.text);
      if (sockets.has(id)) { send(sockets.get(id), { t: 'remind', text: t.text, by: t.by }); continue; }
      // Away: a push notification now, and the reminder waits for them in the app next time they log in.
      q.missed = [...(q.missed ?? []), { text: t.text, by: t.by }].slice(-10);
      push(q, { title: '⏰ Auralis reminder', body: t.text, tag: `todo-${t.id}`, open: 'todos' }, 'todo');
    }
  };
  for (const h of Object.values(db.houses)) for (const t of houseTodos(h, null)) remind(t, h);
  // A task whose maker has moved away still sits on the lists of the people it was given to, so their
  // references find it too (`reminded` keeps it to one nudge).
  for (const owner of Object.values(db.players)) {
    if (owner.__stub) continue;
    for (const r of owner.todoRefs ?? []) {
      if (r.left) continue;
      const maker = db.players[r.byId];
      if (!maker || maker.__stub) continue;
      const t = (maker.todos ?? []).find((x) => x.id === r.id);
      if (t) remind(t, db.houses[maker.house] ?? null);
    }
  }
  if (changed) save();
}, 30_000).unref();

// Uploads are kept as long as a message carries them. An hour after upload (the window for sending it, and for the
// upload rate limit) each one is settled: sent → kept, and dropped from my pending list; never sent → deleted.
setInterval(async () => {
  if (!files) return;
  const now = Date.now();
  let changed = false;
  for (const p of Object.values(db.players)) {
    if (p.__stub) continue;
  if (p.__stub) continue; // not loaded: nothing here to migrate, and a save never writes it back
    for (const x of (p.chatImgs ?? []).filter((x) => now - x.at > 3_600_000)) {
      try {
        if (!(await store.threadsWithImg(x.key)).length) await files.delete(x.key);
        p.chatImgs = p.chatImgs.filter((y) => y !== x);
        changed = true;
      } catch (err) { console.error('upload cleanup failed', x.key, err); } // try again next round
    }
  }
  if (changed) save();
}, 600_000).unref();

async function api(req, res, route) {
  const reply = (status, data) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data));
  if (route === 'snapshots') return snapshots(req, res);
  if (route === 'chatimg') return chatImage(req, res);
  if (req.method !== 'POST') return reply(405, { error: 'POST only' });
  const body = await readJson(req);
  const ip = req.socket.remoteAddress ?? '?';
  if (route === 'logout') { await store.revokeToken(body.token); return reply(200, { ok: true }); }
  if (route === 'delete') {
    // The password is the proof: a stolen token can log out, but only the person can erase the account.
    const acct = await store.findAccount(String(body.username ?? '').trim());
    if (!acct || !checkPassword(String(body.password ?? ''), acct.pass)) return reply(401, { error: 'Wrong username or password.' });
    const id = acct.player_id;
    await store.deleteAccount(id);
    const gone = db.players[id];
    if (gone) {
      for (const h of Object.values(db.houses)) h.members = h.members.filter((x) => x !== id);
      for (const [code, h] of Object.entries(db.houses)) if (h.owner === id) delete db.houses[code];
      sockets.get(id)?.close(1000, 'account deleted');
      sockets.delete(id);
      sessionCache.delete(id);
      lastSnapshot.delete(id);
      delete db.players[id];
      save();
    }
    return reply(200, { ok: true });
  }
  if (tooMany(ip, 20)) return reply(429, { error: 'Too many tries. Wait a few minutes and try again.' });
  // Forgot password: always the same answer, whether or not that address has an account. Anything else
  // ("no such email", a timing difference, a second message) is a way to find out who is here.
  if (route === 'forgot') {
    const email = String(body.email ?? '').trim().toLowerCase();
    const now = Date.now();
    if (!emailProblem(email) && now - (resetSentAt.get(email) ?? 0) > 5 * 60_000) {
      resetSentAt.set(email, now);
      if (resetSentAt.size > 5000) for (const [key, at] of resetSentAt) if (now - at > 3_600_000) resetSentAt.delete(key);
      let playerId = null;
      try { playerId = await store.playerByEmail(email); } catch (err) { console.error('reset lookup failed', err); }
      if (playerId) {
        const token = await store.createResetToken(playerId);
        await sendMail({ to: email, ...resetMail(`${siteFor(req)}/#reset?token=${token}`, RESET_MINUTES) });
      }
    }
    return reply(200, { ok: true });
  }
  // The other half of it: a live token, a new password, and a session to show for it.
  if (route === 'reset') {
    const password = String(body.password ?? '');
    const problem = passwordProblem(password);
    if (problem) return reply(400, { error: problem });
    let playerId = null;
    try { playerId = await store.resetPassword(String(body.token ?? ''), password); } catch (err) { console.error('reset failed', err); }
    if (!playerId) return reply(400, { error: 'That link has expired. Ask for a new one.' });
    // The reset itself replaced the password and ended every session; this one is the fresh start.
    return reply(200, { token: await store.issueToken(playerId) });
  }
  const username = String(body.username ?? '').trim();
  const email = String(body.email ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');
  if (route === 'signup') {
    const problem = usernameProblem(username) ?? emailProblem(email) ?? passwordProblem(password);
    if (problem) return reply(400, { error: problem });
    if (await store.findAccount(username)) return reply(409, { error: 'That username is taken.' });
    if (await store.emailTaken(email)) return reply(409, { error: 'That email already has an account. Try logging in.' });
    // A guest from before accounts existed can claim their old progress once.
    const claim = typeof body.legacyId === 'string' && db.players[body.legacyId] && !(await store.hasAccount(body.legacyId)) ? body.legacyId : null;
    const id = claim ?? crypto.randomBytes(12).toString('hex');
    try {
      await store.createAccount(id, username, password, email);
    } catch {
      return reply(409, { error: 'That username or email is taken.' }); // lost a race with another sign-up
    }
    if (!claim) db.players[id] = newPlayer(id, username);
    else if (db.players[id].name === 'Studier') db.players[id].name = cleanName(username);
    await store.saveAll();
    return reply(200, { token: await store.issueToken(id), username });
  }
  if (route === 'login') {
    if (!username) return reply(400, { error: 'Enter your username or email.' });
    if (!password) return reply(400, { error: 'Enter your password.' });
    // Which of the two was wrong stays unsaid, so nobody can use this to find out who has an account.
    const acct = await store.findAccount(username);
    if (!acct || !checkPassword(password, acct.pass)) return reply(401, { error: 'Wrong username, email or password.' });
    return reply(200, { token: await store.issueToken(acct.player_id), username: acct.username });
  }
  return reply(404, { error: 'Not found' });
}

function serveStatic(req, res) {
  let url;
  // A bad escape ("%") or an address that isn't a URL ("//") throws; answer 400 rather than take the server down.
  try { url = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return res.writeHead(400, { 'content-type': 'text/plain' }).end('Bad request'); }
  let file = path.join(DIST, url);
  let status = 200;
  // The game lives at '/'; any other address that isn't a real file gets the 404 page.
  if (!file.startsWith(DIST + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    const home = url === '/' || url === '/index.html';
    file = path.join(DIST, home ? 'index.html' : '404.html');
    if (!home) status = 404;
    if (!fs.existsSync(file)) file = path.join(DIST, 'index.html');
  }
  if (!fs.existsSync(file)) return res.writeHead(200, { 'content-type': 'text/plain' }).end('Auralis game server is running. Open the game from its website.');
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.ico': 'image/x-icon' };
  res.writeHead(status, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}

// When the frontend lives on another domain (e.g. Vercel), list it in ALLOWED_ORIGINS (comma-separated).
// Unset means same-origin only for browsers, which is how local dev and a single-host deploy work.
const ALLOWED = (process.env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);
// Where a reset link points: the website, which can be a different host from this server. Spelled out by
// SITE_URL; otherwise the first allowed origin; otherwise this machine, which is right in development.
const SITE_URL = (process.env.SITE_URL ?? '').trim().replace(/\/+$/, '');
const siteUrl = () => SITE_URL || ALLOWED[0] || `http://localhost:${process.env.PORT ?? 8787}`;
// A reset link opens the site the person is actually using. Several domains can serve the same game
// (say Vercel and Netlify), and a link that jumps from one to the other is a link they may not trust.
// Only an origin we already allow is trusted as a base; a missing or foreign one (and includes() is
// false for undefined) falls back to SITE_URL, so a link can never be aimed somewhere we do not serve.
const siteFor = (req) => (ALLOWED.includes(req.headers.origin) ? req.headers.origin : siteUrl());
const originOk = (origin) => !origin || !ALLOWED.length || ALLOWED.includes(origin);

// Render's free plan sleeps after 15 minutes without a visitor, and waking takes about a minute. A request to our
// own public address every 10 minutes counts as a visitor. Uses ~744 of the 750 free hours a month: one service only.
if (process.env.RENDER_EXTERNAL_URL) setInterval(() => fetch(`${process.env.RENDER_EXTERNAL_URL}/api/health`).catch(() => {}), 10 * 60_000).unref();

// Readiness, not liveness: a process whose database is unreachable is not ready to take traffic, and
// answering `ok` from a constant is how a host keeps sending requests to a server that cannot serve them.
//
// But every ping wakes Neon, and Render asks for this page every few seconds while our own keep-awake call asks
// every 10 minutes: asked of the database each time, those kept Neon's compute running around the clock and used up
// the free month's hours. So while nobody is online the answer is reused for an hour; with players on, the game is
// using the database anyway and each check asks it again.
const HEALTH_TIMEOUT_MS = 2000;
const QUIET_HEALTH_MS = 60 * 60_000;
let lastHealth = { at: 0, ok: false };
async function health(res) {
  let timer;
  const reuse = !sockets.size && lastHealth.ok && Date.now() - lastHealth.at < QUIET_HEALTH_MS;
  const ok = reuse ? true : await Promise.race([
    Promise.resolve().then(() => store.ping?.()).catch(() => false),
    new Promise((resolve) => { timer = setTimeout(() => resolve(false), HEALTH_TIMEOUT_MS); }),
  ]).finally(() => clearTimeout(timer));
  if (!reuse) lastHealth = { at: Date.now(), ok: !!ok };
  // The provider state is operational, not secret; it says which database is answering.
  const db = dbRuntime.enabled
    ? { state: dbRuntime.manager.state, provider: dbRuntime.manager.activeProvider, blocked: dbRuntime.manager.blocked }
    : undefined;
  res.writeHead(ok ? 200 : 503, { 'content-type': 'application/json', 'cache-control': 'no-store' })
    .end(JSON.stringify(ok ? { ok: true, storage: 'ok', db } : { ok: false, storage: 'down', db }));
}

// Spotify's sign-in happens in the browser, which cannot carry an Authorization header across a redirect,
// so the start call hands back a URL and the one-time state it was made with. The state is the only thing
// that says who is coming back. Tokens stay on the player's row and never reach a browser.
const oauthStates = new Map(); // state -> { playerId, at, back }
const OAUTH_STATE_MS = 10 * 60_000;
// The redirect must be byte-identical on the start and the callback, so it is never taken from a request:
// SPOTIFY_REDIRECT_URI when the website and the server are on different hosts, otherwise this server.
// 127.0.0.1, not localhost: Spotify refuses a `localhost` redirect URI outright and allows HTTP only for a
// loopback IP literal. Anything else it redirects to must be https.
const connectorOrigin = () => String(process.env.SERVER_URL ?? '').trim().replace(/\/+$/, '')
  || String(process.env.RENDER_EXTERNAL_URL ?? '').trim().replace(/\/+$/, '') || `http://127.0.0.1:${PORT}`;
const spotifyRedirect = () => String(process.env.SPOTIFY_REDIRECT_URI ?? '').trim() || `${connectorOrigin()}/api/connectors/spotify/callback`;

async function spotifyStart(req, res) {
  const reply = (status, data) => res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(data));
  if (!spotifyConfigured()) return reply(503, { error: 'Spotify is not set up on this server yet.' });
  const id = await store.playerForToken(String(req.headers.authorization ?? '').replace(/^Bearer /, ''));
  const p = id && db.players[id];
  if (!p) return reply(401, { error: 'Please log in again.' });
  if (!spotifyAllowed(p)) return reply(403, { error: 'Spotify is limited to a few accounts right now.' });
  const state = crypto.randomBytes(16).toString('base64url');
  for (const [k, v] of oauthStates) if (Date.now() - v.at > OAUTH_STATE_MS) oauthStates.delete(k);
  // The site the sign-in started from, so the callback returns there (like a reset link) and not to the
  // configured SITE_URL, which may be a second, stale front end. Spotify's own callback carries no Origin.
  oauthStates.set(state, { playerId: p.id, at: Date.now(), back: siteFor(req) });
  return reply(200, { url: spotifyAuthUrl(state, spotifyRedirect()) });
}

// Playback control from the record player's card. The same bearer as the game; the tokens never leave the row.
async function spotifyControlRoute(req, res) {
  const reply = (status, data) => res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(data));
  if (!spotifyConfigured()) return reply(503, { error: 'Spotify is not set up on this server yet.' });
  const id = await store.playerForToken(String(req.headers.authorization ?? '').replace(/^Bearer /, ''));
  const p = id && db.players[id];
  if (!p) return reply(401, { error: 'Please log in again.' });
  if (!spotifyAllowed(p)) return reply(403, { error: 'Spotify is limited to a few accounts right now.' });
  const entry = p.conn?.spotify;
  if (!entry?.tokens) return reply(409, { error: 'Connect Spotify in Settings first.' });
  const { action } = await readJson(req);
  try {
    await spotifyControl(entry, action);
    save(); // an expired access token may have been refreshed on the way
    await runConnectorSync(p, { force: 'spotify' }); // the press is drawn at once, not at the next sweep
    return reply(200, { ok: true });
  } catch (err) {
    return reply(409, { error: err?.message ?? 'Spotify refused that.' });
  }
}

async function spotifyCallback(req, res) {
  const q = new URL(req.url, 'http://x').searchParams;
  const state = q.get('state') ?? '';
  const seen = oauthStates.get(state);
  oauthStates.delete(state); // one use, whatever happens next
  const back = `${seen?.back ?? siteUrl()}/#`; // the site it started from, or the configured one for an expired state
  if (!seen || Date.now() - seen.at > OAUTH_STATE_MS) return res.writeHead(302, { location: `${back}spotify-expired` }).end();
  const p = db.players[seen.playerId];
  if (!p) return res.writeHead(302, { location: `${back}spotify-expired` }).end();
  if (q.get('error')) return res.writeHead(302, { location: `${back}spotify-denied` }).end();
  try {
    const tokens = await spotifyExchange(q.get('code') ?? '', spotifyRedirect());
    p.conn ??= {};
    p.conn.spotify = { value: 'Spotify', tokens, lastSync: 0, error: null, nextAt: 0, data: null, paid: null };
    save();
    await runConnectorSync(p);
    return res.writeHead(302, { location: `${back}spotify-connected` }).end();
  } catch (err) {
    console.error('spotify sign-in failed', err?.message ?? err);
    // Keep a row so the panel can say what went wrong instead of looking untouched.
    p.conn ??= {};
    p.conn.spotify = { value: 'Spotify', lastSync: 0, error: 'Spotify sign-in failed; try again.', nextAt: 0, data: null, paid: null };
    save();
    return res.writeHead(302, { location: `${back}spotify-failed` }).end();
  }
}

const server = http.createServer((req, res) => {
  // "//" is not a URL against a base, and a bad escape is not decodable: answer 400 instead of throwing
  // out of the request listener, which would end the process for everyone.
  let path;
  try { path = new URL(req.url, 'http://x').pathname; } catch { return res.writeHead(400, { 'content-type': 'text/plain' }).end('Bad request'); }
  const origin = req.headers.origin;
  if (origin && ALLOWED.includes(origin)) {
    res.setHeader('access-control-allow-origin', origin);
    res.setHeader('vary', 'origin');
    res.setHeader('access-control-allow-headers', 'content-type, authorization, x-file-name'); // x-file-name: document uploads
    res.setHeader('access-control-allow-methods', 'GET, POST, OPTIONS');
  }
  if (req.method === 'OPTIONS') return res.writeHead(originOk(origin) ? 204 : 403).end();
  if (path === '/api/health') return health(res);
  // Operator-only database administration (backup, restore, failover). Absent without ADMIN_TOKEN.
  if (dbRuntime.admin && path.startsWith('/api/db/')) {
    void dbRuntime.admin.handle(req, res);
    return;
  }
  if (path === '/api/connectors/spotify/start' && req.method === 'POST') return spotifyStart(req, res);
  if (path === '/api/connectors/spotify/callback' && req.method === 'GET') return spotifyCallback(req, res);
  if (path === '/api/connectors/spotify/control' && req.method === 'POST') return spotifyControlRoute(req, res);
  const route = path.match(/^\/api\/(signup|login|logout|delete|forgot|reset|snapshots|chatimg)$/)?.[1];
  if (route) api(req, res, route).catch((err) => { console.error(err); if (!res.headersSent) res.writeHead(500).end(); });
  else serveStatic(req, res);
});
// Refuse game connections from pages on domains we don't serve.
// Game messages are a few hundred bytes (pictures and files go over HTTP); anything over 64 KB closes the socket.
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024, perMessageDeflate: { threshold: 256 }, verifyClient: ({ origin }) => originOk(origin) });

wss.on('connection', (ws) => {
  let p = null;
  let checking = false;
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  // A socket error (a broken frame, a client that vanished) is that connection's problem alone.
  ws.on('error', () => ws.close());
  // Nothing a client sends may take the process down: every message is parsed and handled inside
  // a guard, because a throw here would be an unhandled rejection and end the server for everyone.
  ws.on('message', async (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object' || Array.isArray(m)) return;
    try {
      await onMessage(ws, m);
    } catch (err) {
      console.error('message failed', err);
    }
  });
  const onMessage = async (ws, m) => {
    if (!p) {
      if (m.t !== 'hello' || checking) return;
      // The secret login token, not the public player id, says who you are.
      // A known database outage is answered at once, so a reconnect loop does not hold the pool waiting.
      if (store.unavailable?.()) { ws.close(1011, 'storage unavailable'); return; }
      checking = true;
      let id = null;
      try {
        id = await store.playerForToken(m.token);
      } catch (err) {
        // The token was never checked: storage is unreachable, not the login wrong. Closing with 1011
        // (instead of `auth ok:false`) makes the client keep its token and retry, rather than sign out.
        console.error('sign-in lookup failed', err);
        ws.close(1011, 'storage unavailable');
        return;
      } finally {
        checking = false;
      }
      if (!id || !db.players[id]) { send(ws, { t: 'auth', ok: false }); ws.close(); return; }
      // The full row, their house's and their friends': a lazy boot kept only a stub for each. If the
      // read fails, storage is unreachable — same answer as a failed token lookup, so they retry.
      p = await hydrateFor(id);
      if (!p || p.__stub) { ws.close(1011, 'storage unavailable'); return; }
      // Old saves: drop furniture types that no longer exist; the old cat decoration becomes a real pet.
      const hadCat = p.rooms.some((r) => r.furniture.some((f) => f.item === 'cat')) || p.inventory.cat > 0;
      for (const [ri, r] of p.rooms.entries()) {
        r.furniture = r.furniture.filter((f) => has(ITEMS, f.item));
        for (const f of r.furniture) if (!canRotate(f.item) && f.rot !== undefined) delete f.rot;
      }
      // A nap names its piece by owner and slot, so a save from before those slots were remapped can point at the
      // wrong piece: drop a nap that no longer lands on sleep furniture in its owner's room rather than nap on
      // whatever took the index. A nap without an owner is from an older save and was always on its own furniture.
      for (const pet of p.pets ?? []) {
        const s = pet.sofa;
        if (!s) continue;
        s.owner ??= p.id;
        if (s.owner !== p.id) continue; // a housemate's furniture: their own row carries that nap
        if (ITEMS[p.rooms[s.r]?.furniture[s.index]?.item]?.pet !== 'sleep') pet.sofa = undefined;
      }
      for (const k of Object.keys(p.inventory)) if (!has(ITEMS, k)) delete p.inventory[k];
      // Handmade pieces: drop anything that is not a real catalog item in a real colour, rather than trust the save.
      if (!Array.isArray(p.crafted)) delete p.crafted;
      else {
        const kept = p.crafted.filter((e) => !craftedProblem(e));
        if (kept.length) p.crafted = kept; else delete p.crafted;
      }
      if (!STYLES.includes(p.look.style)) p.look.style = STYLES[0]; // retired hairstyles fall back to the default
      p.pets ??= hadCat ? [{ kind: 'cat' }] : [];
      p.pets = p.pets.filter((pet) => has(PETS, pet.kind)); // pet kinds that were retired
      ensureHome(p);
      if (!db.houses[p.house]?.members.includes(p.id)) goHome(p); // new player, or their house is gone
      // Their conversations come from the archive, not from the row: two queries for the whole list.
      try { await loadPlayerThreadsIn(p); } catch (err) { console.error('chat load failed', err); }
      // Their study history too: the detail window and the days already rolled up.
      try { await loadSessions(p); } catch (err) { console.error('sessions load failed', err); }
      // One socket per player: a second tab takes the account over, and the socket it replaces is told why
      // (4001) instead of quietly dropping — otherwise the retired tab reconnects, takes the account back, and
      // the two keep kicking each other. The client stops on 4001 and asks for a reload.
      sockets.get(p.id)?.close(4001, 'another tab');
      sockets.set(p.id, ws);
      ws.patches = m.patches === 1; // this client can rebuild snapshots from patches
      lastSnapshot.delete(p.id);
      sentSessions.delete(p.id); // a new connection gets the full history once
      save();
      // A new socket holds nothing yet: send every room, not the revisions the last socket was told. Doing this
      // here rather than on the old socket's close matters when a reload reconnects before that close lands.
      forgetRooms(p.id);
      sendState(p.id, true); // this player needs the chat tails and their whole conversation list
      broadcastHouse(p.house);
      for (const r of p.missed ?? []) send(ws, { t: 'remind', ...r, missed: true }); // reminders that came due while away
      delete p.missed;
      return;
    }
    if (m.t === 'resync') { lastSnapshot.delete(p.id); sendState(p.id, true); return; } // the client lost track of its snapshot
    void handle(p, m).catch((err) => console.error('message handler failed', err));
  };
  ws.on('close', () => {
    try {
      if (p && sockets.get(p.id) === ws) {
        sockets.delete(p.id);
        sessionCache.delete(p.id);
        lastSnapshot.delete(p.id);
        lastHouseState.delete(p.id); // a reconnect starts with a full state again
        forgetRooms(p.id); // ...including every room, not the revisions this socket was told
        broadcastHouse(p.house);
      }
    } catch (err) {
      console.error('disconnect failed', err);
    }
  });
});

// A half-open connection (a phone that changed network) looks open to us forever, so its send buffer
// and its place in the house would pile up. A ping every 30 s finds those sockets and ends them.
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 30_000);
heartbeat.unref();
wss.on('close', () => clearInterval(heartbeat));

// Malformed HTTP (bad headers, a half-sent request line) ends that one connection, never the process.
server.on('clientError', (err, socket) => {
  if (socket.writable && !socket.destroyed) socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
  else socket.destroy();
});

server.listen(PORT, () => console.log(`Auralis server on http://localhost:${PORT}`));
// Health checks and scheduled backups start once a store exists. Resuming writes flushes the world
// that was held in memory during a switch into the newly authoritative database.
if (dbRuntime.enabled) dbRuntime.start({ onWritesResumed: () => store.saveAll() });

// A restart (a deploy, a Render cycle) stops taking connections, closes the sockets, writes the save
// that is still on its timer and closes the pool, then exits. Ten seconds is the cap: a host that
// waits longer than that kills the process anyway, and a hung close should not hold the deploy.
let stopping = false;
async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  console.log(`${signal}: shutting down`);
  const done = (async () => {
    dbRuntime.stop();
    server.close();
    for (const ws of wss.clients) ws.close(1001, 'restarting');
    wss.close();
    await flushSeen(store).catch(() => {});
    await Promise.resolve(store.saveAll?.()).catch(() => {});
    await Promise.resolve(store.idle?.()).catch(() => {});
    await Promise.resolve(store.close?.()).catch(() => {});
  })();
  await Promise.race([done, new Promise((resolve) => setTimeout(resolve, 10_000))]);
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
