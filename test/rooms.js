// Two rooms on one server: scores, rounds and leaderboards stay separate, records survive a restart,
// and a full backup can be restored.
// Run: node test/rooms.js                      (file storage)
//      DATABASE_URL=postgres://... node test/rooms.js   (Postgres storage; use an empty database)
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const PORT = 3998;
const BASE = `http://localhost:${PORT}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'boundless-rooms-'));
let srv = null;
function startServer() {
  srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT, ADMIN_PASSWORD: 'test-admin', DATA_DIR: dataDir, ANTHROPIC_API_KEY: '', GEMINI_API_KEY: '' }, stdio: 'inherit' });
  return new Promise(r => setTimeout(r, 1500));
}
function stopServer() { return new Promise(r => { srv.once('exit', r); srv.kill('SIGTERM'); }); }

function client() {
  const jar = {};
  return async (p, body, method) => {
    const cookie = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await fetch(BASE + p, { method: method || (body ? 'POST' : 'GET'), headers: { 'content-type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined });
    for (const sc of res.headers.getSetCookie()) { const [kv] = sc.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); }
    const text = await res.text();
    let data = {}; try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data };
  };
}
let fails = 0;
const ok = (name, cond, extra) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`); if (!cond) fails++; };

async function playRound(admin, players, plans) {
  ok('  open round', (await admin('/api/admin/round/open', { minutes: 0 })).status === 200);
  for (const [i, p] of players.entries()) {
    const me = (await p('/api/me')).data;
    const d = JSON.parse(JSON.stringify(me.defaultDecision));
    plans[i](d);
    const sub = await p('/api/proposal', { decision: d });
    if (sub.data.valid) { const m = (await p('/api/me')).data; await p('/api/lock', { proposalId: m.proposals[0].id }); }
  }
  const res = await admin('/api/admin/round/resolve', {});
  ok('  resolve round', res.status === 200, JSON.stringify(res.data.summary.map(s => [s.team, s.score])));
  await admin('/api/admin/reports/publish-all', {});
}
const sensible = d => { d.primarySegment = 'IND'; d.secondarySegment = 'GIF'; d.skuRoles.DARK = 'grow'; d.skuRoles.BOX = 'grow'; };
const statusQuo = () => {};
const heavyPromo = d => { d.promo = Math.max(...[0, 5, 10, 15, 20].filter(x => x <= 20)); };

(async () => {
  await startServer();
  try {
    const adminA = client(), adminB = client();
    ok('Facilitator A logs in', (await adminA('/api/admin/login', { password: 'test-admin' })).status === 200);
    ok('Facilitator B logs in', (await adminB('/api/admin/login', { password: 'test-admin' })).status === 200);
    let ov = (await adminA('/api/admin/overview')).data;
    ok('Server starts with one room', ov.rooms.length === 1, ov.room.name);
    ok('Rename it Room A', (await adminA('/api/admin/room', { name: 'Room A – Hall 1' }, 'PATCH')).status === 200);
    const roomA = ov.room.id;

    const keysA = (await adminA('/api/admin/passkeys', { count: 2 })).data.created;
    const nb = await adminB('/api/admin/rooms', { name: 'Room B – Hall 2' });
    ok('Facilitator B creates Room B', nb.status === 200, nb.data.room && nb.data.room.id);
    const roomB = nb.data.room.id;
    const keysB = (await adminB('/api/admin/passkeys', { count: 3 })).data.created;

    const ovA = (await adminA('/api/admin/overview')).data, ovB = (await adminB('/api/admin/overview')).data;
    ok('Facilitator A still sees Room A', ovA.room.id === roomA && ovA.teams.length === 2);
    ok('Facilitator B sees Room B only', ovB.room.id === roomB && ovB.teams.length === 3 && !ovB.teams.some(t => keysA.find(k => k.id === t.id)));
    ok('Both rooms listed', ovA.rooms.length === 2);
    ok('Team names repeat but teams are separate', ovA.teams[0].name === 'Team 1' && ovB.teams[0].name === 'Team 1' && ovA.teams[0].id !== ovB.teams[0].id);
    ok('Passkeys unique across rooms', new Set([...keysA, ...keysB].map(k => k.passkey)).size === 5);

    const pA = keysA.map(() => client()), pB = keysB.map(() => client());
    for (const [i, p] of pA.entries()) await p('/api/login', { passkey: keysA[i].passkey, name: `A-player-${i + 1}` });
    for (const [i, p] of pB.entries()) await p('/api/login', { passkey: keysB[i].passkey, name: `B-player-${i + 1}` });
    ok('Room A player lands in Room A', (await pA[0]('/api/me')).data.game.room === 'Room A – Hall 1');
    ok('Room B player lands in Room B', (await pB[0]('/api/me')).data.game.room === 'Room B – Hall 2');

    console.log('-- Room A plays round 1 while Room B is still in setup');
    await playRound(adminA, pA, [sensible, statusQuo]);
    ok('Room B player cannot submit yet', (await pB[0]('/api/proposal', { decision: (await pB[0]('/api/me')).data.defaultDecision })).status === 409);
    ok('Room B still in setup', (await adminB('/api/admin/overview')).data.status === 'setup');

    console.log('-- Room B plays rounds 1 and 2');
    await playRound(adminB, pB, [statusQuo, sensible, heavyPromo]);
    await playRound(adminB, pB, [statusQuo, sensible, heavyPromo]);

    const lA = (await adminA('/api/admin/overview')).data, lB = (await adminB('/api/admin/overview')).data;
    ok('Room A at round 1, Room B at round 2', lA.currentRound === 1 && lB.currentRound === 2);
    ok('Room A leaderboard has only its 2 teams', lA.leaderboard.length === 2 && lA.leaderboard.every(t => keysA.some(k => k.id === t.teamId)), JSON.stringify(lA.leaderboard.map(t => [t.team, t.business])));
    ok('Room B leaderboard has only its 3 teams', lB.leaderboard.length === 3 && lB.leaderboard.every(t => keysB.some(k => k.id === t.teamId)), JSON.stringify(lB.leaderboard.map(t => [t.team, t.business])));
    ok('Facilitator A cannot open a Room B team', (await adminA(`/api/admin/team/${keysB[0].id}/round/1`)).status === 404);
    const repA = (await pA[0]('/api/report/1')).data, repB = (await pB[1]('/api/report/2')).data;
    ok('Players read their own room reports', repA.result && repB.result);

    await adminA('/api/admin/settings', { showLeaderboard: true });
    const lbA = (await pA[1]('/api/me')).data.leaderboard;
    ok('Player leaderboard in Room A shows only Room A teams', lbA && lbA.length === 2, JSON.stringify(lbA));
    ok('Room B setting unchanged', (await pB[0]('/api/me')).data.leaderboard === null);

    const csvA = (await adminA('/api/admin/export.csv')).data;
    ok('Room A CSV has only Room A rows', csvA.split('\n').length === 3 && !csvA.includes('Room B'), csvA.split('\n')[1].slice(0, 60));

    const backup = (await adminA('/api/admin/backup')).data;
    ok('Full backup holds both rooms', backup.kind === 'boundless-backup' && backup.rooms.length === 2);
    const scoresBefore = JSON.stringify([lA.leaderboard, lB.leaderboard].map(l => l.map(t => [t.teamId, t.business])));

    console.log('-- Restart the server: records must survive');
    await stopServer(); await startServer();
    const rA = (await adminA('/api/admin/overview')).data, rB = (await adminB('/api/admin/overview')).data;
    ok('After restart facilitators are still logged in to their rooms', rA.room && rB.room && rA.room.id === roomA && rB.room.id === roomB, JSON.stringify([rA.error || rA.room, rB.error || rB.room, roomA, roomB]));
    ok('After restart scores are identical', JSON.stringify([rA.leaderboard, rB.leaderboard].map(l => l.map(t => [t.teamId, t.business]))) === scoresBefore);
    ok('After restart players are still logged in', (await pB[2]('/api/me')).status === 200);

    console.log('-- Reset Room B, then restore it from the backup');
    ok('Reset Room B', (await adminB('/api/admin/reset', { confirm: 'RESET' })).status === 200);
    ok('Room B is empty', (await adminB('/api/admin/overview')).data.teams.length === 0);
    ok('Room A untouched by Room B reset', (await adminA('/api/admin/overview')).data.teams.length === 2);
    ok('Room B player logged out by reset', (await pB[0]('/api/me')).status === 401);
    ok('Restore needs confirmation', (await adminB('/api/admin/restore', { backup, confirm: 'no' })).status === 400);
    const rs = await adminB('/api/admin/restore', { backup, confirm: 'RESTORE' });
    ok('Restore backup', rs.status === 200, JSON.stringify(rs.data.restored));
    const back = (await adminB('/api/admin/overview')).data;
    ok('Room B back with its scores', back.teams.length === 3 && back.currentRound === 2 && JSON.stringify(back.leaderboard.map(t => [t.teamId, t.business])) === JSON.stringify(lB.leaderboard.map(t => [t.teamId, t.business])));
    ok('Room B player can log in again', (await pB[0]('/api/login', { passkey: keysB[0].passkey, name: 'B-player-1' })).status === 200);
  } catch (e) { console.error(e); fails++; }
  await stopServer();
  console.log(fails ? `\n${fails} failure(s)` : '\nAll room checks passed');
  process.exit(fails ? 1 : 0);
})();
