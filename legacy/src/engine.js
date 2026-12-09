// BOUNDLESS – deterministic simulation engine.
// Same territory state + decisions + event + engine version => identical outputs. No randomness.
const C = require('./config');
const { SEG_IDS, SKU_IDS, CH_IDS, COEF } = C;

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const r2 = x => Math.round(x * 100) / 100;
const r1 = x => Math.round(x * 10) / 10;
const sum = arr => arr.reduce((a, b) => a + b, 0);
const clone = o => JSON.parse(JSON.stringify(o));
const byId = (list, id) => list.find(x => x.id === id);
const lin = (x, x0, x1) => clamp((x - x0) / (x1 - x0), 0, 1) * 100;
const territoryOf = id => byId(C.TERRITORIES, id);

// ---------------------------------------------------------------- decisions

// One-off costs scale with territory size so a small territory is not priced out of innovation or capacity.
function costScale(s) { return clamp((s && s.scale) || 1, 0.5, 1.6); }
function oneOffCosts(s) {
  const k = costScale(s);
  const r = v => Math.max(1, Math.round(v * k));
  return {
    innovation: Object.fromEntries(C.INNOVATIONS.map(i => [i.id, r(i.cost)])),
    research: Object.fromEntries(C.RESEARCH.map(x => [x.id, r(x.cost)])),
    creativeRefresh: r(COEF.creativeRefreshCost),
    capacityExpansion: r(COEF.capacityExpansionCost),
    innovationComplexity: Math.round(COEF.innovationComplexityCost * k * 10) / 10,
  };
}

function budgetTotal(d, s) {
  const b = d.budget || {};
  const oc = oneOffCosts(s);
  let total = ['advertising', 'trade', 'distribution', 'engagement', 'capability'].reduce((a, k) => a + (Number(b[k]) || 0), 0);
  if (d.innovation && oc.innovation[d.innovation]) total += oc.innovation[d.innovation];
  for (const rid of d.research || []) if (oc.research[rid]) total += oc.research[rid];
  if (d.refreshCreative) total += oc.creativeRefresh;
  if (d.capacityExpansion) total += oc.capacityExpansion;
  return total;
}

function defaultDecision(state) {
  const T = territoryOf(state.territoryId);
  const segsByMix = [...SEG_IDS].sort((a, b) => T.mix[b] - T.mix[a]);
  const B = state.budget;
  const prod = {};
  for (const k of SKU_IDS) prod[k] = Math.round((state.expectedSales?.[k] || 0) * 1.05 * 10) / 10;
  const promo = COEF.promoOptions.reduce((best, p) => Math.abs(p - T.promoHistory) < Math.abs(best - T.promoHistory) ? p : best, 0);
  return {
    primarySegment: segsByMix[0], secondarySegment: segsByMix[1], adSplit: 70,
    skuRoles: { ...(state.skuRoles || T.skuSupport) },
    priceChange: Object.fromEntries(SKU_IDS.map(k => [k, 0])),
    promo,
    budget: { advertising: Math.round(B * 0.3), trade: Math.round(B * 0.2), distribution: Math.round(B * 0.2), engagement: Math.round(B * 0.15), capability: Math.round(B * 0.05) },
    media: 'MASS', message: state.lastMessage || 'TASTE', refreshCreative: false,
    channelSplit: { GT: 20, MT: 20, EC: 20, CV: 20, OG: 20 },
    engagementFreq: 2, innovation: '', research: [], capacityExpansion: false,
    production: prod,
    notes: {},
  };
}

// Returns { ok, errors[], warnings[], decision (normalised) }
function validateDecision(state, raw) {
  const errors = [], warnings = [];
  const d = clone(raw || {});
  if (!SEG_IDS.includes(d.primarySegment)) errors.push('Choose a primary segment.');
  if (d.secondarySegment && !SEG_IDS.includes(d.secondarySegment)) d.secondarySegment = '';
  if (d.secondarySegment === d.primarySegment) d.secondarySegment = '';
  d.adSplit = clamp(Number(d.adSplit ?? 70), 50, 100);
  d.skuRoles = d.skuRoles || {};
  for (const k of SKU_IDS) if (!C.SKU_ROLES[d.skuRoles[k]]) d.skuRoles[k] = 'defend';
  d.priceChange = d.priceChange || {};
  for (const k of SKU_IDS) { const v = Number(d.priceChange[k] || 0); d.priceChange[k] = COEF.priceChangeOptions.includes(v) ? v : 0; }
  d.promo = COEF.promoOptions.includes(Number(d.promo)) ? Number(d.promo) : 0;
  d.budget = d.budget || {};
  for (const k of ['advertising', 'trade', 'distribution', 'engagement', 'capability']) {
    const v = Number(d.budget[k] || 0);
    if (!(v >= 0)) errors.push(`Budget for ${k} must be zero or more.`);
    d.budget[k] = Math.max(0, Math.round(v * 10) / 10);
  }
  if (!byId(C.MEDIA, d.media)) d.media = 'MASS';
  if (!byId(C.MESSAGES, d.message)) d.message = 'TASTE';
  d.refreshCreative = !!d.refreshCreative;
  d.capacityExpansion = !!d.capacityExpansion;
  d.channelSplit = d.channelSplit || {};
  for (const ch of CH_IDS) d.channelSplit[ch] = Math.max(0, Number(d.channelSplit[ch] || 0));
  const chSum = sum(CH_IDS.map(ch => d.channelSplit[ch]));
  if (Math.abs(chSum - 100) > 0.5) errors.push(`Channel split must add up to 100% (now ${r1(chSum)}%).`);
  d.engagementFreq = [1, 2, 3].includes(Number(d.engagementFreq)) ? Number(d.engagementFreq) : 2;
  if (d.innovation && !byId(C.INNOVATIONS, d.innovation)) d.innovation = '';
  if (d.innovation && (state.launched || []).includes(d.innovation)) { errors.push('That innovation has already been launched.'); }
  if (d.innovation && state.pendingInnovation && state.pendingInnovation.id === d.innovation) errors.push('That innovation is already in development.');
  d.research = (d.research || []).filter(r => byId(C.RESEARCH, r));
  d.production = d.production || {};
  for (const k of SKU_IDS) d.production[k] = Math.max(0, Math.round(Number(d.production[k] || 0) * 10) / 10);
  const prodTotal = sum(SKU_IDS.map(k => d.production[k]));
  if (prodTotal > state.capacity + 0.05) warnings.push(`Production plan (${r1(prodTotal)}k units) exceeds capacity (${r1(state.capacity)}k). It will be scaled down.`);
  const spend = budgetTotal(d, state);
  if (spend > state.budget + 0.05) errors.push(`Total spend ${r1(spend)} BC exceeds this round's budget of ${r1(state.budget)} BC.`);
  const growCount = SKU_IDS.filter(k => d.skuRoles[k] === 'grow').length;
  if (growCount > 3) warnings.push(`${growCount} SKUs marked Grow – focus may suffer.`);
  d.notes = d.notes || {};
  return { ok: errors.length === 0, errors, warnings, decision: d, spend };
}

// ---------------------------------------------------------------- state creation

function newCompetitors(T) {
  return T.competitors.map((c, i) => {
    const A = C.COMPETITOR_ARCHETYPES[c.archetype];
    let bias = A.bias;
    if (!bias) { bias = {}; for (const s of SEG_IDS) bias[s] = s === c.niche ? 0.12 : -0.07; }
    return { id: `C${i + 1}`, name: c.name, archetype: c.archetype, label: A.label, niche: c.niche || null, strongest: !!c.strongest,
      responsePoints: c.budget, bias: { ...bias }, offset: 0, boosts: [], scheduled: [], moves: [] };
  });
}

function initialState(territoryId) {
  const T = territoryOf(territoryId);
  const s = {
    territoryId, round: 0, engineVersion: C.ENGINE_VERSION,
    aw: Object.fromEntries(SEG_IDS.map(seg => [seg, clamp(T.awareness + ({ VAL: 0.03, IND: 0, YNG: -0.04, GIF: -0.06, MND: -0.1 })[seg], 0.1, 0.95)])),
    pref: Object.fromEntries(SEG_IDS.map(seg => [seg, T.preference])),
    trust: T.trust,
    dist: { ...T.distribution },
    vis: Object.fromEntries(CH_IDS.map(ch => [ch, 0.45])),
    sat: Object.fromEntries(CH_IDS.map(ch => [ch, 0.3])),
    wear: Object.fromEntries(SEG_IDS.map(seg => [seg, 1])),
    capability: 0.35,
    promoDependence: T.promoHistory / 100 * 1.2,
    lastPromo: T.promoHistory, lastMessage: 'TASTE',
    fitBonus: Object.fromEntries(SKU_IDS.map(k => [k, {}])),
    cogsMult: Object.fromEntries(SKU_IDS.map(k => [k, 1])),
    channelCostAdd: Object.fromEntries(CH_IDS.map(ch => [ch, 0])),
    growthAdd: Object.fromEntries(SEG_IDS.map(seg => [seg, 0])),
    promoFatigueEvent: 0,
    activeEvents: [],
    pendingInnovation: null, launched: [],
    lastFillRate: 0.95,
    skuRoles: { ...T.skuSupport },
    competitors: newCompetitors(T),
    history: [],
    scale: 1, budget: 40, capacity: 100, cash: 0, fixedCost: 0, inventory: {}, expectedSales: {},
  };
  // Pass 1: rough scale from expected revenue, then calibrate competitors so we start at the dossier share.
  const estRevenue = T.demandIndex * T.startShare * 11.5 * 0.92;
  s.scale = estRevenue / 300;
  s.budget = Math.round(estRevenue * COEF.budgetShare);
  s.fixedCost = estRevenue * COEF.fixedCostShare;
  for (let pass = 0; pass < 2; pass++) {
    calibrate(s, T);
    const res = simulate(s, { ...defaultDecision(s), production: bigProduction() }, 0, 'NONE', { calibration: true });
    s.expectedSales = Object.fromEntries(SKU_IDS.map(k => [k, res.result.skus[k].demand]));
    const nr = res.result.finance.netRevenue;
    s.budget = Math.round(nr * COEF.budgetShare);
    s.fixedCost = r2(nr * COEF.fixedCostShare);
    s.scale = nr / 300;
  }
  calibrate(s, T);
  const totalDemand = sum(SKU_IDS.map(k => s.expectedSales[k]));
  s.capacity = r1(totalDemand * COEF.baseCapacityMultiple);
  s.inventory = Object.fromEntries(SKU_IDS.map(k => [k, r1(s.expectedSales[k] * COEF.startInventoryWeeks)]));
  // Baseline round (round 0) under the status quo plan.
  const base = simulate(s, { ...defaultDecision(s), production: Object.fromEntries(SKU_IDS.map(k => [k, s.expectedSales[k]])) }, 0, 'NONE', { calibration: true });
  s.cash = r1(base.result.finance.netRevenue * COEF.startCashShare);
  s.baseBudget = s.budget;
  s.baseline = {
    netRevenue: base.result.finance.netRevenue,
    contribution: base.result.finance.contribution,
    operatingResult: base.result.finance.operatingResult,
    share: base.result.market.share,
    segShare: Object.fromEntries(SEG_IDS.map(seg => [seg, base.result.segments[seg].share])),
    availability: base.result.brand.availability,
    brandIndex: base.result.brand.brandIndex,
    units: base.result.market.ourUnits,
    skus: Object.fromEntries(SKU_IDS.map(k => [k, { revenue: base.result.skus[k].revenue, units: base.result.skus[k].sold }])),
    trend: [-2, -1, 0].map(i => ({ period: i === 0 ? 'Last period' : `${-i} periods ago`, netRevenue: r1(base.result.finance.netRevenue / Math.pow(1 + T.growth, -i)) })),
    spend: budgetTotal(defaultDecision(s), s),
    cash: s.cash,
    report: base.result,
  };
  s.lastSegShare = { ...s.baseline.segShare };
  return s;
}

function bigProduction() { return Object.fromEntries(SKU_IDS.map(k => [k, 1e6])); }

// Find a competitor offset so our branded share at baseline matches the dossier.
function calibrate(s, T) {
  let lo = -1, hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    for (const c of s.competitors) c.offset = mid;
    const res = simulate(s, { ...defaultDecision(s), production: bigProduction() }, 0, 'NONE', { calibration: true });
    if (res.result.market.share > T.startShare) lo = mid; else hi = mid;
  }
  for (const c of s.competitors) c.offset = (lo + hi) / 2;
}

// ---------------------------------------------------------------- core simulation

function competitorAttr(c, seg, round) {
  let a = c.offset + c.bias[seg] + (c.strongest ? 0.02 : 0);
  for (const b of c.boosts) if (b.seg === seg && round >= b.from && round <= b.to) a += b.amt;
  return a;
}

function executionQuality(s, d, availPrimary) {
  const segCount = d.secondarySegment ? 2 : 1;
  const growCount = SKU_IDS.filter(k => d.skuRoles[k] === 'grow').length;
  const activeCh = CH_IDS.filter(ch => d.channelSplit[ch] >= 10).length;
  const focus = (growCount <= 2 ? 1 : growCount === 3 ? 0.93 : 0.84) * (activeCh <= 3 ? 1 : activeCh === 4 ? 0.97 : 0.94) * (segCount <= 2 ? 1 : 0.9);
  // Readiness: production for grow SKUs covers expected demand.
  let ready = 1;
  for (const k of SKU_IDS) {
    if (d.skuRoles[k] !== 'grow') continue;
    const need = (s.expectedSales[k] || 0) * 1.05;
    const have = (d.production[k] || 0) + (s.inventory[k] || 0);
    if (need > 0 && have < need * 0.95) ready -= 0.05;
  }
  ready = clamp(ready, 0.85, 1);
  const coordination = availPrimary >= 0.5 ? 1 : availPrimary >= 0.4 ? 0.95 : 0.9;
  const capability = 0.9 + 0.2 * s.capability;
  const measurement = (d.research && d.research.length) || (d.notes && (d.notes.evidence || '').trim().length > 10) ? 1.02 : 0.98;
  const E = clamp(focus * ready * coordination * capability * measurement, 0.7, 1.12);
  return { E: r2(E), focus: r2(focus), readiness: r2(ready), coordination: r2(coordination), capability: r2(capability), measurement: r2(measurement) };
}

// simulate: pure function. Returns { state: next state, result: round report data }.
function simulate(state0, decision, round, eventId, opts = {}) {
  const s = clone(state0);
  const d = decision;
  const T = territoryOf(s.territoryId);
  const W = COEF.weights;
  const ev = C.EVENTS[eventId] || C.EVENTS.NONE;
  const scale = s.scale;
  const notes = [];

  // --- events: register at start of round
  if (!opts.calibration && ev.id !== 'NONE' && !s.activeEvents.find(e => e.id === ev.id)) {
    const fx = ev.effects;
    s.activeEvents.push({ id: ev.id, from: round, to: round + (fx.duration || 1) - 1 });
    if (fx.cogs) for (const k in fx.cogs) s.cogsMult[k] = r2(s.cogsMult[k] * (1 + fx.cogs[k]));
    if (fx.cogsAll) for (const k of SKU_IDS) s.cogsMult[k] = r2(s.cogsMult[k] * (1 + fx.cogsAll));
    if (fx.permanentGrowth) for (const seg in fx.permanentGrowth) s.growthAdd[seg] += fx.permanentGrowth[seg];
    if (fx.fitShift) for (const k in fx.fitShift) for (const seg in fx.fitShift[k]) s.fitBonus[k][seg] = (s.fitBonus[k][seg] || 0) + fx.fitShift[k][seg];
    if (fx.promoFatigue) s.promoFatigueEvent = Math.max(s.promoFatigueEvent, fx.promoFatigue);
    if (fx.channelCost) for (const ch in fx.channelCost) s.channelCostAdd[ch] += fx.channelCost[ch];
    if (fx.competitorLaunch) {
      const seg = fx.competitorLaunch;
      const c = s.competitors.find(x => x.niche === seg) || s.competitors.find(x => x.archetype === 'FAST_FOLLOWER') || s.competitors[s.competitors.length - 1];
      c.boosts.push({ seg, amt: 0.03, from: round, to: 99, kind: 'launch' });
      c.moves.push({ round, text: `${c.name} launched a new ${segName(seg)} product (market event).` });
    }
  }
  const evActive = s.activeEvents.filter(e => round >= e.from && round <= e.to).map(e => C.EVENTS[e.id]);
  const segEventMult = Object.fromEntries(SEG_IDS.map(seg => [seg, 1 + sum(evActive.map(e => (e.effects.segDemand || {})[seg] || 0))]));
  const capShock = sum(evActive.map(e => e.effects.capacity || 0));
  const festival = evActive.some(e => e.id === 'FESTIVAL');

  // --- innovation launches scheduled for this round
  if (s.pendingInnovation && s.pendingInnovation.launchRound <= round) {
    const inv = byId(C.INNOVATIONS, s.pendingInnovation.id);
    for (const seg in inv.bonus) s.fitBonus[inv.sku][seg] = (s.fitBonus[inv.sku][seg] || 0) + inv.bonus[seg];
    s.launched.push(inv.id);
    s.launchedThisRound = inv.id;
    notes.push(`${inv.name} launched this round.`);
    s.pendingInnovation = null;
  } else s.launchedThisRound = null;

  // --- demand
  const demand = {};
  for (const seg of SEG_IDS) {
    const g = T.segGrowth[seg] + s.growthAdd[seg];
    const dip = d.promo < s.lastPromo ? 1 - (s.lastPromo - d.promo) * 0.004 : 1; // post-promotion dip
    demand[seg] = T.demandIndex * T.mix[seg] * Math.pow(1 + g * COEF.growthPerRound, round) * segEventMult[seg] * dip;
  }

  // --- targeting
  const alloc = Object.fromEntries(SEG_IDS.map(seg => [seg, 0]));
  if (d.secondarySegment) { alloc[d.primarySegment] = d.adSplit / 100; alloc[d.secondarySegment] = 1 - d.adSplit / 100; }
  else alloc[d.primarySegment] = 1;

  // --- capability (updated first: it is the team's execution stock this round)
  s.capability = clamp(s.capability * (1 - COEF.capabilityDecay) + COEF.capabilityK * Math.sqrt((d.budget.capability || 0) / scale) * (1 - s.capability), 0.05, 0.95);

  // --- distribution & trade activation
  const capDefend = {};
  for (const c of s.competitors) for (const b of c.boosts) if (b.kind === 'channel' && round >= b.from && round <= b.to) capDefend[b.ch] = true;
  const distBefore = { ...s.dist };
  for (const ch of CH_IDS) {
    const share = d.channelSplit[ch] / 100;
    const dSpend = d.budget.distribution * share / scale;
    const tSpend = d.budget.trade * share / scale;
    let shock = sum(evActive.map(e => (e.effects.distributionShock || {})[ch] || 0));
    if (shock && !opts.calibration) shock *= (1 - clamp(dSpend / 3, 0, 0.8));
    s.dist[ch] = clamp(s.dist[ch] * (1 - COEF.distDecay) + COEF.distK * Math.sqrt(dSpend) * (1 - s.dist[ch]) + shock * s.dist[ch], 0.05, 0.97);
    const satFactor = 1 / (1 + s.sat[ch]);
    let visGain = COEF.visK * Math.sqrt(tSpend) * satFactor * (1 - s.vis[ch]);
    if (capDefend[ch]) visGain *= 0.7;
    s.vis[ch] = clamp(COEF.visFloor + (s.vis[ch] - COEF.visFloor) * (1 - COEF.visDecay) + visGain, 0.1, 0.95);
    s.sat[ch] = clamp(s.sat[ch] * 0.65 + tSpend / 4, 0, 3);
  }
  const stockFactor = 0.85 + 0.15 * s.lastFillRate;
  const availability = {};
  for (const seg of SEG_IDS) {
    availability[seg] = clamp(sum(CH_IDS.map(ch => C.CHANNEL_AFFINITY[seg][ch] * s.dist[ch] * (0.75 + 0.25 * s.vis[ch]))) * stockFactor, 0, 1);
  }
  const X = executionQuality(s, d, availability[d.primarySegment]);
  const E = X.E;

  // --- advertising
  const media = byId(C.MEDIA, d.media), msg = byId(C.MESSAGES, d.message);
  const campaign = {}, reach = {};
  let overFrequency = 0;
  for (const seg of SEG_IDS) {
    s.aw[seg] = s.aw[seg] - COEF.awarenessDecay * (s.aw[seg] - 0.15);
    if (!alloc[seg]) { campaign[seg] = 0; reach[seg] = 0; continue; }
    if (d.message === s.lastMessage && !d.refreshCreative) s.wear[seg] = clamp(s.wear[seg] * COEF.wearOutRepeat, 0.35, 1);
    else s.wear[seg] = 1;
    const eff = d.budget.advertising * alloc[seg] * media.fit[seg] * media.eff / scale;
    const capped = Math.min(eff, COEF.reachThreshold) + COEF.excessReachValue * Math.max(0, eff - COEF.reachThreshold);
    if (eff > 2.2 * COEF.reachThreshold) overFrequency += 0.012;
    const rel = msg.fit[seg];
    reach[seg] = r2(eff);
    s.aw[seg] = clamp(s.aw[seg] + COEF.awarenessK * Math.sqrt(capped * rel) * s.wear[seg] * E * (1 - s.aw[seg]), 0.05, 0.97);
    campaign[seg] = clamp(rel * Math.sqrt(capped / COEF.reachThreshold) * s.wear[seg] * media.fit[seg], 0, 1);
  }

  // --- consumer engagement cadence
  const engage = {};
  let fatigue = overFrequency;
  for (const seg of SEG_IDS) {
    if (!alloc[seg]) { engage[seg] = 0; continue; }
    const opt = seg === 'GIF' && festival ? 3 : C.SEGMENTS.find(x => x.id === seg).freqOpt;
    const f = d.engagementFreq;
    const freqFactor = f === opt ? 1 : f > opt ? 0.6 : 0.72;
    if (f > opt) fatigue += 0.015 * alloc[seg] * (f - opt);
    const effE = d.budget.engagement * alloc[seg] / scale;
    engage[seg] = COEF.engagementK * Math.sqrt(effE) * freqFactor * E;
  }

  // --- product fit and SKU weights
  const roleW = k => C.SKU_ROLES[d.skuRoles[k]].weight;
  const fitOf = (k, seg) => clamp(byId(C.SKUS, k).fit[seg] + (s.fitBonus[k][seg] || 0), 0, 1.2);
  const productFit = {};
  for (const seg of SEG_IDS) {
    const active = SKU_IDS.filter(k => d.skuRoles[k] !== 'deprioritise');
    const mx = Math.max(...(active.length ? active : SKU_IDS).map(k => fitOf(k, seg)));
    const avg = sum(SKU_IDS.map(k => roleW(k) * fitOf(k, seg))) / sum(SKU_IDS.map(roleW));
    productFit[seg] = 0.5 * mx + 0.5 * avg;
  }

  // --- price & promotion
  const promoFatigue = clamp(s.promoDependence * 0.6 + s.promoFatigueEvent, 0, 0.8);
  const promoEff = d.promo / 100 * (1 - promoFatigue);
  const priceValue = {}, priceIdx = {};
  for (const seg of SEG_IDS) {
    const wts = SKU_IDS.map(k => roleW(k) * fitOf(k, seg));
    const idx = sum(SKU_IDS.map((k, i) => wts[i] * (1 + d.priceChange[k] / 100))) / sum(wts);
    priceIdx[seg] = idx;
    const sens = C.SEGMENTS.find(x => x.id === seg).priceSens * T.priceSensMult;
    let gap = (idx - 1) - promoEff;
    if (gap > 0) gap *= clamp(1 - 0.9 * (s.pref[seg] - 0.4), 0.45, 1.1); // preference supports premium pricing
    priceValue[seg] = clamp(0.55 - sens * gap * 2.2, 0, 1);
  }

  // --- preference update (this round's actions)
  for (const seg of SEG_IDS) {
    let p = s.pref[seg] - COEF.prefDecay * (s.pref[seg] - COEF.prefAnchor);
    p += engage[seg] * (1 - p) + 0.04 * campaign[seg] + 0.08 * (s.trust - 0.6) + 0.05 * (productFit[seg] - 0.55);
    if (d.promo > 10) p -= (d.promo - 10) / 100 * 0.6; // deal-seeking erodes brand preference
    s.pref[seg] = clamp(p, 0.1, 0.95);
  }

  // --- attractiveness & share (softmax with outside/unmet option)
  const seg = {};
  for (const sg of SEG_IDS) {
    const comps = {
      fit: productFit[sg], price: priceValue[sg], awareness: s.aw[sg], preference: s.pref[sg], availability: availability[sg], campaign: campaign[sg],
    };
    const ours = W.fit * comps.fit + W.price * comps.price + W.awareness * comps.awareness + W.preference * comps.preference + W.availability * comps.availability + W.campaign * comps.campaign;
    const compAttr = s.competitors.map(c => ours * 0 + baseCompAttr(s, sg) + competitorAttr(c, sg, round));
    const all = [ours, ...compAttr];
    const outside = sum(all) / all.length - COEF.outsideGap;
    const ex = [...all, outside].map(a => Math.exp(a / COEF.temperature));
    const tot = sum(ex);
    let ourShareTotal = Math.min(ex[0] / tot, COEF.maxShare);
    const compShareTotal = compAttr.map((_, i) => ex[i + 1] / tot);
    seg[sg] = { demand: demand[sg], comps, attr: ours, compAttr, outsideShare: ex[ex.length - 1] / tot, ourShareTotal, compShareTotal };
  }

  // --- units by segment and SKU (before supply)
  const conv = 0.94 + 0.06 * E;
  const skuSegDemand = Object.fromEntries(SKU_IDS.map(k => [k, {}]));
  for (const sg of SEG_IDS) {
    const units = seg[sg].demand * seg[sg].ourShareTotal * conv;
    seg[sg].ourDemand = units;
    const sens = C.SEGMENTS.find(x => x.id === sg).priceSens * T.priceSensMult;
    const w = SKU_IDS.map(k => roleW(k) * Math.pow(fitOf(k, sg), 2) * Math.pow(1 + d.priceChange[k] / 100, -2 * sens));
    const tw = sum(w);
    SKU_IDS.forEach((k, i) => { skuSegDemand[k][sg] = units * w[i] / tw; });
  }

  // --- supply
  const capacity = s.capacity * (1 + capShock);
  const reqProd = sum(SKU_IDS.map(k => d.production[k] || 0));
  const prodScale = reqProd > capacity ? capacity / reqProd : 1;
  if (prodScale < 1 && !opts.calibration) notes.push(`Production plan exceeded capacity; all SKUs scaled to ${Math.round(prodScale * 100)}%.`);
  const skus = {};
  let soldTotal = 0, demandTotal = 0;
  for (const k of SKU_IDS) {
    const D = sum(SEG_IDS.map(sg => skuSegDemand[k][sg]));
    const produced = (d.production[k] || 0) * prodScale;
    const avail = (s.inventory[k] || 0) + produced;
    const sold = Math.min(D, avail);
    const fill = D > 0 ? sold / D : 1;
    const end = avail - sold;
    const sk = byId(C.SKUS, k);
    const wastage = end * (k === 'BOX' && festival ? sk.wastage * 0.5 : sk.wastage);
    skus[k] = { demand: D, produced, available: avail, sold, fill, lost: D - sold, endInventory: end - wastage, wastage };
    soldTotal += sold; demandTotal += D;
  }
  const fillRate = demandTotal > 0 ? soldTotal / demandTotal : 1;
  for (const sg of SEG_IDS) {
    seg[sg].ourSold = sum(SKU_IDS.map(k => skuSegDemand[k][sg] * skus[k].fill));
    const compUnits = sum(seg[sg].compShareTotal.map(x => x * seg[sg].demand));
    seg[sg].compUnits = compUnits;
    seg[sg].share = seg[sg].ourSold / (seg[sg].ourSold + compUnits);
  }

  // --- finance
  let gross = 0, cogs = 0, prodCost = 0, wasteValue = 0, holding = 0;
  for (const k of SKU_IDS) {
    const sk = byId(C.SKUS, k);
    const price = sk.price * (1 + d.priceChange[k] / 100);
    const unitCost = sk.cost * s.cogsMult[k];
    skus[k].price = price; skus[k].unitCost = unitCost;
    skus[k].grossSales = skus[k].sold * price;
    gross += skus[k].grossSales;
    cogs += skus[k].sold * unitCost;
    prodCost += skus[k].produced * unitCost;
    wasteValue += skus[k].wastage * unitCost;
    holding += skus[k].endInventory * unitCost * COEF.holdingCost;
  }
  // channel mix of our sales
  const chSales = Object.fromEntries(CH_IDS.map(ch => [ch, 0]));
  for (const sg of SEG_IDS) {
    const w = CH_IDS.map(ch => C.CHANNEL_AFFINITY[sg][ch] * s.dist[ch]);
    const tw = sum(w) || 1;
    CH_IDS.forEach((ch, i) => { chSales[ch] += seg[sg].ourSold * w[i] / tw; });
  }
  const chTotal = sum(CH_IDS.map(ch => chSales[ch])) || 1;
  const channelRate = sum(CH_IDS.map(ch => chSales[ch] / chTotal * (byId(C.CHANNELS, ch).cost + s.channelCostAdd[ch])));
  const consumerDiscounts = gross * d.promo / 100;
  const tradeDiscounts = (gross - consumerDiscounts) * channelRate * 0.6;
  const returns = gross * 0.01;
  const netRevenue = gross - consumerDiscounts - tradeDiscounts - returns;
  const grossProfit = netRevenue - cogs;
  const fulfilment = (gross - consumerDiscounts) * channelRate * 0.4;
  const variableActivation = d.budget.trade + d.budget.engagement;
  const contribution = grossProfit - fulfilment - variableActivation - wasteValue - holding;
  const oc = oneOffCosts(s);
  const inv = d.innovation ? byId(C.INNOVATIONS, d.innovation) : null;
  const innovationCost = (inv ? oc.innovation[inv.id] : 0) + oc.innovationComplexity * s.launched.length;
  const researchCost = sum((d.research || []).map(r => oc.research[r]));
  const advertising = d.budget.advertising + (d.refreshCreative ? oc.creativeRefresh : 0);
  const otherInvest = d.budget.distribution + d.budget.capability + (d.capacityExpansion ? oc.capacityExpansion : 0);
  const operatingResult = contribution - advertising - innovationCost - researchCost - otherInvest - s.fixedCost;
  const openingCash = s.cash;
  const receipts = netRevenue;
  const payments = prodCost + fulfilment + d.budget.trade + d.budget.engagement + holding + advertising + innovationCost + researchCost + otherInvest + s.fixedCost;
  let closingCash = openingCash + receipts - payments;
  const interest = closingCash < 0 ? -closingCash * 0.05 : 0;
  closingCash -= interest;
  const spend = budgetTotal(d, s);

  // --- consumer relationship
  const satisfaction = soldTotal > 0 ? sum(SEG_IDS.map(sg => seg[sg].ourSold * productFit[sg])) / soldTotal : 0.6;
  s.trust = clamp(s.trust + 0.25 * (fillRate - 0.92) + 0.12 * (satisfaction - 0.6) + 0.02 * (E - 1) - fatigue - (d.promo > 15 ? 0.02 : 0), 0.2, 0.95);

  // --- carry-forward updates
  s.promoDependence = clamp(s.promoDependence * (1 - COEF.promoDependenceDecay) + d.promo / 100 * COEF.promoDependenceGain * 0.35, 0, 0.6);
  s.lastPromo = d.promo;
  s.lastMessage = d.message;
  s.lastFillRate = fillRate;
  for (const k of SKU_IDS) s.inventory[k] = r2(skus[k].endInventory);
  s.cash = r2(closingCash);
  if (d.capacityExpansion) s.capacity = r1(s.capacity * (1 + COEF.capacityExpansionGain));
  if (inv && !opts.calibration) s.pendingInnovation = { id: inv.id, launchRound: round + 1, startedRound: round };
  const opMargin = netRevenue > 0 ? operatingResult / netRevenue : -1;
  s.budget = Math.round((s.baseBudget || s.budget) * clamp(1 + 0.6 * opMargin - 0.05, 0.85, 1.15) * (closingCash < 0 ? 0.9 : 1));
  // forecast next round's SKU demand (used for default production and readiness)
  s.expectedSales = Object.fromEntries(SKU_IDS.map(k => [k, r1(skus[k].demand * (1 + T.growth * COEF.growthPerRound))]));
  s.skuRoles = { ...d.skuRoles };

  // --- outputs
  const ourUnits = soldTotal;
  const compUnitsTotal = sum(SEG_IDS.map(sg => seg[sg].compUnits));
  const share = ourUnits / (ourUnits + compUnitsTotal);
  const demandTotalCat = sum(SEG_IDS.map(sg => demand[sg]));
  const popW = sg => demand[sg] / demandTotalCat;
  const awAvg = sum(SEG_IDS.map(sg => s.aw[sg] * popW(sg)));
  const prefAvg = sum(SEG_IDS.map(sg => s.pref[sg] * popW(sg)));
  const availAvg = sum(SEG_IDS.map(sg => availability[sg] * popW(sg)));
  const skuRev = SKU_IDS.map(k => skus[k].grossSales);
  const revTot = sum(skuRev) || 1;
  const hhi = sum(skuRev.map(v => Math.pow(v / revTot, 2)));

  const result = {
    round, eventId: ev.id, engineVersion: C.ENGINE_VERSION,
    execution: X,
    market: {
      categoryDemand: r1(demandTotalCat), ourUnits: r1(ourUnits), share: r2(share * 100) / 100, shareTotalInclUnmet: r2(ourUnits / demandTotalCat),
      unmetShare: r2(sum(SEG_IDS.map(sg => seg[sg].outsideShare * demand[sg])) / demandTotalCat),
    },
    segments: Object.fromEntries(SEG_IDS.map(sg => [sg, {
      demand: r1(seg[sg].demand), ourDemand: r1(seg[sg].ourDemand), ourSold: r1(seg[sg].ourSold), share: r2(seg[sg].share * 100) / 100,
      awareness: r2(s.aw[sg]), preference: r2(s.pref[sg]), availability: r2(availability[sg]), productFit: r2(productFit[sg]),
      priceValue: r2(priceValue[sg]), campaign: r2(campaign[sg]), reach: reach[sg], engagement: r2(engage[sg]), priceIndex: r2(priceIdx[sg]),
      attractiveness: r2(seg[sg].attr), competitorAttractiveness: seg[sg].compAttr.map(r2),
      competitorShares: seg[sg].compShareTotal.map((x, i) => ({ id: s.competitors[i].id, name: s.competitors[i].name, share: r2(x * seg[sg].demand / (seg[sg].ourSold + seg[sg].compUnits)) })),
    }])),
    skus: Object.fromEntries(SKU_IDS.map(k => [k, {
      role: d.skuRoles[k], price: r2(skus[k].price), unitCost: r2(skus[k].unitCost), demand: r1(skus[k].demand), produced: r1(skus[k].produced),
      sold: r1(skus[k].sold), lost: r1(skus[k].lost), fill: r2(skus[k].fill), endInventory: r1(skus[k].endInventory), wastage: r1(skus[k].wastage),
      revenue: r1(skus[k].grossSales), contribution: r1(skus[k].grossSales * (1 - d.promo / 100) * (1 - channelRate - 0.01) - skus[k].sold * skus[k].unitCost),
      revenueShare: r2(skus[k].grossSales / revTot),
    }])),
    channels: Object.fromEntries(CH_IDS.map(ch => [ch, {
      distribution: r2(s.dist[ch]), distributionChange: r2(s.dist[ch] - distBefore[ch]), visibility: r2(s.vis[ch]), saturation: r2(s.sat[ch]),
      salesShare: r2(chSales[ch] / chTotal), cost: r2(byId(C.CHANNELS, ch).cost + s.channelCostAdd[ch]), spend: r1((d.budget.trade + d.budget.distribution) * d.channelSplit[ch] / 100),
    }])),
    brand: {
      awareness: r2(awAvg), preference: r2(prefAvg), trust: r2(s.trust), availability: r2(availAvg), satisfaction: r2(satisfaction),
      brandIndex: r2((awAvg + prefAvg + s.trust) / 3), promoDependence: r2(s.promoDependence), promoFatigue: r2(promoFatigue), capability: r2(s.capability),
      portfolioHHI: r2(hhi),
    },
    marketing: {
      advertising: r1(advertising), media: d.media, message: d.message, wearOut: Object.fromEntries(SEG_IDS.filter(sg => alloc[sg]).map(sg => [sg, r2(s.wear[sg])])),
      overFrequency: overFrequency > 0, engagementFatigue: r2(fatigue), engagementFreq: d.engagementFreq,
    },
    supply: { capacity: r1(capacity), requested: r1(reqProd), scaledTo: r2(prodScale), fillRate: r2(fillRate), lostUnits: r1(demandTotal - soldTotal) },
    finance: {
      grossSales: r1(gross), consumerDiscounts: r1(consumerDiscounts), tradeDiscounts: r1(tradeDiscounts), returns: r1(returns), netRevenue: r1(netRevenue),
      cogs: r1(cogs), grossProfit: r1(grossProfit), grossMargin: r2(netRevenue ? grossProfit / netRevenue : 0), fulfilment: r1(fulfilment),
      tradeActivation: r1(d.budget.trade), engagement: r1(d.budget.engagement), wastage: r1(wasteValue), holding: r1(holding), contribution: r1(contribution),
      advertising: r1(advertising), innovation: r1(innovationCost), research: r1(researchCost), distributionInvest: r1(d.budget.distribution),
      capability: r1(d.budget.capability), capacityExpansion: d.capacityExpansion ? oc.capacityExpansion : 0, fixedCosts: r1(s.fixedCost),
      operatingResult: r1(operatingResult), operatingMargin: r2(opMargin), productionCost: r1(prodCost), openingCash: r1(openingCash),
      closingCash: r1(closingCash), interest: r1(interest), spend: r1(spend), nextBudget: s.budget,
    },
    notes,
  };
  return { state: s, result };
}

// Competitor reference attractiveness: anchored on a neutral brand so calibration offsets stay comparable.
function baseCompAttr() { return 0.5; }

function segName(id) { return (C.SEGMENTS.find(x => x.id === id) || {}).name || id; }
function chName(id) { return (C.CHANNELS.find(x => x.id === id) || {}).name || id; }

// ---------------------------------------------------------------- competitor engine (lagged, observation-based)

function competitorResponses(s, result, d, round) {
  const lastShare = s.lastSegShare || {};
  const gains = SEG_IDS.map(sg => ({ sg, g: result.segments[sg].share - (lastShare[sg] || 0) })).sort((a, b) => b.g - a.g);
  const topGain = gains[0].g > 0.012 ? gains[0].sg : null;
  const strongCampaign = SEG_IDS.filter(sg => result.segments[sg].campaign >= 0.55).sort((a, b) => result.segments[b].campaign - result.segments[a].campaign)[0] || null;
  const distGain = CH_IDS.map(ch => ({ ch, g: result.channels[ch].distributionChange })).sort((a, b) => b.g - a.g)[0];
  const launched = s.launchedThisRound ? byId(C.INNOVATIONS, s.launchedThisRound) : null;
  const launchSeg = launched ? Object.keys(launched.bonus).sort((a, b) => launched.bonus[b] - launched.bonus[a])[0] : null;
  const observed = [];

  for (const c of s.competitors) {
    if (c.responsePoints <= 0) continue;
    if (c.scheduled.some(x => x.round > round)) continue;
    const A = C.COMPETITOR_ARCHETYPES[c.archetype];
    const at = round + A.lag;
    let plan = null;
    switch (c.archetype) {
      case 'PRICE_FIGHTER':
        if (d.promo >= 10) plan = { seg: 'VAL', seg2: topGain && topGain !== 'VAL' ? topGain : null, amt: 0.03, dur: 2, kind: 'price', text: `${c.name} matched discounts on value packs` };
        else if (topGain && ['VAL', 'YNG'].includes(topGain)) plan = { seg: topGain, amt: 0.03, dur: 2, kind: 'price', text: `${c.name} cut prices to defend ${segName(topGain)}` };
        break;
      case 'BRAND_BUILDER': {
        const tgt = strongCampaign || topGain;
        if (tgt) plan = { seg: tgt, amt: 0.025, dur: 2, kind: 'counter-ad', text: `${c.name} launched counter-advertising aimed at ${segName(tgt)}` };
        break; }
      case 'CHANNEL_CAPTAIN':
        if (distGain && distGain.g > 0.03) {
          const segs = SEG_IDS.filter(sg => C.CHANNEL_AFFINITY[sg][distGain.ch] >= 0.25);
          plan = { segs, ch: distGain.ch, amt: 0.02, dur: 2, kind: 'channel', text: `${c.name} locked up shelf space and retailer terms in ${chName(distGain.ch)}` };
        }
        break;
      case 'NICHE_SPECIALIST':
        if (launchSeg === c.niche && launched) plan = { seg: c.niche, amt: 0.5 * launched.bonus[c.niche] * 0.5 * COEF.weights.fit + 0.02, dur: 99, kind: 'imitation', text: `${c.name} imitated our ${launched.name} in its ${segName(c.niche)} niche` };
        else if (topGain === c.niche) plan = { seg: c.niche, amt: 0.035, dur: 2, kind: 'niche-defence', text: `${c.name} stepped up activity to protect its ${segName(c.niche)} niche` };
        break;
      case 'FAST_FOLLOWER':
        if (launched) plan = { segsAmt: Object.fromEntries(Object.entries(launched.bonus).map(([sg, b]) => [sg, 0.5 * b * 0.5 * COEF.weights.fit + 0.01])), dur: 99, kind: 'imitation', text: `${c.name} launched a look-alike of our ${launched.name}` };
        else if (topGain) plan = { seg: topGain, amt: 0.02, dur: 2, kind: 'copy-campaign', wear: true, text: `${c.name} copied our winning offer in ${segName(topGain)}` };
        break;
    }
    if (plan) {
      c.responsePoints -= 1;
      c.scheduled.push({ round: at, observedRound: round, ...plan });
      observed.push({ competitor: c.name, at });
    }
  }
  return observed;
}

// Activate scheduled competitor responses whose round has come (called at the start of a round).
function activateCompetitorMoves(s, round) {
  const moves = [];
  for (const c of s.competitors) {
    for (const p of c.scheduled) {
      if (p.round !== round || p.activated) continue;
      p.activated = true;
      const to = p.dur >= 99 ? 99 : round + p.dur - 1;
      if (p.segsAmt) for (const sg in p.segsAmt) c.boosts.push({ seg: sg, amt: p.segsAmt[sg], from: round, to, kind: p.kind });
      if (p.segs) for (const sg of p.segs) c.boosts.push({ seg: sg, amt: p.amt, from: round, to, kind: p.kind, ch: p.ch });
      if (p.seg) c.boosts.push({ seg: p.seg, amt: p.amt, from: round, to, kind: p.kind });
      if (p.seg2) c.boosts.push({ seg: p.seg2, amt: p.amt * 0.7, from: round, to, kind: p.kind });
      if (p.wear && p.seg) s.wear[p.seg] = clamp(s.wear[p.seg] * 0.85, 0.35, 1);
      if (p.kind === 'channel') c.boosts.push({ seg: '_', amt: 0, from: round, to, kind: 'channel', ch: p.ch });
      const m = { round, competitor: c.name, archetype: c.label, kind: p.kind, text: p.text + '.', observedRound: p.observedRound };
      c.moves.push(m); moves.push(m);
    }
  }
  return moves;
}

// ---------------------------------------------------------------- round resolution (public)

function resolveRound(state, rawDecision, round, eventId) {
  const v = validateDecision(state, rawDecision);
  let decision = v.decision;
  let fallback = false;
  if (!v.ok) { decision = defaultDecision(state); fallback = true; }
  const pre = clone(state);
  const moves = activateCompetitorMoves(pre, round);
  const { state: next, result } = simulate(pre, decision, round, eventId);
  const scheduled = competitorResponses(next, result, decision, round);
  // research reveals
  const reveals = {};
  if ((decision.research || []).includes('CONSUMER')) {
    reveals.consumer = C.SEGMENTS.map(sg => {
      const best = [...C.MESSAGES].sort((a, b) => b.fit[sg.id] - a.fit[sg.id])[0];
      const bestMedia = [...C.MEDIA].sort((a, b) => b.fit[sg.id] - a.fit[sg.id])[0];
      const sens = sg.priceSens * territoryOf(state.territoryId).priceSensMult;
      return { segment: sg.name, priceSensitivity: sens >= 0.8 ? 'High' : sens >= 0.5 ? 'Medium' : 'Low', bestMessage: best.name, bestMedia: bestMedia.name, idealContactFrequency: ['Low', 'Medium', 'High'][sg.freqOpt - 1] };
    });
  }
  if ((decision.research || []).includes('COMPETITOR')) {
    reveals.competitor = next.competitors.flatMap(c => c.scheduled.filter(p => p.round > round && !p.activated).map(p => ({ competitor: c.name, signal: `${c.name} (${c.label}) appears to be preparing a response – expected around round ${p.round}.` })));
    if (!reveals.competitor.length) reveals.competitor = [{ competitor: '-', signal: 'No competitor response appears to be in preparation.' }];
  }
  if ((decision.research || []).includes('CHANNEL')) {
    reveals.channel = CH_IDS.map(ch => ({ channel: chName(ch), distribution: result.channels[ch].distribution, visibility: result.channels[ch].visibility, saturation: result.channels[ch].saturation > 1.2 ? 'High – further trade spend gives little' : result.channels[ch].saturation > 0.6 ? 'Moderate' : 'Low' }));
  }
  result.competition = {
    movesThisRound: moves,
    competitors: next.competitors.map(c => ({
      name: c.name, archetype: c.label, strongest: c.strongest,
      estimatedShare: r2(sum(SEG_IDS.map(sg => (result.segments[sg].competitorShares.find(x => x.name === c.name) || {}).share * result.segments[sg].demand)) / sum(SEG_IDS.map(sg => result.segments[sg].demand))),
      imitationActive: c.boosts.some(b => b.kind === 'imitation' && round >= b.from),
      archetypeInfo: { strength: C.COMPETITOR_ARCHETYPES[c.archetype].strength, typicalResponse: C.COMPETITOR_ARCHETYPES[c.archetype].response, weakness: C.COMPETITOR_ARCHETYPES[c.archetype].weakness },
    })),
  };
  result.research = reveals;
  result.decisionUsed = decision;
  result.fallbackDecision = fallback;
  result.validation = { errors: v.errors, warnings: v.warnings };
  result.drivers = drivers(state, next, result, decision);
  next.lastSegShare = Object.fromEntries(SEG_IDS.map(sg => [sg, result.segments[sg].share]));
  next.round = round;
  next.history.push(result);
  result.scores = businessScore(next);
  next.history[next.history.length - 1] = result;
  return { state: next, result, scheduledResponses: scheduled.length };
}

// Explain which levers moved results: change of each attractiveness component in priority segments vs previous round.
function drivers(prevState, next, result, d) {
  const prev = prevState.history.length ? prevState.history[prevState.history.length - 1] : prevState.baseline.report;
  const out = [];
  const W = COEF.weights;
  for (const sg of [d.primarySegment, d.secondarySegment].filter(Boolean)) {
    const a = result.segments[sg], b = prev.segments[sg];
    const comps = [
      ['Product fit', W.fit * (a.productFit - b.productFit)], ['Price/value', W.price * (a.priceValue - b.priceValue)],
      ['Awareness', W.awareness * (a.awareness - b.awareness)], ['Preference', W.preference * (a.preference - b.preference)],
      ['Availability', W.availability * (a.availability - b.availability)], ['Campaign relevance', W.campaign * (a.campaign - b.campaign)],
    ].sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]));
    out.push({ segment: segName(sg), shareChange: Math.round((a.share - b.share) * 1000) / 1000, topFactors: comps.slice(0, 3).map(([n, v]) => ({ factor: n, effect: v >= 0 ? 'helped' : 'hurt', size: Math.abs(v) > 0.02 ? 'large' : Math.abs(v) > 0.008 ? 'moderate' : 'small' })) });
  }
  const f = result.finance, pf = prev.finance;
  const fin = [];
  if (result.supply.fillRate < 0.92) fin.push(`Stock-outs: ${Math.round((1 - result.supply.fillRate) * 100)}% of demand went unserved.`);
  const wasteShare = f.netRevenue ? f.wastage / f.netRevenue : 0;
  if (wasteShare > 0.015) fin.push(`Inventory wastage cost ${f.wastage} RU.`);
  if (d.promo >= 15) fin.push(`A ${d.promo}% promotion gave away ${f.consumerDiscounts} RU of revenue.`);
  if (result.marketing.overFrequency) fin.push('Advertising weight in a segment went past the useful frequency – extra spend added little.');
  if (Object.values(result.marketing.wearOut).some(w => w < 0.7)) fin.push('The repeated creative is wearing out; a refresh would restore impact.');
  if (result.brand.promoFatigue > 0.3 && d.promo > 0) fin.push('Shoppers are responding less to discounts (promotion fatigue).');
  return { segments: out, flags: fin, revenueChange: r1(f.netRevenue - pf.netRevenue), operatingChange: r1(f.operatingResult - pf.operatingResult) };
}

// ---------------------------------------------------------------- scoring (cumulative, normalised to own baseline)

function businessScore(s) {
  const H = s.history; const n = H.length; const B = s.baseline;
  if (!n) return null;
  const last = H[n - 1];
  const T = territoryOf(s.territoryId);
  const trend = H.map(h => Math.pow(1 + T.growth * COEF.growthPerRound, h.round));
  const baseNR = sum(trend.map(t => B.netRevenue * t));
  const baseOp = sum(trend.map(t => B.operatingResult * t));
  const cumNR = sum(H.map(h => h.finance.netRevenue));
  const cumOp = sum(H.map(h => h.finance.operatingResult));
  const cumSpend = sum(H.map(h => h.finance.spend));
  const growth = cumNR / baseNR - 1;
  const shareGain = last.market.share - B.share;
  const opMargin = cumNR ? cumOp / cumNR : -1;
  const cashRatio = last.finance.closingCash / B.cash;
  const brandChange = last.brand.brandIndex - B.brandIndex;
  const diversification = 1 - last.brand.portfolioHHI;
  const availChange = last.brand.availability - B.availability;
  const avgFill = sum(H.map(h => h.supply.fillRate)) / n;
  const effectiveness = cumSpend ? (cumOp - baseOp) / cumSpend : 0;
  const baseMargin = B.operatingResult / B.netRevenue;
  const eventRounds = H.filter(h => h.eventId && h.eventId !== 'NONE');
  let adaptation = 50;
  if (eventRounds.length) {
    const fills = sum(eventRounds.map(h => h.supply.fillRate)) / eventRounds.length;
    const shareMoves = eventRounds.map(h => {
      const idx = H.indexOf(h); const prev = idx > 0 ? H[idx - 1].market.share : B.share; return h.market.share - prev;
    });
    adaptation = 0.5 * lin(fills, 0.82, 0.99) + 0.5 * lin(sum(shareMoves) / shareMoves.length, -0.02, 0.02);
  }
  const parts = {
    growth: lin(growth, -0.1, 0.6),
    potential: lin(shareGain, -0.04, 0.08),
    profit: 0.7 * lin(opMargin - baseMargin, -0.08, 0.15) + 0.3 * lin(cashRatio, 0, 3),
    brand: 0.7 * lin(brandChange, -0.08, 0.12) + 0.3 * lin(diversification, 0.55, 0.8),
    channel: 0.6 * lin(availChange, -0.05, 0.15) + 0.4 * lin(avgFill, 0.8, 0.99),
    effectiveness: lin(effectiveness, -0.4, 1.2),
    adaptation,
  };
  const total = sum(C.BUSINESS_WEIGHTS.map(w => w.weight * parts[w.id] / 100));
  return {
    total: r1(total),
    parts: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, r1(v)])),
    metrics: { growth: r2(growth), shareGain: r2(shareGain), opMargin: r2(opMargin), cashRatio: r2(cashRatio), brandChange: r2(brandChange), diversification: r2(diversification), availChange: r2(availChange), avgFill: r2(avgFill), effectiveness: r2(effectiveness), cumNetRevenue: r1(cumNR), cumOperating: r1(cumOp) },
  };
}

function leadershipScore(ratings) {
  // ratings: { round: { diagnosis: 1-5, ... } }
  const rounds = Object.values(ratings || {}).filter(r => r && Object.keys(r).length);
  if (!rounds.length) return null;
  const per = rounds.map(r => sum(C.LEADERSHIP_WEIGHTS.map(w => w.weight * ((Number(r[w.id]) || 0) - 1) / 4)));
  return r1(sum(per) / per.length);
}

// Public dossier for a team (no hidden competitor numbers).
function dossier(s) {
  const T = territoryOf(s.territoryId);
  const B = s.baseline;
  return {
    territory: { id: T.id, name: T.name, archetype: T.archetype, puzzle: T.puzzle, opportunity: T.opportunity, demandIndex: T.demandIndex, growth: T.growth, startShare: T.startShare },
    segments: C.SEGMENTS.map(sg => ({ ...sg, mix: T.mix[sg.id], growth: T.segGrowth[sg.id], demand: B.report.segments[sg.id].demand, ourShare: B.report.segments[sg.id].share, awareness: B.report.segments[sg.id].awareness, preference: B.report.segments[sg.id].preference, availability: B.report.segments[sg.id].availability, priceSensitivity: sg.priceSens * T.priceSensMult >= 0.8 ? 'High' : sg.priceSens * T.priceSensMult >= 0.5 ? 'Medium' : 'Low' })),
    skus: C.SKUS.map(k => ({ ...k, startRole: T.skuSupport[k.id], baselineRevenue: B.skus[k.id].revenue, baselineUnits: B.skus[k.id].units, startInventory: s.history.length ? undefined : s.inventory[k.id] })),
    channels: C.CHANNELS.map(ch => ({ ...ch, distribution: T.distribution[ch.id] })),
    competitors: s.competitors.map(c => ({ name: c.name, archetype: c.label, strongest: c.strongest, niche: c.niche ? segName(c.niche) : null, ...{ strength: C.COMPETITOR_ARCHETYPES[c.archetype].strength, typicalResponse: C.COMPETITOR_ARCHETYPES[c.archetype].response, weakness: C.COMPETITOR_ARCHETYPES[c.archetype].weakness } })),
    baseline: { netRevenue: B.netRevenue, contribution: B.contribution, operatingResult: B.operatingResult, share: B.share, trend: B.trend, budget: s.baseBudget, capacity: s.capacity, cash: B.cash, fixedCost: s.fixedCost, brand: B.report.brand, finance: B.report.finance, report: { finance: B.report.finance, market: B.report.market, segments: B.report.segments } },
  };
}

module.exports = { oneOffCosts, initialState, defaultDecision, validateDecision, resolveRound, budgetTotal, businessScore, leadershipScore, dossier, simulate, segName, chName };
