// Bot test: plays every town with several strategies and checks the design promises.
//   node test/bots.js          → table + checks
const C = require('../src/config');
const E = require('../src/engine');
const { smartPlan, randomPlan, seeded } = require('./bots-lib');

function play(townId, planner, ideaFor) {
  const town = E.buildTown(townId);
  let st = E.initialState(town);
  const qs = [];
  for (let q = 1; q <= 4; q++) {
    const d = planner(town, st, q);
    const errs = E.validate(town, st, d, q);
    if (errs.length) throw new Error(`${townId} Q${q}: ${errs.join('; ')}`);
    const idea = ideaFor ? ideaFor(q) : { type: 'none', fit: 0 };
    const prev = st.lastSales;
    const { result, state } = E.resolveQuarter(town, st, d, q, { idea });
    qs.push({ result, score: E.score(townId, result, d, prev) });
    st = state;
  }
  const avg = k => qs.reduce((s, x) => s + x.score[k], 0) / 4;
  return { total: avg('total'), pctPar: avg('pctPar'), target: avg('target'), business: avg('business'), smart: avg('smart'), sales: qs.map(x => x.result.sales), qs };
}

const goodIdea = q => ({ type: ['digital', 'event', 'partnership', 'community'][q - 1], fit: 0.8 });
const rows = [];
const fails = [];
for (const t of C.TOWNS) {
  const par = play(t.id, (town, st, q) => E.parDecision(town, st, q));
  const smart = play(t.id, (town, st, q) => smartPlan(town, st, q), goodIdea);
  const sandbag = play(t.id, (town, st, q) => smartPlan(town, st, q, { target: 0 }), goodIdea);
  const overreach = play(t.id, (town, st, q) => smartPlan(town, st, q, { target: 40 }), goodIdea);
  const noProspects = play(t.id, (town, st, q) => smartPlan(town, st, q, { prospects: 0 }), goodIdea);
  const rnd = seeded(t.id.length * 7919);
  const randoms = Array.from({ length: 200 }, () => play(t.id, (town, st, q) => randomPlan(town, st, q, rnd)).total).sort((a, b) => a - b);
  rows.push({ town: t.name, par: par.total.toFixed(1), parPct: par.pctPar.toFixed(2), smart: smart.total.toFixed(1), smartPct: smart.pctPar.toFixed(2), sandbag: sandbag.total.toFixed(1), overreach: overreach.total.toFixed(1), noProsp: noProspects.total.toFixed(1), randMed: randoms[100].toFixed(1), rand90: randoms[180].toFixed(1), parSales: par.sales.join('/'), smartSales: smart.sales.join('/') });
  if (!(smart.total > sandbag.total + 3)) fails.push(`${t.name}: sandbagging (${sandbag.total.toFixed(1)}) should score clearly below a stretching target (${smart.total.toFixed(1)})`);
  if (!(smart.total > overreach.total + 3)) fails.push(`${t.name}: overreach (${overreach.total.toFixed(1)}) should score clearly below a realistic stretch (${smart.total.toFixed(1)})`);
  if (!(smart.total > randoms[180])) fails.push(`${t.name}: smart play (${smart.total.toFixed(1)}) should beat 90% of random plans (${randoms[180].toFixed(1)})`);
  if (!(smart.pctPar > 1.1)) fails.push(`${t.name}: smart play should beat par by 10%+ (got ${smart.pctPar.toFixed(2)})`);
  if (!(smart.total > noProspects.total)) fails.push(`${t.name}: ignoring new customers (${noProspects.total.toFixed(1)}) should not beat a balanced plan (${smart.total.toFixed(1)})`);
}
console.table(rows);
const smarts = rows.map(r => Number(r.smart));
const spread = Math.max(...smarts) - Math.min(...smarts);
if (spread > 8) fails.push(`Towns are not equally hard: smart-play scores differ by ${spread.toFixed(1)} points`);
if (fails.length) { console.log('\nFAILED:\n - ' + fails.join('\n - ')); process.exitCode = 1; } else console.log('\nAll bot checks passed.');
module.exports = { play };
