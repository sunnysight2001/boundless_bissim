// Rooms test: two facilitators run two rooms on one server at different speeds; scores stay separate,
// everything survives a restart, and reset, backup and restore touch only what they should.
// Uses files by default; set DATABASE_URL to run the same checks against Postgres.
const { spawn } = require('child_process');
const os = require('os'); const path = require('path'); const fs = require('fs');
const E = require('../src/engine');
const { smartPlan } = require('./bots-lib');
const assert = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('  ok  ' + m); };
const PORT = 3870 + Math.floor(Math.random() * 100), base = `http://127.0.0.1:${PORT}`;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'boundless-rooms-'));
const wait = ms => new Promise(r => setTimeout(r, ms));
let srv;
async function start() {
  srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT, DATA_DIR, ADMIN_PASSWORD: 'pw', ANTHROPIC_API_KEY: '', SARVAM_API_KEY: '' }, stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { try { await fetch(base + '/healthz'); return; } catch { await wait(100); } }
  throw new Error('server did not start');
}
async function stop() { const done = new Promise(r => srv.on('exit', r)); srv.kill('SIGTERM'); await done; }
function client() {
  const jar = {};
  return async (m, u, b) => {
    const r = await fetch(base + u, { method: m, headers: { 'content-type': 'application/json', cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: b ? JSON.stringify(b) : undefined });
    for (const sc of r.headers.getSetCookie()) { const [kv] = sc.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); }
    const d = await r.json().catch(() => ({})); return { status: r.status, data: d };
  };
}
async function playQuarter(admin, players, q) {
  assert((await admin('POST', '/api/admin/quarter/start', {})).data.ok, `start Q${q}`);
  // The full player state comes from the facilitator's backup file (players only see part of it).
  const roomId = (await admin('GET', '/api/admin/state')).data.roomInfo.id;
  const room = (await admin('GET', '/api/admin/backup')).data.rooms.find(r => r.roomInfo.id === roomId);
  for (const p of players) {
    const me = (await p('GET', '/api/me')).data;
    const town = E.buildTown(me.town.id);
    const state = room.teams.find(t => t.id === me.team.id).state;
    const lock = await p('POST', '/api/lock', { decision: smartPlan(town, state, q, { ho: false }) });
    if (!lock.data.ok) throw new Error('lock: ' + lock.data.error);
  }
  if (q >= 2) await admin('POST', '/api/admin/quarter/pulse', {});
  assert((await admin('POST', '/api/admin/quarter/resolve', {})).data.ok, `resolve Q${q}`);
  for (let i = 0; i < 100; i++) { const st = (await admin('GET', '/api/admin/state')).data; if (st.teams.every(t => t.reports[q] && t.reports[q].status === 'draft')) break; await wait(100); }
  assert((await admin('POST', '/api/admin/quarter/publish', { skipVoice: true })).data.ok, `publish Q${q}`);
}
(async () => {
  await start();
  try {
    const A = client(), B = client();
    assert((await A('POST', '/api/admin/login', { password: 'pw' })).data.ok, 'facilitator A logs in');
    assert((await A('POST', '/api/admin/rooms/rename', { name: 'Room A – Hall 1' })).data.ok, 'room A renamed');
    assert((await B('POST', '/api/admin/login', { password: 'pw' })).data.ok, 'facilitator B logs in');
    assert((await B('POST', '/api/admin/rooms', { name: 'Room B – Hall 2' })).data.ok, 'facilitator B creates room B');
    for (const n of ['Asha', 'Vikram']) await A('POST', '/api/admin/teams', { name: n, townId: 'college' });
    for (const n of ['Neha', 'Kabir', 'Ravi']) await B('POST', '/api/admin/teams', { name: n, townId: 'market' });
    let sa = (await A('GET', '/api/admin/state')).data, sb = (await B('GET', '/api/admin/state')).data;
    assert(sa.roomInfo.name === 'Room A – Hall 1' && sa.teams.length === 2, 'room A has its 2 players');
    assert(sb.roomInfo.name === 'Room B – Hall 2' && sb.teams.length === 3, 'room B has its 3 players');
    assert(sa.rooms.length === 2 && sb.rooms.length === 2, 'both facilitators see both rooms');
    const keys = [...sa.teams, ...sb.teams].map(t => t.passkey);
    assert(new Set(keys).size === 5, 'passkeys are unique across rooms');
    const pa = [], pb = [];
    for (const t of sa.teams) { const c = client(); assert((await c('POST', '/api/login', { passkey: t.passkey, name: t.name })).data.ok, `${t.name} logs in to room A`); pa.push(c); }
    for (const t of sb.teams) { const c = client(); await c('POST', '/api/login', { passkey: t.passkey, name: t.name }); pb.push(c); }
    assert((await pb[0]('GET', '/api/me')).data.team.name === 'Neha', 'a room B passkey opens room B');
    await playQuarter(A, pa, 1); await playQuarter(A, pa, 2);
    await playQuarter(B, pb, 1);
    sa = (await A('GET', '/api/admin/state')).data; sb = (await B('GET', '/api/admin/state')).data;
    assert(sa.quarter === 2 && sb.quarter === 1, 'rooms move at their own pace (A in Q2, B in Q1)');
    assert(sa.leaderboard.length === 2 && sb.leaderboard.length === 3, 'each leaderboard holds only its own room');
    assert((await pa[0]('GET', '/api/report/2')).data.headline, 'room A player sees their Q2 report');
    assert((await pb[0]('GET', '/api/report/2')).status === 400, 'room B player has no Q2 report');
    assert((await pb[0]('GET', `/api/report/1/${sa.teams[0].id}`)).status === 400, 'room B player cannot open a room A report');
    const before = JSON.stringify([sa.leaderboard, sb.leaderboard]);
    const backup = (await A('GET', '/api/admin/backup')).data;
    assert(backup.rooms.length === 2 && !JSON.stringify(backup).includes('sk-ant'), 'backup holds both rooms, no keys');

    await stop(); await start();
    const A2 = client(); await A2('POST', '/api/admin/login', { password: 'pw' });
    const B2 = client(); await B2('POST', '/api/admin/login', { password: 'pw' });
    const rooms = (await A2('GET', '/api/admin/rooms')).data.rooms;
    assert(rooms.length === 2 && rooms[0].name === 'Room A – Hall 1', 'both rooms come back after a restart');
    await B2('POST', '/api/admin/rooms/select', { roomId: rooms[1].id });
    const la = (await A2('GET', '/api/admin/state')).data.leaderboard, lb = (await B2('GET', '/api/admin/state')).data.leaderboard;
    assert(JSON.stringify([la, lb]) === before, 'scores are identical after the restart');
    assert((await pa[0]('GET', '/api/me')).data.quarter === 2, 'a player stays logged in across the restart');

    assert((await B2('POST', '/api/admin/reset', { confirm: 'RESET', keepTeams: true })).data.ok, 'reset room B');
    assert((await B2('GET', '/api/admin/state')).data.quarter === 0, 'room B is back at the start');
    assert((await A2('GET', '/api/admin/state')).data.quarter === 2, 'room A is untouched by room B reset');
    assert((await A2('POST', '/api/admin/restore', { confirm: 'RESTORE', backup })).data.ok, 'restore from backup');
    const lb2 = (await B2('GET', '/api/admin/state')).data.leaderboard;
    assert(JSON.stringify(lb2) === JSON.stringify(lb), 'room B scores are back after restore');
    console.log('\nAll room checks passed');
  } finally { await stop(); }
})().catch(async e => { console.error(e.stack); try { srv.kill(); } catch {} process.exit(1); });
