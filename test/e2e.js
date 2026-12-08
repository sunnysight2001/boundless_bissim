// End-to-end API test: starts the server on a temp data dir, plays all five rounds with two teams.
// Run: node test/e2e.js
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const PORT = 3999;
const BASE = `http://localhost:${PORT}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'boundless-e2e-'));
const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT, ADMIN_PASSWORD: 'test-admin', DATA_DIR: dataDir, ANTHROPIC_API_KEY: '', GEMINI_API_KEY: '' }, stdio: 'inherit' });

function client() {
  let cookie = '';
  return async (p, body, method) => {
    const res = await fetch(BASE + p, { method: method || (body ? 'POST' : 'GET'), headers: { 'content-type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  };
}
let fails = 0;
const ok = (name, cond, extra) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`); if (!cond) fails++; };

(async () => {
  await new Promise(r => setTimeout(r, 1200));
  try {
    const admin = client();
    ok('Wrong admin password rejected', (await admin('/api/admin/login', { password: 'x' })).status === 401);
    ok('Admin login', (await admin('/api/admin/login', { password: 'test-admin' })).status === 200);
    const gen = await admin('/api/admin/passkeys', { count: 2 });
    ok('Generate 2 passkeys', gen.data.created.length === 2, gen.data.created.map(c => c.passkey).join(', '));
    const [k1, k2] = gen.data.created;
    const more = await admin('/api/admin/passkeys', { count: 1 });
    ok('Generate more on demand', more.data.created.length === 1);
    ok('Delete extra team in setup', (await admin(`/api/admin/team/${more.data.created[0].id}`, null, 'DELETE')).status === 200);

    const bad = client();
    ok('Unknown passkey rejected', (await bad('/api/login', { passkey: 'CHOC-ZZZZ-ZZZZ', name: 'Eve' })).status === 401);
    const a1 = client(), a2 = client(), b1 = client();
    ok('Member 1 joins team 1', (await a1('/api/login', { passkey: k1.passkey.toLowerCase(), name: 'Asha' })).status === 200);
    ok('Member 2 joins team 1', (await a2('/api/login', { passkey: k1.passkey, name: 'Ravi' })).status === 200);
    ok('Member joins team 2', (await b1('/api/login', { passkey: k2.passkey, name: 'Meera' })).status === 200);
    let me = (await a1('/api/me')).data;
    ok('Team sees two members', me.team.members.length === 2);
    ok('Proposal blocked before round opens', (await a1('/api/proposal', { decision: me.defaultDecision })).status === 409);

    for (let r = 1; r <= 5; r++) {
      ok(`Open round ${r}`, (await admin('/api/admin/round/open', { minutes: 20 })).status === 200);
      me = (await a1('/api/me')).data;
      ok(`R${r} event visible to team`, !!me.game.event, me.game.event && me.game.event.title);
      // Asha: sensible-ish plan; Ravi: over-budget plan (invalid)
      const d1 = JSON.parse(JSON.stringify(me.defaultDecision));
      d1.primarySegment = 'IND'; d1.secondarySegment = 'GIF'; d1.skuRoles.DARK = 'grow'; d1.skuRoles.BOX = 'grow';
      d1.notes = { strategy: 'Premium indulgence and gifting', evidence: 'IND and GIF growing fastest; our share there is low.' };
      const p1 = await a1('/api/proposal', { decision: d1 });
      ok(`R${r} Asha proposal valid`, p1.data.valid, (p1.data.errors || []).join('; '));
      const d2 = JSON.parse(JSON.stringify(me.defaultDecision)); d2.budget.advertising = 9999;
      const p2 = await a2('/api/proposal', { decision: d2 });
      ok(`R${r} Ravi over-budget proposal flagged`, p2.data.valid === false);
      me = (await a2('/api/me')).data;
      const ravi = me.proposals.find(p => p.member === 'Ravi'), asha = me.proposals.find(p => p.member === 'Asha');
      ok(`R${r} invalid proposal cannot be locked`, (await a2('/api/lock', { proposalId: ravi.id })).status === 400);
      ok(`R${r} Ravi locks Asha's proposal`, (await a2('/api/lock', { proposalId: asha.id })).status === 200);
      ok(`R${r} proposals blocked after lock`, (await a1('/api/proposal', { decision: d1 })).status === 409);
      if (r === 2) {
        ok('Admin unlock', (await admin(`/api/admin/team/${k1.id}/unlock`, {})).status === 200);
        ok('Re-lock after unlock', (await a1('/api/lock', { proposalId: asha.id })).status === 200);
      }
      // team 2 submits nothing in round 3 -> status quo; otherwise unlocked latest proposal
      if (r !== 3) { const mb = (await b1('/api/me')).data; await b1('/api/proposal', { decision: mb.defaultDecision }); }
      ok(`R${r} close`, (await admin('/api/admin/round/close', {})).status === 200);
      const res = await admin('/api/admin/round/resolve', {});
      ok(`R${r} resolve`, res.status === 200, JSON.stringify(res.data.summary));
      ok(`R${r} report hidden before publish`, (await a1(`/api/report/${r}`)).status === 404);
      const ov = (await admin('/api/admin/overview')).data;
      const teamA = ov.teams.find(t => t.id === k1.id);
      ok(`R${r} draft report exists`, teamA.roundsReport[r] === 'draft');
      ok(`R${r} edit report`, (await admin(`/api/admin/report/${k1.id}/${r}`, { narrative: `## Round ${r}\nEdited by facilitator.`, adminNote: 'Good debate.' }, 'PUT')).status === 200);
      ok(`R${r} rate leadership`, (await admin(`/api/admin/ratings/${k1.id}/${r}`, { ratings: { diagnosis: 4, focus: 3, differentiation: 3, execution: 4, learning: 5, leadership: 4, comment: 'Strong use of evidence.' } })).status === 200);
      ok(`R${r} publish all`, (await admin('/api/admin/reports/publish-all', { round: r })).data.published >= 2);
      const rep = await a1(`/api/report/${r}`);
      ok(`R${r} team reads published report`, rep.status === 200 && rep.data.narrative.includes('Edited by facilitator') && rep.data.result.finance.netRevenue > 0, `NR ${rep.data.result && rep.data.result.finance.netRevenue} score ${rep.data.result && rep.data.result.scores.total}`);
      const repB = await b1(`/api/report/${r}`);
      ok(`R${r} team 2 report`, repB.status === 200, repB.data.result && repB.data.result.decisionSource);
      ok(`R${r} team 1 cannot read team 2 data`, !JSON.stringify(rep.data).includes('Meera'));
    }
    const ov = (await admin('/api/admin/overview')).data;
    ok('Game finished after round 5', ov.status === 'finished');
    ok('Leaderboard has business + leadership', ov.leaderboard.every(t => t.business != null) && ov.leaderboard.find(t => t.teamId === k1.id).leadership != null, JSON.stringify(ov.leaderboard.map(t => [t.team, t.business, t.leadership])));
    ok('Cannot open round 6', (await admin('/api/admin/round/open', {})).status === 409);
    const csv = await fetch(BASE + '/api/admin/export.csv');
    ok('Export requires admin', csv.status === 401);
    ok('AI generate without key gives clear error', /API key/.test((await admin(`/api/admin/report/${k1.id}/1/generate`, { provider: 'claude' })).data.error || ''));
    ok('Revoke passkey logs team out', (await admin(`/api/admin/team/${k2.id}`, { revoked: true }, 'PATCH')).status === 200 && (await b1('/api/me')).status === 401);
    ok('Reset needs confirmation', (await admin('/api/admin/reset', { confirm: 'no' })).status === 400);
  } catch (e) { console.error(e); fails++; }
  srv.kill();
  console.log(fails ? `\n${fails} failure(s)` : '\nAll end-to-end checks passed');
  process.exit(fails ? 1 : 0);
})();
