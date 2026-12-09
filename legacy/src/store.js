// Simple durable JSON store: whole game state in memory, written atomically to disk after each change.
const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const FILE = path.join(DATA_DIR, 'game.json');

function freshGame() {
  return {
    createdAt: new Date().toISOString(),
    settings: {
      gameName: 'BOUNDLESS – The Chocolate Brand Challenge',
      aiProvider: 'claude', claudeModel: 'claude-opus-5-5', geminiModel: 'gemini-2.5-flash',
      claudeKey: '', geminiKey: '', showLeaderboard: false, autoDraftOnResolve: true,
    },
    status: 'setup', currentRound: 0, deadline: null,
    eventSchedule: { ...require('./config').DEFAULT_EVENT_SCHEDULE },
    teams: [], audit: [], sessions: {},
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
