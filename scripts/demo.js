// Local rehearsal server: separate data folder, optional pre-played quarters.
//   node scripts/demo.js            → empty demo game on http://localhost:3100
//   node scripts/demo.js 2          → 4 players (two share College Town), quarters 1–2 already played and published
const path = require('path');
process.env.DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data-demo');
process.env.ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'demo-admin';
const PORT = Number(process.env.PORT || 3100);
const { app, store } = require('../server');
const E = require('../src/engine');
const { smartPlan, randomPlan, seeded } = require('../test/bots-lib');
const upto = Number(process.argv[2] || 0);

async function seed() {
  const base = `http://127.0.0.1:${PORT}`; let cookie = '';
  const call = async (m, u, b, ck) => { const r = await fetch(base + u, { method: m, headers: { 'content-type': 'application/json', cookie: ck ?? cookie }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`${u}: ${d.error}`); return { d, sc: sc && sc.split(';')[0] }; };
  store.reset(true);
  cookie = (await call('POST', '/api/admin/login', { password: process.env.ADMIN_PASSWORD })).sc;
  const names = [['Asha Rao', 'college'], ['Ravi Kumar', 'temple'], ['Neha Shah', 'tech'], ['Kabir Das', 'college']];
  for (const [n, t] of names) await call('POST', '/api/admin/teams', { name: n, townId: t });
  const teams = store.get().teams; const ck = {};
  for (const t of teams) { ck[t.id] = (await call('POST', '/api/login', { passkey: t.passkey, name: t.name }, '')).sc; }
  const ideas = ['Tasting stall at the town fair with a quiz for families and mini packs as prizes.', 'Tie up with the gym and cafés: a Nourish Cacao post-workout combo with a loyalty card.', 'WhatsApp group for kirana owners with weekly scheme alerts and a photo contest of best displays.', 'Festival gift-box counter at the sweet shops with free name printing on the box.'];
  const rnd = seeded(7);
  for (let q = 1; q <= upto; q++) {
    await call('POST', '/api/admin/quarter/start', {});
    for (const [i, t] of teams.entries()) {
      const town = E.buildTown(t.townId);
      const plan = i === 3 ? randomPlan(town, t.state, q, rnd) : smartPlan(town, t.state, q, i === 2 ? { target: Math.round((t.state.lastSales / t.state.startSales - 1) * 100) + 8 } : {});
      plan.idea = ideas[(i + q) % 4]; plan.ideaWhy = 'A local moment where our shoppers gather.'; plan.ideaHow = 'Sampling and an event at the customers nearby.'; plan.ideaGoal = 'More trial and one new store.'; plan.ideaCsf = 'The store owner agrees; stock reaches the counter in time.'; plan.ideaOdds = [75, 50, 90, 25][i]; if (i === 3) plan.idea = '';
      if (E.validate(town, t.state, plan, q).length) continue;
      await call('POST', '/api/lock', { decision: plan }, ck[t.id]);
    }
    if (q >= 2) await call('POST', '/api/admin/quarter/pulse', {});
    await new Promise(r => setTimeout(r, 300));
    await call('POST', '/api/admin/quarter/resolve', {});
    for (let k = 0; k < 100 && store.get().teams.some(t => (t.quarters[q].report || {}).status !== 'draft'); k++) await new Promise(r => setTimeout(r, 100));
    await new Promise(r => setTimeout(r, 300));
    await call('POST', '/api/admin/quarter/publish', { skipVoice: true });
  }
  if (upto >= 4) await call('POST', '/api/admin/year/draft', {});
  console.log(`Seeded ${upto} quarter(s). Passkeys: ${teams.map(t => `${t.name}=${t.passkey}`).join(', ')}`);
}
app.listen(PORT, async () => { console.log(`Demo on http://localhost:${PORT} (admin password: ${process.env.ADMIN_PASSWORD})`); if (upto) await seed().catch(e => console.error('Seed failed:', e.message)); });
