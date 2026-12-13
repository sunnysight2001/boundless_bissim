// BOUNDLESS v3 – deterministic sales engine. Same inputs always give the same result; nothing here is random.
// Decisions are made customer by customer: which customers to grow and build, which product to lead with at each,
// which activities each one gets, how much digital, and whether to ask Head Office for support.
const C = require('./config');
const F = require('./field');

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const r1 = x => Math.round(x * 10) / 10;
const r2 = x => Math.round(x * 100) / 100;
const sum = a => a.reduce((s, x) => s + x, 0);
const W = { sampling: 1.0, display: 0.9, scheme: 1.1, event: 1.2, visits: 0.8 }; // strength of each activity at a store that likes it
const COST = Object.fromEntries(C.ACTIVITIES.map(a => [a.id, a.cost]));
const SKU = Object.fromEntries(C.SKUS.map(s => [s.id, s]));

// ----------------------------------------------------------------------------- town + state
function buildTown(townId) {
  const t = C.TOWNS.find(x => x.id === townId);
  if (!t) throw new Error('Unknown town ' + townId);
  const customers = t.customers.map(([type, name, owner, profile], i) => {
    const st = C.STORE_TYPES[type], ss = C.STORE_SKU[type];
    const existing = i < 6;
    const intel = C.customerIntel(t.id, i, type, name);
    const fit = { ...ss.fit }; if (intel.hidden) fit[intel.hidden.sku] = Math.max(fit[intel.hidden.sku], 0.95);
    const base = existing ? C.EXISTING_SLOTS[i] : 0, potential = existing ? C.EXISTING_SLOTS[i] : C.PROSPECT_SLOTS[i - 6];
    return {
      id: `${t.id}-${i + 1}`, idx: i, type, typeLabel: st.label, name, owner, profile, existing,
      store: st.store, face: st.face, tags: st.tags, aff: Object.fromEntries(C.ACT_IDS.map((a, k) => [a, st.aff[k]])),
      prem: st.prem, nourishFit: fit.nourish, fit, share: { ...ss.share }, intel, rel0: intel.rel,
      base, potential, market: r1(existing ? base / intel.ourShare : potential / 0.55),
    };
  });
  return { id: t.id, name: t.name, character: t.character, invites: t.invites, color: t.color, customers, intel: C.TOWN_INTEL[t.id] };
}

function initialState(town) {
  const customers = {};
  for (const c of town.customers) {
    customers[c.id] = {
      status: c.existing ? 'existing' : 'prospect', base: c.base, progress: 0, wonQ: null, lastSales: c.base, rel: c.rel0,
      share: { ...c.share }, cross: 0, lastLead: null, fatigue: Object.fromEntries(C.CUSTOMER_ACTS.map(a => [a, 0])),
    };
  }
  const start = sum(town.customers.map(c => c.base));
  return { customers, startSales: start, lastSales: start, lastProfit: null, credible: true, copied: [], ideaTypes: [], history: [], mrs: F.initialTeam(town), rewards: [] };
}

// ----------------------------------------------------------------------------- decisions
function emptyDecision() {
  return { target: 15, grow: [], build: [], lead: {}, people: { moves: [], reward: null }, acts: Object.fromEntries(C.CUSTOMER_ACTS.map(a => [a, []])), digital: 0, ho: '', idea: '', ideaWhy: '', ideaHow: '', ideaGoal: '', ideaCsf: '', ideaOdds: null };
}
// A lead can be one product, several ('dark70+celebration', up to 3) or the full range ('range').
const leadsOf = key => String(key || 'range').split('+').filter(Boolean);
const leadKey = v => (Array.isArray(v) ? (v.length ? [...new Set(v.map(String))].slice(0, 3).join('+') : 'range') : String(v || 'range'));
const hasLead = (key, s) => !!key && !!s && leadsOf(key).includes(s);
const mixOf = lead => { const L = leadsOf(lead).filter(s => SKU[s]); if (!L.length || lead === 'range' || L.includes('nourish')) return 'balanced'; const prem = L.filter(s => SKU[s].premium).length; return prem === L.length ? 'premium' : prem ? 'balanced' : 'everyday'; };
// Fill in what the engine derives: the chosen customers, mix groups and coins per activity.
function normalize(d) {
  const acts = Object.fromEntries(C.CUSTOMER_ACTS.map(a => [a, [...new Set(((d.acts || {})[a] || []).map(String))]]));
  const grow = (d.grow || []).map(String), build = (d.build || []).map(String), focus = [...grow, ...build];
  const lead = Object.fromEntries(focus.map(id => [id, leadKey((d.lead || {})[id])]));
  // The Regional Manager's free activity (a challenge perk) is added to the plan but costs no coins.
  const bonus = d.rm && d.rm.perk === 'free' && d.rm.bonus && C.CUSTOMER_ACTS.includes(d.rm.bonus.act) ? d.rm.bonus : null;
  const paid = a => acts[a].filter(id => !(bonus && bonus.act === a && bonus.id === id)).length;
  const coins = Object.fromEntries(C.ACT_IDS.map(a => [a, a === 'digital' ? (C.DIGITAL_LEVELS[d.digital || 0] || C.DIGITAL_LEVELS[0]).coins : paid(a) * COST[a]]));
  if (bonus && focus.includes(bonus.id) && !acts[bonus.act].includes(bonus.id)) acts[bonus.act].push(bonus.id);
  return { ...d, people: F.normalizePeople(d.people), grow, build, focus, lead, acts, digital: Number(d.digital || 0), ho: d.ho || '', mix: Object.fromEntries(focus.map(id => [id, mixOf(lead[id])])), coins, spent: sum(Object.values(coins)) };
}
const budgetOf = (state, target) => C.budgetFor(target, state.lastSales, state.startSales, state.credible !== false);
const jumpOf = (state, target) => C.promisedJump(target, state.lastSales, state.startSales);

// How well a lead product suits a customer's shoppers (0–1). 'range' = the full range: safe, never brilliant.
function fitOf(c, lead, q) {
  if (lead === 'range') { const f = C.SKU_IDS.filter(s => s !== 'nourish' || q >= 3).map(s => c.fit[s]).sort((a, b) => b - a); return 0.9 * (f[0] + f[1] + f[2]) / 3; }
  const f = leadsOf(lead).map(s => c.fit[s] ?? 0.3);
  if (f.length === 1) return f[0];
  // several products: the best one carries it, a poor one drags it down, and focus is a little thinner
  return Math.max(0, 0.6 * Math.max(...f) + 0.4 * sum(f) / f.length - 0.03 * (f.length - 1));
}
function bestLead(c, q) { return C.SKU_IDS.filter(s => s !== 'nourish' || q >= 3).sort((a, b) => (c.fit[b] + 0.3 * SKU[b].margin) - (c.fit[a] + 0.3 * SKU[a].margin))[0]; }

// Returns a list of problems; an empty list means the decision can be locked.
function validate(town, state, raw, q) {
  const errs = [], d = normalize(raw);
  if (!(d.target >= 0 && d.target <= C.TARGET_MAX)) errs.push(`Target must be between +0% and +${C.TARGET_MAX}%.`);
  const known = id => !!state.customers[id];
  if (d.focus.some(id => !known(id))) errs.push('Unknown customer.');
  if (new Set(d.focus).size !== d.focus.length) errs.push('A customer is chosen twice.');
  if (d.grow.some(id => known(id) && state.customers[id].status === 'prospect')) errs.push('“Grow” customers must already buy from us.');
  if (d.build.some(id => known(id) && state.customers[id].status !== 'prospect')) errs.push('“Build” customers must be prospects.');
  if (d.grow.length > 3) errs.push('Choose at most 3 customers to grow.');
  if (d.build.length > 3) errs.push('Choose at most 3 prospects to build.');
  if (!d.focus.length) errs.push('Choose at least one customer.');
  for (const id of d.focus) {
    const l = d.lead[id];
    if (l !== 'range' && (leadsOf(l).length > 3 || !leadsOf(l).every(s => SKU[s]))) errs.push('Choose up to 3 lead products (or the full range) for every chosen customer.');
    if (q < 3 && hasLead(l, 'nourish')) errs.push('Nourish Cacao launches in Q3.');
    if (l === 'nourish' && q < 3) errs.push('Nourish Cacao launches in Q3.');
  }
  for (const a of C.CUSTOMER_ACTS) if (d.acts[a].some(id => !d.focus.includes(id))) errs.push('Activities can only go to customers you chose.');
  const bonus = d.rm && d.rm.perk === 'free' ? d.rm.bonus : null;
  if (bonus) {
    if (!C.CUSTOMER_ACTS.includes(bonus.act) || !d.focus.includes(bonus.id)) errs.push('Your RM’s free activity must go to one of your chosen customers.');
    else if (((raw.acts || {})[bonus.act] || []).includes(bonus.id)) errs.push('Your RM’s free activity must be one that customer does not already have.');
  }
  if (!C.DIGITAL_LEVELS[d.digital]) errs.push('Unknown digital level.');
  const budget = budgetOf(state, d.target);
  if (d.spent > budget) errs.push(`You have ${budget} Cocoa Coins; this plan needs ${d.spent}.`);
  if (d.ho) {
    if (!C.HO_SUPPORT.some(h => h.id === d.ho)) errs.push('Unknown Head Office support.');
    else if (d.rm && d.rm.perk === 'hofast') { /* the RM fast-tracked Head Office support: always available, at no cost */ }
    else if (state.credible === false) errs.push('Head Office backs managers who deliver. You missed last quarter’s target by more than 5%, so there is no HO support this quarter.');
    else if (jumpOf(state, d.target) < C.HO_MIN_JUMP - 1e-9) errs.push(`Head Office backs plans that promise at least +${Math.round(C.HO_MIN_JUMP * 100)}% over last quarter.`);
  }
  errs.push(...F.validatePeople(state, town, d, q));
  return [...new Set(errs)];
}

// The mid-quarter pulse: move up to two activities between chosen customers, and/or swap one customer.
function applyPulse(state, raw, pulse) {
  if (!pulse) return raw;
  const d = normalize(JSON.parse(JSON.stringify(raw)));
  if (pulse.swapOut && pulse.swapIn) {
    if (!d.focus.includes(pulse.swapOut)) throw new Error('You can only swap out a customer you chose.');
    if (d.focus.includes(pulse.swapIn) || !state.customers[pulse.swapIn]) throw new Error('Choose a new customer to swap in.');
    for (const k of ['grow', 'build']) d[k] = d[k].filter(id => id !== pulse.swapOut);
    (state.customers[pulse.swapIn].status === 'prospect' ? d.build : d.grow).push(pulse.swapIn);
    if (d.grow.length > 3 || d.build.length > 3) throw new Error('That swap would give you more than 3 customers in one group.');
    for (const a of C.CUSTOMER_ACTS) d.acts[a] = d.acts[a].map(id => (id === pulse.swapOut ? pulse.swapIn : id));
    if (d.rm && d.rm.bonus && d.rm.bonus.id === pulse.swapOut) d.rm = { ...d.rm, bonus: { ...d.rm.bonus, id: pulse.swapIn } };
    d.lead[pulse.swapIn] = leadKey(pulse.swapLead); delete d.lead[pulse.swapOut];
  }
  const moves = (pulse.moves || []).filter(m => m && m.act);
  const maxMoves = C.PULSE_MAX_MOVES + (d.rm && d.rm.perk === 'pulse' ? 1 : 0);
  if (moves.length > maxMoves) throw new Error(`Move at most ${maxMoves} activities at the pulse.`);
  const focus = [...d.grow, ...d.build];
  for (const m of moves) {
    if (!C.CUSTOMER_ACTS.includes(m.act)) throw new Error('Unknown activity.');
    if (!d.acts[m.act].includes(m.from)) throw new Error('You can only move an activity a customer already has.');
    if (!focus.includes(m.to) || d.acts[m.act].includes(m.to)) throw new Error('Move each activity to another chosen customer that does not have it yet.');
    d.acts[m.act] = d.acts[m.act].map(id => (id === m.from ? m.to : id));
    if (d.rm && d.rm.bonus && d.rm.bonus.act === m.act && d.rm.bonus.id === m.from) d.rm = { ...d.rm, bonus: { ...d.rm.bonus, id: m.to } };
  }
  // normalize() merged the RM's free activity into the plan: take it out again so it stays free.
  if (d.rm && d.rm.perk === 'free' && d.rm.bonus) d.acts[d.rm.bonus.act] = d.acts[d.rm.bonus.act].filter(id => id !== d.rm.bonus.id);
  const { focus: _f, mix: _m, coins: _c, spent: _s, ...out } = d;
  return out;
}

// ----------------------------------------------------------------------------- news tests
function evalTest(test, ctx) {
  const { town, state, d, q, idea } = ctx;
  const cust = id => town.customers.find(c => c.id === id);
  const coins = a => Number(d.coins[a] || 0) / C.COIN_SCALE * (a === 'scheme' && d.ho === 'tradefund' ? 2 : 1);
  const k = Object.keys(test)[0]; const t = test[k];
  switch (k) {
    case 'any': return t.some(x => evalTest(x, ctx));
    case 'all': return t.every(x => evalTest(x, ctx));
    case 'coins': return coins(t.activity) >= t.min;
    case 'idea': return !!idea && t.includes(idea.type) && idea.fit >= 0.4;
    case 'focusTag': return d.focus.filter(id => cust(id).tags.includes(t.tag) && (!t.mix || d.mix[id] === t.mix)).length >= (t.min || 1);
    case 'focusProspect': return d.focus.filter(id => state.customers[id].status === 'prospect' && (!t.tag || cust(id).tags.includes(t.tag)) && (!t.mix || d.mix[id] === t.mix)).length >= (t.min || 1);
    case 'mixCount': return d.focus.filter(id => d.mix[id] === t.mix && (!t.tag || cust(id).tags.includes(t.tag))).length >= t.min;
    case 'nourish': return d.focus.some(id => hasLead(d.lead[id], 'nourish') && cust(id).fit.nourish >= t.minFit);
    case 'reduceCopied': { const c = state.copied.find(x => x.fromQ === q - 1); return !c || coins(c.activity) <= t.max; }
    case 'avoid': return sum(t.activities.map(a => (d.acts[a] || []).filter(id => cust(id).tags.includes(t.tag)).length * COST[a] / C.COIN_SCALE)) <= t.max;
    default: return false;
  }
}
function matches(effect, c, d) {
  if (effect.nourishFit) return hasLead(d.lead[c.id], 'nourish') && c.fit.nourish >= 0.8;
  if (effect.tag === 'all') return true;
  if (effect.tag === 'focus') return d.focus.includes(c.id);
  return c.tags.includes(effect.tag);
}
// Does the plan actually carry out the big idea? An idea with no actions behind it delivers half.
const IDEA_LINK = {
  event: d => d.acts.event.length > 0, sampling: d => d.acts.sampling.length > 0, digital: d => d.digital > 0,
  school: (d, town) => d.focus.some(id => town.customers.find(c => c.id === id).tags.includes('school')),
  partnership: d => d.build.length > 0 || d.acts.scheme.length > 0, community: d => d.acts.event.length > 0 || d.acts.visits.length >= 2,
  other: d => d.spent > 0, none: () => false,
};
const ideaLinked = (type, d, town) => !!(IDEA_LINK[type] || IDEA_LINK.other)(d, town);

// ----------------------------------------------------------------------------- one quarter
// Pure: returns { result, state } and never changes the state passed in.
function runQuarter(town, prev, raw, q, opts = {}) {
  const state = JSON.parse(JSON.stringify(prev));
  const d = normalize(raw);
  const news = opts.news || C.townNews(town.id, q);
  const idea = opts.idea || { type: 'none', fit: 0 };
  const ruleOn = q >= 4;
  const rm = d.rm || null, shield = rm && rm.perk === 'shield';
  const copyWould = state.copied.filter(c => q - c.fromQ >= 1 && q - c.fromQ <= 2).map(c => c.activity);
  const copyActive = shield ? [] : copyWould; // the RM's shield: QuickBite cannot copy this quarter
  const ho = d.ho || '';
  const kamId = ho === 'kam' ? d.focus.slice().sort((a, b) => Math.max(prev.customers[b].lastSales, town.customers.find(c => c.id === b).potential * 0.6) - Math.max(prev.customers[a].lastSales, town.customers.find(c => c.id === a).potential * 0.6))[0] : null;

  const ctx = { town, state: prev, d, q, idea };
  // the field team: each MR's skill and motivation shape results on their beat
  const people = F.runPeople(state, town, d, q);
  const newsOut = news.map(n => {
    const ok = evalTest(n.test, ctx);
    return { id: n.id, title: n.title, kind: n.kind, scope: n.scope || 'shared', img: n.img, ok, line: ok ? n.spotted : n.missed, effect: n.effect };
  });

  const rows = [];
  let fatigueUsed = 0, fatigueWeight = 0;
  for (const c of town.customers) {
    const s = state.customers[c.id];
    const focused = d.focus.includes(c.id), lead = focused ? d.lead[c.id] : null;
    const acts = C.CUSTOMER_ACTS.filter(a => d.acts[a].includes(c.id));
    const relBefore = s.rel, reasons = [], rr = (delta, why) => { s.rel += delta; reasons.push({ delta, why }); };
    const rmHere = !!rm && rm.visit === c.id; // the Regional Manager's joint visit
    const fit = lead ? fitOf(c, lead, q) : null;

    // the push each activity gives at this store
    let P = 0; const actOut = [];
    for (const a of acts) {
      let m = c.aff[a] * W[a] * (1 - 0.6 * s.fatigue[a]);
      if (copyActive.includes(a)) m *= 0.7;
      if (ruleOn && c.tags.includes('school') && (a === 'sampling' || a === 'event')) m = 0;
      if (a === 'display' && ho === 'merch') m *= 1.7;
      if (a === 'scheme' && ho === 'tradefund') m *= 2;
      if (c.id === kamId) m *= 1.3;
      P += m; actOut.push({ act: a, push: r2(m), aff: c.aff[a], tired: r2(s.fatigue[a]), copied: copyActive.includes(a), blocked: m === 0 });
      fatigueUsed += s.fatigue[a]; fatigueWeight += 1;
    }
    const E = 1 - Math.exp(-P / C.TUNE.pushScale);
    const relF = 0.7 + 0.6 * clamp(s.rel, 0, 100) / 100;
    const productF = fit == null ? 1 : 0.45 + 0.8 * fit;
    const ownShare = s.status === 'prospect' ? 0 : s.lastSales / (c.market * Math.pow(1.02, q - 1));
    const headroom = clamp((0.9 - ownShare) / 0.45, 0.25, 1); // a store where we already have most of the shelf has little left to give
    let sales = 0, status = s.status, won = false, baseline = 0, crossSales = 0, nourishExtra = 0, rivalGain = false;

    if (s.status === 'prospect') {
      if (focused || rmHere) {
        let gain = focused ? C.TUNE.win * E * relF * productF : 0;
        if (!focused) s.progress *= 0.8;
        if (rmHere) gain += 0.25; // the RM opened the door
      gain *= 1 + 1.5 * ((people.effBy[c.id] || 1) - 1); // the MR on this beat opens the door, or does not
        if (focused && ho === 'campaign') gain += 0.08;
        if (focused && d.digital && c.tags.includes('youth')) gain += 0.04 * d.digital;
        if (focused) for (const n of newsOut) if (n.ok && n.effect.progress && matches(n.effect, c, d)) gain += n.effect.progress;
        s.progress += gain;
        if (s.progress >= 1) { s.status = 'won'; s.wonQ = q; won = true; status = 'won'; sales = C.TUNE.winStart * c.potential * (0.7 + 0.3 * productF); baseline = sales; s.rel = Math.max(s.rel, 50); }
      } else s.progress *= 0.8;
    } else {
      const ramp = s.status === 'won' ? c.potential * Math.min(C.TUNE.winCap, C.TUNE.winStart + 0.25 * (q - s.wonQ)) : s.base * (1 + C.NATURAL_GROWTH);
      baseline = focused ? ramp : ramp * 0.97;
      sales = focused ? ramp * (1 + C.TUNE.lift * E * relF * productF * headroom - (fit < 0.45 ? 0.05 : 0)) : baseline;
      if (!focused && !rmHere && c.intel.rivalPosition === 'leads here' && s.rel < 55) { sales *= 0.95; rivalGain = true; }
      if (rmHere) sales *= 1.04; // a joint visit with the RM: a little extra business this quarter
      sales *= 1 + (focused ? 0.6 : 0.3) * ((people.effBy[c.id] || 1) - 1); // the MR who covers this store
      if (s.rel < 30) sales *= 0.93;
      if (s.status === 'existing') s.base = s.base * (1 + C.NATURAL_GROWTH);
      // hidden potential: leading with the product this store's shoppers secretly want opens a new stream of sales
      const hid = c.intel.hidden;
      if (hid && hasLead(lead, hid.sku) && (hid.sku !== 'nourish' || q >= 3)) { const goal = Math.max(s.base, c.potential) * C.TUNE.cross * (0.6 + 0.4 * E) * (leadsOf(lead).length > 1 ? 0.85 : 1); s.cross = s.cross + 0.6 * Math.max(0, goal - s.cross); } // a new product builds over two quarters
      else s.cross *= 0.85;
      crossSales = s.cross; sales += crossSales;
      if (hasLead(lead, 'nourish') && q >= 3) { nourishExtra = Math.max(sales, c.base) * 0.10 * c.fit.nourish / Math.sqrt(leadsOf(lead).length); sales += nourishExtra; }
    }
    // town-wide pushes
    if (sales && d.digital) sales *= 1 + C.TUNE.digital * d.digital * c.aff.digital;
    if (sales && ho === 'campaign') sales *= 1 + C.TUNE.campaign;
    // news
    const newsHits = [];
    for (const n of newsOut) {
      if (!matches(n.effect, c, d)) continue;
      if (sales && n.ok && n.effect.gain) { sales *= 1 + n.effect.gain; newsHits.push({ id: n.id, good: true }); }
      if (sales && !n.ok && n.effect.loss) { sales *= 1 - n.effect.loss; newsHits.push({ id: n.id, good: false }); }
    }

    // relationship: every action (and every neglect) leaves a mark
    if (acts.includes('visits')) rr(s.rel < 50 ? 12 : 8, 'visits');
    if (acts.includes('scheme')) rr(6, 'scheme');
    if (acts.includes('sampling')) rr(3, 'sampling');
    if (acts.includes('display')) rr(3, 'display');
    if (acts.includes('event')) rr(2, 'event');
    if (c.id === kamId) rr(12, 'kam');
    if (rmHere) rr(15, 'rmVisit');
    if (focused && fit >= 0.75) rr(3, 'goodProduct');
    if (focused && fit < 0.45) rr(-6, 'wrongProduct');
    if (focused && lead === s.lastLead && fit < 0.6 && acts.includes('visits')) rr(-3, 'sameProduct');
    if (focused && !acts.length) rr(-2, 'emptyPromise');
    if (!focused && !rmHere && s.status !== 'prospect') rr(rivalGain ? -8 : -4, rivalGain ? 'rivalGain' : 'neglect');
    for (const n of newsHits) if (n.good) rr(3, 'newsGood'); else rr(-6, 'newsBad');
    if (won) reasons.push({ delta: 0, why: 'won' });
    s.rel = Math.round(clamp(s.rel, 0, 100));

    // product split: the lift goes mostly to the lead product; the hidden stream to its product
    const skuSales = Object.fromEntries(C.SKU_IDS.map(k => [k, 0]));
    if (sales) {
      const core = Math.max(0, sales - crossSales - nourishExtra), keep = Math.min(core, baseline || core), extra = core - keep;
      const sh = s.share, tot = sum(Object.values(sh)) || 1;
      for (const k of Object.keys(sh)) skuSales[k] += keep * sh[k] / tot;
      if (lead && lead !== 'range' && extra > 0) { const L = leadsOf(lead), fw = sum(L.map(k => c.fit[k] || 0.1)); for (const k of L) skuSales[k] += extra * 0.7 * (c.fit[k] || 0.1) / fw; for (const k of Object.keys(sh)) skuSales[k] += extra * 0.3 * sh[k] / tot; }
      else for (const k of Object.keys(sh)) skuSales[k] += extra * sh[k] / tot;
      if (crossSales) skuSales[c.intel.hidden.sku] += crossSales;
      skuSales.nourish += nourishExtra;
      const all = sum(Object.values(skuSales)) || 1;
      s.share = Object.fromEntries(C.SKU_IDS.filter(k => skuSales[k] > 0.001 || sh[k]).map(k => [k, Math.round(skuSales[k] / all * 1000) / 1000]));
    }

    // fatigue
    for (const a of C.CUSTOMER_ACTS) s.fatigue[a] = clamp(s.fatigue[a] * 0.5 + (acts.includes(a) ? 0.45 : 0), 0, 1);
    s.lastSales = sales; if (focused) s.lastLead = lead;
    const premium = sum(C.SKUS.filter(k => k.premium).map(k => skuSales[k.id]));
    rows.push({
      id: c.id, name: c.name, type: c.type, focused, group: d.grow.includes(c.id) ? 'grow' : d.build.includes(c.id) ? 'build' : null, lead, fit: fit == null ? null : r2(fit), acts: actOut,
      status, won, progress: r2(Math.min(1, s.progress)), sales: r2(sales), prev: r2(prev.customers[c.id].lastSales), baseline: r2(baseline), push: r2(E),
      cross: r2(crossSales), hidden: c.intel.hidden ? c.intel.hidden.sku : null, nourishSales: r2(nourishExtra), relBefore, rel: s.rel, reasons, rivalGain, headroom: r2(headroom),
      skuSales: Object.fromEntries(Object.entries(skuSales).map(([k, v]) => [k, r2(v)])), premShare: sales ? premium / sales : 0, market: r1(c.market * Math.pow(1.02, q)),
      mix: lead ? mixOf(lead) : null, rmVisit: rmHere,
    });
  }

  // big idea
  const used = state.ideaTypes.filter(t => t === idea.type).length;
  const linked = ideaLinked(idea.type, d, town);
  const ideaValue = (C.IDEA_TYPES[idea.type] || C.IDEA_TYPES.other).value * clamp(idea.fit, 0, 1) * Math.pow(0.7, used) * (linked ? 1 : 0.5);
  const coreSales = sum(rows.map(r => r.sales));
  const ideaSales = coreSales * C.IDEA_CAP * ideaValue;
  if (idea.type !== 'none') state.ideaTypes.push(idea.type);

  const sales = coreSales + ideaSales;
  const skuTotals = Object.fromEntries(C.SKU_IDS.map(k => [k, r2(sum(rows.map(r => r.skuSales[k])))]));
  const schemeCut = sum(rows.filter(r => d.acts.scheme.includes(r.id)).map(r => r.sales * 0.03));
  const grossMargin = sum(C.SKUS.map(k => skuTotals[k.id] * k.margin)) - schemeCut + ideaSales * 0.35;
  const hoFull = ho ? C.HO_SUPPORT.find(h => h.id === ho).cost : 0, hoCost = rm && rm.perk === 'hofast' ? 0 : hoFull;
  const coinCost = d.spent * C.COIN_VALUE;
  const profit = grossMargin - C.FIXED_COSTS - coinCost - hoCost;
  const premiumSales = sum(C.SKUS.filter(k => k.premium).map(k => skuTotals[k.id]));
  const existingSales = sum(rows.filter(r => r.status === 'existing').map(r => r.sales));
  const newSales = sum(rows.filter(r => r.status === 'won').map(r => r.sales));

  // rival copies this quarter's biggest activity next quarter
  const top = C.ACT_IDS.slice().sort((a, b) => (d.coins[b] || 0) - (d.coins[a] || 0))[0];
  if (d.coins[top] > 0 && !shield) state.copied.push({ activity: top, fromQ: q });

  const fatigueMeter = Object.fromEntries(C.CUSTOMER_ACTS.map(a => {
    const f = d.focus.map(id => state.customers[id].fatigue[a]);
    return [a, r2(f.length ? Math.max(...f) : 0)];
  }));
  const market = sum(rows.map(r => r.market));
  const result = {
    rm: rm ? { visit: rm.visit, perk: rm.perk, bonus: rm.bonus || null, shieldBlocked: shield ? [...new Set(copyWould)] : [], shieldStopped: shield && d.coins[top] > 0 ? top : null, hoSaved: rm.perk === 'hofast' ? hoFull : 0 } : null,
    q, sales: r1(sales), profit: r1(profit), grossMargin: r1(grossMargin), ideaSales: r1(ideaSales), ideaValue: r2(ideaValue), ideaLinked: linked,
    premiumShare: r2(premiumSales / Math.max(1, sales)), prevSales: r1(prev.lastSales), startSales: prev.startSales,
    growth: r2(sales / prev.lastSales - 1), cumGrowth: r2(sales / prev.startSales - 1), existingSales: r1(existingSales), newSales: r1(newSales),
    wins: rows.filter(r => r.won).map(r => r.id), rows, news: newsOut.map(({ effect, ...n }) => n), skuTotals,
    coinsSpent: d.spent, coinCost: r1(coinCost), hoCost, ho, kamId, budget: budgetOf(prev, d.target),
    marketShare: r2(sales / market), market: r1(market),
    fatigueUsed: r2(fatigueWeight ? fatigueUsed / fatigueWeight : 0), fatigueMeter, copiedNext: d.coins[top] > 0 ? top : null, copyActive, ruleOn,
  };
  // the senior MR's offer from a rival (Q3): kept only if motivated enough after this quarter
  const offer = q === 3 && people.mrs.some(m => m.atRisk);
  const kept = offer ? F.retained(people) : null;
  F.closePeople(state, people, rows, q, offer && !kept);
  if (offer && !kept) { const gone = people.mrs.find(m => m.atRisk); for (const id of gone.beat) state.customers[id].rel = Math.max(0, state.customers[id].rel - 8); }
  result.people = { ...people, offer: offer ? { mr: people.mrs.find(m => m.atRisk).name, kept } : null };
  state.lastSales = sales; state.lastProfit = profit;
  state.credible = sales >= 0.95 * prev.startSales * (1 + d.target / 100);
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
  res.growth = r2(res.sales / prev.lastSales - 1); res.cumGrowth = r2(res.sales / prev.startSales - 1);
  post.state.lastSales = res.sales; post.state.lastProfit = res.profit;
  post.state.credible = res.sales >= 0.95 * prev.startSales * (1 + finalD.target / 100);
  res.pulseUsed = true;
  return { result: res, state: post.state, finalDecision: finalD };
}

// Month-1 preview shown at the pulse: a third of the quarter on the current plan.
function pulsePreview(town, prev, decision, q, opts = {}) {
  const { result } = runQuarter(town, prev, decision, q, opts);
  const goal = prev.startSales * (1 + decision.target / 100);
  return { monthSales: r1(result.sales / 3), monthTarget: r1(goal / 3), onTrack: result.sales >= goal, fatigueMeter: result.fatigueMeter, copyActive: result.copyActive };
}

// ----------------------------------------------------------------------------- par
// A sensible, ordinary manager: biggest customers, one prospect, the full range everywhere, visits and sampling for all.
function parDecision(town, state, q) {
  const grow = town.customers.filter(c => state.customers[c.id].status !== 'prospect').sort((a, b) => state.customers[b.id].lastSales - state.customers[a.id].lastSales).slice(0, 3).map(c => c.id);
  const build = town.customers.filter(c => state.customers[c.id].status === 'prospect').sort((a, b) => b.potential - a.potential).slice(0, 1).map(c => c.id);
  const focus = [...grow, ...build];
  const target = Math.round((Math.pow(1 + C.NATURAL_TARGET, q) - 1) * 100) + Math.max(0, Math.round((state.lastSales / state.startSales - 1) * 100) - Math.round((Math.pow(1 + C.NATURAL_TARGET, q - 1) - 1) * 100));
  // a sensible manager notices when a rival copies an activity and rests it
  const copied = (state.copied.find(c => c.fromQ === q - 1) || {}).activity;
  // about 100 coins: sampling and visits at the two biggest, a display at the biggest, basic digital
  const acts = { sampling: copied === 'sampling' ? [] : focus.slice(0, 2), display: grow.slice(0, 1), scheme: [], event: [], visits: focus.slice(0, 2) };
  if (copied === 'sampling') acts.scheme = grow.slice(0, 1);
  return { target, grow, build, lead: Object.fromEntries(focus.map(id => [id, 'range'])), acts, digital: 1, ho: '', idea: '' };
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
    out.push({ q, sales: result.sales, profit: result.profit, growth: result.growth, roi: (result.sales - st.lastSales * (1 + C.NATURAL_GROWTH)) / Math.max(1, result.coinsSpent) });
    st = state;
  }
  parCache.set(townId, out);
  return out;
}

// ----------------------------------------------------------------------------- scoring
function score(townId, result, decision, prevSales, startSales) {
  const par = parFor(townId)[result.q];
  startSales = startSales || result.startSales;
  const salesIdx = result.sales / par.sales;
  const profitIdx = Math.max(0, result.profit) / par.profit;
  const pctPar = 0.5 * salesIdx + 0.5 * profitIdx;
  const business = C.SCORE_WEIGHTS.business * clamp((pctPar - 0.6) / C.TUNE.busRange, 0, 1);

  // target: ambition is the jump you promised over last quarter; delivery is how much of the promise you kept
  const t = decision.target / 100, goal = startSales * (1 + t);
  const jump = goal / prevSales - 1;
  const ambition = clamp((jump - 0.03) / 0.27, 0, 1);
  const achievement = clamp(1 - (1 - result.sales / goal) / 0.2, 0, 1); // miss by 5% → 75% of the points, by 20% or more → none
  const target = C.SCORE_WEIGHTS.target * (0.3 + 0.7 * ambition) * achievement;

  // smart moves: news, the big idea, relationships and how hard each coin worked
  const spotted = result.news.filter(n => n.ok).length;
  const chosen = result.rows.filter(r => r.focused);
  const relMove = chosen.length ? sum(chosen.map(r => r.rel - r.relBefore)) / chosen.length : 0;
  const roi = (result.sales - prevSales * (1 + C.NATURAL_GROWTH)) / Math.max(1, result.coinsSpent);
  const efficiency = result.coinsSpent ? clamp(roi / Math.max(0.01, par.roi * 1.5), 0, 1) : 0;
  const smart = 8 * spotted / Math.max(1, result.news.length) + 4 * clamp(result.ideaValue, 0, 1) + 4 * clamp(0.4 + relMove / 15, 0, 1) + 4 * efficiency;
  const total = business + target + smart;
  return {
    pctPar: r2(pctPar), business: r1(business), target: r1(target), smart: r1(smart), total: r1(total),
    ambition: r2(ambition), achievement: r2(achievement), targetGrowth: r2(t), actualGrowth: r2(result.sales / startSales - 1), promisedJump: r2(jump), quarterGrowth: r2(result.sales / prevSales - 1),
    band: C.targetBand(decision.target).label, met: result.sales >= goal - 0.05, targetSales: r1(goal), naturalGrowth: C.NATURAL_TARGET,
    spotted, newsCount: result.news.length, relMove: r1(relMove), efficiency: r2(efficiency), roi: r2(roi), parRoi: r2(par.roi), parSales: par.sales, parProfit: r1(par.profit),
  };
}

// ----------------------------------------------------------------------------- profile + strategy map
const focusOf = d => [...(d.grow || []), ...(d.build || []), ...(d.focus && !d.grow ? d.focus : [])];
function strategyPoint(town, history) {
  if (!history.length) return null;
  const pts = history.map(h => {
    const f = focusOf(h.decision); const prospects = f.filter(id => h.prospectsAtStart.includes(id)).length;
    return { x: prospects / Math.max(1, f.length), y: clamp((h.result.premiumShare - 0.15) / 0.45, 0, 1) };
  });
  return { path: pts.map(p => ({ x: r2(p.x), y: r2(p.y) })), x: r2(sum(pts.map(p => p.x)) / pts.length), y: r2(sum(pts.map(p => p.y)) / pts.length) };
}

const DIMENSIONS = ['Ambition', 'Realism', 'Risk appetite', 'Innovation', 'Customer balance', 'Agility', 'Discipline', 'Value focus', 'Coaching', 'Team balance'];
function profileDims(history) {
  const per = history.map(h => {
    const s = h.score, r = h.result, f = focusOf(h.decision);
    const prospects = f.filter(id => h.prospectsAtStart.includes(id)).length;
    const pShare = prospects / Math.max(1, f.length);
    return {
      'Ambition': s.ambition,
      // pushing back on the RM with a reason is a realistic manager's move
      'Realism': clamp(1 - Math.abs(s.targetGrowth - s.actualGrowth) / 0.2 + (h.challenge && h.challenge.status === 'declined' ? 0.1 : 0), 0, 1),
      'Risk appetite': clamp(0.5 * prospects / 3 + 0.5 * clamp((s.promisedJump || 0) / 0.3, 0, 1), 0, 1),
      'Innovation': clamp(0.6 * r.ideaValue + 0.4 * (r.rows.filter(x => x.cross > 0.3).length / 3), 0, 1),
      'Customer balance': clamp(1 - Math.abs(pShare - 0.45) / 0.55, 0, 1),
      'Agility': s.spotted / Math.max(1, s.newsCount),
      'Discipline': clamp(0.5 * (1 - r.fatigueUsed * 1.5) + 0.5 * (s.efficiency ?? 0.5), 0, 1),
      'Value focus': clamp(0.6 * (r.premiumShare - 0.15) / 0.45 + 0.4 * clamp(r.profit / Math.max(1, r.sales) / 0.2, 0, 1), 0, 1),
      'Coaching': r.people ? r.people.coaching : 0.5,
      'Team balance': r.people ? r.people.balance : 0.5,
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
  { keys: ['Coaching', 'Team balance'], name: 'The Team Builders', line: 'You grow the business by growing your people.' },
];
function leaderStyle(dims) {
  let best = STYLES[0], bestV = -1;
  for (const s of STYLES) { const v = s.keys.reduce((t, k) => t + dims[k], 0); if (v > bestV) { bestV = v; best = s; } }
  return best;
}

module.exports = { _parReset,
  buildTown, initialState, emptyDecision, normalize, validate, applyPulse, runQuarter, resolveQuarter, pulsePreview, parFor, parDecision,
  score, strategyPoint, profileDims, leaderStyle, DIMENSIONS, evalTest, fitOf, bestLead, mixOf, leadsOf, leadKey, hasLead, budgetOf, jumpOf, ideaLinked, COST,
};
