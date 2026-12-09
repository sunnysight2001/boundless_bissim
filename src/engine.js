// BOUNDLESS v2 – deterministic sales engine. Same inputs always give the same result; nothing here is random.
const C = require('./config');

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const r1 = x => Math.round(x * 10) / 10;
const r2 = x => Math.round(x * 100) / 100;
const resp = x => 1 - Math.exp(-x / C.TUNE.respScale);   // diminishing returns on coins
const sum = a => a.reduce((s, x) => s + x, 0);

// ----------------------------------------------------------------------------- town + state
function buildTown(townId) {
  const t = C.TOWNS.find(x => x.id === townId);
  if (!t) throw new Error('Unknown town ' + townId);
  const customers = t.customers.map(([type, name, owner, profile], i) => {
    const st = C.STORE_TYPES[type];
    const existing = i < 6;
    return {
      id: `${t.id}-${i + 1}`, type, typeLabel: st.label, name, owner, profile, existing,
      store: st.store, face: st.face, tags: st.tags, aff: Object.fromEntries(C.ACT_IDS.map((a, k) => [a, st.aff[k]])),
      prem: st.prem, nourishFit: st.nourish,
      base: existing ? C.EXISTING_SLOTS[i] : 0, potential: existing ? C.EXISTING_SLOTS[i] : C.PROSPECT_SLOTS[i - 6],
    };
  });
  return { id: t.id, name: t.name, character: t.character, invites: t.invites, color: t.color, customers };
}

function initialState(town) {
  const customers = {};
  for (const c of town.customers) {
    customers[c.id] = { status: c.existing ? 'existing' : 'prospect', base: c.base, progress: 0, wonQ: null, fatigue: Object.fromEntries(C.ACT_IDS.map(a => [a, 0])), lastSales: c.base };
  }
  return { customers, lastSales: sum(town.customers.map(c => c.base)), lastProfit: null, copied: [], ideaTypes: [], history: [] };
}

// ----------------------------------------------------------------------------- decisions
function emptyDecision() {
  return { target: 10, focus: [], mix: {}, coins: Object.fromEntries(C.ACT_IDS.map(a => [a, 0])), nourish: [], idea: '' };
}

// Returns a list of problems; an empty list means the decision can be locked.
function validate(town, state, d, q) {
  const errs = [];
  if (!(d.target >= 0 && d.target <= 40)) errs.push('Target must be between +0% and +40%.');
  const focus = d.focus || [];
  if (new Set(focus).size !== focus.length) errs.push('A customer is chosen twice.');
  const active = focus.filter(id => state.customers[id] && state.customers[id].status !== 'prospect');
  const prospects = focus.filter(id => state.customers[id] && state.customers[id].status === 'prospect');
  if (focus.some(id => !state.customers[id])) errs.push('Unknown customer.');
  if (active.length > 3) errs.push('Choose at most 3 existing customers.');
  if (prospects.length > 2) errs.push('Choose at most 2 prospects.');
  if (!focus.length) errs.push('Choose at least one customer.');
  for (const id of focus) if (!C.MIXES[(d.mix || {})[id]]) errs.push('Set a product mix for every chosen customer.');
  const coins = C.ACT_IDS.map(a => Number((d.coins || {})[a] || 0));
  if (coins.some(c => c < 0 || !Number.isFinite(c))) errs.push('Cocoa Coins cannot be negative.');
  const budget = C.coinBudget(d.target);
  if (sum(coins) !== budget) errs.push(`Spend exactly ${budget} Cocoa Coins (now ${sum(coins)}).`);
  const nourish = d.nourish || [];
  if (nourish.length && q < 3) errs.push('Nourish Cacao launches in Q3.');
  if (nourish.length > 3) errs.push('Nourish Cacao can go to at most 3 customers.');
  if (nourish.some(id => !state.customers[id] || state.customers[id].status === 'prospect')) errs.push('Nourish Cacao can only go to customers who already buy from us.');
  return [...new Set(errs)];
}

function applyPulse(state, d, pulse) {
  if (!pulse) return d;
  const out = JSON.parse(JSON.stringify(d));
  const moves = pulse.moves || {};
  let moved = 0; const before = sum(C.ACT_IDS.map(a => Number(out.coins[a] || 0)));
  for (const a of C.ACT_IDS) { const v = Math.round(Number(moves[a] || 0)); out.coins[a] = (out.coins[a] || 0) + v; if (v > 0) moved += v; }
  if (moved > C.PULSE_MAX_MOVE) throw new Error(`Move at most ${C.PULSE_MAX_MOVE} Cocoa Coins at the pulse.`);
  if (C.ACT_IDS.some(a => out.coins[a] < 0) || sum(C.ACT_IDS.map(a => out.coins[a])) !== before) throw new Error('Coin moves must keep the total the same and none below zero.');
  if (pulse.swapOut && pulse.swapIn) {
    if (!out.focus.includes(pulse.swapOut)) throw new Error('You can only swap out a customer you chose.');
    if (out.focus.includes(pulse.swapIn) || !state.customers[pulse.swapIn]) throw new Error('Choose a new customer to swap in.');
    out.focus = out.focus.map(id => (id === pulse.swapOut ? pulse.swapIn : id));
    out.mix[pulse.swapIn] = pulse.swapMix || out.mix[pulse.swapOut] || 'balanced';
    delete out.mix[pulse.swapOut];
  }
  return out;
}

// Each store has an ideal premium share; the further the mix is from it, the less the store sells.
function mixVolume(c, mix) { return 1.10 - 1.2 * Math.abs(C.MIXES[mix].premiumShare - (0.10 + 0.55 * c.prem)); }
function bestMix(c) { return Object.keys(C.MIXES).sort((a, b) => mixVolume(c, b) * C.MIXES[b].margin - mixVolume(c, a) * C.MIXES[a].margin)[0]; }

// ----------------------------------------------------------------------------- news tests
function evalTest(test, ctx) {
  const { town, state, d, q, idea } = ctx;
  const cust = id => town.customers.find(c => c.id === id);
  const coins = a => Number(d.coins[a] || 0);
  const k = Object.keys(test)[0]; const t = test[k];
  switch (k) {
    case 'any': return t.some(x => evalTest(x, ctx));
    case 'all': return t.every(x => evalTest(x, ctx));
    case 'coins': return coins(t.activity) >= t.min;
    case 'idea': return !!idea && t.includes(idea.type) && idea.fit >= 0.4;
    case 'focusTag': return d.focus.filter(id => cust(id).tags.includes(t.tag) && (!t.mix || d.mix[id] === t.mix)).length >= (t.min || 1);
    case 'focusProspect': return d.focus.filter(id => state.customers[id].status === 'prospect' && (!t.tag || cust(id).tags.includes(t.tag)) && (!t.mix || d.mix[id] === t.mix)).length >= (t.min || 1);
    case 'mixCount': return d.focus.filter(id => d.mix[id] === t.mix && (!t.tag || cust(id).tags.includes(t.tag))).length >= t.min;
    case 'nourish': return (d.nourish || []).some(id => cust(id).nourishFit >= t.minFit);
    case 'reduceCopied': { const c = state.copied.find(x => x.fromQ === q - 1); return !c || coins(c.activity) <= t.max; }
    case 'avoid': {
      const hit = d.focus.some(id => cust(id).tags.includes(t.tag));
      return !hit || sum(t.activities.map(coins)) <= t.max;
    }
    default: return false;
  }
}

function matches(effect, c, d) {
  if (effect.nourishFit) return (d.nourish || []).includes(c.id) && c.nourishFit >= 0.8;
  if (effect.tag === 'all') return true;
  if (effect.tag === 'focus') return d.focus.includes(c.id);
  return c.tags.includes(effect.tag);
}

// ----------------------------------------------------------------------------- one quarter
// Pure: returns { result, state } and never changes the state passed in.
function runQuarter(town, prev, d, q, opts = {}) {
  const state = JSON.parse(JSON.stringify(prev));
  const news = opts.news || C.townNews(town.id, q);
  const idea = opts.idea || { type: 'none', fit: 0 };
  const F = Math.max(1, d.focus.length);
  const ruleOn = q >= 4;
  const copyActive = state.copied.filter(c => q - c.fromQ >= 1 && q - c.fromQ <= 2).map(c => c.activity);
  const coinAt = a => Number(d.coins[a] || 0) / Math.sqrt(F);
  const schemeCut = 0.0006 * Number(d.coins.scheme || 0);

  // news tests first (they change sales and prospect progress)
  const ctx = { town, state: prev, d, q, idea };
  const newsOut = news.map(n => {
    const ok = evalTest(n.test, ctx);
    return { id: n.id, title: n.title, kind: n.kind, scope: n.scope || 'shared', img: n.img, ok, line: ok ? n.spotted : n.missed, effect: n.effect };
  });

  const rows = [];
  let fatigueUsed = 0, fatigueWeight = 0;
  for (const c of town.customers) {
    const s = state.customers[c.id];
    const focused = d.focus.includes(c.id);
    const mix = focused ? d.mix[c.id] : null;
    let E = 0;
    if (focused) {
      for (const a of C.ACT_IDS) {
        const x = coinAt(a); if (!x) continue;
        let m = c.aff[a] * (1 - 0.6 * s.fatigue[a]);
        if (copyActive.includes(a)) m *= 0.7;
        if (ruleOn && c.tags.includes('school') && (a === 'sampling' || a === 'event')) m = 0;
        E += m * resp(x);
        fatigueUsed += s.fatigue[a] * x; fatigueWeight += x;
      }
      E /= 2;
    }
    // product mix: each store has an ideal premium share; the further the mix is from it, the less the store sells
    const mixVol = mix ? mixVolume(c, mix) : 1;
    let sales = 0, status = s.status, won = false;

    if (s.status === 'prospect') {
      if (focused) {
        s.progress += 1.0 * E * mixVol;
        for (const n of newsOut) if (n.ok && n.effect.progress && matches(n.effect, c, d)) s.progress += n.effect.progress;
        if (s.progress >= 1) { s.status = 'won'; s.wonQ = q; won = true; status = 'won'; sales = C.TUNE.winStart * c.potential * mixVol; }
      } else s.progress *= 0.8;
    } else {
      const ramp = s.status === 'won' ? c.potential * Math.min(C.TUNE.winCap, C.TUNE.winStart + 0.25 * (q - s.wonQ)) : s.base * (1 + C.NATURAL_GROWTH);
      sales = focused ? ramp * (1 + C.TUNE.lift * E) * mixVol : ramp * 0.97;
      if (s.status === 'existing') s.base = s.base * (1 + C.NATURAL_GROWTH);
    }

    // news effects on sales
    for (const n of newsOut) {
      if (!matches(n.effect, c, d) || !sales) continue;
      if (n.ok && n.effect.gain) sales *= 1 + n.effect.gain;
      if (!n.ok && n.effect.loss) sales *= 1 - n.effect.loss;
    }

    const premShare = mix ? C.MIXES[mix].premiumShare : 0.15 + 0.3 * c.prem;
    const margin = mix ? C.MIXES[mix].margin - schemeCut : 0.28 + 0.17 * (premShare - 0.15) / 0.45;
    let nourishSales = 0;
    if (q >= 3 && (d.nourish || []).includes(c.id) && s.status !== 'prospect') nourishSales = Math.max(sales, c.base) * 0.10 * c.nourishFit;

    // fatigue update
    for (const a of C.ACT_IDS) {
      s.fatigue[a] = s.fatigue[a] * 0.6;
      if (focused) s.fatigue[a] = clamp(s.fatigue[a] + 0.5 * coinAt(a) / 40, 0, 1);
    }
    s.lastSales = sales + nourishSales;
    rows.push({ id: c.id, name: c.name, type: c.type, focused, mix, status, won, progress: r2(Math.min(1, s.progress)), sales: r2(sales), nourishSales: r2(nourishSales), lift: r2(E), mixVol: r2(mixVol), premShare, margin, prev: r2(prev.customers[c.id].lastSales) });
  }

  // big idea
  const used = state.ideaTypes.filter(t => t === idea.type).length;
  const ideaValue = (C.IDEA_TYPES[idea.type] || C.IDEA_TYPES.other).value * clamp(idea.fit, 0, 1) * Math.pow(0.7, used);
  const coreSales = sum(rows.map(r => r.sales + r.nourishSales));
  const ideaSales = coreSales * C.IDEA_CAP * ideaValue;
  if (idea.type !== 'none') state.ideaTypes.push(idea.type);

  const sales = coreSales + ideaSales;
  const grossMargin = sum(rows.map(r => r.sales * r.margin + r.nourishSales * 0.40)) + ideaSales * 0.35;
  const profit = grossMargin - C.FIXED_COSTS;
  const premiumSales = sum(rows.map(r => r.sales * r.premShare));
  const existingSales = sum(rows.filter(r => r.status === 'existing').map(r => r.sales + r.nourishSales));
  const newSales = sum(rows.filter(r => r.status === 'won').map(r => r.sales + r.nourishSales));

  // rival copies this quarter's biggest activity next quarter
  const top = C.ACT_IDS.slice().sort((a, b) => (d.coins[b] || 0) - (d.coins[a] || 0))[0];
  state.copied.push({ activity: top, fromQ: q });

  const fatigueMeter = Object.fromEntries(C.ACT_IDS.map(a => {
    const f = d.focus.map(id => state.customers[id].fatigue[a]);
    return [a, r2(f.length ? Math.max(...f) : 0)];
  }));
  const result = {
    q, sales: r1(sales), profit: r1(profit), grossMargin: r1(grossMargin), ideaSales: r1(ideaSales), ideaValue: r2(ideaValue),
    premiumShare: r2(premiumSales / Math.max(1, sales)), prevSales: r1(prev.lastSales),
    growth: r2(sales / prev.lastSales - 1), existingSales: r1(existingSales), newSales: r1(newSales),
    wins: rows.filter(r => r.won).map(r => r.id), rows, news: newsOut.map(({ effect, ...n }) => n),
    fatigueUsed: r2(fatigueWeight ? fatigueUsed / fatigueWeight : 0), fatigueMeter, copiedNext: top, copyActive,
    ruleOn,
  };
  state.lastSales = sales; state.lastProfit = profit;
  return { result, state };
}

// Blend a pre-pulse month 1 with post-pulse months 2–3.
function resolveQuarter(town, prev, decision, q, opts = {}) {
  const flash = q >= 2 ? C.FLASH_NEWS[q] : null;
  const baseNews = C.townNews(town.id, q);
  const finalD = decision.pulse ? applyPulse(prev, decision, decision.pulse) : decision;
  const news = flash ? [...baseNews, { ...flash, scope: 'flash' }] : baseNews;
  const post = runQuarter(town, prev, finalD, q, { ...opts, news });
  if (!decision.pulse) return { ...post, finalDecision: finalD };
  const pre = runQuarter(town, prev, decision, q, { ...opts, news });
  const blend = (y, z) => r1(y / 3 + z * 2 / 3);
  const res = post.result;
  for (const k of ['sales', 'profit', 'grossMargin', 'ideaSales', 'existingSales', 'newSales']) res[k] = blend(pre.result[k], post.result[k]);
  res.growth = r2(res.sales / prev.lastSales - 1);
  post.state.lastSales = res.sales; post.state.lastProfit = res.profit;
  res.pulseUsed = true;
  return { result: res, state: post.state, finalDecision: finalD };
}

// Month-1 preview shown at the pulse: a third of the quarter on the current plan.
function pulsePreview(town, prev, decision, q, opts = {}) {
  const { result } = runQuarter(town, prev, decision, q, opts);
  return { monthSales: r1(result.sales / 3), monthTarget: r1(prev.lastSales * (1 + decision.target / 100) / 3), onTrack: result.sales >= prev.lastSales * (1 + decision.target / 100), fatigueMeter: result.fatigueMeter, copyActive: result.copyActive };
}

// ----------------------------------------------------------------------------- par
function parDecision(town, state, q) {
  const active = town.customers.filter(c => state.customers[c.id].status !== 'prospect').sort((a, b) => state.customers[b.id].lastSales - state.customers[a.id].lastSales).slice(0, 3);
  const prospect = town.customers.filter(c => state.customers[c.id].status === 'prospect').sort((a, b) => b.potential - a.potential).slice(0, 1);
  const focus = [...active, ...prospect].map(c => c.id);
  return { target: 8, focus, mix: Object.fromEntries(focus.map(id => [id, bestMix(town.customers.find(c => c.id === id))])), coins: { sampling: 17, display: 17, scheme: 17, event: 17, digital: 16, visits: 16 }, nourish: [], idea: '' };
}

const parCache = new Map();
function _parReset() { parCache.clear(); }
function parFor(townId) {
  if (parCache.has(townId)) return parCache.get(townId);
  const town = buildTown(townId);
  let st = initialState(town);
  const out = [{ q: 0, sales: st.lastSales, profit: null }];
  for (let q = 1; q <= C.QUARTERS; q++) {
    const { result, state } = resolveQuarter(town, st, parDecision(town, st, q), q);
    out.push({ q, sales: result.sales, profit: result.profit, growth: result.growth });
    st = state;
  }
  parCache.set(townId, out);
  return out;
}

// ----------------------------------------------------------------------------- scoring
function score(townId, result, decision, prevSales) {
  const par = parFor(townId)[result.q];
  const salesIdx = result.sales / par.sales;
  const profitIdx = Math.max(0, result.profit) / par.profit;
  const pctPar = 0.5 * salesIdx + 0.5 * profitIdx;
  const business = C.SCORE_WEIGHTS.business * clamp((pctPar - 0.6) / C.TUNE.busRange, 0, 1);   // full marks at 0.6 + busRange of par

  const t = decision.target / 100;
  const a = result.sales / prevSales - 1;
  const natural = C.NATURAL_TARGET;
  const ambition = clamp((t - natural) / 0.15, 0, 1);
  const achievement = clamp(1 - Math.max(0, t - a) / 0.10, 0, 1);
  const target = C.SCORE_WEIGHTS.target * (0.3 + 0.7 * ambition) * achievement;

  const spotted = result.news.filter(n => n.ok).length;
  const smart = 12 * spotted / Math.max(1, result.news.length) + 4 * clamp(result.ideaValue, 0, 1) + 4 * (1 - result.fatigueUsed);
  const total = business + target + smart;
  return {
    pctPar: r2(pctPar), business: r1(business), target: r1(target), smart: r1(smart), total: r1(total),
    ambition: r2(ambition), achievement: r2(achievement), targetGrowth: r2(t), actualGrowth: r2(a), naturalGrowth: r2(natural),
    spotted, newsCount: result.news.length, parSales: par.sales, parProfit: r1(par.profit),
  };
}

// ----------------------------------------------------------------------------- profile + strategy map
function strategyPoint(town, history) {
  if (!history.length) return null;
  const pts = history.map(h => {
    const prospects = h.decision.focus.filter(id => h.prospectsAtStart.includes(id)).length;
    return { x: prospects / Math.max(1, h.decision.focus.length), y: clamp((h.result.premiumShare - 0.15) / 0.45, 0, 1) };
  });
  return { path: pts.map(p => ({ x: r2(p.x), y: r2(p.y) })), x: r2(sum(pts.map(p => p.x)) / pts.length), y: r2(sum(pts.map(p => p.y)) / pts.length) };
}

const DIMENSIONS = ['Ambition', 'Realism', 'Risk appetite', 'Innovation', 'Customer balance', 'Agility', 'Discipline', 'Value focus'];
function profileDims(history) {
  const per = history.map(h => {
    const s = h.score, r = h.result, d = h.decision;
    const prospects = d.focus.filter(id => h.prospectsAtStart.includes(id)).length;
    const pShare = prospects / Math.max(1, d.focus.length);
    const coins = C.ACT_IDS.map(a => d.coins[a] || 0);
    return {
      'Ambition': s.ambition,
      'Realism': clamp(1 - Math.abs(s.targetGrowth - s.actualGrowth) / 0.15, 0, 1),
      'Risk appetite': clamp(0.6 * prospects / 2 + 0.4 * (Math.max(...coins) / 100) * 1.6, 0, 1),
      'Innovation': clamp(r.ideaValue, 0, 1),
      'Customer balance': clamp(1 - Math.abs(pShare - 0.4) / 0.6, 0, 1),
      'Agility': s.spotted / Math.max(1, s.newsCount),
      'Discipline': clamp(1 - r.fatigueUsed * 1.5, 0, 1),
      'Value focus': clamp(0.6 * (r.premiumShare - 0.15) / 0.45 + 0.4 * clamp(r.profit / Math.max(1, r.sales) / 0.25, 0, 1), 0, 1),
    };
  });
  const avg = k => Math.round(100 * sum(per.map(p => p[k])) / Math.max(1, per.length));
  return {
    year: Object.fromEntries(DIMENSIONS.map(k => [k, avg(k)])),
    first: per[0] ? Object.fromEntries(DIMENSIONS.map(k => [k, Math.round(100 * per[0][k])])) : null,
    last: per.length ? Object.fromEntries(DIMENSIONS.map(k => [k, Math.round(100 * per[per.length - 1][k])])) : null,
  };
}

const STYLES = [
  { keys: ['Ambition', 'Risk appetite'], name: 'The Bold Builders', line: 'You aim high and back new ground.' },
  { keys: ['Realism', 'Discipline'], name: 'The Steady Growers', line: 'You promise what you can deliver, and deliver it.' },
  { keys: ['Innovation', 'Agility'], name: 'The Spark Seekers', line: 'You see what is changing and try something new.' },
  { keys: ['Customer balance', 'Value focus'], name: 'The Value Shapers', line: 'You grow the right customers with the right products.' },
  { keys: ['Agility', 'Ambition'], name: 'The Fast Movers', line: 'You read the market quickly and push hard.' },
  { keys: ['Innovation', 'Ambition'], name: 'The Trailblazers', line: 'Big targets, bigger ideas.' },
  { keys: ['Realism', 'Value focus'], name: 'The Smart Earners', line: 'Grounded targets and a sharp eye on profit.' },
  { keys: ['Discipline', 'Agility'], name: 'The Sharp Adapters', line: 'You change course before habits get expensive.' },
];
function leaderStyle(dims) {
  let best = STYLES[0], bestV = -1;
  for (const s of STYLES) { const v = s.keys.reduce((t, k) => t + dims[k], 0); if (v > bestV) { bestV = v; best = s; } }
  return best;
}

module.exports = { _parReset,
  buildTown, initialState, emptyDecision, validate, applyPulse, runQuarter, resolveQuarter, pulsePreview, parFor, parDecision,
  score, strategyPoint, mixVolume, bestMix, profileDims, leaderStyle, DIMENSIONS, evalTest,
};
