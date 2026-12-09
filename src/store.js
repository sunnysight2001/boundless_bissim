// Simple durable JSON store: whole game state in memory, written atomically to disk after each change.
const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const FILE = path.join(DATA_DIR, 'game.json');

function freshGame() {
  return {
    createdAt: new Date().toISOString(), version: 2,
    settings: {
      gameName: 'BOUNDLESS – Grow Your Town', claudeKey: '', claudeModel: 'claude-opus-5-5', ideaModel: 'claude-haiku-5-5',
      sarvamKey: '', sarvamModel: 'bulbul:v3', sarvamSpeaker: 'priya', sarvamPace: 1.0, narrationLanguage: 'english',
      showLeaderboard: false,
    },
    quarter: 0, phase: 'setup', deadline: null,
    teams: [], room: {}, roomFilm: null, audit: [], sessions: {},
  };
}

let game = null;
let writeTimer = null;

function load() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(FILE)) {
    game = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    const fresh = freshGame();
    game.settings = { ...fresh.settings, ...game.settings };
    game.sessions = game.sessions || {};
    if (game.version !== 2) { console.log('Old v1 game file found; starting a fresh v2 game.'); fs.renameSync(FILE, FILE + '.v1-backup'); game = freshGame(); saveNow(); }
  } else {
    game = freshGame();
    saveNow();
  }
  return game;
}

function saveNow() {
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(game));
  fs.renameSync(tmp, FILE);
}

function save() {
  if (writeTimer) return;
  writeTimer = setTimeout(() => { writeTimer = null; try { saveNow(); } catch (e) { console.error('Save failed', e); } }, 150);
}

function get() { return game; }

function reset(keepSettings = true) {
  const settings = game ? game.settings : null;
  game = freshGame();
  if (keepSettings && settings) game.settings = settings;
  saveNow();
  return game;
}

function audit(actor, action, detail) {
  game.audit.push({ ts: new Date().toISOString(), actor, action, detail });
  if (game.audit.length > 5000) game.audit.splice(0, game.audit.length - 5000);
  save();
}

module.exports = { load, save, saveNow, get, reset, audit, DATA_DIR };
