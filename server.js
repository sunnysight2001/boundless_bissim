// BOUNDLESS – The Chocolate Brand Challenge: web server (player + admin APIs, static pages).
const express = require('express');
const cookieParser = require('cookie-parser');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const C = require('./src/config');
const Eng = require('./src/engine');
const store = require('./src/store');
const Reports = require('./src/reports');
const AI = require('./src/ai');

const PORT = Number(process.env.PORT || 3000);
const app = express();
app.set('trust proxy', 1);
const jsonSmall = express.json({ limit: '1mb' });
// A full backup can be larger than 1 MB, so the restore route parses its own body.
app.use((req, res, next) => (req.path === '/api/admin/restore' ? next() : jsonSmall(req, res, next)));
app.use(cookieParser());

// The current room comes from the request (see roomFor below); every route below works on that room only.
const game = () => store.get();

// ---------------------------------------------------------------- admin password
function adminPassword() {
  if (process.env.ADMIN_PASSWORD) return process.env.ADMIN_PASSWORD;
  const f = path.join(store.DATA_DIR, 'admin-password.txt');
  if (!fs.existsSync(f)) {
    const pw = randomCode(10);
    fs.writeFileSync(f, pw);
    console.log(`\n  No ADMIN_PASSWORD set. Generated admin password: ${pw}\n  (saved in ${f})\n`);
  }
  return fs.readFileSync(f, 'utf8').trim();
}
const ALPH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function randomCode(n) { const b = crypto.randomBytes(n); let s = ''; for (let i = 0; i < n; i++) s += ALPH[b[i] % ALPH.length]; return s; }
// Passkeys are unique across ALL rooms, so a passkey alone tells the server which room a player belongs to.
const passkeyInUse = k => store.listRooms().some(g => g.teams.some(t => t.passkey === k));
function newPasskey() { let k; do { k = `CHOC-${randomCode(4)}-${randomCode(4)}`; } while (passkeyInUse(k)); return k; }
adminPassword();

// ---------------------------------------------------------------- rooms
// Facilitator pages work on the room picked in the console (cookie bl_room).
// Player pages work on the room of the team they logged in to.
const ROOM_COOKIE = { sameSite: 'lax', maxAge: 1000 * 60 * 60 * 24 * 5 };
function firstRoomId() { return store.listRooms()[0].room.id; }
function roomFor(req) {
  if (req.path.startsWith('/api/admin')) {
    const r = req.cookies.bl_room;
    return r && store.hasRoom(r) ? r : firstRoomId();
  }
  const s = req.cookies.bl_team && store.getSessions()[req.cookies.bl_team];
  return s && s.kind === 'team' && store.hasRoom(s.roomId) ? s.roomId : firstRoomId();
}
app.use((req, res, next) => store.runInRoom(roomFor(req), next));
function roomSummary(g) {
  return { id: g.room.id, name: g.room.name, status: g.status, currentRound: g.currentRound, teams: g.teams.filter(t => !t.revoked).length, createdAt: g.room.createdAt };
}

// ---------------------------------------------------------------- sessions
function createSession(res, data) {
  const token = crypto.randomBytes(24).toString('hex');
  store.getSessions()[token] = { ...data, ...(data.kind === 'team' ? { roomId: game().room.id } : {}), createdAt: Date.now() };
  store.saveSessions();
  res.cookie(data.kind === 'admin' ? 'bl_admin' : 'bl_team', token, { httpOnly: true, sameSite: 'lax', secure: !!(res.req && res.req.secure), maxAge: 1000 * 60 * 60 * 24 * 5 });
}
function sessionFrom(req, kind) {
  const token = req.cookies[kind === 'admin' ? 'bl_admin' : 'bl_team'];
  const s = token && store.getSessions()[token];
  return s && s.kind === kind ? { token, ...s } : null;
}
function requireAdmin(req, res, next) {
  const s = sessionFrom(req, 'admin');
  if (!s) return res.status(401).json({ error: 'Admin login required.' });
  req.admin = s; next();
}
function requireTeam(req, res, next) {
  const s = sessionFrom(req, 'team');
  const team = s && game().teams.find(t => t.id === s.teamId);
  if (!s || !team || team.revoked) return res.status(401).json({ error: 'Please log in with your team passkey.' });
  req.team = team; req.member = s.member;
  const m = team.members.find(x => x.name === s.member);
  if (m) m.lastSeen = new Date().toISOString();
  next();
}

const attempts = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const a = (attempts.get(ip) || []).filter(t => now - t < 60000);
  a.push(now); attempts.set(ip, a);
  return a.length > 15;
}

// ---------------------------------------------------------------- helpers
function teamRound(team, r) { team.rounds[r] = team.rounds[r] || { proposals: [], locked: null, result: null, report: null }; return team.rounds[r]; }
function currentEvent() { const g = game(); return g.currentRound ? C.EVENTS[g.eventSchedule[g.currentRound]] : null; }
function publicStateSummary(team) {
  const s = team.state;
  return {
    budget: s.budget, capacity: s.capacity, cash: s.cash, inventory: s.inventory, expectedSales: s.expectedSales,
    launched: s.launched.map(id => (C.INNOVATIONS.find(i => i.id === id) || {}).name), launchedIds: s.launched,
    pendingInnovation: s.pendingInnovation ? { ...s.pendingInnovation, name: C.INNOVATIONS.find(i => i.id === s.pendingInnovation.id).name } : null,
    lastMessage: s.lastMessage, lastPromo: s.lastPromo, skuRoles: s.skuRoles, costs: Eng.oneOffCosts(s),
  };
}
function sanitizeDecision(d) {
  // keep only known keys, strings trimmed
  const notes = {};
  for (const k of ['strategy', 'evidence', 'stop', 'competitorResponse', 'risk', 'rationale', 'roadmap30', 'roadmap60', 'roadmap90']) {
    if (d.notes && typeof d.notes[k] === 'string') notes[k] = d.notes[k].slice(0, 2000);
  }
  return { ...d, notes };
}
function scoreRow(team) {
  const last = team.state.history[team.state.history.length - 1];
  const lead = Eng.leadershipScore(team.ratings);
  return {
    teamId: team.id, team: team.name, territory: team.territoryId,
    business: last ? last.scores.total : null, leadership: lead,
    growth: last ? last.scores.metrics.growth : null, share: last ? last.market.share : team.state.baseline.share,
    netRevenue: last ? last.finance.netRevenue : team.state.baseline.netRevenue, operatingResult: last ? last.finance.operatingResult : team.state.baseline.operatingResult,
    cash: last ? last.finance.closingCash : team.state.cash, parts: last ? last.scores.parts : null,
  };
}
function publishedRounds(team) {
  return Object.entries(team.rounds).filter(([, r]) => r.report && r.report.status === 'published').map(([n]) => Number(n)).sort((a, b) => a - b);
}

// ---------------------------------------------------------------- static + meta
app.use(express.static(path.join(__dirname, 'public')));
app.get('/api/meta', (req, res) => {
  res.json({
    gameName: game().settings.gameName, engineVersion: C.ENGINE_VERSION, rounds: C.ROUNDS,
    segments: C.SEGMENTS, skus: C.SKUS, channels: C.CHANNELS, channelAffinity: C.CHANNEL_AFFINITY, media: C.MEDIA, messages: C.MESSAGES,
    innovations: C.INNOVATIONS, research: C.RESEARCH, skuRoles: C.SKU_ROLES, priceChangeOptions: C.COEF.priceChangeOptions, promoOptions: C.COEF.promoOptions,
    businessWeights: C.BUSINESS_WEIGHTS, leadershipWeights: C.LEADERSHIP_WEIGHTS, territories: C.TERRITORIES.map(t => ({ id: t.id, name: t.name })),
    events: Object.values(C.EVENTS).map(e => ({ id: e.id, title: e.title, text: e.text })),
  });
});

// ---------------------------------------------------------------- player API
app.post('/api/login', (req, res) => {
  if (rateLimited(req.ip)) return res.status(429).json({ error: 'Too many attempts. Wait a minute and try again.' });
  const passkey = String(req.body.passkey || '').trim().toUpperCase();
  const name = String(req.body.name || '').trim().replace(/\s+/g, ' ').slice(0, 40);
  if (!name) return res.status(400).json({ error: 'Enter your name.' });
  const room = store.listRooms().find(g => g.teams.some(t => t.passkey === passkey && !t.revoked));
  if (!room) return res.status(401).json({ error: 'That passkey is not valid. Check it with your facilitator.' });
  store.runInRoom(room.room.id, () => {
  const team = room.teams.find(t => t.passkey === passkey && !t.revoked);
  let m = team.members.find(x => x.name.toLowerCase() === name.toLowerCase());
  if (!m) { m = { name, joinedAt: new Date().toISOString() }; team.members.push(m); }
  m.lastSeen = new Date().toISOString();
  createSession(res, { kind: 'team', teamId: team.id, member: m.name });
  store.audit(`${team.name}/${m.name}`, 'login', team.passkey);
  res.json({ ok: true });
  });
});
app.post('/api/logout', (req, res) => {
  const t = req.cookies.bl_team; if (t) delete store.getSessions()[t];
  res.clearCookie('bl_team'); store.saveSessions(); res.json({ ok: true });
});

app.get('/api/me', requireTeam, (req, res) => {
  const g = game(); const team = req.team;
  const r = g.currentRound;
  const tr = r ? teamRound(team, r) : null;
  const ev = currentEvent();
  const pubs = publishedRounds(team);
  res.json({
    member: req.member, team: { id: team.id, name: team.name, territoryId: team.territoryId, members: team.members.map(m => ({ name: m.name, lastSeen: m.lastSeen })) },
    game: { room: g.room.name, status: g.status, round: r, roundInfo: r ? C.ROUNDS[r - 1] : null, deadline: g.deadline, event: ev ? { id: ev.id, title: ev.title, text: ev.text } : null, showLeaderboard: g.settings.showLeaderboard, totalRounds: C.TOTAL_ROUNDS },
    dossier: Eng.dossier(team.state),
    state: publicStateSummary(team),
    defaultDecision: Eng.defaultDecision(team.state),
    proposals: tr ? tr.proposals.map(p => ({ id: p.id, member: p.member, submittedAt: p.submittedAt, spend: p.spend, valid: p.valid, errors: p.errors, warnings: p.warnings, decision: p.decision })) : [],
    locked: tr && tr.locked ? { by: tr.locked.by, at: tr.locked.at, fromProposal: tr.locked.fromProposal, decision: tr.locked.decision } : null,
    publishedRounds: pubs,
    leaderboard: g.settings.showLeaderboard ? g.teams.filter(t => !t.revoked).map(t => {
      const pr = publishedRounds(t); const lastPub = pr[pr.length - 1];
      const rs = lastPub ? t.rounds[lastPub].result : null;
      return { team: t.name, territory: t.territoryId, business: rs ? rs.scores.total : null, round: lastPub || 0 };
    }).sort((a, b) => (b.business || 0) - (a.business || 0)) : null,
  });
});

app.post('/api/validate', requireTeam, (req, res) => {
  const v = Eng.validateDecision(req.team.state, sanitizeDecision(req.body.decision || {}));
  res.json({ ok: v.ok, errors: v.errors, warnings: v.warnings, spend: v.spend });
});

app.post('/api/proposal', requireTeam, (req, res) => {
  const g = game();
  if (g.status !== 'open') return res.status(409).json({ error: 'Decisions are not open right now.' });
  const tr = teamRound(req.team, g.currentRound);
  if (tr.locked) return res.status(409).json({ error: 'Your team has already locked its decision for this round.' });
  const raw = sanitizeDecision(req.body.decision || {});
  const v = Eng.validateDecision(req.team.state, raw);
  const existing = tr.proposals.find(p => p.member === req.member);
  const p = { id: existing ? existing.id : crypto.randomBytes(6).toString('hex'), member: req.member, submittedAt: new Date().toISOString(), decision: v.decision, spend: v.spend, valid: v.ok, errors: v.errors, warnings: v.warnings };
  if (existing) Object.assign(existing, p); else tr.proposals.push(p);
  store.audit(`${req.team.name}/${req.member}`, 'proposal', { round: g.currentRound, valid: v.ok, spend: v.spend });
  res.json({ ok: true, valid: v.ok, errors: v.errors, warnings: v.warnings, spend: v.spend });
});

app.post('/api/lock', requireTeam, (req, res) => {
  const g = game();
  if (g.status !== 'open') return res.status(409).json({ error: 'Decisions are not open right now.' });
  const tr = teamRound(req.team, g.currentRound);
  if (tr.locked) return res.status(409).json({ error: 'Already locked.' });
  const p = tr.proposals.find(x => x.id === req.body.proposalId);
  if (!p) return res.status(404).json({ error: 'Proposal not found.' });
  const v = Eng.validateDecision(req.team.state, p.decision);
  if (!v.ok) return res.status(400).json({ error: 'This proposal has errors and cannot be locked: ' + v.errors.join(' ') });
  tr.locked = { decision: v.decision, by: req.member, at: new Date().toISOString(), fromProposal: p.member };
  store.audit(`${req.team.name}/${req.member}`, 'lock', { round: g.currentRound, fromProposal: p.member });
  res.json({ ok: true });
});

app.get('/api/report/:round', requireTeam, (req, res) => {
  const r = Number(req.params.round);
  const tr = req.team.rounds[r];
  if (!tr || !tr.report || tr.report.status !== 'published') return res.status(404).json({ error: 'This report has not been published yet.' });
  res.json({ round: r, narrative: tr.report.narrative, result: tr.result, decision: tr.result.decisionUsed, ratings: (req.team.ratings || {})[r] || null, adminNote: tr.report.adminNote || '' });
});

// ---------------------------------------------------------------- admin API
app.post('/api/admin/login', (req, res) => {
  if (rateLimited(req.ip)) return res.status(429).json({ error: 'Too many attempts. Wait a minute.' });
  const ok = String(req.body.password || '') === adminPassword();
  if (!ok) return res.status(401).json({ error: 'Wrong admin password.' });
  createSession(res, { kind: 'admin' });
  // Remember which room this facilitator is in, so it stays the same across restarts.
  const r = req.cookies.bl_room;
  if (!r || !store.hasRoom(r)) selectRoom(res, game().room.id);
  store.audit('admin', 'login', '');
  res.json({ ok: true });
});
app.post('/api/admin/logout', (req, res) => {
  const t = req.cookies.bl_admin; if (t) delete store.getSessions()[t];
  res.clearCookie('bl_admin'); store.saveSessions(); res.json({ ok: true });
});

function adminSettingsView(s) {
  const mask = k => (k ? `••••${k.slice(-4)}` : '');
  return { ...s, claudeKey: mask(s.claudeKey), geminiKey: mask(s.geminiKey), claudeKeyFromEnv: !!process.env.ANTHROPIC_API_KEY, geminiKeyFromEnv: !!process.env.GEMINI_API_KEY };
}

app.get('/api/admin/overview', requireAdmin, (req, res) => {
  const g = game(); const r = g.currentRound;
  res.json({
    room: { id: g.room.id, name: g.room.name }, rooms: store.listRooms().map(roomSummary), storage: store.usingDatabase ? 'database' : 'files',
    status: g.status, currentRound: r, deadline: g.deadline, eventSchedule: g.eventSchedule, settings: adminSettingsView(g.settings),
    teams: g.teams.map(t => {
      const tr = r ? t.rounds[r] : null;
      return {
        id: t.id, name: t.name, passkey: t.passkey, territoryId: t.territoryId, revoked: !!t.revoked, createdAt: t.createdAt,
        members: t.members, proposals: tr ? tr.proposals.length : 0, locked: !!(tr && tr.locked), lockedBy: tr && tr.locked ? tr.locked.by : null,
        reportStatus: tr && tr.report ? tr.report.status : null, budget: t.state.budget, score: scoreRow(t),
        roundsReport: Object.fromEntries(Object.entries(t.rounds).map(([n, x]) => [n, x.report ? x.report.status : (x.result ? 'none' : null)])),
      };
    }),
    leaderboard: g.teams.filter(t => !t.revoked).map(scoreRow).sort((a, b) => (b.business || 0) - (a.business || 0)),
  });
});

app.post('/api/admin/passkeys', requireAdmin, (req, res) => {
  const g = game();
  const n = Math.max(1, Math.min(30, Number(req.body.count) || 1));
  const created = [];
  for (let i = 0; i < n; i++) {
    const idx = g.teams.length;
    const territory = C.TERRITORIES[idx % C.TERRITORIES.length].id;
    const team = { id: crypto.randomBytes(5).toString('hex'), name: `Team ${idx + 1}`, passkey: newPasskey(), territoryId: territory, createdAt: new Date().toISOString(), members: [], rounds: {}, ratings: {}, state: Eng.initialState(territory) };
    // Teams added mid-game join at the current round with a fresh territory.
    team.joinedRound = g.currentRound;
    g.teams.push(team); created.push({ id: team.id, name: team.name, passkey: team.passkey, territoryId: territory });
  }
  store.audit('admin', 'passkeys', { count: n });
  res.json({ ok: true, created });
});

app.patch('/api/admin/team/:id', requireAdmin, (req, res) => {
  const g = game(); const t = g.teams.find(x => x.id === req.params.id);
  if (!t) return res.status(404).json({ error: 'Team not found.' });
  if (typeof req.body.name === 'string' && req.body.name.trim()) t.name = req.body.name.trim().slice(0, 40);
  if (req.body.territoryId && req.body.territoryId !== t.territoryId) {
    if (t.state.history.length) return res.status(409).json({ error: 'Territory cannot change after a round has been played.' });
    if (!C.TERRITORIES.find(x => x.id === req.body.territoryId)) return res.status(400).json({ error: 'Unknown territory.' });
    t.territoryId = req.body.territoryId; t.state = Eng.initialState(t.territoryId);
  }
  if (typeof req.body.revoked === 'boolean') t.revoked = req.body.revoked;
  if (req.body.regeneratePasskey) t.passkey = newPasskey();
  if (req.body.removeMember) t.members = t.members.filter(m => m.name !== req.body.removeMember);
  store.audit('admin', 'team-update', { team: t.name, changes: Object.keys(req.body) });
  res.json({ ok: true, team: { id: t.id, name: t.name, passkey: t.passkey, territoryId: t.territoryId, revoked: !!t.revoked } });
});

app.delete('/api/admin/team/:id', requireAdmin, (req, res) => {
  const g = game(); const t = g.teams.find(x => x.id === req.params.id);
  if (!t) return res.status(404).json({ error: 'Team not found.' });
  if (t.state.history.length) return res.status(409).json({ error: 'This team has played rounds. Revoke its passkey instead of deleting.' });
  g.teams = g.teams.filter(x => x !== t);
  const S = store.getSessions();
  for (const [k, s] of Object.entries(S)) if (s.teamId === t.id) delete S[k];
  store.saveSessions();
  store.audit('admin', 'team-delete', t.name);
  res.json({ ok: true });
});

app.post('/api/admin/event', requireAdmin, (req, res) => {
  const g = game(); const r = Number(req.body.round); const id = req.body.eventId;
  if (!C.EVENTS[id]) return res.status(400).json({ error: 'Unknown event.' });
  if (r < 1 || r > C.TOTAL_ROUNDS) return res.status(400).json({ error: 'Bad round.' });
  if (r < g.currentRound || (r === g.currentRound && g.status !== 'setup')) return res.status(409).json({ error: 'That round has already been revealed; events cannot change after reveal.' });
  g.eventSchedule[r] = id;
  store.audit('admin', 'event-set', { round: r, event: id });
  res.json({ ok: true });
});

app.post('/api/admin/round/open', requireAdmin, (req, res) => {
  const g = game();
  if (!['setup', 'resolved'].includes(g.status)) return res.status(409).json({ error: `Cannot open a round while status is "${g.status}".` });
  if (g.currentRound >= C.TOTAL_ROUNDS) return res.status(409).json({ error: 'All rounds have been played.' });
  if (!g.teams.filter(t => !t.revoked).length) return res.status(409).json({ error: 'Create at least one team passkey first.' });
  g.currentRound += 1; g.status = 'open';
  const mins = Number(req.body.minutes || 0);
  g.deadline = mins > 0 ? new Date(Date.now() + mins * 60000).toISOString() : null;
  for (const t of g.teams) teamRound(t, g.currentRound);
  store.audit('admin', 'round-open', { round: g.currentRound, event: g.eventSchedule[g.currentRound] });
  res.json({ ok: true, round: g.currentRound });
});

app.post('/api/admin/round/deadline', requireAdmin, (req, res) => {
  const g = game(); const mins = Number(req.body.minutes || 0);
  g.deadline = mins > 0 ? new Date(Date.now() + mins * 60000).toISOString() : null;
  store.save(); res.json({ ok: true, deadline: g.deadline });
});

app.post('/api/admin/round/close', requireAdmin, (req, res) => {
  const g = game();
  if (g.status !== 'open') return res.status(409).json({ error: 'No open round.' });
  g.status = 'closed'; g.deadline = null;
  store.audit('admin', 'round-close', { round: g.currentRound });
  res.json({ ok: true });
});
app.post('/api/admin/round/reopen', requireAdmin, (req, res) => {
  const g = game();
  if (g.status !== 'closed') return res.status(409).json({ error: 'Round is not closed.' });
  g.status = 'open';
  store.audit('admin', 'round-reopen', { round: g.currentRound });
  res.json({ ok: true });
});

app.post('/api/admin/team/:id/unlock', requireAdmin, (req, res) => {
  const g = game(); const t = g.teams.find(x => x.id === req.params.id);
  if (!t) return res.status(404).json({ error: 'Team not found.' });
  if (!['open', 'closed'].includes(g.status)) return res.status(409).json({ error: 'Only an open or closed (unresolved) round can be unlocked.' });
  const tr = teamRound(t, g.currentRound);
  tr.locked = null;
  store.audit('admin', 'unlock', { team: t.name, round: g.currentRound });
  res.json({ ok: true });
});

app.post('/api/admin/round/resolve', requireAdmin, async (req, res) => {
  const g = game();
  if (!['open', 'closed'].includes(g.status)) return res.status(409).json({ error: 'No round to resolve.' });
  const r = g.currentRound; const eventId = g.eventSchedule[r];
  const summary = [];
  for (const t of g.teams) {
    if (t.revoked) continue;
    const tr = teamRound(t, r);
    let decision, source;
    if (tr.locked) { decision = tr.locked.decision; source = `locked by ${tr.locked.by}`; }
    else {
      const valid = [...tr.proposals].filter(p => p.valid).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))[0];
      if (valid) { decision = valid.decision; source = `latest valid proposal (${valid.member}) – not locked`; }
      else { decision = Eng.defaultDecision(t.state); source = 'no valid submission – status-quo plan used'; }
    }
    const out = Eng.resolveRound(t.state, decision, r, eventId);
    out.result.decisionSource = source;
    t.state = out.state;
    tr.result = out.result;
    tr.report = { status: 'draft', narrative: Reports.templateNarrative(t, r), source: 'template', generatedAt: new Date().toISOString() };
    summary.push({ team: t.name, source, score: out.result.scores.total });
  }
  g.status = r >= C.TOTAL_ROUNDS ? 'finished' : 'resolved';
  g.deadline = null;
  store.audit('admin', 'round-resolve', { round: r, engine: C.ENGINE_VERSION, summary });
  res.json({ ok: true, summary });
  if (g.settings.autoDraftOnResolve && AI.keyFor(g.settings, g.settings.aiProvider)) {
    for (const t of g.teams.filter(x => !x.revoked)) draftAI(t, r, g.settings.aiProvider).catch(() => {});
  }
});

async function draftAI(team, r, provider) {
  const tr = team.rounds[r];
  tr.report.aiStatus = 'generating'; store.save();
  try {
    const out = await AI.generateNarrative(game().settings, provider, team, r);
    if (tr.report.status === 'published' && tr.report.source === 'admin') { tr.report.aiStatus = null; return; }
    tr.report = { ...tr.report, narrative: out.text, source: `ai:${out.provider}`, model: out.model, generatedAt: new Date().toISOString(), aiStatus: null, aiError: null };
    store.audit('ai', 'report-draft', { team: team.name, round: r, provider: out.provider, model: out.model });
  } catch (e) {
    tr.report.aiStatus = null; tr.report.aiError = e.message; store.save();
    throw e;
  }
}

app.get('/api/admin/team/:id/round/:r', requireAdmin, (req, res) => {
  const t = game().teams.find(x => x.id === req.params.id);
  if (!t) return res.status(404).json({ error: 'Team not found.' });
  const r = Number(req.params.r); const tr = t.rounds[r];
  res.json({ team: { id: t.id, name: t.name, territoryId: t.territoryId, members: t.members }, round: r, data: tr || null, ratings: (t.ratings || {})[r] || null, dossier: Eng.dossier(t.state), state: publicStateSummary(t) });
});

app.post('/api/admin/report/:id/:r/generate', requireAdmin, async (req, res) => {
  const t = game().teams.find(x => x.id === req.params.id); const r = Number(req.params.r);
  if (!t || !t.rounds[r] || !t.rounds[r].result) return res.status(404).json({ error: 'No result for that round yet.' });
  try { await draftAI(t, r, req.body.provider); res.json({ ok: true, report: t.rounds[r].report }); }
  catch (e) { res.status(502).json({ error: e.message }); }
});
app.post('/api/admin/report/:id/:r/template', requireAdmin, (req, res) => {
  const t = game().teams.find(x => x.id === req.params.id); const r = Number(req.params.r);
  if (!t || !t.rounds[r] || !t.rounds[r].result) return res.status(404).json({ error: 'No result for that round yet.' });
  t.rounds[r].report = { ...t.rounds[r].report, narrative: Reports.templateNarrative(t, r), source: 'template', generatedAt: new Date().toISOString() };
  store.save(); res.json({ ok: true, report: t.rounds[r].report });
});
app.put('/api/admin/report/:id/:r', requireAdmin, (req, res) => {
  const t = game().teams.find(x => x.id === req.params.id); const r = Number(req.params.r);
  if (!t || !t.rounds[r] || !t.rounds[r].report) return res.status(404).json({ error: 'No report draft.' });
  const rep = t.rounds[r].report;
  if (typeof req.body.narrative === 'string') { rep.narrative = req.body.narrative.slice(0, 20000); rep.source = rep.source.startsWith('ai') ? rep.source + '+edited' : 'admin'; }
  if (typeof req.body.adminNote === 'string') rep.adminNote = req.body.adminNote.slice(0, 2000);
  rep.editedAt = new Date().toISOString();
  store.audit('admin', 'report-edit', { team: t.name, round: r });
  res.json({ ok: true, report: rep });
});
app.post('/api/admin/report/:id/:r/publish', requireAdmin, (req, res) => {
  const t = game().teams.find(x => x.id === req.params.id); const r = Number(req.params.r);
  if (!t || !t.rounds[r] || !t.rounds[r].report) return res.status(404).json({ error: 'No report draft.' });
  t.rounds[r].report.status = req.body.unpublish ? 'draft' : 'published';
  t.rounds[r].report.publishedAt = new Date().toISOString();
  store.audit('admin', req.body.unpublish ? 'report-unpublish' : 'report-publish', { team: t.name, round: r });
  res.json({ ok: true });
});
app.post('/api/admin/reports/publish-all', requireAdmin, (req, res) => {
  const g = game(); const r = Number(req.body.round || g.currentRound); let n = 0;
  for (const t of g.teams) { const tr = t.rounds[r]; if (tr && tr.report && tr.report.status !== 'published') { tr.report.status = 'published'; tr.report.publishedAt = new Date().toISOString(); n++; } }
  store.audit('admin', 'report-publish-all', { round: r, count: n });
  res.json({ ok: true, published: n });
});
app.post('/api/admin/reports/generate-all', requireAdmin, async (req, res) => {
  const g = game(); const r = Number(req.body.round || g.currentRound);
  const teams = g.teams.filter(t => !t.revoked && t.rounds[r] && t.rounds[r].result);
  const results = await Promise.allSettled(teams.map(t => draftAI(t, r, req.body.provider)));
  res.json({ ok: true, done: results.filter(x => x.status === 'fulfilled').length, failed: results.filter(x => x.status === 'rejected').map(x => x.reason.message) });
});

app.post('/api/admin/ratings/:id/:r', requireAdmin, (req, res) => {
  const t = game().teams.find(x => x.id === req.params.id); const r = Number(req.params.r);
  if (!t) return res.status(404).json({ error: 'Team not found.' });
  const rt = {};
  for (const w of C.LEADERSHIP_WEIGHTS) { const v = Number((req.body.ratings || {})[w.id]); if (v >= 1 && v <= 5) rt[w.id] = v; }
  if (typeof (req.body.ratings || {}).comment === 'string') rt.comment = req.body.ratings.comment.slice(0, 1000);
  t.ratings = t.ratings || {}; t.ratings[r] = rt;
  store.audit('admin', 'ratings', { team: t.name, round: r });
  res.json({ ok: true, leadership: Eng.leadershipScore(t.ratings) });
});

app.post('/api/admin/settings', requireAdmin, (req, res) => {
  const s = game().settings; const b = req.body || {};
  for (const k of ['gameName', 'claudeModel', 'geminiModel']) if (typeof b[k] === 'string' && b[k].trim()) s[k] = b[k].trim().slice(0, 100);
  if (['claude', 'gemini'].includes(b.aiProvider)) s.aiProvider = b.aiProvider;
  if (typeof b.showLeaderboard === 'boolean') s.showLeaderboard = b.showLeaderboard;
  if (typeof b.autoDraftOnResolve === 'boolean') s.autoDraftOnResolve = b.autoDraftOnResolve;
  if (typeof b.claudeKey === 'string' && !b.claudeKey.startsWith('••••')) s.claudeKey = b.claudeKey.trim();
  if (typeof b.geminiKey === 'string' && !b.geminiKey.startsWith('••••')) s.geminiKey = b.geminiKey.trim();
  store.audit('admin', 'settings', Object.keys(b).filter(k => !k.endsWith('Key')));
  res.json({ ok: true, settings: adminSettingsView(s) });
});
app.post('/api/admin/settings/test', requireAdmin, async (req, res) => {
  try { const out = await AI.testConnection(game().settings, req.body.provider); res.json({ ok: true, model: out.model, reply: out.text.slice(0, 80) }); }
  catch (e) { res.status(502).json({ error: e.message }); }
});

app.get('/api/admin/export', requireAdmin, (req, res) => {
  const g = game();
  const data = { room: g.room, exportedAt: new Date().toISOString(), engineVersion: C.ENGINE_VERSION, status: g.status, currentRound: g.currentRound, eventSchedule: g.eventSchedule,
    teams: g.teams.map(t => ({ name: t.name, passkey: t.passkey, territoryId: t.territoryId, members: t.members, ratings: t.ratings, rounds: t.rounds, baseline: t.state.baseline })), audit: g.audit };
  res.setHeader('Content-Disposition', `attachment; filename="boundless-export-${fileSafe(g.room.name)}-${Date.now()}.json"`);
  res.json(data);
});
app.get('/api/admin/export.csv', requireAdmin, (req, res) => {
  const g = game();
  // Same columns, in the same order, as the single-room version; Room is added at the end.
  const rows = [['Team', 'Territory', 'Round', 'Decision source', 'Net revenue', 'Operating result', 'Closing cash', 'Share', 'Fill rate', 'Business score', ...C.BUSINESS_WEIGHTS.map(w => w.label), 'Leadership (round)', 'Room']];
  for (const t of g.teams) for (const [r, tr] of Object.entries(t.rounds)) {
    if (!tr.result) continue; const x = tr.result;
    const lr = (t.ratings || {})[r]; const lscore = lr ? Eng.leadershipScore({ [r]: lr }) : '';
    rows.push([t.name, t.territoryId, r, x.decisionSource || '', x.finance.netRevenue, x.finance.operatingResult, x.finance.closingCash, x.market.share, x.supply.fillRate, x.scores.total, ...C.BUSINESS_WEIGHTS.map(w => x.scores.parts[w.id]), lscore, g.room.name]);
  }
  const csv = rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  res.setHeader('Content-Type', 'text/csv'); res.setHeader('Content-Disposition', `attachment; filename="boundless-results-${fileSafe(g.room.name)}-${Date.now()}.csv"`);
  res.send(csv);
});
app.get('/api/admin/passkeys.csv', requireAdmin, (req, res) => {
  const g = game();
  const rows = [['Team', 'Territory', 'Passkey', 'Status', 'Room'], ...g.teams.map(t => [t.name, t.territoryId, t.passkey, t.revoked ? 'revoked' : 'active', g.room.name])];
  res.setHeader('Content-Type', 'text/csv'); res.setHeader('Content-Disposition', `attachment; filename="boundless-passkeys-${fileSafe(g.room.name)}.csv"`);
  res.send(rows.map(r => r.map(v => `"${v}"`).join(',')).join('\n'));
});

// ---------------------------------------------------------------- rooms (admin)
// Each room is a separate game with its own teams, rounds, scores and leaderboard.
const fileSafe = s => String(s || 'room').replace(/[^A-Za-z0-9_-]+/g, '-').slice(0, 40);
function selectRoom(res, id) { res.cookie('bl_room', id, ROOM_COOKIE); }

app.get('/api/admin/rooms', requireAdmin, (req, res) => {
  res.json({ current: game().room.id, rooms: store.listRooms().map(roomSummary) });
});
app.post('/api/admin/rooms', requireAdmin, (req, res) => {
  const name = String(req.body.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Give the room a name, for example "Room B – Hall 2".' });
  if (store.listRooms().length >= 20) return res.status(409).json({ error: 'There are already 20 rooms on this server.' });
  const g = store.createRoom(name, game()); // AI settings and keys are copied from the room you are in
  selectRoom(res, g.room.id);
  store.runInRoom(g.room.id, () => store.audit('admin', 'room-create', g.room.name));
  res.json({ ok: true, room: roomSummary(g) });
});
app.post('/api/admin/rooms/select', requireAdmin, (req, res) => {
  const id = String(req.body.roomId || '');
  if (!store.hasRoom(id)) return res.status(404).json({ error: 'Room not found.' });
  selectRoom(res, id);
  res.json({ ok: true });
});
app.patch('/api/admin/room', requireAdmin, (req, res) => {
  const name = String(req.body.name || '').trim().slice(0, 60);
  if (!name) return res.status(400).json({ error: 'Enter a room name.' });
  game().room.name = name;
  store.audit('admin', 'room-rename', name);
  res.json({ ok: true });
});
app.delete('/api/admin/rooms/:id', requireAdmin, (req, res) => {
  const id = req.params.id;
  if (!store.hasRoom(id)) return res.status(404).json({ error: 'Room not found.' });
  if (store.listRooms().length < 2) return res.status(409).json({ error: 'This is the only room, so it cannot be deleted.' });
  if (store.get(id).teams.some(t => t.state.history.length)) return res.status(409).json({ error: 'Rounds have been played in this room. Export it and use Reset instead of deleting.' });
  store.deleteRoom(id);
  res.json({ ok: true });
});

// ---------------------------------------------------------------- backup & restore (all rooms)
// A complete copy of every room, so a game can be carried to another server or restored after a wipe.
// API keys are left out of the file; a restore keeps the keys already on the server.
app.get('/api/admin/backup', requireAdmin, (req, res) => {
  const rooms = store.listRooms().map(g => ({ ...g, settings: { ...g.settings, claudeKey: '', geminiKey: '' } }));
  res.setHeader('Content-Disposition', `attachment; filename="boundless-backup-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json"`);
  res.json({ kind: 'boundless-backup', version: 1, engineVersion: C.ENGINE_VERSION, exportedAt: new Date().toISOString(), rooms });
});
app.post('/api/admin/restore', express.json({ limit: '50mb' }), (req, res, next) => store.runInRoom(roomFor(req), next), requireAdmin, (req, res) => {
  const b = req.body && req.body.backup;
  if (req.body.confirm !== 'RESTORE') return res.status(400).json({ error: 'Type RESTORE to confirm.' });
  if (!b || b.kind !== 'boundless-backup' || !Array.isArray(b.rooms)) return res.status(400).json({ error: 'That file is not a BOUNDLESS backup.' });
  const valid = b.rooms.filter(g => g && g.room && /^[A-Za-z0-9_-]{1,20}$/.test(g.room.id) && Array.isArray(g.teams));
  if (!valid.length) return res.status(400).json({ error: 'The backup has no rooms in it.' });
  // A passkey must not end up in two rooms. Check everything before changing anything.
  const ids = new Set(valid.map(g => g.room.id));
  const others = store.listRooms().filter(o => !ids.has(o.room.id)).concat(valid);
  for (const g of valid) for (const t of g.teams) {
    if (others.some(o => (o.room.id !== g.room.id) && o.teams.some(x => x.passkey === t.passkey))) return res.status(409).json({ error: `Passkey ${t.passkey} is already used in another room. Nothing was restored.` });
  }
  const restored = [];
  for (const g of valid) {
    const id = g.room.id;
    const old = store.hasRoom(id) ? store.get(id) : null;
    if (old) g.settings = { ...g.settings, claudeKey: old.settings.claudeKey, geminiKey: old.settings.geminiKey };
    store.putRoom(id, g);
    store.runInRoom(id, () => store.audit('admin', 'restore', { from: b.exportedAt }));
    restored.push(g.room.name);
  }
  res.json({ ok: true, restored });
});

app.post('/api/admin/reset', requireAdmin, (req, res) => {
  if (req.body.confirm !== 'RESET') return res.status(400).json({ error: 'Type RESET to confirm.' });
  // Resets this room only. Other rooms are untouched.
  const roomId = game().room.id;
  const S = store.getSessions();
  for (const [k, s] of Object.entries(S)) if (s.kind === 'team' && s.roomId === roomId) delete S[k];
  store.saveSessions();
  store.reset(true);
  store.audit('admin', 'reset', 'Room reset; settings kept.');
  res.json({ ok: true });
});

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html')));
app.get('/play', (req, res) => res.sendFile(path.join(__dirname, 'public', 'play.html')));

store.load().then(() => {
  app.listen(PORT, () => console.log(`BOUNDLESS running on http://localhost:${PORT}  (admin: /admin)`));
}).catch(e => { console.error('Could not load game data:', e.message); process.exit(1); });

// Save anything pending before the process stops (Render sends SIGTERM on restart and on free-tier spin-down).
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => { store.close().catch(e => console.error(e)).finally(() => process.exit(0)); });
}
