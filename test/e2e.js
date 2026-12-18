// End-to-end API test: admin sets up 4 players (two share a town), they play four quarters (with pulses), reports, films and profiles.
// Runs without API keys (template text, no voice). Uses a throwaway data folder.
const os = require('os'); const path = require('path'); const fs = require('fs');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'boundless-e2e-'));
process.env.ADMIN_PASSWORD = 'test-admin';
delete process.env.ANTHROPIC_API_KEY; delete process.env.SARVAM_API_KEY;
const { app } = require('../server');
const { smartPlan } = require('./bots-lib');
const E = require('../src/engine');
const C = require('../src/config');

const assert = (c, m) => { if (!c) throw new Error('FAILED: ' + m); };
let base;
function client() {
  const jar = {}; // keeps every cookie, like a browser (a player and the facilitator can be logged in together)
  return async (method, url, body) => {
    const cookie = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await fetch(base + url, { method, headers: { 'content-type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined });
    for (const sc of res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get('set-cookie')].filter(Boolean)) { const [kv] = sc.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); }
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  };
}
const i_bi = v => v.bigIdea && v.bigIdea.actionsPlanned;
const wait = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const server = app.listen(0); base = `http://127.0.0.1:${server.address().port}`;
  try {
    const admin = client();
    assert((await admin('POST', '/api/admin/login', { password: 'nope' })).status === 401, 'wrong password rejected');
    assert((await admin('POST', '/api/admin/login', { password: 'test-admin' })).data.ok, 'admin login');
    for (const [name, townId] of [['Asha', 'college'], ['Vikram', 'market'], ['Neha', 'tech'], ['Kabir', 'college']]) await admin('POST', '/api/admin/teams', { name, townId });
    let st = (await admin('GET', '/api/admin/state')).data;
    assert(st.teams.length === 4, 'four players');
    assert(!JSON.stringify(st.settings).includes('claudeKey"'), 'keys never returned');

    const players = [];
    for (const t of st.teams) {
      const a = client();
      assert((await a('POST', '/api/login', { passkey: t.passkey, name: t.name })).data.ok, 'player login');
      players.push({ t, a, b: a });
    }
    assert((await client()('POST', '/api/login', { passkey: 'COCOA-XXXX', name: 'x' })).status === 401, 'bad passkey');

    for (let q = 1; q <= 4; q++) {
      assert((await admin('POST', '/api/admin/quarter/start', {})).data.ok, `start Q${q}`);
      for (const [i, p] of players.entries()) {
        const me = (await p.a('GET', '/api/me')).data;
        assert(me.quarter === q && me.phase === 'decide', 'decide phase');
        assert(me.news.length >= 1 && me.news.every(n => n.kind === undefined), 'news shown without hidden meaning');
        const town = E.buildTown(me.town.id);
        if (q === 1) {
          const c0 = me.town.customers[0];
          assert(me.town.intel && me.town.intel.history.length === 3 && me.town.products.length === 6, 'town intelligence and products');
          assert(c0.visit && c0.visit.observation && c0.rel > 0 && c0.visitors > 0 && c0.fit === undefined && c0.intel === undefined, 'customer profile without hidden numbers');
        } else assert(me.snapshot && me.snapshot.q === q - 1, 'last-quarter snapshot');
        assert(me.thinkBig && me.thinkBig.path.target > 0 && me.thinkBig.nudge && me.thinkBig.opps, 'think-big coach');
        const state = { customers: Object.fromEntries(me.town.customers.map(c => [c.id, { status: c.status, progress: c.progress, fatigue: c.fatigue, lastSales: c.lastSales, rel: c.rel }])), copied: me.copiedActivity ? [{ activity: me.copiedActivity, fromQ: q - 1 }] : [], ideaTypes: [], lastSales: me.lastSales, startSales: me.startSales, credible: me.credible };
        const plan = smartPlan(town, state, q, { target: Math.round(me.cumulative * 100) + 12, ho: false });
        assert(me.field && me.field.mrs.length === 3 && me.field.mrs.every(m => m.beat.length === 4 && m.skill === undefined && m.will === undefined && m.profile && m.profile.review && m.profile.plan && m.profile.notes.length), 'field team: three MRs with fixed beats and a profile, skill and will hidden');
        assert(q !== 3 || me.field.alert, 'Q3: the senior MR has a rival offer');
        const mr = me.field.mrs;
        plan.people = { moves: [{ mr: mr[0].id, act: 'coach' }, { mr: mr[1].id, act: 'review' }, { mr: mr[2].id, act: 'joint' }], reward: q === 2 || q === 3 ? mr[0].id : null };
        if (i === 0 && q === 1) {
          const tooMany = await p.a('POST', '/api/lock', { decision: { ...plan, people: { moves: [...plan.people.moves, { mr: mr[0].id, act: 'joint' }], reward: null } } });
          assert(!tooMany.data.ok && /3 leadership moves/.test(tooMany.data.error || ''), 'a fourth leadership move is refused');
        }
        plan.idea = i === 2 ? '' : 'Run a Cacao Nation tasting stall at the town fair with a selfie corner and a quiz for families, and give winners a mini pack.';
        plan.ideaWhy = 'Families at the fair'; plan.ideaHow = 'A stall, sampling and a quiz'; plan.ideaGoal = 'Two new stores and more family packs'; plan.ideaCsf = 'The fair committee gives us a stall; stock arrives on time'; plan.ideaOdds = 75;
        if (i === 0) { const id = plan.grow[0]; plan.lead[id] = [...new Set([plan.lead[id] === 'range' ? 'classic' : plan.lead[id], 'mini'])]; } // several products at one customer
        const prop = await p.b('POST', '/api/draft', { decision: plan });
        assert(prop.data.ok, 'draft saved');
        if (i === 1 && q === 2) continue; // this player forgets to lock once → fallback
        const greedy = { ...plan, acts: Object.fromEntries(C.CUSTOMER_ACTS.map(a => [a, [...plan.grow, ...plan.build]])), digital: 2 };
        const bad = await p.a('POST', '/api/lock', { decision: greedy });
        assert(bad.status === 400 && /Cocoa Coins/.test(bad.data.error), 'a plan cannot spend more than the budget');
        const lock = await p.a('POST', '/api/lock', { decision: plan });
        assert(lock.data.ok, `lock Q${q}: ${lock.data.error}`);
        if (i === 0 && q < 3) assert(Object.values((await p.a('GET', '/api/me')).data.locked.decision.lead).some(x => x.includes('+')), 'several lead products kept');
        // Q3: the Regional Manager challenges. Player 0 accepts (bigger target, bigger budget, re-lock); player 2 pushes back.
        if (q === 3 && (i === 0 || i === 2)) {
          const ask = plan.target + 10;
          assert((await admin('POST', `/api/admin/challenge/${p.t.id}`, { ask })).data.ok, 'challenge sent');
          const seen = (await p.a('GET', '/api/me')).data.challenge;
          assert(seen && seen.status === 'open' && seen.ask === ask, 'player sees the challenge');
          if (i === 0) {
            assert((await p.a('POST', '/api/challenge', { accept: true })).status === 400, 'accepting needs a joint-visit customer and a perk');
            const visit = Object.keys(state.customers).find(id => ![...plan.grow, ...plan.build].includes(id));
            const acc = await p.a('POST', '/api/challenge', { accept: true, visit, perk: 'free' });
            assert(acc.data.ok && !(await p.a('GET', '/api/me')).data.locked, 'accepting unlocks the plan');
            assert((await p.a('GET', '/api/me')).data.challenge.visit === visit, 'the RM visit is saved');
            const b1 = (await p.a('GET', `/api/budget?target=${plan.target}`)).data.budget, b2 = (await p.a('GET', `/api/budget?target=${ask}`)).data.budget;
            assert(b2 > b1, 'bigger target, bigger budget');
            const big = smartPlan(town, state, q, { target: ask, ho: false }); big.idea = plan.idea;
            const focus = [...big.grow, ...big.build], act = C.CUSTOMER_ACTS.find(x => focus.some(id => !big.acts[x].includes(id)));
            big.rmBonus = { act, id: focus.find(id => !big.acts[act].includes(id)) };
            const rl = await p.a('POST', '/api/lock', { decision: big });
            assert(rl.data.ok, `re-lock with the bigger budget and the RM's free activity: ${rl.data.error}`);
            assert((await p.a('GET', '/api/me')).data.locked.decision.rmBonus.act === act, 'the free activity is kept');
          } else {
            assert((await p.a('POST', '/api/challenge', { accept: false, reason: 'no' })).status === 400, 'push back needs a reason');
            assert((await p.a('POST', '/api/challenge', { accept: false, reason: 'Our two prospects need one more quarter before they sign.' })).data.ok, 'push back with a reason');
          }
        }
      }
      if (q >= 2) {
        assert((await admin('POST', '/api/admin/quarter/resolve', {})).status === 400, 'pulse required before resolve');
        assert((await admin('POST', '/api/admin/quarter/pulse', {})).data.ok, 'open pulse');
        const me = (await players[0].a('GET', '/api/me')).data;
        assert(me.phase === 'pulse' && me.flash && me.preview && typeof me.preview.monthSales === 'number', 'pulse preview + flash');
        const d = JSON.parse(JSON.stringify(me.locked.decision)), focus = [...d.grow, ...d.build];
        if (d.rmBonus) d.acts[d.rmBonus.act].push(d.rmBonus.id); // the RM's free activity counts as one the customer has
        const a = C.CUSTOMER_ACTS.find(x => d.acts[x].length && focus.some(id => !d.acts[x].includes(id)));
        const bogus = await players[0].a('POST', '/api/pulse', { moves: [{ act: a, from: 'nobody', to: focus[0] }] });
        assert(bogus.status === 400, 'pulse moves must be real');
        const ok = await players[0].a('POST', '/api/pulse', { moves: [{ act: a, from: d.acts[a][0], to: focus.find(id => !d.acts[a].includes(id)) }] });
        assert(ok.data.ok, 'pulse move: ' + ok.data.error);
        assert((await players[1].a('POST', '/api/pulse', { none: true })).data.ok, 'pulse no change');
      }
      assert((await admin('POST', '/api/admin/quarter/resolve', {})).data.ok, `resolve Q${q}`);
      for (let i = 0; i < 40; i++) { st = (await admin('GET', '/api/admin/state')).data; if (st.teams.every(t => t.reports[q] && t.reports[q].status === 'draft') && st.room[q]) break; await wait(50); }
      assert(st.teams.every(t => t.reports[q].scenes.length === 7), 'seven scenes drafted');
      if (q === 2) assert(st.teams[1].fallback, 'missing lock used a fallback');
      const edit = await admin('POST', `/api/admin/report/${st.teams[0].id}/${q}`, { headline: 'Edited headline', scenes: st.teams[0].reports[q].scenes });
      assert(edit.data.ok, 'edit report');
      assert((await players[0].a('GET', `/api/report/${q}`)).status === 400, 'report hidden before publish');
      const pub = await admin('POST', '/api/admin/quarter/publish', {});
      assert(pub.data.ok, 'publish: ' + pub.data.error);
      const rep = (await players[0].a('GET', `/api/report/${q}`)).data;
      assert(rep.headline === 'Edited headline' && rep.visual && rep.visual.score.total > 0, 'player sees published report');
      const v = rep.visual;
      assert(typeof v.summary === 'string' && v.summary.length > 80, 'executive summary');
      assert(v.insights.activities.length && v.insights.activities.every(x => x.learning), 'activity effectiveness with learnings');
      assert(v.relationships.length && v.relationships.some(x => x.voice), 'relationships with customer voice');
      assert(v.skus.rows.length >= 4 && v.skus.customers.length, 'product report');
      assert(v.peers && v.peers.sameTown.length === 2, 'peers from the same town');
      if (i_bi(v)) assert(v.bigIdea.odds === 75 && v.bigIdea.csf && v.bigIdea.oddsCheck, 'big idea review keeps the odds and success factors');
      assert(v.persona && v.persona.style.name && Object.keys(v.persona.now).length === 7 && Object.keys(v.persona.dims).length === 10 && v.persona.grow.tip, 'quarterly persona: seven competencies from ten measures');
      assert(v.field && v.field.mrs.length === 3 && v.field.mrs.every(m => m.voice && m.skill.from && m.will.to) && v.field.coaching >= 0, 'report: field team with MR voices');
      if (q === 3) assert(v.field.offer && typeof v.field.offer.kept === 'boolean', 'report: the senior MR offer is resolved in Q3');
      assert(v.persona.items.length === 7 && v.persona.items.every(c => c.model && c.shape && c.from.length && c.plus.length + c.minus.length > 0 && c.score >= 0 && c.score <= 100), 'every competency has a model, what shapes it and evidence');
      assert(v.persona.room && Object.keys(v.persona.room).length === 7, 'room average on the spider graph');
      const topC = v.persona.items.slice().sort((a, b) => b.score - a.score)[0];
      assert(topC.score >= 75 ? v.persona.watch && v.persona.watch.name === topC.name && v.persona.watch.overused : v.persona.watch === null, 'watch-out for the strongest area only at 75 or more');
      if (q === 3) console.log('Competencies:', v.persona.items.map(c => `${c.name} ${c.score} (+${c.plus.length}/−${c.minus.length})`).join(', '), v.persona.watch ? `· watch-out: ${v.persona.watch.name}` : '');
      assert(v.thinkBig && v.thinkBig.ladder.length === q && v.thinkBig.verdict.title, 'think-big review');
      if (q === 2) assert(v.survey && v.survey.rivals.length === 3, 'Q2 market survey');
      if (q === 3) assert(v.lookBack && typeof v.lookBack.story === 'string', 'Q3 look-back');
      if (q === 3) assert(v.rm && v.rm.status === 'accepted' && v.rm.visit && v.rm.perk && v.rm.perk.id === 'free' && v.rm.perk.worked, 'RM challenge panel: joint visit and free activity');
      if (q === 3) { const v2 = (await players[2].a('GET', `/api/report/${q}`)).data.visual; assert(v2.rm && v2.rm.status === 'declined' && v2.rm.reason, 'RM challenge panel: push back'); }
      assert((await players[0].a('GET', `/api/report/${q}/${st.teams[1].id}`)).status === 400, 'cannot see another team');
      if (q === 1) { // facilitator and player logged in in the same browser: a plain report link shows that player's report
        const both = client(); await both('POST', '/api/login', { passkey: players[0].t.passkey, name: players[0].t.name }); await both('POST', '/api/admin/login', { password: 'test-admin' });
        const r1 = await both('GET', `/api/report/${q}`); assert(r1.status === 200 && r1.data.visual.team === players[0].t.name, 'report works with both logins: ' + r1.data.error);
      }
      const comp = (await admin('GET', `/api/admin/composite/${q}`)).data;
      assert(comp.players.length === 4 && comp.players.every(p => p.visual.score && p.visual.persona && p.visual.summary), 'composite report for the facilitator');
      assert((await players[0].a('GET', `/api/admin/composite/${q}`)).status === 401, 'players cannot open the composite report');
      const room = (await admin('GET', `/api/admin/room/${q}`)).data;
      assert(room.teams.length === 4 && room.text.patterns.length === 3, 'room report');
      const lines = st.teams.map(t => `${t.name}: ${t.history.find(h => h.q === q).score.total} (${Math.round(t.history.find(h => h.q === q).score.pctPar * 100)}% par)`);
      console.log(`Q${q}  ` + lines.join('  |  '));
    }
    assert((await admin('POST', '/api/admin/quarter/start', {})).status === 400, 'no fifth quarter');
    assert((await admin('POST', '/api/admin/year/draft', {})).data.ok, 'draft year');
    st = (await admin('GET', '/api/admin/state')).data;
    assert(st.teams.every(t => t.film && t.film.scenes.length === 5 && t.film.profile.strengths.length === 3), 'films + profiles drafted');
    assert(st.roomFilm && st.roomFilm.scenes.length === 5, 'room film drafted');
    assert((await players[0].a('GET', '/api/film')).status === 400, 'film hidden before publish');
    for (const t of st.teams) await admin('POST', `/api/admin/film/${t.id}`, { publish: true });
    const film = (await players[0].a('GET', '/api/film')).data;
    assert(film.year && film.year.quarters.length === 4, 'team film data');
    const prof = (await players[0].a('GET', '/api/profile')).data;
    assert(prof.members.length === 1 && prof.dims.year.Ambition >= 0 && prof.comps.year['Achievement orientation'] >= 0 && prof.style.name && typeof prof.town === 'string', 'profile');
    console.log('Profile:', prof.team, '→', prof.style.name, JSON.stringify(prof.dims.year));
    const rf = (await admin('GET', '/api/admin/roomfilm')).data;
    assert(rf.teams.length === 4 && rf.quarters.length === 4, 'room film data');
    console.log('\nEnd-to-end test passed.');
  } catch (e) { console.error(e.stack); process.exitCode = 1; } finally { server.close(); }
})();
