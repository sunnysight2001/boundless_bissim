// BOUNDLESS v2 – Grow Your Town: web server (player + admin APIs, static pages, audio clips).
const express = require('express');
const cookieParser = require('cookie-parser');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const C = require('./src/config');
const E = require('./src/engine');
const R = require('./src/reports');
const K = require('./src/competencies');
const F = require('./src/field');
const AI = require('./src/ai');
const Voice = require('./src/voice');
const store = require('./src/store');

const PORT = Number(process.env.PORT || 3000);
const app = express();
app.set('trust proxy', 1);
const jsonSmall = express.json({ limit: '1mb' });
app.use((req, res, next) => (req.path === '/api/admin/restore' ? next() : jsonSmall(req, res, next)));
app.use(cookieParser());

const game = () => store.get();
const loading = store.load();
// Games saved by the v2 engine cannot continue under v3: start those players afresh (names, towns and passkeys kept).
function upgradeRooms() {
  for (const g of store.listRooms()) for (const t of g.teams || []) if (!t.state || !t.state.startSales) { t.state = E.initialState(E.buildTown(t.townId)); t.history = []; t.quarters = {}; t.film = null; store.save(g.roomInfo.id); }
}
if (!store.usingDatabase) upgradeRooms();
const ready = Promise.resolve(loading).then(() => { if (store.usingDatabase) upgradeRooms(); });

// ----------------------------------------------------------------------------- rooms
// Every request runs inside one room. The facilitator console works in the room chosen in its room menu
// (cookie bt_room); a player works in the room their passkey belongs to.
const firstRoomId = () => store.listRooms()[0].roomInfo.id;
function roomFor(req) {
  const ss = store.getSessions();
  const a = req.cookies.bt_admin && ss[req.cookies.bt_admin], t = req.cookies.bt_team && ss[req.cookies.bt_team];
  const isAdmin = a && a.kind === 'admin';
  const teamRoom = t && t.kind === 'team' && store.hasRoom(t.roomId) ? t.roomId : null;
  const adminRoom = () => (req.cookies.bt_room && store.hasRoom(req.cookies.bt_room) ? req.cookies.bt_room : firstRoomId());
  if (req.path.startsWith('/api/admin')) return adminRoom();
  if (isAdmin) {
    // Report, film and profile links that name a player come from the console: use the console's room.
    const parts = req.path.split('/').filter(Boolean);
    const namesPlayer = (parts[1] === 'report' && parts.length >= 4) || (['film', 'profile'].includes(parts[1]) && parts.length >= 3);
    if (namesPlayer || !teamRoom) return adminRoom();
  }
  return teamRoom || firstRoomId();
}
app.use((req, res, next) => store.runInRoom(roomFor(req), next));
function selectRoom(res, req, roomId) { res.cookie('bt_room', roomId, { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: 1000 * 60 * 60 * 24 * 30 }); }
const roomSummary = g => ({ id: g.roomInfo.id, name: g.roomInfo.name, createdAt: g.roomInfo.createdAt, players: g.teams.filter(t => !t.revoked).length, quarter: g.quarter, phase: g.phase });
const AUDIO_DIR = path.join(store.DATA_DIR, 'audio');
fs.mkdirSync(AUDIO_DIR, { recursive: true });

// ----------------------------------------------------------------------------- admin password
const ALPH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function randomCode(n) { const b = crypto.randomBytes(n); let s = ''; for (let i = 0; i < n; i++) s += ALPH[b[i] % ALPH.length]; return s; }
function adminPassword() {
  if (process.env.ADMIN_PASSWORD) return process.env.ADMIN_PASSWORD;
  const f = path.join(store.DATA_DIR, 'admin-password.txt');
  if (!fs.existsSync(f)) {
    fs.writeFileSync(f, randomCode(10));
    console.log(`\n  No ADMIN_PASSWORD set. Generated admin password: ${fs.readFileSync(f, 'utf8')}\n  (saved in ${f})\n`);
  }
  return fs.readFileSync(f, 'utf8').trim();
}
adminPassword();
function newPasskey() { let k; do { k = `COCOA-${randomCode(4)}`; } while (store.listRooms().some(g => g.teams.some(t => t.passkey === k))); return k; }

// ----------------------------------------------------------------------------- sessions
function createSession(req, res, data) {
  const token = crypto.randomBytes(24).toString('hex');
  store.getSessions()[token] = { ...data, ...(data.kind === 'team' ? { roomId: game().roomInfo.id } : {}), createdAt: Date.now() };
  store.saveSessions();
  res.cookie(data.kind === 'admin' ? 'bt_admin' : 'bt_team', token, { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: 1000 * 60 * 60 * 24 * 5 });
}
function sessionFrom(req, kind) {
  const token = req.cookies[kind === 'admin' ? 'bt_admin' : 'bt_team'];
  const s = token && store.getSessions()[token];
  if (!s || s.kind !== kind) return null;
  if (kind === 'team' && s.roomId !== game().roomInfo.id) return null; // a player only ever acts in their own room
  return s;
}
function requireAdmin(req, res, next) { if (!sessionFrom(req, 'admin')) return res.status(401).json({ error: 'Admin login required.' }); next(); }
function requireTeam(req, res, next) {
  const s = sessionFrom(req, 'team');
  const team = s && game().teams.find(t => t.id === s.teamId);
  if (!team || team.revoked) return res.status(401).json({ error: 'Please log in with your team passkey.' });
  req.team = team; req.member = s.member; next();
}
function requireTeamOrAdmin(req, res, next) {
  if (sessionFrom(req, 'admin')) {
    req.isAdmin = true;
    // The facilitator may also be logged in as a player in the same browser: remember that player too.
    const s = sessionFrom(req, 'team'), t = s && game().teams.find(x => x.id === s.teamId && !x.revoked);
    if (t) { req.team = t; req.member = s.member; }
    return next();
  }
  return requireTeam(req, res, next);
}
const attempts = new Map();
function rateLimited(ip) { const now = Date.now(); const a = (attempts.get(ip) || []).filter(t => now - t < 60000); a.push(now); attempts.set(ip, a); return a.length > 15; }
const wrap = fn => (req, res) => Promise.resolve(fn(req, res)).catch(e => { if (!(e instanceof Error) || e.name !== "Error" || process.env.DEBUG) console.error(e); res.status(400).json({ error: e.message }); });

// ----------------------------------------------------------------------------- helpers
const towns = {};
const townOf = team => (towns[team.townId] = towns[team.townId] || E.buildTown(team.townId));
function tq(team, q) { team.quarters[q] = team.quarters[q] || { proposals: [], locked: null, idea: null, pulse: null, report: null }; return team.quarters[q]; }
const r1 = x => Math.round(x * 10) / 10;
// What the RM's challenge gives this player this quarter (set by the server, never trusted from the browser).
function rmOf(cur, d) {
  const ch = cur && cur.challenge;
  if (!ch || ch.status !== 'accepted' || !ch.visit) return undefined;
  return { visit: ch.visit, perk: ch.perk, bonus: ch.perk === 'free' && d && d.rmBonus ? d.rmBonus : null };
}
// Market intel: the RM names a customer whose shoppers want something we have not offered yet.
function pickIntel(team) {
  const town = townOf(team), st = team.state;
  const c = town.customers.filter(x => x.intel.hidden && st.customers[x.id].status !== 'prospect' && (st.customers[x.id].cross || 0) < 0.3)
    .sort((a, b) => b.potential - a.potential)[0];
  if (!c) return null;
  const sku = C.SKUS.find(k => k.id === c.intel.hidden.sku);
  return { id: c.id, name: c.name, sku: sku.id, skuName: sku.name, text: `${c.name}: shoppers keep asking for ${sku.name}. Lead with it there.${sku.launchQuarter ? ` (Available from Q${sku.launchQuarter}.)` : ''}` };
}
// What a player may see about each customer: the profile, visit notes and relationship, never the hidden fit numbers.
function customerView(team, c) {
  const s = team.state.customers[c.id];
  const last = team.history[team.history.length - 1], row = last && last.result.rows.find(x => x.id === c.id);
  const skuNow = row && row.sales ? row.skuSales : Object.fromEntries(Object.entries(s.share || {}).map(([k, v]) => [k, Math.round(s.lastSales * v * 100) / 100]));
  const hist = team.history.map(h => { const x = h.result.rows.find(y => y.id === c.id); return { q: h.q, sales: x.sales, rel: x.rel }; });
  return {
    id: c.id, name: c.name, owner: c.owner, profile: c.profile, type: c.type, typeLabel: c.typeLabel, store: c.store, face: c.face, tags: c.tags,
    status: s.status, progress: Math.round(Math.min(1, s.progress) * 100) / 100, lastSales: r1(s.lastSales), potential: c.potential, rel: s.rel,
    visitors: c.intel.visitors, bill: c.intel.bill, peak: c.intel.peak, season: c.intel.season, rival: c.intel.rival, rivalPosition: c.intel.rivalPosition,
    ourShare: s.status === 'prospect' ? 0 : Math.round(s.lastSales / (c.market * Math.pow(1.02, team.history.length)) * 100) / 100, market: c.market,
    skuNow, history: [{ q: 0, sales: c.base, rel: c.rel0 }, ...hist], visit: R.visitNotes(team, c.id), fatigue: s.fatigue, lastLead: s.lastLead,
  };
}
function productView(team) {
  const town = townOf(team); const last = team.history[team.history.length - 1];
  const now = last ? last.result.skuTotals : R.startSku(town), before = team.history.length > 1 ? team.history[team.history.length - 2].result.skuTotals : R.startSku(town);
  const tot = Object.values(now).reduce((a, b) => a + b, 0) || 1;
  return C.SKUS.map(k => ({ ...k, price: C.skuPrice(town.id, k.id), sales: r1(now[k.id] || 0), contribution: Math.round((now[k.id] || 0) / tot * 100) / 100, growth: last && before[k.id] ? Math.round(((now[k.id] || 0) / before[k.id] - 1) * 100) / 100 : null }));
}
function newsFor(team, q) { return C.townNews(team.townId, q); }
const publicCard = n => ({ id: n.id, title: n.title, text: n.text, img: n.img, scope: n.scope });

function teamView(team, forAdmin = false) {
  const g = game(); const town = townOf(team); const q = g.quarter;
  const cur = q ? tq(team, q) : null;
  const customers = town.customers.map(c => customerView(team, c));
  let preview = null;
  if (g.phase === 'pulse' && cur && cur.locked) preview = E.pulsePreview(town, team.state, cur.locked.decision, q, { news: newsFor(team, q), idea: cur.idea || undefined });
  return {
    team: { id: team.id, name: team.name, members: team.members.map(m => m.name) },
    town: { id: town.id, name: town.name, character: town.character, invites: town.invites, color: town.color, customers, intel: town.intel, products: productView(team) },
    quarter: q, phase: g.phase, deadline: g.deadline,
    lastSales: r1(team.state.lastSales), lastSalesExact: team.state.lastSales, startSales: team.state.startSales, naturalGrowth: C.NATURAL_TARGET, credible: team.state.credible !== false,
    cumulative: Math.round((team.state.lastSales / team.state.startSales - 1) * 100) / 100, snapshot: R.snapshot(team), thinkBig: R.thinkBigPlan(team),
    field: F.teamView(team.state, town, q),
    peersInTown: g.teams.filter(t => !t.revoked && t.townId === team.townId && t.id !== team.id).map(t => t.name),
    copiedActivity: (team.state.copied.find(c => c.fromQ === q - 1) || {}).activity || null,
    news: q ? newsFor(team, q).map(publicCard) : [],
    flash: g.phase === 'pulse' && q >= 2 ? publicCard({ ...C.FLASH_NEWS[q], scope: 'flash' }) : null,
    draft: null,
    locked: cur && cur.locked ? { by: cur.locked.by, at: cur.locked.at, decision: cur.locked.decision } : null,
    pulse: cur && cur.pulse ? cur.pulse : null, preview, challenge: cur && cur.challenge ? cur.challenge : null,
    reports: team.history.filter(h => (team.quarters[h.q].report || {}).status === 'published').map(h => ({ q: h.q, headline: team.quarters[h.q].report.headline, score: h.score.total })),
    film: team.film && team.film.status === 'published' ? { headline: team.film.headline } : null,
    profileReady: !!(team.film && team.film.status === 'published'),
    leaderboard: g.settings.showLeaderboard ? leaderboard() : null,
    me: forAdmin ? null : undefined,
  };
}

function leaderboard() {
  const teams = game().teams.filter(t => !t.revoked);
  return teams.map((t, idx) => {
    const H = t.history, start = E.initialState(townOf(t)).lastSales;
    const nowSales = H.length ? H[H.length - 1].result.sales : start;
    return {
      id: t.id, idx, team: t.name, town: townOf(t).name, quarters: H.length,
      pctPar: H.length ? Math.round(100 * H.reduce((s, h) => s + h.score.pctPar, 0) / H.length) : null,
      score: H.length ? Math.round(H.reduce((s, h) => s + h.score.total, 0) / H.length * 10) / 10 : null,
      last: H.length ? H[H.length - 1].score.total : null,
      // the race: year-so-far score after each quarter, and sales against the 2X goal
      trail: H.map((h, i) => ({ q: h.q, score: Math.round(H.slice(0, i + 1).reduce((s, x) => s + x.score.total, 0) / (i + 1) * 10) / 10, sales: h.result.sales })),
      startSales: start, sales: nowSales, x: Math.round(nowSales / start * 100) / 100, twoX: nowSales >= C.TWO_X * start,
      targetsKept: H.filter(h => h.score.met).length,
    };
  }).sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
}

function cleanDecision(d) {
  const ids = a => (Array.isArray(a) ? a.map(String).slice(0, 6) : []);
  const txt = (x, n) => String(x || '').slice(0, n);
  return {
    target: Math.round(Number(d.target) || 0), grow: ids(d.grow).slice(0, 3), build: ids(d.build).slice(0, 3),
    lead: Object.fromEntries(Object.entries(d.lead || {}).slice(0, 6).map(([k, v]) => [String(k), E.leadKey(Array.isArray(v) ? v.slice(0, 3) : String(v).split('+').slice(0, 3))])),
    acts: Object.fromEntries(C.CUSTOMER_ACTS.map(a => [a, ids((d.acts || {})[a])])),
    digital: Math.max(0, Math.min(2, Math.round(Number(d.digital) || 0))), ho: C.HO_SUPPORT.some(h => h.id === d.ho) ? d.ho : '',
    idea: txt(d.idea, 1500), ideaWhy: txt(d.ideaWhy, 400), ideaHow: txt(d.ideaHow, 400), ideaGoal: txt(d.ideaGoal, 400), ideaCsf: txt(d.ideaCsf, 400),
    rmBonus: d.rmBonus && d.rmBonus.act ? { act: String(d.rmBonus.act), id: String(d.rmBonus.id || '') } : null,
    ideaOdds: d.ideaOdds == null || d.ideaOdds === '' ? null : Math.max(0, Math.min(100, Math.round(Number(d.ideaOdds) || 0))),
    people: F.normalizePeople(d.people),
  };
}

// ----------------------------------------------------------------------------- static
app.use('/img', express.static(path.join(__dirname, 'public', 'img'), { maxAge: '1d' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/audio', express.static(AUDIO_DIR, { maxAge: '7d' }));
app.get('/audio/:name', wrap(async (req, res) => {
  if (!/^[0-9a-f]{16}\.mp3$/.test(req.params.name)) return res.status(404).end();
  const buf = await store.loadAudio(req.params.name);
  if (!buf) return res.status(404).end();
  fs.mkdirSync(AUDIO_DIR, { recursive: true }); fs.writeFileSync(path.join(AUDIO_DIR, req.params.name), buf);
  res.setHeader('cache-control', 'public, max-age=604800'); res.type('audio/mpeg').send(buf);
}));
app.get('/api/meta', (req, res) => res.json({
  gameName: game().settings.gameName, engineVersion: C.ENGINE_VERSION, activities: C.ACTIVITIES, products: C.PRODUCTS, mixes: C.MIXES,
  skus: C.SKUS, customerActs: C.CUSTOMER_ACTS, digitalLevels: C.DIGITAL_LEVELS, hoSupport: C.HO_SUPPORT, hoMinJump: C.HO_MIN_JUMP, targetBands: C.TARGET_BANDS.map(b => ({ ...b, max: b.max === Infinity ? null : b.max })), targetMax: C.TARGET_MAX,
  pulseMax: C.PULSE_MAX_MOVES, twoX: C.TWO_X, coinRupees: Math.round(C.COIN_VALUE * 100000), rmPerks: C.RM_PERKS, towns: C.TOWNS.map(t => ({ id: t.id, name: t.name, character: t.character, invites: t.invites, color: t.color })),
  rivals: C.RIVALS, ideaTypes: C.IDEA_TYPES, dimensions: E.DIMENSIONS,
  competencies: K.COMPETENCIES.map(c => ({ name: c.name, model: c.model, from: c.from, shape: c.shape })),
  field: { moves: F.MOVES, quadrants: F.QUADRANTS, reward: F.REWARD, maxMoves: F.MAX_MOVES, maxJoint: F.MAX_JOINT, beatLoad: F.BEAT_LOAD },
}));

// ----------------------------------------------------------------------------- player
app.post('/api/login', (req, res) => {
  if (rateLimited(req.ip)) return res.status(429).json({ error: 'Too many attempts. Wait a minute and try again.' });
  const passkey = String(req.body.passkey || '').trim().toUpperCase();
  const name = String(req.body.name || '').trim().replace(/\s+/g, ' ').slice(0, 40);
  if (!name) return res.status(400).json({ error: 'Enter your name.' });
  const g = store.listRooms().find(r => r.teams.some(t => t.passkey === passkey && !t.revoked));
  if (!g) return res.status(401).json({ error: 'That passkey is not valid. Check it with your facilitator.' });
  store.runInRoom(g.roomInfo.id, () => {
    const team = game().teams.find(t => t.passkey === passkey && !t.revoked);
    if (!team.members.some(m => m.name.toLowerCase() === name.toLowerCase())) team.members.push({ name, joinedAt: new Date().toISOString() });
    createSession(req, res, { kind: 'team', teamId: team.id, member: name });
    store.audit(`${team.name}/${name}`, 'login', '');
    store.save();
  });
  res.json({ ok: true });
});
app.post('/api/logout', (req, res) => { const t = req.cookies.bt_team; if (t) delete store.getSessions()[t]; res.clearCookie('bt_team'); store.saveSessions(); res.json({ ok: true }); });
app.get('/api/me', requireTeam, (req, res) => { const v = teamView(req.team); const cur = game().quarter ? tq(req.team, game().quarter) : null; v.draft = cur ? ((cur.proposals || []).filter(p => p.by === req.member).slice(-1)[0] || {}).decision || null : null; res.json({ ...v, me: req.member }); });
// Budget preview for a target (the player screen shows it live as the slider moves).
app.get('/api/budget', requireTeam, (req, res) => { const t = Number(req.query.target) || 0; res.json({ budget: E.budgetOf(req.team.state, t), jump: E.jumpOf(req.team.state, t), credible: req.team.state.credible !== false }); });

// Drafts are saved quietly as the player works, so a forgotten lock still uses their latest plan.
app.post(['/api/draft', '/api/proposal'], requireTeam, wrap(async (req, res) => {
  const g = game(); const q = g.quarter;
  if (g.phase !== 'decide') throw new Error('Decisions are closed right now.');
  const d = cleanDecision(req.body.decision || {});
  const cur = tq(req.team, q);
  cur.proposals = cur.proposals.filter(p => p.by !== req.member);
  cur.proposals.push({ by: req.member, at: new Date().toISOString(), decision: d });
  store.save(); res.json({ ok: true, problems: E.validate(townOf(req.team), req.team.state, d, q) });
}));

app.post('/api/lock', requireTeam, wrap(async (req, res) => {
  const g = game(); const q = g.quarter; const team = req.team;
  if (g.phase !== 'decide') throw new Error('Decisions are closed right now.');
  const cur = tq(team, q);
  const d = cleanDecision(req.body.decision || {}); d.rm = rmOf(cur, d);
  const errs = E.validate(townOf(team), team.state, d, q);
  if (errs.length) return res.status(400).json({ error: errs.join(' ') });
  cur.locked = { by: req.member, at: new Date().toISOString(), decision: d };
  cur.idea = { type: 'none', fit: 0, pending: true };
  store.audit(`${team.name}/${req.member}`, 'lock', `Q${q}`);
  store.save(); res.json({ ok: true });
  judgeIdea(team, q).catch(e => console.error('idea', e));
}));

app.post('/api/unlock', requireTeam, wrap(async (req, res) => {
  const g = game(); const cur = tq(req.team, g.quarter);
  if (g.phase !== 'decide') throw new Error('Decisions are closed right now.');
  cur.locked = null; cur.idea = null; store.audit(`${req.team.name}/${req.member}`, 'unlock', `Q${g.quarter}`); store.save(); res.json({ ok: true });
}));

// The Regional Manager challenge: the facilitator asks a locked team for a bigger target.
// Accept → the target rises, the bigger budget unlocks and the team re-plans its coins and locks again.
// Push back → the team keeps its plan but must give a reason the RM can read.
app.post('/api/challenge', requireTeam, wrap(async (req, res) => {
  const g = game(); const cur = tq(req.team, g.quarter);
  if (g.phase !== 'decide') throw new Error('Decisions are closed right now.');
  const ch = cur.challenge; if (!ch || ch.status !== 'open') throw new Error('There is no open challenge.');
  ch.by = req.member; ch.answeredAt = new Date().toISOString();
  if (req.body.accept) {
    const visit = String(req.body.visit || ''), perk = String(req.body.perk || '');
    if (!req.team.state.customers[visit]) throw new Error('Choose the customer your RM will visit with you.');
    if (!C.RM_PERKS.some(p => p.id === perk)) throw new Error('Choose one perk.');
    if (perk === 'pulse' && g.quarter < 2) throw new Error('There is no mid-quarter pulse in Quarter 1. Choose another perk.');
    ch.status = 'accepted'; ch.visit = visit; ch.visitName = townOf(req.team).customers.find(c => c.id === visit).name; ch.perk = perk;
    if (perk === 'intel') ch.intel = pickIntel(req.team);
    const base = cur.locked ? cur.locked.decision : (cur.proposals.slice(-1)[0] || {}).decision;
    if (base) { cur.proposals = cur.proposals.filter(p => p.by !== req.member); cur.proposals.push({ by: req.member, at: ch.answeredAt, decision: { ...base, target: ch.ask } }); }
    cur.locked = null; cur.idea = null;
  } else {
    const reason = String(req.body.reason || '').trim().slice(0, 300);
    if (reason.length < 10) throw new Error('Tell your manager why, in a sentence.');
    ch.status = 'declined'; ch.reason = reason;
  }
  store.audit(`${req.team.name}/${req.member}`, `challenge ${ch.status}`, `Q${g.quarter} +${ch.ask}%`); store.save(); res.json({ ok: true, ask: ch.ask });
}));

app.post('/api/pulse', requireTeam, wrap(async (req, res) => {
  const g = game(); const q = g.quarter; const team = req.team; const cur = tq(team, q);
  if (g.phase !== 'pulse') throw new Error('The mid-quarter pulse is not open.');
  if (!cur.locked) throw new Error('Your team has no locked decision this quarter.');
  const b = req.body || {};
  const pulse = b.none ? null : {
    moves: (Array.isArray(b.moves) ? b.moves : []).slice(0, C.PULSE_MAX_MOVES + 1).map(m => ({ act: String(m.act || ''), from: String(m.from || ''), to: String(m.to || '') })).filter(m => m.act && m.from && m.to),
    swapOut: b.swapOut || null, swapIn: b.swapIn || null, swapLead: b.swapLead || null,
  };
  if (pulse) { const after = E.applyPulse(team.state, cur.locked.decision, pulse); const errs = E.validate(townOf(team), team.state, after, q); if (errs.length) throw new Error(errs.join(' ')); }
  cur.pulse = { by: req.member, at: new Date().toISOString(), change: pulse };
  store.audit(`${team.name}/${req.member}`, 'pulse', JSON.stringify(pulse));
  store.save(); res.json({ ok: true });
}));

// Reports, films and profiles: a team sees its own published ones; the admin sees everything.
function teamFor(req) {
  if (req.isAdmin && !req.params.teamId && req.team) return req.team; // a link with no player named: the player logged in here
  if (req.isAdmin) { const t = game().teams.find(x => x.id === req.params.teamId); if (!t) throw new Error(req.params.teamId ? 'Player not found.' : 'Open this report from the facilitator console (Reports tab), or log in as a player.'); return t; }
  if (req.params.teamId && req.params.teamId !== req.team.id) throw new Error('Not your team.');
  return req.team;
}
app.get(['/api/report/:q', '/api/report/:q/:teamId'], requireTeamOrAdmin, wrap(async (req, res) => {
  const team = teamFor(req); const q = Number(req.params.q);
  const rep = team.quarters[q] && team.quarters[q].report;
  if (!rep || (!req.isAdmin && rep.status !== 'published')) throw new Error('This report is not published yet.');
  res.json({ ...rep, visual: R.quarterVisual(team, q, game()), facts: R.quarterFacts(team, q, game()) });
}));
app.get(['/api/film', '/api/film/:teamId'], requireTeamOrAdmin, wrap(async (req, res) => {
  const team = teamFor(req);
  if (!team.film || (!req.isAdmin && team.film.status !== 'published')) throw new Error('The year-in-review film is not ready yet.');
  res.json({ ...team.film, year: yearVisual(team) });
}));
app.get(['/api/profile', '/api/profile/:teamId'], requireTeamOrAdmin, wrap(async (req, res) => {
  const team = teamFor(req);
  if (!team.film || (!req.isAdmin && team.film.status !== 'published')) throw new Error('The profile is not ready yet.');
  res.json({ ...yearVisual(team), team: team.name, members: team.members.map(m => m.name), town: townOf(team).name, profile: team.film.profile, date: '23 December 2026' });
}));

function yearVisual(team) {
  const f = R.yearFacts(team); const dims = E.profileDims(team.history);
  const comps = { year: K.fromDims(dims.year), first: K.fromDims(dims.first), last: K.fromDims(dims.last) };
  return {
    facts: f, dims, comps, style: E.leaderStyle(dims.year), point: E.strategyPoint(townOf(team), team.history),
    quarters: team.history.map(h => ({ q: h.q, sales: h.result.sales, par: h.score.parSales, score: h.score.total, pctPar: h.score.pctPar, target: h.score.targetGrowth, achieved: h.score.actualGrowth, wins: h.result.wins.length, news: h.result.news })),
    town: { name: townOf(team).name, color: townOf(team).color }, team: team.name,
  };
}

// ----------------------------------------------------------------------------- big ideas
async function judgeIdea(team, q) {
  const cur = tq(team, q);
  const d = cur.locked && cur.locked.decision, idea = d && d.idea;
  // The judge reads the whole idea: the bold move, what must be done and what must go right.
  const full = idea && [idea, d.ideaHow && `What needs to be done: ${d.ideaHow}`, d.ideaCsf && `Critical success factors: ${d.ideaCsf}`].filter(Boolean).join('\n');
  const out = await AI.classifyIdea(game().settings, { idea: full, town: townOf(team), q, news: newsFor(team, q) });
  const now = tq(team, q);
  if (now.locked && now.locked.decision.idea === idea && !(now.idea && now.idea.override)) { now.idea = out; store.save(); }
}

// ----------------------------------------------------------------------------- admin
app.post('/api/admin/login', (req, res) => {
  if (rateLimited(req.ip)) return res.status(429).json({ error: 'Too many attempts. Wait a minute.' });
  const pw = String(req.body.password || '');
  const ok = pw.length && crypto.timingSafeEqual(crypto.createHash('sha256').update(pw).digest(), crypto.createHash('sha256').update(adminPassword()).digest());
  if (!ok) return res.status(401).json({ error: 'Wrong password.' });
  createSession(req, res, { kind: 'admin' });
  if (!(req.cookies.bt_room && store.hasRoom(req.cookies.bt_room))) selectRoom(res, req, game().roomInfo.id);
  store.audit('admin', 'login', ''); res.json({ ok: true });
});
app.post('/api/admin/logout', (req, res) => { const t = req.cookies.bt_admin; if (t) delete store.getSessions()[t]; res.clearCookie('bt_admin'); store.saveSessions(); res.json({ ok: true }); });

function settingsView(s) {
  const { claudeKey, sarvamKey, ...rest } = s;
  return { ...rest, hasClaudeKey: !!AI.claudeKey(), hasSarvamKey: !!Voice.sarvamKey() };
}
app.get('/api/admin/state', requireAdmin, (req, res) => {
  const g = game();
  res.json({
    settings: settingsView(g.settings), quarter: g.quarter, phase: g.phase, deadline: g.deadline,
    teams: g.teams.map(t => {
      const cur = g.quarter ? tq(t, g.quarter) : null;
      return {
        id: t.id, name: t.name, passkey: t.passkey, townId: t.townId, town: townOf(t).name, revoked: !!t.revoked, members: t.members,
        proposals: cur ? cur.proposals.length : 0, locked: cur && cur.locked ? { by: cur.locked.by, at: cur.locked.at, decision: cur.locked.decision } : null,
        idea: cur ? cur.idea : null, pulse: cur ? cur.pulse : null, fallback: cur ? !!cur.fallback : false, challenge: cur ? cur.challenge || null : null,
        reports: Object.fromEntries(Object.entries(t.quarters).filter(([, v]) => v.report).map(([k, v]) => [k, { status: v.report.status, headline: v.report.headline, scenes: v.report.scenes, clips: v.report.clips, source: v.report.source, voiceError: v.report.voiceError, aiError: v.report.error }])),
        history: t.history.map(h => ({ q: h.q, score: h.score, sales: h.result.sales, profit: h.result.profit })),
        film: t.film ? { status: t.film.status, headline: t.film.headline, scenes: t.film.scenes, clips: t.film.clips, profile: t.film.profile, source: t.film.source, voiceError: t.film.voiceError } : null,
      };
    }),
    room: g.room, roomFilm: g.roomFilm, leaderboard: leaderboard(),
    roomInfo: g.roomInfo, rooms: store.listRooms().map(roomSummary), storage: store.usingDatabase ? 'database' : 'files',
    audit: g.audit.slice(-60).reverse(),
  });
});

app.post('/api/admin/settings', requireAdmin, (req, res) => {
  const s = game().settings; const b = req.body || {};
  for (const k of ['gameName', 'claudeModel', 'ideaModel', 'sarvamModel', 'sarvamSpeaker', 'narrationLanguage']) if (typeof b[k] === 'string' && b[k].trim()) s[k] = b[k].trim().slice(0, 100);
  if (b.sarvamPace !== undefined) s.sarvamPace = Math.max(0.5, Math.min(2, Number(b.sarvamPace) || 1));
  if (typeof b.showLeaderboard === 'boolean') s.showLeaderboard = b.showLeaderboard;
  // API keys are not settings: they are read from the server's environment only
  store.audit('admin', 'settings', Object.keys(b).filter(k => !/Key$/.test(k)).join(','));
  store.save(); res.json({ ok: true, settings: settingsView(s) });
});
app.post('/api/admin/test-claude', requireAdmin, wrap(async (req, res) => { await AI.testClaude(game().settings); res.json({ ok: true }); }));
app.post('/api/admin/test-sarvam', requireAdmin, wrap(async (req, res) => {
  const f = await Voice.speak(game().settings, 'Namaste! This is the voice of your BOUNDLESS quarterly report.', AUDIO_DIR);
  res.json({ ok: true, clip: `/audio/${f}` });
}));

app.post('/api/admin/teams', requireAdmin, wrap(async (req, res) => {
  const g = game();
  if (g.quarter > 0) throw new Error('Add teams before the game starts.');
  const name = String(req.body.name || '').trim().slice(0, 40) || `Player ${g.teams.length + 1}`;
  // Several players can share a town (that makes peer comparison fair); by default fill the emptiest town.
  const count = id => g.teams.filter(t => t.townId === id && !t.revoked).length;
  const townId = C.TOWNS.some(t => t.id === req.body.townId) ? req.body.townId : C.TOWNS.slice().sort((a, b) => count(a.id) - count(b.id))[0].id;
  const team = { id: crypto.randomBytes(5).toString('hex'), name, passkey: newPasskey(), townId, members: [], quarters: {}, history: [], film: null };
  team.state = E.initialState(townOf(team));
  g.teams.push(team); store.audit('admin', 'add team', name); store.save(); res.json({ ok: true, id: team.id });
}));
app.post('/api/admin/teams/:id', requireAdmin, wrap(async (req, res) => {
  const g = game(); const t = g.teams.find(x => x.id === req.params.id); if (!t) throw new Error('Team not found.');
  const b = req.body || {};
  if (typeof b.name === 'string' && b.name.trim()) t.name = b.name.trim().slice(0, 40);
  if (b.townId && b.townId !== t.townId) {
    if (g.quarter > 0) throw new Error('Towns can only change before the game starts.');
    if (!C.TOWNS.some(x => x.id === b.townId)) throw new Error('Unknown town.');
    t.townId = b.townId; t.state = E.initialState(townOf(t));
  }
  if (b.newPasskey) t.passkey = newPasskey();
  if (typeof b.revoked === 'boolean') t.revoked = b.revoked;
  store.audit('admin', 'edit team', t.name); store.save(); res.json({ ok: true });
}));
app.delete('/api/admin/teams/:id', requireAdmin, wrap(async (req, res) => {
  const g = game(); if (g.quarter > 0) throw new Error('Teams can only be deleted before the game starts. Revoke instead.');
  g.teams = g.teams.filter(t => t.id !== req.params.id); store.save(); res.json({ ok: true });
}));

app.post('/api/admin/quarter/start', requireAdmin, wrap(async (req, res) => {
  const g = game();
  if (!g.teams.length) throw new Error('Add teams first.');
  if (g.quarter > 0 && g.phase !== 'published') throw new Error('Publish this quarter’s reports before starting the next one.');
  if (g.quarter >= C.QUARTERS) throw new Error('All four quarters are played.');
  g.quarter += 1; g.phase = 'decide';
  g.deadline = req.body && req.body.minutes ? new Date(Date.now() + Number(req.body.minutes) * 60000).toISOString() : null;
  store.audit('admin', 'start quarter', `Q${g.quarter}`); store.save(); res.json({ ok: true });
}));
// +N minutes on the running timer (or N minutes from now if no timer is running)
app.post('/api/admin/deadline/extend', requireAdmin, (req, res) => {
  const g = game(), m = Math.max(1, Math.min(30, Number(req.body && req.body.minutes) || 5));
  const from = g.deadline && new Date(g.deadline) > new Date() ? new Date(g.deadline).getTime() : Date.now();
  g.deadline = new Date(from + m * 60000).toISOString(); store.audit('admin', 'extend timer', `+${m} min`); store.save(); res.json({ ok: true, deadline: g.deadline });
});
app.post('/api/admin/deadline', requireAdmin, (req, res) => {
  const g = game(); const m = Number(req.body.minutes);
  g.deadline = m > 0 ? new Date(Date.now() + m * 60000).toISOString() : null; store.save(); res.json({ ok: true });
});

// A player who did not lock gets their newest valid draft, else last quarter's plan adapted, else the par plan.
function fallbackDecision(team, q) {
  const town = townOf(team); const cur = tq(team, q);
  for (const p of cur.proposals.slice().reverse()) if (!E.validate(town, team.state, p.decision, q).length) return p.decision;
  const last = team.history[team.history.length - 1];
  if (last && last.decision.grow) {
    const st = id => team.state.customers[id].status;
    const all = [...last.decision.grow, ...(last.decision.build || [])];
    const grow = all.filter(id => st(id) !== 'prospect').slice(0, 3), build = all.filter(id => st(id) === 'prospect').slice(0, 3), focus = [...grow, ...build];
    const acts = Object.fromEntries(C.CUSTOMER_ACTS.map(a => [a, (last.decision.acts[a] || []).filter(id => focus.includes(id))]));
    const d = { ...last.decision, grow, build, acts, lead: Object.fromEntries(focus.map(id => [id, last.decision.lead[id] || 'range'])), ho: '', idea: '', target: Math.max(0, Math.round((team.state.lastSales / team.state.startSales - 1) * 100) + 5) };
    if (!E.validate(town, team.state, d, q).length) return d;
  }
  return E.parDecision(town, team.state, q);
}
function lockMissing(q) {
  for (const t of game().teams.filter(x => !x.revoked)) {
    const cur = tq(t, q);
    if (!cur.locked) { cur.locked = { by: 'Facilitator (auto)', at: new Date().toISOString(), decision: fallbackDecision(t, q) }; cur.fallback = true; cur.idea = AI.keywordIdea(cur.locked.decision.idea); }
  }
}

app.post('/api/admin/challenge/:teamId', requireAdmin, wrap(async (req, res) => {
  const g = game(); if (g.phase !== 'decide') throw new Error('Challenges happen while teams are deciding.');
  const t = g.teams.find(x => x.id === req.params.teamId); if (!t) throw new Error('Team not found.');
  const cur = tq(t, g.quarter); if (!cur.locked) throw new Error('Challenge a team after it has locked.');
  const now = cur.locked.decision.target, ask = Math.max(now + 1, Math.min(C.TARGET_MAX, Math.round(Number(req.body.ask) || now + 5)));
  if (ask > C.TARGET_MAX) throw new Error('This player is already at the maximum target.');
  cur.challenge = { ask, from: now, note: String(req.body.note || '').slice(0, 200), status: 'open', at: new Date().toISOString() };
  store.audit('admin', 'challenge', `${t.name} +${now}% → +${ask}%`); store.save(); res.json({ ok: true, ask });
}));
app.post('/api/admin/challenge-all', requireAdmin, wrap(async (req, res) => {
  const g = game(); if (g.phase !== 'decide') throw new Error('Challenges happen while teams are deciding.');
  const plus = Math.max(1, Math.min(20, Number(req.body.plus) || 5)); let n = 0;
  for (const t of g.teams.filter(x => !x.revoked)) {
    const cur = tq(t, g.quarter); if (!cur.locked || cur.challenge || cur.locked.decision.target >= C.TARGET_MAX) continue;
    const now = cur.locked.decision.target; cur.challenge = { ask: Math.min(C.TARGET_MAX, now + plus), from: now, note: '', status: 'open', at: new Date().toISOString() }; n++;
  }
  store.audit('admin', 'challenge all', `+${plus} points, ${n} teams`); store.save(); res.json({ ok: true, count: n });
}));

app.post('/api/admin/quarter/pulse', requireAdmin, wrap(async (req, res) => {
  const g = game();
  if (g.phase !== 'decide') throw new Error('Open the pulse while decisions are in.');
  if (g.quarter < 2) throw new Error('There is no mid-quarter pulse in Q1.');
  lockMissing(g.quarter);
  g.phase = 'pulse'; g.deadline = null; store.audit('admin', 'open pulse', `Q${g.quarter}`); store.save(); res.json({ ok: true });
}));

app.post('/api/admin/idea/:teamId', requireAdmin, wrap(async (req, res) => {
  const g = game(); const t = g.teams.find(x => x.id === req.params.teamId); if (!t) throw new Error('Team not found.');
  const q = Number(req.body.q || g.quarter); const cur = tq(t, q);
  if (!C.IDEA_TYPES[req.body.type]) throw new Error('Unknown idea type.');
  cur.idea = { ...(cur.idea || {}), type: req.body.type, fit: Math.max(0, Math.min(1, Number(req.body.fit) || 0)), override: true };
  store.audit('admin', 'override idea', `${t.name} Q${q}`); store.save(); res.json({ ok: true });
}));
app.post('/api/admin/idea/:teamId/rejudge', requireAdmin, wrap(async (req, res) => {
  const g = game(); const t = g.teams.find(x => x.id === req.params.teamId); if (!t) throw new Error('Team not found.');
  const cur = tq(t, g.quarter); if (!cur.locked) throw new Error('No locked decision.');
  cur.idea = { pending: true, type: 'none', fit: 0 }; await judgeIdea(t, g.quarter); res.json({ ok: true, idea: tq(t, g.quarter).idea });
}));

// Resolve: runs the engine for every team from the state saved at the start of the quarter (so it can be re-run).
app.post('/api/admin/quarter/resolve', requireAdmin, wrap(async (req, res) => {
  const g = game(); const q = g.quarter;
  if (!['decide', 'pulse', 'review'].includes(g.phase)) throw new Error('Nothing to resolve right now.');
  if (g.phase === 'decide' && q >= 2 && !req.body.skipPulse) throw new Error('Open the mid-quarter pulse first (or choose to skip it).');
  lockMissing(q);
  for (const t of g.teams.filter(x => !x.revoked)) {
    const cur = tq(t, q);
    if (cur.idea && cur.idea.pending) await judgeIdea(t, q).catch(() => {});
    if (!cur.startState) cur.startState = JSON.parse(JSON.stringify(t.state));
    const start = cur.startState;
    const decision = { ...cur.locked.decision, rm: rmOf(cur, cur.locked.decision), pulse: cur.pulse && cur.pulse.change ? cur.pulse.change : undefined };
    const idea = cur.idea && !cur.idea.pending ? cur.idea : { type: 'none', fit: 0 };
    const { result, state, finalDecision } = E.resolveQuarter(townOf(t), start, decision, q, { idea });
    const score = E.score(t.townId, result, finalDecision, start.lastSales, start.startSales);
    const prospectsAtStart = Object.entries(start.customers).filter(([, s]) => s.status === 'prospect').map(([id]) => id);
    t.history = t.history.filter(h => h.q !== q);
    t.history.push({ q, decision: finalDecision, result, score, idea, prospectsAtStart, challenge: cur.challenge || null });
    t.state = state;
    cur.report = { status: 'drafting' };
  }
  g.phase = 'review'; g.deadline = null; store.audit('admin', 'resolve', `Q${q}`); store.save();
  res.json({ ok: true });
  draftAll(q).catch(e => console.error('draft', e));
}));

async function draftReport(t, q, auto = false) {
  const cur = tq(t, q);
  const facts = R.quarterFacts(t, q);
  facts.bigIdea && cur.idea && cur.idea.reach && (facts.bigIdea.reach = cur.idea.reach);
  const s = await AI.quarterScript(game().settings, facts);
  // A report published early with template text ("Publish now") is kept; the facilitator can still ask Claude to rewrite it.
  if (auto && cur.report && cur.report.status !== 'drafting') return;
  cur.report = { status: 'draft', headline: s.headline, scenes: s.scenes, clips: [], source: s.source, error: s.error || null };
  store.save();
}
async function draftAll(q) {
  const g = game();
  await Promise.all(g.teams.filter(t => !t.revoked && t.history.some(h => h.q === q)).map(t => draftReport(t, q, true).catch(e => { tq(t, q).report = { status: 'draft', ...R.templateQuarterScript(R.quarterFacts(t, q)), clips: [], source: 'template', error: e.message }; })));
  const rs = await AI.roomScript(g.settings, R.roomFacts(g, q));
  g.room[q] = { ...rs, status: 'draft' };
  store.save();
}

app.post('/api/admin/report/:teamId/:q', requireAdmin, wrap(async (req, res) => {
  const t = game().teams.find(x => x.id === req.params.teamId); if (!t) throw new Error('Team not found.');
  const cur = tq(t, Number(req.params.q)); if (!cur.report) throw new Error('No report yet.');
  if (typeof req.body.headline === 'string') cur.report.headline = req.body.headline.slice(0, 160);
  if (Array.isArray(req.body.scenes) && req.body.scenes.length === cur.report.scenes.length) cur.report.scenes = req.body.scenes.map(s => String(s).slice(0, 1200));
  cur.report.clips = []; cur.report.edited = true;
  store.save(); res.json({ ok: true });
}));
app.post('/api/admin/report/:teamId/:q/redraft', requireAdmin, wrap(async (req, res) => {
  const t = game().teams.find(x => x.id === req.params.teamId); if (!t) throw new Error('Team not found.');
  const q = Number(req.params.q); const status = (tq(t, q).report || {}).status;
  await draftReport(t, q); if (status === 'published') tq(t, q).report.status = 'published';
  res.json({ ok: true });
}));
app.post('/api/admin/report/:teamId/:q/voice', requireAdmin, wrap(async (req, res) => {
  const t = game().teams.find(x => x.id === req.params.teamId); if (!t) throw new Error('Team not found.');
  const rep = tq(t, Number(req.params.q)).report; const v = await Voice.speakAll(game().settings, rep.scenes, AUDIO_DIR);
  rep.clips = v.clips; rep.voiceError = v.error; store.save(); res.json({ ok: !v.error, error: v.error });
}));
app.post('/api/admin/room/:q', requireAdmin, wrap(async (req, res) => {
  const g = game(); const q = Number(req.params.q);
  if (req.body.redraft) g.room[q] = { ...(await AI.roomScript(g.settings, R.roomFacts(g, q))), status: 'draft' };
  else {
    const r = g.room[q] = g.room[q] || {};
    if (Array.isArray(req.body.patterns)) r.patterns = req.body.patterns.map(String).slice(0, 3);
    if (Array.isArray(req.body.questions)) r.questions = req.body.questions.map(String).slice(0, 3);
    if (typeof req.body.headline === 'string') r.headline = req.body.headline;
  }
  store.save(); res.json({ ok: true });
}));
// Composite report: every player's quarter side by side, with the patterns across the room.
app.get('/api/admin/composite/:q', requireAdmin, wrap(async (req, res) => {
  const g = game(), q = Number(req.params.q);
  const all = g.teams.filter(t => !t.revoked);
  const players = all.map((t, idx) => ({ t, idx })).filter(({ t }) => t.history.some(h => h.q === q)).map(({ t, idx }) => {
    const v = R.quarterVisual(t, q, g), rep = tq(t, q).report || {};
    return { id: t.id, idx, name: t.name, town: townOf(t).name, startSales: t.state.startSales, headline: rep.headline || '', status: rep.status || 'none', fallback: !!tq(t, q).fallback,
      visual: { rm: v.rm, score: v.score, sales: v.sales, prevSales: v.prevSales, profit: v.profit, coinsSpent: v.coinsSpent, budget: v.budget, summary: v.summary, insights: { right: v.insights.right, fix: v.insights.fix, tips: v.insights.tips, activities: v.insights.activities, target: v.insights.target }, persona: v.persona, thinkBig: v.thinkBig, bigIdea: v.bigIdea, news: v.news, newSales: v.newSales } };
  });
  if (!players.length) throw new Error(`No player has finished quarter ${q} yet.`);
  res.json({ q, room: g.room[q] || null, players });
}));
app.get('/api/admin/room/:q', requireAdmin, (req, res) => {
  const g = game(); const q = Number(req.params.q);
  res.json({ q, text: g.room[q] || null, teams: R.roomVisual(g, q), news: newsCatalog(q) });
});
function newsCatalog(q) { const m = {}; for (const t of game().teams) for (const n of [...newsFor(t, q), ...(q >= 2 ? [{ ...C.FLASH_NEWS[q], scope: 'flash' }] : [])]) m[n.id] = { id: n.id, title: n.title, kind: n.kind, scope: n.scope, img: n.img }; return Object.values(m); }

app.post('/api/admin/quarter/publish', requireAdmin, wrap(async (req, res) => {
  const g = game(); const q = g.quarter;
  if (g.phase !== 'review') throw new Error('Resolve the quarter first.');
  const teams = g.teams.filter(t => !t.revoked && t.history.some(h => h.q === q));
  const late = teams.filter(t => !tq(t, q).report || tq(t, q).report.status === 'drafting');
  if (late.length && !req.body.force) throw new Error('Reports are still being written. Try again in a moment.');
  // Publish now: teams whose report is still being written get the built-in text.
  for (const t of late) tq(t, q).report = { status: 'draft', ...R.templateQuarterScript(R.quarterFacts(t, q)), clips: [], source: 'template', error: 'Published before Claude finished' };
  if (late.length && !g.room[q]) g.room[q] = { ...R.templateRoom(R.roomFacts(g, q)), status: 'draft' };
  const errors = [];
  await Promise.all(teams.map(async t => {
    const rep = tq(t, q).report;
    if (!req.body.skipVoice && Voice.sarvamKey(g.settings) && !(rep.clips || []).filter(Boolean).length) {
      const v = await Voice.speakAll(g.settings, rep.scenes, AUDIO_DIR); rep.clips = v.clips; rep.voiceError = v.error; if (v.error) errors.push(`${t.name}: ${v.error}`);
    }
    rep.status = 'published'; rep.publishedAt = new Date().toISOString();
  }));
  g.phase = 'published'; store.audit('admin', 'publish', `Q${q}`); store.save();
  res.json({ ok: true, voiceErrors: errors });
}));

// Year: films, profiles and the room film (after Q4).
app.post('/api/admin/year/draft', requireAdmin, wrap(async (req, res) => {
  const g = game();
  if (!(g.quarter === C.QUARTERS && g.phase === 'published')) throw new Error('Publish Q4 first.');
  const only = req.body && req.body.teamId;
  await Promise.all(g.teams.filter(t => !t.revoked && (!only || t.id === only)).map(async t => {
    const s = await AI.yearScript(g.settings, R.yearFacts(t));
    t.film = { status: 'draft', headline: s.headline, scenes: s.scenes, profile: s.profile, clips: [], source: s.source, error: s.error || null };
  }));
  if (!only) {
    const facts = { teams: g.teams.filter(t => !t.revoked).map(t => R.yearFacts(t)), sameParReveal: true };
    const s = await AI.roomFilmScript(g.settings, g, facts);
    g.roomFilm = { status: 'draft', headline: s.headline, scenes: s.scenes, clips: [], source: s.source };
  }
  store.audit('admin', 'draft year', only || 'all'); store.save(); res.json({ ok: true });
}));
app.post('/api/admin/film/:teamId', requireAdmin, wrap(async (req, res) => {
  const g = game(); const f = req.params.teamId === 'room' ? g.roomFilm : (g.teams.find(x => x.id === req.params.teamId) || {}).film;
  if (!f) throw new Error('Draft the year first.');
  const b = req.body || {};
  if (typeof b.headline === 'string') f.headline = b.headline;
  if (Array.isArray(b.scenes) && b.scenes.length === 5) { f.scenes = b.scenes.map(String); f.clips = []; }
  if (b.profile && Array.isArray(b.profile.strengths) && Array.isArray(b.profile.watchouts)) f.profile = { strengths: b.profile.strengths.map(String).slice(0, 3), watchouts: b.profile.watchouts.map(String).slice(0, 2) };
  if (b.voice) { const v = await Voice.speakAll(g.settings, f.scenes, AUDIO_DIR); f.clips = v.clips; f.voiceError = v.error; }
  if (b.publish) f.status = 'published';
  store.save(); res.json({ ok: true, voiceError: f.voiceError || null });
}));
app.get('/api/admin/roomfilm', requireAdmin, (req, res) => {
  const g = game();
  res.json({ film: g.roomFilm, teams: g.teams.filter(t => !t.revoked).map(t => ({ ...yearVisual(t), id: t.id })), quarters: [1, 2, 3, 4].map(q => R.roomVisual(g, q)) });
});

app.post('/api/admin/leaderboard', requireAdmin, (req, res) => { game().settings.showLeaderboard = !!req.body.show; store.save(); res.json({ ok: true }); });
app.post('/api/admin/reset', requireAdmin, (req, res) => {
  if (req.body.confirm !== 'RESET') return res.status(400).json({ error: 'Type RESET to confirm.' });
  // mode: 'quarters' clears results and keeps teams; 'teams' also removes the teams; 'fresh' also returns every setting to its default (AI and voice keys are kept)
  const mode = ['quarters', 'teams', 'fresh'].includes(req.body.mode) ? req.body.mode : (req.body.keepTeams ? 'quarters' : 'teams');
  const keepTeams = mode === 'quarters'; const old = game().teams;
  store.reset(mode !== 'fresh');
  store.audit('admin', 'reset', mode);
  if (keepTeams) for (const t of old) { const n = { id: t.id, name: t.name, passkey: t.passkey, townId: t.townId, members: [], quarters: {}, history: [], film: null }; n.state = E.initialState(townOf(n)); game().teams.push(n); }
  const ss = store.getSessions(), here = game().roomInfo.id;
  for (const [k, v] of Object.entries(ss)) if (v.kind === 'team' && v.roomId === here) delete ss[k];
  store.saveSessions(); store.saveNow(); res.json({ ok: true });
});
app.get('/api/admin/export', requireAdmin, (req, res) => {
  const g = game(); const { sessions, settings, ...rest } = g;
  res.setHeader('content-disposition', `attachment; filename="boundless-${fileSafe(g.roomInfo.name)}.json"`); res.json({ ...rest, settings: settingsView(settings) });
});
const fileSafe = x => String(x).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'room';

// ----------------------------------------------------------------------------- rooms (facilitator)
app.get('/api/admin/rooms', requireAdmin, (req, res) => res.json({ current: game().roomInfo.id, rooms: store.listRooms().map(roomSummary) }));
app.post('/api/admin/rooms', requireAdmin, (req, res) => {
  const name = String(req.body.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Give the room a name, for example "Room B – Hall 2".' });
  if (store.listRooms().length >= 20) return res.status(409).json({ error: 'There are already 20 rooms on this server.' });
  const g = store.createRoom(name, game()); // keys and voice settings are copied from the room you are in
  selectRoom(res, req, g.roomInfo.id);
  store.runInRoom(g.roomInfo.id, () => store.audit('admin', 'room created', g.roomInfo.name));
  res.json({ ok: true, room: roomSummary(g) });
});
app.post('/api/admin/rooms/select', requireAdmin, (req, res) => {
  const id = String(req.body.roomId || '');
  if (!store.hasRoom(id)) return res.status(404).json({ error: 'Room not found.' });
  selectRoom(res, req, id); res.json({ ok: true });
});
app.post('/api/admin/rooms/rename', requireAdmin, (req, res) => {
  const name = String(req.body.name || '').trim().slice(0, 60);
  if (!name) return res.status(400).json({ error: 'Enter a room name.' });
  game().roomInfo.name = name; store.audit('admin', 'room renamed', name); store.save(); res.json({ ok: true });
});
app.delete('/api/admin/rooms/:id', requireAdmin, (req, res) => {
  const g = store.get(req.params.id);
  if (!store.hasRoom(req.params.id)) return res.status(404).json({ error: 'Room not found.' });
  if (store.listRooms().length < 2) return res.status(409).json({ error: 'This is the only room. Reset it instead.' });
  if (g.quarter > 0) return res.status(409).json({ error: 'This room has played quarters. Export it first, then reset it before deleting.' });
  store.deleteRoom(req.params.id);
  if (req.cookies.bt_room === req.params.id) selectRoom(res, req, firstRoomId());
  res.json({ ok: true });
});
// Backup of every room in one file (API keys are left out). Restore puts rooms back by id.
app.get('/api/admin/backup', requireAdmin, (req, res) => {
  const blank = ({ claudeKey, sarvamKey, ...s }) => s;
  const out = { kind: 'boundless-backup', version: 2, at: new Date().toISOString(), rooms: store.listRooms().map(g => ({ ...g, settings: blank(g.settings) })) };
  res.setHeader('content-disposition', `attachment; filename="boundless-backup-${out.at.slice(0, 10)}.json"`); res.json(out);
});
app.post('/api/admin/restore', requireAdmin, express.json({ limit: '50mb' }), (req, res) => {
  const b = req.body || {};
  if (b.confirm !== 'RESTORE') return res.status(400).json({ error: 'Type RESTORE to confirm.' });
  const bk = b.backup || {};
  if (bk.kind !== 'boundless-backup' || !Array.isArray(bk.rooms) || bk.rooms.some(g => !g || !g.roomInfo || !g.roomInfo.id || !Array.isArray(g.teams)))
    return res.status(400).json({ error: 'That file is not a BOUNDLESS v2 backup.' });
  // A passkey must not end up in two rooms.
  const incoming = new Set(bk.rooms.map(g => g.roomInfo.id)); const seen = new Map();
  for (const g of store.listRooms()) if (!incoming.has(g.roomInfo.id)) for (const t of g.teams) seen.set(t.passkey, g.roomInfo.name);
  for (const g of bk.rooms) for (const t of g.teams) {
    if (seen.has(t.passkey)) return res.status(409).json({ error: `Passkey ${t.passkey} is used in two rooms (${seen.get(t.passkey)} and ${g.roomInfo.name}).` });
    seen.set(t.passkey, g.roomInfo.name);
  }
  for (const g of bk.rooms) {
    const old = store.hasRoom(g.roomInfo.id) ? store.get(g.roomInfo.id).settings : {};
    const { claudeKey, sarvamKey, ...settings } = { ...old, ...(g.settings || {}) };
    store.putRoom(g.roomInfo.id, { ...g, settings });
  }
  store.audit('admin', 'restore', `${bk.rooms.length} room(s)`);
  res.json({ ok: true, rooms: bk.rooms.length });
});

app.get('/healthz', (req, res) => res.json({ ok: true }));

if (require.main === module) {
  ready.then(() => app.listen(PORT, () => console.log(`BOUNDLESS v2 running on http://localhost:${PORT}  (admin: /admin.html)`)))
    .catch(e => { console.error('Could not load the saved games:', e.message); process.exit(1); });
  // Render sends SIGTERM before it restarts or spins down a service: write everything first.
  for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { store.close().finally(() => process.exit(0)); });
}
module.exports = { app, store, ready };
