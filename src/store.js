// Durable store for BOUNDLESS v2.
//
// The server can run several independent ROOMS at once (for example two workshop rooms on one server).
// Each room is a complete game: its own players, passkeys, quarters, reports, films, leaderboard,
// settings and activity log. Nothing is shared between rooms except the admin password, the login
// sessions table and the cached voice clips (clips are named by a hash of their text, so sharing is safe).
//
// State lives in memory and is written after each change. Two back ends:
//   - Files (default): DATA_DIR/rooms/<ROOMID>.json plus DATA_DIR/sessions.json. Good for a laptop or
//     a host with a persistent disk.
//   - Postgres: used when DATABASE_URL is set. Every room is one row in the table boundless_state and
//     every voice clip one row in boundless_audio. This keeps all records on hosts whose own disk is
//     wiped on restart (for example Render's free tier) when paired with a free Postgres such as Neon.
//
// Which room a request belongs to is held in an AsyncLocalStorage context (see server.js), so the
// route code keeps calling store.get() and store.save(). Outside any request (tests, scripts/demo.js)
// get() returns the first room.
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
let loaded = null;

function freshGame(roomId, name) {
  return {
    roomInfo: { id: roomId, name: name || `Room ${roomId}`, createdAt: new Date().toISOString() },
    createdAt: new Date().toISOString(), version: 2,
    settings: {
      gameName: 'BOUNDLESS – Grow Your Town', claudeModel: 'claude-opus-5-5', ideaModel: 'claude-haiku-5-5',
      sarvamModel: 'bulbul:v3', sarvamSpeaker: 'priya', sarvamPace: 1.0, narrationLanguage: 'english',
      showLeaderboard: false,
    },
    quarter: 0, phase: 'setup', deadline: null,
    teams: [], room: {}, roomFilm: null, audit: [],
  };
}

function normalise(game, roomId) {
  const fresh = freshGame(roomId);
  game.roomInfo = { ...fresh.roomInfo, ...(game.roomInfo || {}), id: roomId };
  game.settings = { ...fresh.settings, ...game.settings };
  // API keys now live only in the server's environment: drop any copy saved in the game data by an older version
  if ('claudeKey' in game.settings || 'sarvamKey' in game.settings) { delete game.settings.claudeKey; delete game.settings.sarvamKey; dirty.add(`room:${roomId}`); }
  game.room = game.room || {};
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
  init() {
    fs.mkdirSync(ROOMS_DIR, { recursive: true });
    for (const f of fs.readdirSync(ROOMS_DIR)) {
      if (!f.endsWith('.json')) continue;
      const id = f.slice(0, -5);
      rooms.set(id, normalise(JSON.parse(fs.readFileSync(path.join(ROOMS_DIR, f), 'utf8')), id));
    }
    if (fs.existsSync(SESSIONS_FILE)) sessions = JSON.parse(fs.readFileSync(SESSIONS_FILE, 'utf8'));
    // Data from the single-game version (DATA_DIR/game.json): bring it in as room MAIN. The old file is kept.
    if (!rooms.size && fs.existsSync(LEGACY_FILE)) {
      const legacy = JSON.parse(fs.readFileSync(LEGACY_FILE, 'utf8'));
      if (legacy.version !== 2) {
        console.log('Old v1 game file found; starting a fresh v2 game.');
        fs.renameSync(LEGACY_FILE, LEGACY_FILE + '.v1-backup');
      } else {
        for (const [t, s] of Object.entries(legacy.sessions || {})) sessions[t] = { ...s, roomId: 'MAIN' };
        rooms.set('MAIN', normalise(legacy, 'MAIN'));
        rooms.get('MAIN').roomInfo.name = 'Main room';
        dirty.add('room:MAIN'); dirty.add('sessions');
        console.log('  Imported the existing game.json as room MAIN (the old file is kept as a backup).');
      }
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
    await pool.query(`CREATE TABLE IF NOT EXISTS boundless_audio (
      name text PRIMARY KEY, data bytea NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`);
    const { rows } = await pool.query('SELECT key, data FROM boundless_state');
    for (const r of rows) {
      if (r.key === 'sessions') sessions = r.data;
      else if (r.key.startsWith('room:')) rooms.set(r.key.slice(5), normalise(r.data, r.key.slice(5)));
    }
    // First start against an empty database on a machine that already has file data: carry it over.
    if (!rows.length) {
      try { fileBackend.init(); } catch (e) { /* no file data */ }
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
// With files the load is synchronous, so require('./server') is ready at once (tests, demo script).
// With Postgres, wait for store.ready before serving.
function load() {
  if (loaded) return loaded;
  const finish = () => {
    if (!rooms.size) createRoom('Room 1');
    console.log(`  Storage: ${DATABASE_URL ? 'Postgres (DATABASE_URL)' : `files in ${DATA_DIR}`} · ${rooms.size} room(s)`);
    return flush();
  };
  if (DATABASE_URL) loaded = pgBackend.init().then(finish);
  else { fileBackend.init(); loaded = finish(); }
  return loaded;
}

function currentRoomId() { const s = ctx.getStore(); return s && s.roomId; }
function get(roomId) {
  const id = roomId || currentRoomId();
  return (id && rooms.get(id)) || listRooms()[0] || null;
}
function save(roomId) {
  const g = get(roomId);
  if (g) dirty.add(`room:${g.roomInfo.id}`);
  scheduleWrite();
}
function saveNow() { save(); return flush(); }
function saveSessions() { dirty.add('sessions'); scheduleWrite(); }
function getSessions() { return sessions; }

// Oldest room first, so the default room is the same after every restart.
function listRooms() { return [...rooms.values()].sort((a, b) => String(a.roomInfo.createdAt).localeCompare(String(b.roomInfo.createdAt)) || a.roomInfo.id.localeCompare(b.roomInfo.id)); }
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
  const g = freshGame(old.roomInfo.id, old.roomInfo.name);
  g.roomInfo.createdAt = old.roomInfo.createdAt; // the room keeps its place in the list
  if (keepSettings) g.settings = old.settings;
  rooms.set(old.roomInfo.id, g);
  save(old.roomInfo.id);
  return g;
}

function audit(actor, action, detail) {
  const g = get();
  g.audit.push({ ts: new Date().toISOString(), actor, action, detail });
  if (g.audit.length > 5000) g.audit.splice(0, g.audit.length - 5000);
  save();
}

// ---------------------------------------------------------------- voice clips
// Clips are always cached on disk. With a database they are also kept there, so they survive a host
// that wipes its disk; a clip missing on disk is fetched back from the database when it is played.
async function saveAudio(name, buffer) {
  if (!pool) return;
  await pool.query('INSERT INTO boundless_audio (name, data) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING', [name, buffer]);
}
async function loadAudio(name) {
  if (!pool) return null;
  const { rows } = await pool.query('SELECT data FROM boundless_audio WHERE name = $1', [name]);
  return rows.length ? rows[0].data : null;
}

// Write everything still pending, then close the database. Called on shutdown (Render sends SIGTERM
// before it stops or spins down a service).
async function close() {
  await flush();
  await writing;
  if (pool) await pool.end();
}

module.exports = {
  load, get, save, saveNow, saveSessions, getSessions, listRooms, hasRoom, createRoom, deleteRoom, putRoom,
  runInRoom, currentRoomId, reset, audit, flush, close, saveAudio, loadAudio,
  DATA_DIR, usingDatabase: !!DATABASE_URL,
};
