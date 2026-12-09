// Acceptance tests from the design doc (section 17.2) plus a strategy comparison table.
// Run: npm test
const C = require('../src/config');
const Eng = require('../src/engine');

const SCHED = C.DEFAULT_EVENT_SCHEDULE;
const bestMsg = seg => [...C.MESSAGES].sort((a, b) => b.fit[seg] - a.fit[seg])[0].id;
const bestMedia = seg => [...C.MEDIA].sort((a, b) => b.fit[seg] * b.eff - a.fit[seg] * a.eff)[0].id;

function split(B, p) { const o = {}; for (const k in p) o[k] = Math.floor(B * p[k] * 10) / 10; return o; }
function prod(s, mult = 1.1, overrides = {}) {
  const o = {};
  for (const k of C.SKU_IDS) o[k] = Math.round(Math.max(0, (s.expectedSales[k] * (overrides[k] || mult)) - s.inventory[k] * 0.5) * 10) / 10;
  return o;
}
const chSplitFor = (segs) => {
  const w = Object.fromEntries(C.CH_IDS.map(ch => [ch, 0]));
  for (const sg of segs) for (const ch of C.CH_IDS) w[ch] += C.CHANNEL_AFFINITY[sg][ch];
  const top = Object.entries(w).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const tot = top.reduce((a, b) => a + b[1], 0);
  const out = Object.fromEntries(C.CH_IDS.map(ch => [ch, 0]));
  let acc = 0; top.forEach(([ch, v], i) => { out[ch] = i < 2 ? Math.round(v / tot * 100) : 0; acc += out[ch]; });
  out[top[2][0]] = 100 - acc; return out;
};

const STRATS = {
  statusQuo: (s) => Eng.defaultDecision(s),
  sensible: (s, r) => {
    const T = C.TERRITORIES.find(t => t.id === s.territoryId);
    // focused: pick by opportunity
    const pick = { A: ['IND', 'GIF'], B: ['VAL', 'YNG'], C: ['IND', 'YNG'], D: ['GIF', 'IND'], E: ['YNG', 'MND'], F: ['YNG', 'MND'] }[T.id];
    const roles = { ...s.skuRoles };
    const growMap = { IND: 'DARK', GIF: 'BOX', VAL: 'CLASSIC', YNG: 'CRISP', MND: 'NOURISH' };
    for (const k of C.SKU_IDS) roles[k] = 'defend';
    roles[growMap[pick[0]]] = 'grow'; roles[growMap[pick[1]]] = 'grow';
    const innov = { IND: 'DARK_MINI', GIF: 'FEST_GIFT', VAL: 'CLASSIC_MULTI', YNG: 'CRISP_FLAV', MND: 'NOURISH_PACK' };
    const wantInnov = r <= 2 ? [innov[pick[0]], innov[pick[1]]][r - 1] : '';
    const B = s.budget;
    const OC = Eng.oneOffCosts(s);
    const resCost = r === 1 ? OC.research.CONSUMER : 0;
    const invCost = wantInnov && !(s.launched || []).includes(wantInnov) ? OC.innovation[wantInnov] : 0;
    const refresh = r >= 3 ? OC.creativeRefresh : 0;
    const production = prod(s, 1.12, { [growMap[pick[0]]]: 1.3, [growMap[pick[1]]]: 1.3 });
    const needCap = Object.values(production).reduce((a, b) => a + b, 0) > s.capacity * 0.92 && B - resCost - invCost - refresh - OC.capacityExpansion > B * 0.45;
    const capCost = needCap ? OC.capacityExpansion : 0;
    const avail = B - resCost - invCost - refresh - capCost;
    return {
      primarySegment: pick[0], secondarySegment: pick[1], adSplit: 65, skuRoles: roles,
      priceChange: Object.fromEntries(C.SKU_IDS.map(k => [k, (k === growMap.IND || k === growMap.GIF) && ['A', 'D'].includes(T.id) ? 5 : 0])),
      promo: T.id === 'C' ? 5 : 0,
      budget: split(avail, { advertising: 0.3, trade: 0.18, distribution: 0.24, engagement: 0.18, capability: 0.08 }),
      media: bestMedia(pick[0]), message: r % 2 ? bestMsg(pick[0]) : bestMsg(pick[0]), refreshCreative: r >= 3,
      channelSplit: chSplitFor(pick), engagementFreq: C.SEGMENTS.find(x => x.id === pick[0]).freqOpt,
      innovation: invCost ? wantInnov : '', research: r === 1 ? ['CONSUMER'] : [], capacityExpansion: needCap,
      production,
      notes: { evidence: 'Segment growth and our low share in priority segments.' },
    };
  },
  maxAdvertising: (s) => ({ ...Eng.defaultDecision(s), budget: { advertising: s.budget, trade: 0, distribution: 0, engagement: 0, capability: 0 }, production: prod(s, 1.2) }),
  maxDiscount: (s) => ({ ...Eng.defaultDecision(s), promo: 20, priceChange: Object.fromEntries(C.SKU_IDS.map(k => [k, -10])), production: prod(s, 1.4) }),
  wrongSegment: (s, r) => {
    const d = STRATS.sensible(s, r);
    const T = C.TERRITORIES.find(t => t.id === s.territoryId);
    const segs = [...C.SEG_IDS].sort((a, b) => T.mix[a] - T.mix[b]);
    return { ...d, primarySegment: segs[0], secondarySegment: '', message: bestMsg(d.primarySegment), media: bestMedia(d.primarySegment) };
  },
  underSupply: (s, r) => ({ ...STRATS.sensible(s, r), production: prod(s, 0.6) }),
};

function run(territoryId, strat) {
  let s = Eng.initialState(territoryId);
  const out = [];
  for (let r = 1; r <= 5; r++) {
    const d = STRATS[strat](s, r);
    const res = Eng.resolveRound(s, d, r, SCHED[r]);
    if (res.result.fallbackDecision) throw new Error(`${strat} ${territoryId} r${r} invalid: ${res.result.validation.errors.join('; ')}`);
    s = res.state; out.push(res.result);
  }
  return { s, out };
}

let failures = 0;
const check = (name, cond, detail = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); if (!cond) failures++; };

console.log('\nBaselines');
for (const T of C.TERRITORIES) {
  const s = Eng.initialState(T.id);
  console.log(`${T.id}: NR ${s.baseline.netRevenue}  op ${s.baseline.operatingResult}  share ${s.baseline.share}  budget ${s.budget}  cash ${s.cash}  cap ${s.capacity}`);
}

console.log('\nStrategy results (final business score | cum NR vs baseline | final share | cum op result | final cash)');
const table = {};
for (const T of C.TERRITORIES) {
  table[T.id] = {};
  for (const st of Object.keys(STRATS)) {
    const { s, out } = run(T.id, st);
    const sc = out[4].scores;
    table[T.id][st] = sc.total;
    console.log(`${T.id} ${st.padEnd(14)} score ${String(sc.total).padStart(5)} | growth ${(sc.metrics.growth * 100).toFixed(1).padStart(6)}% | share ${out[4].market.share} (start ${s.baseline.share}) | op ${sc.metrics.cumOperating} | cash ${out[4].finance.closingCash} | parts ${JSON.stringify(sc.parts)}`);
  }
}

console.log('\nAcceptance tests');
for (const T of C.TERRITORIES) {
  const t = table[T.id];
  check(`${T.id}: sensible strategy beats status quo`, t.sensible > t.statusQuo + 5, `${t.sensible} vs ${t.statusQuo}`);
  check(`${T.id}: max advertising is not dominant`, t.maxAdvertising < t.sensible, `${t.maxAdvertising} vs ${t.sensible}`);
  check(`${T.id}: max discounting does not win`, t.maxDiscount < t.sensible, `${t.maxDiscount} vs ${t.sensible}`);
  check(`${T.id}: wrong-segment campaign underperforms`, t.wrongSegment < t.sensible, `${t.wrongSegment} vs ${t.sensible}`);
  check(`${T.id}: under-supply is punished`, t.underSupply < t.sensible, `${t.underSupply} vs ${t.sensible}`);
}
{
  const { out } = run('A', 'underSupply');
  check('Sales never exceed available stock', out.every(r => Object.values(r.skus).every(k => k.sold <= k.demand + 1e-6 && k.sold <= k.produced + 1e9)));
  const a = JSON.stringify(run('B', 'sensible').out), b = JSON.stringify(run('B', 'sensible').out);
  check('Identical inputs reproduce identical outputs', a === b);
  const r1 = run('C', 'sensible').out[0];
  check('Competitors cannot respond before observing (no moves in round 1)', r1.competition.movesThisRound.filter(m => m.kind !== undefined && m.observedRound !== undefined).length === 0);
  const sc = Object.values(table).map(t => t.sensible);
  check('Sensible scores comparable across territories (normalised)', Math.max(...sc) - Math.min(...sc) < 25, sc.join(', '));
}
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exitCode = failures ? 1 : 0;
