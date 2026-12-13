// Durable store for BOUNDLESS.
//
// The server can run several independent ROOMS at once (for example two workshop rooms on one server).
// Each room is a complete game: its own teams, passkeys, rounds, event schedule, results, reports,
// leaderboard, settings and audit trail. Nothing is shared between rooms except the admin password
// and the login sessions table.
//
// State lives in memory and is written after each change. Two back ends:
//   - File (default): DATA_DIR/rooms/<ROOMID>.json plus DATA_DIR/sessions.json. Good for a laptop or
//     a host with a persistent disk.
//   - Postgres: used when DATABASE_URL is set. Every room is one row in the table boundless_state.
//     This keeps all records on hosts whose own disk is wiped on restart (for example Render's free
//     tier) when paired with a free Postgres such as Neon.
//
// Which room a request belongs to is held in an AsyncLocalStorage context (see server.js), so the
// existing route code can keep calling store.get() and store.save().
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { AsyncLocalStorage } = require('async_hooks');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const ROOMS_DIR = path.join(DATA_DIR, 'rooms');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');
const LEGACY_FILE = path.join(DATA_DIR, 'game.json');
const DATABASE_URL = process.env.DATABASE_URL || '';

const ctx = new AsyncLocalStorage();
const rooms = new Map();          // roomId -> game object
let sessions = {};                // token -> { kind, teamId?, roomId?, member?, createdAt }
const dirty = new Set();          // keys waiting to be written: 'room:<id>' or 'sessions'
let writeTimer = null;
let pool = null;                  // pg Pool when DATABASE_URL is set
let writing = Promise.resolve();

function freshGame(roomId, name) {
  return {
    room: { id: roomId, name: name || `Room ${roomId}`, createdAt: new Date().toISOString() },
    createdAt: new Date().toISOString(),
    settings: {
      gameName: 'BOUNDLESS – The Chocolate Brand Challenge',
      aiProvider: 'claude', claudeModel: 'claude-opus-5-5', geminiModel: 'gemini-2.5-flash',
      claudeKey: '', geminiKey: '', showLeaderboard: false, autoDraftOnResolve: true,
    },
    status: 'setup', currentRound: 0, deadline: null,
    eventSchedule: { ...require('./config').DEFAULT_EVENT_SCHEDULE },
    teams: [], audit: [],
  };
}

function normalise(game, roomId) {
  const fresh = freshGame(roomId);
  game.room = { ...fresh.room, ...(game.room || {}), id: roomId };
  game.settings = { ...fresh.settings, ...game.settings };
  delete game.sessions; // sessions are global now
  return game;
}

const ALPH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function newRoomId() {
  let id;
  do { const b = crypto.randomBytes(4); id = ''; for (let i = 0; i < 4; i++) id += ALPH[b[i] % ALPH.length]; } while (rooms.has(id));
  return id;
}

// ---------------------------------------------------------------- persistence back ends
const fileBackend = {
  async init() {
    fs.mkdirSync(ROOMS_DIR, { recursive: true });
    for (const f of fs.readdirSync(ROOMS_DIR)) {
      if (!f.endsWith('.json')) continue;
      const id = f.slice(0, -5);
      rooms.set(id, normalise(JSON.parse(fs.readFileSync(path.join(ROOMS_DIR, f), 'utf8')), id));
    }
    if (fs.existsSync(SESSIONS_FILE)) sessions = JSON.parse(fs.readFileSync(SESSIONS_FILE, 'utf8'));
    // Data from the single-game version: bring it in as room MAIN. The old file is left untouched.
    if (!rooms.size && fs.existsSync(LEGACY_FILE)) {
      const legacy = JSON.parse(fs.readFileSync(LEGACY_FILE, 'utf8'));
      for (const [t, s] of Object.entries(legacy.sessions || {})) sessions[t] = { ...s, roomId: 'MAIN' };
      rooms.set('MAIN', normalise(legacy, 'MAIN'));
      rooms.get('MAIN').room.name = 'Main room';
      dirty.add('room:MAIN'); dirty.add('sessions');
      console.log('  Imported the existing game.json as room MAIN (the old file is kept as a backup).');
    }
  },
  async write(key, data) {
    const file = key === 'sessions' ? SESSIONS_FILE : path.join(ROOMS_DIR, `${key.slice(5)}.json`);
    if (data === null) { if (fs.existsSync(file)) fs.unlinkSync(file); return; }
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, data);
    fs.renameSync(tmp, file);
  },
};

const pgBackend = {
  async init() {
    const { Pool } = require('pg');
    pool = new Pool({ connectionString: DATABASE_URL, max: 3 });
    await pool.query(`CREATE TABLE IF NOT EXISTS boundless_state (
      key text PRIMARY KEY, data jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())`);
    const { rows } = await pool.query('SELECT key, data FROM boundless_state');
    for (const r of rows) {
      if (r.key === 'sessions') sessions = r.data;
      else if (r.key.startsWith('room:')) rooms.set(r.key.slice(5), normalise(r.data, r.key.slice(5)));
    }
    // First start against an empty database on a machine that already has file data: carry it over.
    if (!rows.length) {
      await fileBackend.init().catch(() => {});
      for (const id of rooms.keys()) dirty.add(`room:${id}`);
      if (Object.keys(sessions).length) dirty.add('sessions');
      if (rooms.size) console.log(`  Copied ${rooms.size} room(s) from ${DATA_DIR} into the database.`);
    }
  },
  async write(key, data) {
    if (data === null) { await pool.query('DELETE FROM boundless_state WHERE key = $1', [key]); return; }
    await pool.query(`INSERT INTO boundless_state (key, data, updated_at) VALUES ($1, $2::jsonb, now())
      ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`, [key, data]);
  },
};
const backend = DATABASE_URL ? pgBackend : fileBackend;

function serialise(key) {
  if (key === 'sessions') return JSON.stringify(sessions);
  const g = rooms.get(key.slice(5));
  return g ? JSON.stringify(g) : null;
}

// Write every dirty key. Writes are chained so two flushes never overlap.
function flush() {
  if (writeTimer) { clearTimeout(writeTimer); writeTimer = null; }
  const keys = [...dirty]; dirty.clear();
  if (!keys.length) return writing;
  const snapshot = keys.map(k => [k, serialise(k)]);
  writing = writing.then(async () => {
    for (const [k, data] of snapshot) {
      try { await backend.write(k, data); }
      catch (e) { console.error(`Save failed for ${k}:`, e.message); dirty.add(k); scheduleWrite(2000); }
    }
  });
  return writing;
}
function scheduleWrite(ms = 150) { if (!writeTimer) writeTimer = setTimeout(() => { writeTimer = null; flush(); }, ms); }

// ---------------------------------------------------------------- public API
async function load() {
  await backend.init();
  if (!rooms.size) createRoom('Room 1');
  await flush();
  console.log(`  Storage: ${DATABASE_URL ? 'Postgres (DATABASE_URL)' : `files in ${DATA_DIR}`} · ${rooms.size} room(s)`);
}

function currentRoomId() { const s = ctx.getStore(); return s && s.roomId; }
function get(roomId) {
  const id = roomId || currentRoomId();
  return (id && rooms.get(id)) || listRooms()[0];
}
function save(roomId) {
  const g = get(roomId);
  if (g) dirty.add(`room:${g.room.id}`);
  scheduleWrite();
}
function saveSessions() { dirty.add('sessions'); scheduleWrite(); }
function getSessions() { return sessions; }

// Oldest room first, so the default room is the same after every restart.
function listRooms() { return [...rooms.values()].sort((a, b) => String(a.room.createdAt).localeCompare(String(b.room.createdAt)) || a.room.id.localeCompare(b.room.id)); }
function hasRoom(id) { return rooms.has(id); }
function createRoom(name, copySettingsFrom) {
  const id = newRoomId();
  const g = freshGame(id, (name || '').trim().slice(0, 60) || `Room ${rooms.size + 1}`);
  if (copySettingsFrom) g.settings = { ...g.settings, ...copySettingsFrom.settings };
  rooms.set(id, g);
  dirty.add(`room:${id}`); scheduleWrite();
  return g;
}
function deleteRoom(id) {
  rooms.delete(id);
  for (const [t, s] of Object.entries(sessions)) if (s.roomId === id) delete sessions[t];
  dirty.add(`room:${id}`); dirty.add('sessions'); scheduleWrite();
}
// Replace a room's content (used by restore). The room keeps the id given.
function putRoom(id, game) {
  rooms.set(id, normalise(game, id));
  dirty.add(`room:${id}`); scheduleWrite();
  return rooms.get(id);
}
function runInRoom(roomId, fn) { return ctx.run({ roomId }, fn); }

function reset(keepSettings = true) {
  const old = get();
  const g = freshGame(old.room.id, old.room.name);
  if (keepSettings) g.settings = old.settings;
  rooms.set(old.room.id, g);
  save(old.room.id);
  return g;
}

function audit(actor, action, detail) {
  const g = get();
  g.audit.push({ ts: new Date().toISOString(), actor, action, detail });
  if (g.audit.length > 5000) g.audit.splice(0, g.audit.length - 5000);
  save();
}

// Write everything still pending, then close the database. Called on shutdown (Render sends SIGTERM
// before it stops or spins down a service).
async function close() {
  await flush();
  await writing;
  if (pool) await pool.end();
}

module.exports = {
  load, get, save, saveSessions, getSessions, listRooms, hasRoom, createRoom, deleteRoom, putRoom,
  runInRoom, currentRoomId, reset, audit, flush, close, DATA_DIR, usingDatabase: !!DATABASE_URL,
};
