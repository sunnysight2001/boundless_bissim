// Report facts and template scripts. Every number comes from the engine; text never changes a number.
// v3 reports explain WHY: an executive summary, what each activity did and why, every customer's relationship with
// their own voice, product-by-product sales, the big idea revisited, peers in the same town, the Q2 market survey and
// the Q3 look-back at whether earlier lessons were acted on.
const C = require('./config');
const E = require('./engine');
const K = require('./competencies');
const F = require('./field');

const L = x => `₹${(Math.round(x * 10) / 10).toLocaleString('en-IN')} lakh`;
const P = x => `${Math.round(x * 100)}%`;
const SP = x => `${x >= 0 ? '+' : ''}${Math.round(x * 100)}%`;
const act = id => (C.ACTIVITIES.find(a => a.id === id) || {}).name || id;
const sku = id => (id === 'range' ? 'the full range' : String(id).split('+').map(k => (C.SKUS.find(s => s.id === k) || {}).name || k).reduce((a, n, i, all) => a + (i === 0 ? '' : i === all.length - 1 ? ' and ' : ', ') + n, ''));
const hasL = (key, s) => E.hasLead(key, s);
const rival = id => (C.RIVALS.find(r => r.id === id) || {}).name || id;
const list = a => (a.length <= 1 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
const sum = a => a.reduce((s, x) => s + x, 0);
const towns = {}; const townOf = id => (towns[id] = towns[id] || E.buildTown(id));
const hist = (team, q) => team.history.find(x => x.q === q);

// Starting product split (before Q1), so Q1 growth by product can be shown.
function startSku(town) { const out = Object.fromEntries(C.SKU_IDS.map(k => [k, 0])); for (const c of town.customers) for (const [k, v] of Object.entries(c.share)) out[k] += c.base * v; return out; }
const prevSku = (team, q) => { const p = hist(team, q - 1); return p ? p.result.skuTotals : startSku(townOf(team.townId)); };

// ----------------------------------------------------------------------------- relationships + Customer Voice
const REASON = {
  visits: 'Regular visits', scheme: 'Retailer scheme', sampling: 'Sampling', display: 'Shelf display', event: 'Local event', kam: 'Key-account manager visit',
  goodProduct: 'Products that suit its shoppers', wrongProduct: 'Pushed a product its shoppers do not buy', sameProduct: 'Same product pushed again',
  emptyPromise: 'Chosen, but no activity reached it', neglect: 'Not visited this quarter', rivalGain: 'A rival moved in while we were away',
  rmVisit: 'Joint visit with your Regional Manager', newsGood: 'We helped when the news hit', newsBad: 'We were missing when the news hit', won: 'Signed its first order',
};
function customerVoice(c, r, q) {
  const has = k => r.reasons.some(x => x.why === k);
  const R = r.reasons.map(x => x.why);
  if (r.won) return `“You convinced me. ${r.lead && r.lead !== 'range' ? `Let’s see how ${sku(r.lead)} moves here.` : 'Let’s see if your products move.'}”`;
  if (r.rmVisit && r.status === 'prospect') return r.progress >= 0.5 ? '“Your Regional Manager came in person. That told me you are serious. I am close to saying yes.”' : '“Your Regional Manager came in person. I noticed. Show me a little more.”';
  if (r.rmVisit && !r.focused) return '“Your Regional Manager came by with you. It is good to know the company cares about my store.”';
  if (r.status === 'prospect' && r.focused) return r.progress >= 0.5 ? '“I am interested. Come back once more with a reason to say yes.”' : '“You came by. I need to see more before I change suppliers.”';
  if (r.status === 'prospect') return null;
  if (has('wrongProduct')) return `“You keep pushing ${sku(r.lead)}. My shoppers do not buy it. Ask me what they want.”`;
  if (has('sameProduct')) return '“You visited me often, but every conversation was about the same product. I would have liked to talk about my business.”';
  if (has('rivalGain')) return `“${rival(c.intel.rival)} came twice this quarter with a better offer. I did not see you at all.”`;
  if (r.cross > 0.3 && hasL(r.lead, r.hidden)) return `“${sku(r.hidden)} was exactly what my customers were asking for. Bring more.”`;
  if (has('newsBad')) return r.focused ? '“The news hurt my business this quarter. You were here, but we had no plan for it.”' : '“When things got difficult this quarter, I needed help, and nobody from your side came.”';
  if (has('neglect')) return '“I did not see you this quarter. Others came by.”';
  if (has('emptyPromise')) return '“You said I was a priority, but nothing really happened.”';
  if (r.cross > 0.3 && hasL(r.lead, r.hidden)) return `“${sku(r.hidden)} was exactly what my customers were asking for. Bring more.”`;
  if (r.focused && r.headroom < 0.5 && r.acts.length >= 2) return '“You already have most of my shelf. More activity will not sell much more here; I need new reasons for shoppers to buy.”';
  if (has('scheme') && has('visits')) return '“The scheme helped my margin, and your visits solved problems quickly. I gave you more space.”';
  if (has('visits')) return '“Good to see you regularly. When you visit, problems get solved.”';
  if (has('goodProduct')) return '“You brought products my shoppers actually want.”';
  if (R.length) return '“A quiet quarter between us.”';
  return null;
}
function relationships(team, q) {
  const town = townOf(team.townId), h = hist(team, q);
  return h.result.rows.map(r => {
    const c = town.customers.find(x => x.id === r.id);
    return {
      id: r.id, name: c.name, owner: c.owner, face: c.face, type: c.typeLabel, status: r.status, focused: r.focused, won: r.won,
      before: r.relBefore, after: r.rel, delta: r.rel - r.relBefore,
      reasons: r.reasons.filter(x => x.delta !== 0).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).map(x => ({ delta: x.delta, text: REASON[x.why] || x.why })),
      voice: customerVoice(c, r, q),
    };
  }).filter(x => x.status !== 'prospect' || x.focused || x.won).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
}

// ----------------------------------------------------------------------------- activity effectiveness
function activityReport(team, q) {
  const town = townOf(team.townId), h = hist(team, q), r = h.result, d = E.normalize(h.decision);
  const cust = id => town.customers.find(c => c.id === id);
  const row = id => r.rows.find(x => x.id === id);
  const change = ids => { const xs = ids.map(row).filter(x => x.prev > 0); const a = sum(xs.map(x => x.prev)); return a ? sum(xs.map(x => x.sales)) / a - 1 : null; };
  const out = [];
  for (const a of C.CUSTOMER_ACTS) {
    const ids = d.acts[a]; if (!ids.length) continue;
    const aff = sum(ids.map(id => cust(id).aff[a])) / ids.length;
    const rows = ids.map(row), tired = rows.some(x => (x.acts.find(y => y.act === a) || {}).tired >= 0.4), copied = (r.copyActive || []).includes(a);
    const blocked = rows.some(x => (x.acts.find(y => y.act === a) || {}).blocked);
    const ch = change(ids), prospects = rows.filter(x => x.status === 'prospect' || x.won);
    const fit = aff >= 1.15 ? 'great' : aff >= 0.8 ? 'ok' : 'poor';
    const good = ids.filter(id => cust(id).aff[a] >= 1.15).map(id => cust(id).name), poor = ids.filter(id => cust(id).aff[a] < 0.8).map(id => cust(id).name);
    const saturated = a === 'visits' && rows.filter(x => x.headroom < 0.6 && x.relBefore >= 70).map(x => x.name);
    let what = ch == null ? '' : `Sales at these customers ${ch >= 0 ? 'rose' : 'fell'} ${P(Math.abs(ch))}.`;
    if (prospects.length) what += ` ${prospects.filter(x => x.won).length ? `${list(prospects.filter(x => x.won).map(x => x.name))} signed.` : `Prospects moved closer to signing (${list(prospects.map(x => `${x.name} ${P(x.progress)}`))}).`}`;
    if (a === 'visits') what += ` Relationships moved ${SP(sum(rows.map(x => x.rel - x.relBefore)) / rows.length / 100).replace('%', ' points')} on average.`;
    let learning;
    if (blocked) learning = 'The new rule stopped this activity at a school. Check the rules before you plan.';
    else if (saturated && saturated.length) learning = `Higher frequency did not translate into higher purchase at ${list(saturated)}: they already give us most of their shelf. Put visits where the relationship or the headroom is.`;
    else if (fit === 'poor') learning = `Poor fit: ${list(poor)} ${poor.length > 1 ? 'do' : 'does'} not respond much to ${act(a)}. Use it where shoppers like it.`;
    else if (copied) learning = `QuickBite copied ${act(a)} in your stores, so it earned about 30% less.`;
    else if (tired) learning = `Repeated at the same stores, ${act(a)} is wearing out. Rest it or move it.`;
    else if (fit === 'great') learning = `Worked: ${list(good)} ${good.length > 1 ? 'like' : 'likes'} ${act(a)}, so the coins worked hard.`;
    else learning = poor.length ? `Mixed: strong at ${list(good) || 'none'}, weak at ${list(poor)}. Target it more precisely.` : `Did its job, but these stores are lukewarm about ${act(a)}. A better-fitting activity would do more.`;
    out.push({ id: a, name: act(a), icon: C.ACTIVITIES.find(x => x.id === a).icon, coins: ids.length * E.COST[a], customers: ids.map(id => cust(id).name), aff: Math.round(aff * 100) / 100, fit, change: ch, what: what.trim(), learning, verdict: fit === 'poor' || blocked || (ch != null && ch < 0) ? 'bad' : fit === 'great' && !copied && !tired ? 'good' : 'mixed' });
  }
  if (d.digital) {
    const youth = r.rows.filter(x => x.sales && town.customers.find(c => c.id === x.id).aff.digital >= 1).length;
    out.push({ id: 'digital', name: `Digital (${C.DIGITAL_LEVELS[d.digital].name})`, icon: '📱', coins: d.coins.digital, customers: ['Whole town'], aff: null, fit: youth >= 4 ? 'great' : youth >= 2 ? 'ok' : 'poor', change: null,
      what: `Reached shoppers across the town; ${youth} of our stores have shoppers who respond well online.`,
      learning: youth >= 4 ? 'Good reach: young, connected shoppers here act on what they see online.' : 'Wide awareness, but limited conversion: most of our stores’ shoppers do not buy because of a post.', verdict: youth >= 4 ? 'good' : 'mixed' });
  }
  if (r.ho) {
    const hs = C.HO_SUPPORT.find(x => x.id === r.ho);
    const useful = { campaign: d.build.length >= 2 || d.focus.some(id => d.lead[id] !== 'range'), merch: d.acts.display.some(id => ['supermarket', 'petrol', 'mall'].includes(cust(id).type)), kam: !!r.kamId, tradefund: d.acts.scheme.some(id => ['kirana', 'distributor'].includes(cust(id).type)) }[r.ho];
    out.push({ id: 'ho', name: `HO: ${hs.name}`, icon: hs.icon, coins: 0, cost: hs.cost, cost: r.rm && r.rm.perk === 'hofast' ? 0 : hs.cost, customers: r.ho === 'kam' && r.kamId ? [cust(r.kamId).name] : ['Your plan'], fit: useful ? 'great' : 'poor', change: null,
      what: `Head Office spent ${L(hs.cost)} from your profit.`, learning: useful ? `It matched your plan: ${hs.when.replace(/^Useful when /, 'it helps when ').replace(/\.$/, '')}.` : `It did not match your plan. ${hs.when}`, verdict: useful ? 'good' : 'bad' });
  }
  return out;
}

// ----------------------------------------------------------------------------- products
function skuReport(team, q) {
  const town = townOf(team.townId), h = hist(team, q), r = h.result, before = prevSku(team, q);
  const total = sum(Object.values(r.skuTotals)) || 1;
  const rows = C.SKUS.map(s => ({
    id: s.id, name: s.name, img: s.img, price: C.skuPrice(town.id, s.id), margin: s.margin, premium: s.premium,
    sales: r.skuTotals[s.id], prev: Math.round((before[s.id] || 0) * 100) / 100, growth: before[s.id] ? r.skuTotals[s.id] / before[s.id] - 1 : null, contribution: r.skuTotals[s.id] / total,
  })).filter(x => x.sales > 0.01 || x.prev > 0.01);
  const customers = r.rows.filter(x => x.sales > 0).sort((a, b) => b.sales - a.sales).map(x => ({ id: x.id, name: x.name, total: x.sales, prev: x.prev, lead: x.lead, sku: x.skuSales, share: x.sales / x.market }));
  // our share of the town's chocolate market, and where each rival stands
  const rivals = C.RIVALS.map(rv => ({ id: rv.id, name: rv.name, stores: town.customers.filter(c => c.intel.rival === rv.id).length,
    share: sum(r.rows.filter(x => town.customers.find(c => c.id === x.id).intel.rival === rv.id).map(x => Math.max(0, x.market - x.sales))) / r.market }));
  const prevShare = q > 1 ? hist(team, q - 1).result.marketShare : sum(town.customers.map(c => c.base)) / sum(town.customers.map(c => c.market));
  return { rows, customers, marketShare: r.marketShare, prevShare: Math.round(prevShare * 100) / 100, market: r.market, rivals };
}

// ----------------------------------------------------------------------------- think big: a coach for ambition, quarter after quarter
// The idea: unless you think big you cannot achieve big. We show the 2X path, the money on the table, and the ambition ladder.
const BAND_RANK = { Safe: 0, Stretch: 1, Bold: 2, 'Very Bold': 3 };
function pathTo2X(start, last, nextQ) {
  const left = Math.max(1, 5 - nextQ); // quarters left, including the next one
  if (last >= 2 * start) return { left, perQuarter: 0.05, target: Math.round((last * 1.05 / start - 1) * 100), reached: true };
  const g = Math.pow(2 * start / last, 1 / left) - 1;
  return { left, perQuarter: g, target: Math.round((last * (1 + g) / start - 1) * 100), reached: false };
}
// Money on the table, from what the manager can already see: prospects, shelf we do not own, owners' hints not acted on.
function opportunities(town, rows) {
  const by = id => town.customers.find(c => c.id === id);
  const prospects = rows.filter(r => r.status === 'prospect').map(r => ({ name: by(r.id).name, value: by(r.id).potential }));
  const shelf = rows.filter(r => r.status !== 'prospect').map(r => ({ name: by(r.id).name, value: Math.max(0, r.market * 0.85 - r.sales) })).filter(x => x.value > 0.5);
  const hints = rows.filter(r => r.status !== 'prospect' && by(r.id).intel.hidden && (r.cross || 0) < 0.3).map(r => by(r.id).name);
  const P2 = a => a.sort((x, y) => y.value - x.value);
  return {
    prospects: { value: Math.round(sum(prospects.map(x => x.value)) * 10) / 10, top: P2(prospects).slice(0, 3).map(x => x.name), count: prospects.length },
    shelf: { value: Math.round(sum(shelf.map(x => x.value)) * 10) / 10, top: P2(shelf).slice(0, 3).map(x => x.name) },
    hints: { count: hints.length, names: hints.slice(0, 3) },
  };
}
function ladderOf(team, upto) {
  return team.history.filter(h => h.q <= upto).map(h => ({ q: h.q, target: h.score.targetGrowth, achieved: h.score.actualGrowth, band: h.score.band, met: h.score.met, jump: h.score.promisedJump }));
}
function nudgeFor(ladder, path) {
  const last = ladder[ladder.length - 1];
  if (!last) return `Start as you mean to go on. The 2X path asks for about ${SP(path.perQuarter)} a quarter: a target near +${path.target}% puts you on it.`;
  if (last.jump < 0.05) return `Last quarter you promised ${SP(last.jump)} over what you already sold. That is not a target, it is a habit. Think big: the 2X path needs about ${SP(path.perQuarter)} this quarter.`;
  const safeRun = ladder.slice(-2).every(x => x.band === 'Safe') && ladder.length >= 2;
  if (safeRun) return `Two safe quarters in a row. Safe targets keep you comfortable, not big. Try one band higher: the budget grows with your promise.`;
  if (last.met && BAND_RANK[last.band] <= 1) return `You kept a ${last.band.toLowerCase()} promise. You had more in you: think one band bigger this quarter, and plan for it.`;
  if (last.met) return `A ${last.band.toLowerCase()} promise, kept. That is thinking big and delivering. Keep the ambition; raise the bar again.`;
  if (BAND_RANK[last.band] >= 1 || last.jump >= 0.1) return `You aimed high and fell short. Keep the ambition: fix the plan (customers, products, activities), not the size of the dream.`;
  return `You missed a modest target. Thinking small did not make it safer. Build a plan big enough to matter, then promise it.`;
}
// For the planning screen (before a quarter).
function thinkBigPlan(team) {
  const town = townOf(team.townId), st = team.state, q = team.history.length + 1;
  const path = pathTo2X(st.startSales, st.lastSales, q);
  const last = team.history[team.history.length - 1];
  const rows = town.customers.map(c => { const x = st.customers[c.id], r = last && last.result.rows.find(y => y.id === c.id); return { id: c.id, status: x.status, sales: x.lastSales, cross: x.cross, market: r ? r.market : c.market }; });
  const ladder = ladderOf(team, q - 1);
  return { q, path, gap: Math.round((2 * st.startSales - st.lastSales) * 10) / 10, twoX: Math.round(2 * st.startSales * 10) / 10, opps: opportunities(town, rows), ladder, nudge: nudgeFor(ladder, path), streak: thinkBigStreak(ladder) };
}
function thinkBigStreak(ladder) { let n = 0; for (const x of ladder.slice().reverse()) { if (x.met && x.jump >= 0.15) n++; else break; } return n; }
// For the report after quarter q.
function thinkBigReview(team, q) {
  const town = townOf(team.townId), h = hist(team, q), start = team.state.startSales;
  const ladder = ladderOf(team, q), me = ladder[ladder.length - 1];
  const path = q < 4 ? pathTo2X(start, h.result.sales, q + 1) : null;
  const rows = h.result.rows.map(r => ({ id: r.id, status: r.status === 'won' ? 'won' : r.status, sales: r.sales, cross: r.cross, market: r.market }));
  const big = me.jump >= 0.15 || (BAND_RANK[me.band] >= 2 && me.jump >= 0.1);
  const verdict = me.jump < 0.05 && me.met ? { kind: 'small', title: '🪜 You promised less than you already sell', text: `Your target was ${SP(me.jump)} over last quarter, and you delivered ${SP(me.achieved)} on the start. Thinking small left budget and points on the table.` }
    : me.met && big ? { kind: 'big', title: '🚀 Thought big, delivered big', text: 'This is the habit that gets you to 2X. Keep raising the bar.' }
    : me.met ? { kind: 'small', title: '🪜 Promise kept, but you had more in you', text: `You delivered ${SP(me.achieved)} on a ${me.band.toLowerCase()} target. A bigger promise would have earned a bigger budget and more target points.` }
      : big || BAND_RANK[me.band] >= 1 ? { kind: 'stretch', title: '🎯 Big ambition, execution to fix', text: 'Keep thinking big. Next time, check that your customers, products and activities can carry the number.' }
        : { kind: 'miss', title: '🔧 A modest target, still missed', text: 'Small targets are not safer. Plan for something that matters, and make the plan carry it.' };
  return {
    ladder, verdict, streak: thinkBigStreak(ladder), path, twoX: Math.round(2 * start * 10) / 10, sales: h.result.sales, x: Math.round(h.result.sales / start * 100) / 100,
    opps: opportunities(town, rows), next: path ? `To stay on the 2X path, aim for about +${path.target}% next quarter (${SP(path.perQuarter)} on this quarter).` : 'Thinking big is a habit. Which number in your own territory deserves a bolder promise?',
  };
}

// ----------------------------------------------------------------------------- persona after each quarter (the spider graph)
// The spider graph shows six competencies (src/competencies.js), each built from one or two of the eight measures.
function personaFor(team, q, game) {
  const H = team.history.filter(h => h.q <= q);
  const d = E.profileDims(H), now = d.last, prev = H.length > 1 ? E.profileDims(H.slice(0, -1)).last : null;
  const style = E.leaderStyle(now);
  const room = game ? K.roomAverage(game.teams, q) : null;
  const pr = K.profile({ team, q, town: townOf(team.townId), dimsNow: now, dimsPrev: prev, room, activities: activityReport(team, q) });
  const moves = pr.prev ? K.NAMES.map(k => ({ dim: k, from: pr.prev[k], to: pr.now[k], move: pr.now[k] - pr.prev[k] })).sort((a, b) => b.move - a.move) : [];
  const say = `You led as ${style.name} this quarter. ${style.line} Your strongest area was ${pr.strongest.toLowerCase()}.${pr.watch ? ` Watch out: ${pr.watch.overused.split('. ')[0].replace(/\.$/, '')}.` : ''} To grow next: ${pr.grow.dim.toLowerCase()}.`;
  return {
    now: pr.now, prev: pr.prev, room: pr.room, dims: now, soFar: K.fromDims(d.year), style: { name: style.name, line: style.line },
    items: pr.items, strengths: pr.items.slice().sort((a, b) => b.score - a.score).slice(0, 2).map(x => x.name), watch: pr.watch, grow: pr.grow,
    moves: moves.filter(m => Math.abs(m.move) >= 10).slice(0, 3), say,
  };
}

// ----------------------------------------------------------------------------- big idea
// How well the player judged their own idea: the odds they gave against what happened.
function oddsCheck(odds, verdict) {
  if (odds == null) return '';
  const won = verdict === 'Succeeded', part = verdict === 'Partly succeeded';
  if (odds >= 70) return won ? `You gave it ${odds}% and it delivered. Good judgement.` : `You gave it ${odds}%, but it ${part ? 'only partly worked' : 'did not work'}. Which success factor did you take for granted?`;
  if (odds <= 30) return won ? `You gave it only ${odds}%, yet it worked. Back yourself a little more.` : `You gave it ${odds}%, and it ${part ? 'partly worked' : 'did not work'}. If you doubted it, why spend the quarter on it? Pick an idea you believe in.`;
  return won ? `You gave it ${odds}% and it worked. The success factors you named held up.` : part ? `You gave it ${odds}%: about right, it partly worked.` : `You gave it ${odds}% and it did not work. Look again at the success factors you named.`;
}
function bigIdeaReview(team, q) {
  const town = townOf(team.townId), h = hist(team, q), d = E.normalize(h.decision), r = h.result;
  if (!d.idea || d.idea.trim().length < 12) return null;
  const type = h.idea.type, fit = h.idea.fit || 0, linked = r.ideaLinked;
  const evidence = { event: d.acts.event.length ? `Local events at ${d.acts.event.length} customer${d.acts.event.length > 1 ? 's' : ''}` : '', sampling: d.acts.sampling.length ? `Sampling at ${d.acts.sampling.length} customer${d.acts.sampling.length > 1 ? 's' : ''}` : '', digital: d.digital ? `Digital (${C.DIGITAL_LEVELS[d.digital].name})` : '',
    school: d.focus.some(id => town.customers.find(c => c.id === id).tags.includes('school')) ? 'A school or college among your customers' : '', partnership: d.build.length ? `${d.build.length} new partners being built` : '', community: d.acts.event.length || d.acts.visits.length >= 2 ? 'Events and visits in the community' : '' };
  const did = Object.values(evidence).filter(Boolean);
  const verdict = fit >= 0.6 && linked && r.ideaSales > 0 ? 'Succeeded' : fit >= 0.4 && r.ideaSales > 0 ? 'Partly succeeded' : 'Did not work';
  const learning = verdict === 'Succeeded' ? 'The idea was specific, fitted the town, and your plan put real activity behind it.'
    : !linked ? `The idea was not backed by your plan: a ${(C.IDEA_TYPES[type] || {}).name || 'big'} idea needs matching activity (${{ event: 'a local event', sampling: 'sampling', digital: 'digital', school: 'a school customer', partnership: 'new partners', community: 'events or visits' }[type] || 'some activity'}).`
      : fit < 0.4 ? 'The idea was too general. Name a real place, a real group of shoppers and a reason to buy now.'
        : 'A sensible idea, but it was not sharp enough to stand out. Tie it to this quarter’s news or a specific customer.';
  return {
    idea: d.idea, opportunity: d.ideaWhy || '', actionsPlanned: d.ideaHow || '', intended: d.ideaGoal || '', csf: d.ideaCsf || '', odds: d.ideaOdds ?? null, oddsCheck: oddsCheck(d.ideaOdds, verdict), type: (C.IDEA_TYPES[type] || {}).name || 'Other', fit,
    actionsTaken: did, linked, added: r.ideaSales, verdict, learning, summary: h.idea.summary || '', reach: h.idea.reach || '',
  };
}

// ----------------------------------------------------------------------------- coach's corner (what went right, what to fix, tips)
function quarterInsights(team, q) {
  const town = townOf(team.townId), h = hist(team, q);
  const { result: r, score: s } = h, d = E.normalize(h.decision);
  const cust = id => town.customers.find(c => c.id === id);
  const right = [], fix = [], tips = [];
  const add = (l, w, icon, text) => l.push({ w, icon, text });
  const acts = activityReport(team, q);

  // target
  const t = s.targetGrowth, a = s.actualGrowth;
  if (s.met && s.promisedJump >= 0.15) add(right, 10, '🎯', `You promised ${SP(s.promisedJump)} over last quarter (target ${SP(t)}, ${s.band}) and delivered ${SP(a)}. That is how ambition turns into results.`);
  else if (s.met) add(right, 6, '🎯', `You kept your promise: target ${SP(t)}, achieved ${SP(a)}.`);
  if (s.met && s.promisedJump < 0.06 && s.quarterGrowth - s.promisedJump >= 0.06) add(fix, 7, '📏', `Your target asked for only ${SP(s.promisedJump)} over last quarter, and you grew ${SP(s.quarterGrowth)}. A braver target would have earned a bigger budget and more points.`);
  if (!s.met) add(fix, 8 + Math.min(4, (t - a) * 30), '📏', `You promised ${SP(t)} but delivered ${SP(a)}. Before you promise, check that your customers, products and activities can really carry the number.`);
  if (s.pctPar >= 1.05) add(right, 8, '🏆', `You beat a sensible plan for your town by ${Math.round((s.pctPar - 1) * 100)}%. Your choices added real business.`);
  else if (s.pctPar < 0.95) add(fix, 9, '📉', `You were ${Math.round((1 - s.pctPar) * 100)}% behind a sensible plan for your town.`);

  const ch = h.challenge;
  if (ch && ch.status === 'accepted') s.met ? add(right, 10, '📣', `Your manager asked for +${ch.ask}% and you said yes, then delivered ${SP(a)}. That is how careers are made.`) : add(fix, 9, '📣', `You accepted your manager’s +${ch.ask}% but delivered ${SP(a)}. Saying yes is only half the job: the plan has to grow with the promise.`);
  if (ch && ch.status === 'declined') Math.round(a * 100) >= ch.ask ? add(fix, 7, '📣', `You pushed back on +${ch.ask}%, then reached ${SP(a)}. You could have said yes and had a bigger budget.`) : add(right, 6, '📣', `You pushed back on +${ch.ask}% with a reason, and the result (${SP(a)}) proved you right.`);

  // customers and products
  const grown = r.rows.filter(x => x.focused && x.prev > 0).sort((x, y) => (y.sales - y.prev) - (x.sales - x.prev));
  if (grown[0] && grown[0].sales > grown[0].prev) add(right, 6, '🏪', `${grown[0].name} was your star customer: ${L(grown[0].prev)} → ${L(grown[0].sales)}.`);
  r.wins.forEach(id => add(right, 9, '🤝', `You won ${cust(id).name} as a new customer. New customers are tomorrow’s sales.`));
  r.rows.filter(x => x.cross > 0.3 && hasL(x.lead, x.hidden) && x.focused).forEach(x => add(right, 9, '🔎', `You spotted what shoppers at ${x.name} wanted: ${sku(x.hidden)} opened ${L(x.cross)} of new sales there.`));
  r.rows.filter(x => x.focused && x.fit != null && x.fit < 0.45).slice(0, 2).forEach(x => add(fix, 7, '🍫', `${sku(x.lead)} did not suit the shoppers at ${x.name}. Read the customer profile before choosing what to push.`));
  r.rows.filter(x => x.status === 'prospect' && x.focused && x.progress >= 0.5).forEach(x => add(tips, 7, '🤝', `${x.name} is ${P(x.progress)} of the way to signing. Keep going next quarter.`));
  if (!d.build.length && q < 4) add(fix, 6, '🧭', 'You did not build any new customer. Today’s customers alone cannot carry growth for long.');
  r.rows.filter(x => x.rivalGain).slice(0, 2).forEach(x => add(fix, 7, '⚔️', `${rival(cust(x.id).intel.rival)} gained ground at ${x.name} while you were away.`));
  const cooling = r.rows.filter(x => x.status !== 'prospect' && x.rel < 35).sort((a2, b) => b.prev - a2.prev)[0];
  if (cooling) add(tips, 7, '❤️', `${cooling.name}’s relationship is down to ${cooling.rel}/100. A cooling customer buys less; visits rebuild trust.`);
  const hiddenNotUsed = r.rows.find(x => x.hidden && x.status !== 'prospect' && !hasL(x.lead, x.hidden) && (x.hidden !== 'nourish' || q >= 2));
  if (hiddenNotUsed && q < 4) add(tips, 5, '🔎', `Re-read what ${hiddenNotUsed.name}’s owner said on your last visit. There may be a product its shoppers want that you have not offered.`);

  // activities
  acts.filter(x => x.verdict === 'good').slice(0, 1).forEach(x => add(right, 6, x.icon, `${x.name}: ${x.learning}`));
  acts.filter(x => x.verdict === 'bad').slice(0, 2).forEach(x => add(fix, 6, x.icon, `${x.name}: ${x.learning}`));
  const unspent = r.budget - r.coinsSpent;
  if (unspent >= 30 && !s.met) add(fix, 5, '🪙', `${unspent} Cocoa Coins went unspent while you missed the target. Spend where it pays.`);
  else if (unspent >= 20 && s.met) add(right, 4, '🪙', `You hit the target and kept ${unspent} coins in profit. Effective, not just more, spending.`);
  if (q < 4 && r.copiedNext) add(tips, 5, '🚐', `QuickBite will copy your ${act(r.copiedNext)} next quarter. Have a plan B ready.`);
  if (q < 4 && !h.score.met && r.ho === '') add(tips, 3, '🏢', 'Head Office only backs managers who deliver. Hit your next target to keep HO support open.');

  // news
  r.news.forEach(n => n.ok ? add(right, n.kind === 'opportunity' ? 7 : 6, n.kind === 'opportunity' ? '📰' : '🛡️', n.line) : add(fix, 7, '📰', `Oops, you missed it: ${n.line}`));

  // big idea
  const bi = bigIdeaReview(team, q);
  if (bi && bi.verdict === 'Succeeded') add(right, 6, '💡', `Your big idea worked and added ${L(r.ideaSales)}.`);
  else if (!bi) add(fix, 4, '💡', 'No big idea this quarter. A local, specific idea can add up to 10% to your sales.');
  else add(tips, 4, '💡', bi.learning);

  if (q === 2) add(tips, 4, '🆕', 'A new product is coming next quarter. Think now about which customers it suits.');
  if (q === 3) add(tips, 4, '🏫', 'A new rule about promotions near schools is being discussed. Check which customers it could touch.');

  const by = l => l.sort((x, y) => y.w - x.w).map(({ icon, text }) => ({ icon, text }));
  const scoreParts = [
    { id: 'business', name: 'Business result', got: s.business, max: 60, how: 'Sales and profit against a sensible plan for your town.' },
    { id: 'target', name: 'Target quality', got: s.target, max: 20, how: 'A bold promise over last quarter that you then keep. Safe targets and broken promises both cost points.' },
    { id: 'smart', name: 'Smart moves', got: s.smart, max: 20, how: 'Reading the news, a good big idea, better relationships and coins that work hard.' },
  ];
  return { right: by(right).slice(0, 4), fix: by(fix).slice(0, 3), tips: by(tips).slice(0, 3), activities: acts, scoreParts,
    target: { natural: C.NATURAL_TARGET, set: t, achieved: a, met: s.met, band: s.band, jump: s.promisedJump, quarter: s.quarterGrowth } };
}

// ----------------------------------------------------------------------------- executive summary
function execSummary(team, q) {
  const town = townOf(team.townId), h = hist(team, q), s = h.score, r = h.result, d = E.normalize(h.decision);
  const name = id => town.customers.find(c => c.id === id).name;
  const acts = activityReport(team, q);
  const top = C.ACT_IDS.filter(a => d.coins[a]).sort((a, b) => d.coins[b] - d.coins[a]).slice(0, 2).map(act);
  const leads = [...new Set(Object.values(d.lead).flatMap(x => E.leadsOf(x)).filter(x => x !== 'range'))].map(sku);
  const out = [];
  out.push(`You set a ${s.band.toLowerCase()} target of ${SP(s.targetGrowth)} on where the town started, a promise of ${SP(s.promisedJump)} over last quarter${s.promisedJump >= 0.2 ? ', showing a strong growth mindset' : s.promisedJump < 0.06 ? ', a cautious one' : ''}.`);
  out.push(`You chose to grow ${d.grow.length ? list(d.grow.map(name)) : 'no existing customer'}${d.build.length ? ` and build ${list(d.build.map(name))}` : ''}. Your plan leaned on ${list(top) || 'very little activity'}${leads.length ? `, leading with ${list(leads)}` : ' and the full range everywhere'}${r.ho ? `, backed by Head Office (${C.HO_SUPPORT.find(x => x.id === r.ho).name})` : ''}.`);
  out.push(`Sales reached ${L(r.sales)} (${SP(s.actualGrowth)} on the start), so the target was ${s.met ? 'met' : 'missed'}.`);
  // why
  const why = [];
  const hid = r.rows.filter(x => x.cross > 0.3 && hasL(x.lead, x.hidden) && x.focused).map(x => x.name);
  if (hid.length) why.push(`The biggest lift came where you matched the product to what shoppers wanted (${list(hid)}).`);
  if (r.wins.length) why.push(`${list(r.wins.map(name))} signed as ${r.wins.length > 1 ? 'new customers' : 'a new customer'}.`);
  const sat = acts.find(x => x.id === 'visits' && /did not translate/.test(x.learning));
  if (sat) why.push('However, extra visits went to customers who already give us most of their shelf, so they added little.');
  const poor = acts.filter(x => x.fit === 'poor' && x.id !== 'ho' && x.id !== 'digital').map(x => x.name);
  if (poor.length) why.push(`${list(poor)} went to stores that do not respond to ${poor.length > 1 ? 'them' : 'it'}.`);
  const wrong = r.rows.filter(x => x.focused && x.fit != null && x.fit < 0.45).map(x => x.name);
  if (wrong.length) why.push(`At ${list(wrong)} the product you pushed did not suit the shoppers.`);
  const rv = r.rows.filter(x => x.rivalGain).map(x => x.name);
  if (rv.length) why.push(`Your competitor gained ground at ${list(rv)}, where you did not engage.`);
  const missed = r.news.filter(n => !n.ok).map(n => n.title);
  if (missed.length) why.push(`You missed ${missed.length > 1 ? `${missed.length} news moments, including` : 'a news moment:'} “${missed[0]}”.`);
  return [...out, ...why.slice(0, 3)].join(' ');
}

// ----------------------------------------------------------------------------- peers
function peers(game, team, q) {
  const mine = townOf(team.townId);
  const rows = (game.teams || []).filter(t => !t.revoked && hist(t, q)).map(t => {
    const h = hist(t, q), d = E.normalize(h.decision), town = townOf(t.townId), name = id => (town.customers.find(c => c.id === id) || {}).name;
    const best = activityReport(t, q).filter(x => x.verdict === 'good')[0];
    return {
      id: t.id, name: t.name, town: town.name, sameTown: t.townId === team.townId, me: t.id === team.id,
      target: h.score.targetGrowth, achieved: h.score.actualGrowth, met: h.score.met, band: h.score.band, score: h.score.total, pctPar: h.score.pctPar,
      coins: d.coins, spent: d.spent, grow: d.grow.map(name), build: d.build.map(name), leads: [...new Set(Object.values(d.lead).flatMap(x => E.leadsOf(x)))].map(sku), ho: h.result.ho,
      worked: best ? `${best.name}: ${best.learning}` : null, wins: h.result.wins.map(name),
      hidden: h.result.rows.filter(x => x.cross > 0.3 && hasL(x.lead, x.hidden) && x.focused).map(x => `${sku(x.hidden)} at ${x.name}`),
    };
  }).sort((a, b) => b.score - a.score);
  const same = rows.filter(x => x.sameTown);
  const lessons = [];
  const better = same.filter(x => !x.me && x.score > (rows.find(y => y.me) || {}).score);
  if (better[0]) {
    const b = better[0], m = rows.find(y => y.me);
    const diff = [];
    if (b.hidden.length && !m.hidden.length) diff.push(`led with the right product (${b.hidden[0]})`);
    if (b.build.length > m.build.length) diff.push(`built more new customers (${list(b.build)})`);
    const ta = C.ACT_IDS.filter(a => b.coins[a]).sort((x, y) => b.coins[y] - b.coins[x])[0];
    if (ta && (m.coins[ta] || 0) < b.coins[ta] / 2) diff.push(`put more into ${act(ta)}`);
    lessons.push(`${b.name} had the same market as you and scored ${Math.round(b.score)}. ${diff.length ? `The difference: they ${list(diff)}.` : 'Compare their customer choices with yours.'}`);
  }
  // what worked across the room: average quarter growth of players who used each activity a lot vs a little
  const all = rows.map(x => ({ ...x, g: hist(game.teams.find(t => t.id === x.id), q).score.quarterGrowth }));
  for (const a of C.ACT_IDS) {
    const hi = all.filter(x => x.coins[a] >= 30), lo = all.filter(x => (x.coins[a] || 0) < 30);
    if (hi.length >= 2 && lo.length >= 2) { const dlt = sum(hi.map(x => x.g)) / hi.length - sum(lo.map(x => x.g)) / lo.length; if (Math.abs(dlt) >= 0.04) lessons.push(`Across the room, players who put 30+ coins into ${act(a)} grew ${SP(Math.abs(dlt))} ${dlt > 0 ? 'more' : 'less'} this quarter than those who did not.`); }
  }
  return { town: mine.name, rows, sameTown: same, lessons: lessons.slice(0, 3) };
}

// ----------------------------------------------------------------------------- Q2: market survey
function marketSurvey(team, q) {
  const town = townOf(team.townId), h = hist(team, q), r = h.result, sk = skuReport(team, q);
  const first = hist(team, 1) || h;
  const shareMoves = r.rows.filter(x => x.prev > 0 && x.sales > 0).map(x => {
    const c = town.customers.find(y => y.id === x.id); const before = x.prev / (x.market / 1.02);
    return { name: x.name, rival: rival(c.intel.rival), before, after: x.sales / x.market };
  }).map(x => ({ ...x, move: x.after - x.before })).sort((a, b) => b.move - a.move);
  const untouched = town.customers.filter(c => !team.history.some(hh => E.normalize(hh.decision).focus.includes(c.id)) && r.rows.find(x => x.id === c.id).status === 'prospect').map(c => ({ name: c.name, type: c.typeLabel, potential: c.potential }));
  const interest = {}; // shoppers asking for products we are not pushing there (insight, not instruction)
  for (const x of r.rows) { const c = town.customers.find(y => y.id === x.id); if (c.intel.hidden && !hasL(x.lead, c.intel.hidden.sku) && x.status !== 'prospect') (interest[c.intel.hidden.sku] = interest[c.intel.hidden.sku] || []).push(c.typeLabel.toLowerCase()); }
  const I = town.intel;
  const growth = (r.market / (first.result.market / 1.02)) - 1;
  return {
    marketSize: r.market, marketGrowth: growth, ourShare: r.marketShare, shareStart: sk.prevShare,
    segments: Object.entries(I.segments).map(([k, v]) => ({ name: k, share: v })), trends: I.trends,
    emerging: [{ college: 'Health-minded students who go to the gym', temple: 'City pilgrims who want premium gifts', tech: 'Office teams buying “mindful” snacks', market: 'Families shopping in the first modern stores', coastal: 'Year-round “workation” visitors', industrial: 'Young workers with their first salaries' }[town.id], 'Shoppers who order online and want delivery within the hour'],
    patterns: ['Shoppers buy smaller packs more often, especially near schools and bus stands.', 'Gifting is moving from loose sweets to branded boxes.', 'Healthier snacking is rising fastest among 18–35 year-olds.'],
    gaining: shareMoves.filter(x => x.move > 0.01).slice(0, 3), losing: shareMoves.filter(x => x.move < -0.01).reverse().slice(0, 3),
    rivals: sk.rivals, skus: sk.rows.map(x => ({ name: x.name, growth: x.growth, contribution: x.contribution })),
    untouched: untouched.slice(0, 4), interest: Object.entries(interest).map(([k, v]) => ({ product: sku(k), where: [...new Set(v)] })),
  };
}

// ----------------------------------------------------------------------------- Q3: did you learn?
// Structured flags raised in a quarter's report: things a manager could act on later.
function flagsFor(team, k) {
  const town = townOf(team.townId), h = hist(team, k); if (!h) return [];
  const r = h.result, flags = [];
  for (const a of activityReport(team, k)) if (a.fit === 'poor' && C.CUSTOMER_ACTS.includes(a.id)) flags.push({ kind: 'poorFit', act: a.id, ids: E.normalize(h.decision).acts[a.id].filter(id => town.customers.find(c => c.id === id).aff[a.id] < 0.8), text: `${a.name} was a poor fit at ${list(a.customers)}` });
  for (const x of r.rows) {
    if (x.focused && x.fit != null && x.fit < 0.45) flags.push({ kind: 'wrongProduct', id: x.id, sku: x.lead, text: `${sku(x.lead)} did not suit ${x.name}` });
    if (x.status === 'prospect' && x.focused && x.progress >= 0.4) flags.push({ kind: 'closeProspect', id: x.id, text: `${x.name} was close to signing` });
    if (x.rivalGain) flags.push({ kind: 'rival', id: x.id, text: `a rival was gaining at ${x.name}` });
    if (x.status !== 'prospect' && x.rel < 35) flags.push({ kind: 'cooling', id: x.id, text: `${x.name}’s relationship was cooling (${x.rel}/100)` });
    if (x.hidden && x.status !== 'prospect' && !hasL(x.lead, x.hidden) && (x.hidden !== 'nourish')) flags.push({ kind: 'underPenetrated', id: x.id, sku: x.hidden, text: `${x.name} was under-penetrated for ${sku(x.hidden)}` });
  }
  if (r.copiedNext) flags.push({ kind: 'copied', act: r.copiedNext, text: `QuickBite was about to copy ${act(r.copiedNext)}` });
  return flags;
}
function retrospective(team, q) {
  const town = townOf(team.townId), h = hist(team, q); if (!h) return null;
  const d = E.normalize(h.decision), name = id => town.customers.find(c => c.id === id).name;
  const seen = new Set(), acted = [], ignored = [];
  for (let k = 1; k < q; k++) for (const f of flagsFor(team, k)) {
    const key = f.kind + (f.id || '') + (f.act || ''); if (seen.has(key)) continue; seen.add(key);
    const later = team.history.filter(x => x.q > k && x.q <= q).map(x => E.normalize(x.decision));
    let ok;
    switch (f.kind) {
      case 'poorFit': ok = later.every(x => f.ids.every(id => !x.acts[f.act].includes(id))); break;
      case 'wrongProduct': ok = later.every(x => !x.focus.includes(f.id) || !hasL(x.lead[f.id], f.sku)); break;
      case 'closeProspect': ok = later.some(x => x.focus.includes(f.id)) || team.history.some(x => x.q > k && x.result.wins.includes(f.id)); break;
      case 'rival': case 'cooling': ok = later.some(x => x.acts.visits.includes(f.id) || x.focus.includes(f.id)); break;
      case 'underPenetrated': ok = later.some(x => hasL(x.lead[f.id], f.sku)); break;
      case 'copied': ok = later[0] ? (later[0].coins[f.act] || 0) <= 25 : true; break;
      default: ok = true;
    }
    (ok ? acted : ignored).push({ q: k, kind: f.kind, text: f.text });
  }
  const prev = hist(team, q - 1), pd = prev ? E.normalize(prev.decision) : null;
  const overlap = pd ? d.focus.filter(id => pd.focus.includes(id)).length : 0;
  const rel = qq => { const x = hist(team, qq); if (!x) return null; const rows = x.result.rows.filter(y => y.status !== 'prospect'); return sum(rows.map(y => y.rel)) / Math.max(1, rows.length); };
  const fitAvg = qq => { const a = hist(team, qq) ? activityReport(team, qq).filter(x => C.CUSTOMER_ACTS.includes(x.id)) : []; return a.length ? sum(a.map(x => x.aff * x.coins)) / Math.max(1, sum(a.map(x => x.coins))) : null; };
  const missed = ignored.filter(x => ['underPenetrated', 'closeProspect', 'rival'].includes(x.kind)).map(x => x.text);
  const story = ignored.length
    ? `Earlier reports flagged: ${ignored.slice(0, 2).map(x => `${x.text} (Q${x.q})`).join('; ')}${ignored.length > 2 ? `; and ${ignored.length - 2} more` : ''}. By quarter ${q} you had not acted on ${ignored.length > 1 ? 'them' : 'it'}.`
    : 'You acted on every lesson your earlier reports raised. That is what learning looks like.';
  return {
    acted, ignored, story, missed: missed.slice(0, 3),
    prioritisation: pd ? `${overlap} of your ${d.focus.length} customers this quarter were the same as last quarter${d.focus.length - overlap ? `; you changed ${d.focus.length - overlap} (${list(d.focus.filter(id => !pd.focus.includes(id)).map(name))})` : ''}.` : '',
    activityFit: { before: fitAvg(1), now: fitAvg(q) }, relationship: { before: rel(1), now: rel(q) },
    competitor: h.result.rows.filter(x => x.rivalGain).map(x => x.name),
  };
}

// ----------------------------------------------------------------------------- last-quarter snapshot (start of each quarter)
function snapshot(team) {
  const h = team.history[team.history.length - 1]; if (!h) return null;
  const q = h.q, r = h.result, town = townOf(team.townId);
  const cs = r.rows.filter(x => x.prev > 0 || x.sales > 0).map(x => ({ name: x.name, prev: x.prev, sales: x.sales, change: x.sales - x.prev }));
  const sk = skuReport(team, q), acts = activityReport(team, q);
  return {
    q, sales: r.sales, prevSales: r.prevSales, profit: r.profit, target: h.score.targetGrowth, achieved: h.score.actualGrowth, met: h.score.met, score: h.score.total, credible: team.state.credible !== false,
    up: cs.filter(x => x.change > 0.05 && x.prev > 0).sort((a, b) => b.change - a.change).slice(0, 3), down: cs.filter(x => x.change < -0.05).sort((a, b) => a.change - b.change).slice(0, 3),
    wins: r.wins.map(id => town.customers.find(c => c.id === id).name),
    skus: sk.rows.map(x => ({ name: x.name, sales: x.sales, growth: x.growth })),
    relUp: r.rows.filter(x => x.rel - x.relBefore >= 5).map(x => `${x.name} (${x.relBefore}→${x.rel})`).slice(0, 3),
    relDown: r.rows.filter(x => x.rel - x.relBefore <= -5).map(x => `${x.name} (${x.relBefore}→${x.rel})`).slice(0, 3),
    activities: acts.map(a => ({ name: a.name, verdict: a.verdict, learning: a.learning })),
    competitor: [...r.rows.filter(x => x.rivalGain).map(x => `${rival(town.customers.find(c => c.id === x.id).intel.rival)} gained at ${x.name}`), ...(r.copiedNext ? [`QuickBite is copying your ${act(r.copiedNext)}`] : [])],
    pending: [...r.rows.filter(x => x.status === 'prospect' && x.progress > 0).map(x => `${x.name}: ${P(x.progress)} of the way to signing`), ...flagsFor(team, q).filter(f => f.kind === 'cooling').map(f => f.text)].slice(0, 4),
  };
}

// ----------------------------------------------------------------------------- last-visit notes (shown on every customer card)
function visitNotes(team, id) {
  const town = townOf(team.townId), c = town.customers.find(x => x.id === id), st = team.state.customers[id];
  const last = team.history[team.history.length - 1], row = last && last.result.rows.find(x => x.id === id);
  const top = Object.entries(st.share || {}).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k]) => sku(k));
  const mood = st.rel >= 70 ? 'Warm and open' : st.rel >= 45 ? 'Polite, a little busy' : st.rel >= 25 ? 'Cool; kept the meeting short' : 'Barely knows us';
  if (!row || !row.focused) {
    const prospect = st.status === 'prospect';
    return {
      when: row ? `Q${last.q}: not visited` : 'Last month', mood,
      discussed: prospect ? (st.progress > 0 ? 'Our offer and how quickly we can deliver.' : 'Not yet visited by our team.') : `Routine order: ${list(top)}.`,
      products: prospect ? 'None yet' : list(top),
      response: prospect ? (st.progress > 0 ? 'Interested, not convinced.' : '—') : row && row.rivalGain ? `Mentioned that ${rival(c.intel.rival)} visits more often.` : 'Placed a normal order.',
      commitment: prospect ? (st.progress > 0 ? 'Asked us to come back with a better reason to switch.' : '—') : 'Nothing new agreed.',
      observation: c.intel.clue,
    };
  }
  const acts = row.acts.map(x => act(x.act).toLowerCase());
  const delta = row.rel - row.relBefore;
  return {
    when: `Q${last.q}`, mood,
    discussed: `${acts.length ? `We ran ${list(acts)}` : 'We talked, but no activity followed'}${row.lead ? `, leading with ${sku(row.lead)}` : ''}.`,
    products: row.lead && row.lead !== 'range' ? sku(row.lead) : list(top),
    response: delta >= 8 ? 'Pleased; gave us more attention.' : delta >= 0 ? 'Fine, nothing special.' : 'Unhappy with how we engaged.',
    commitment: row.won ? 'Signed a first order.' : row.status === 'prospect' ? `${P(row.progress)} of the way to a first order.` : row.acts.some(x => x.act === 'scheme') ? 'Agreed to give us more shelf while the scheme runs.' : row.acts.some(x => x.act === 'visits') ? 'Agreed to review stock with us every fortnight.' : 'Nothing new agreed.',
    said: (customerVoice(c, row, last.q) || '').replace(/[“”]/g, ''),
    observation: c.intel.clue,
  };
}

// ----------------------------------------------------------------------------- the quarter, for narration and the page
function quarterFacts(team, q, game) {
  const town = townOf(team.townId), h = hist(team, q);
  if (!h) return null;
  const { result: r, score: s } = h, d = E.normalize(h.decision);
  const cust = id => town.customers.find(c => c.id === id);
  const ins = quarterInsights(team, q), acts = ins.activities, rel = relationships(team, q), sk = skuReport(team, q), bi = bigIdeaReview(team, q);
  const grew = sk.rows.filter(x => x.growth != null).sort((a, b) => b.growth - a.growth)[0];
  return {
    player: team.name, team: team.name, town: town.name, quarter: q,
    summary: execSummary(team, q),
    target: { set: SP(s.targetGrowth), achieved: SP(s.actualGrowth), met: s.met, band: s.band, promisedOverLastQuarter: SP(s.promisedJump), natural: SP(C.NATURAL_TARGET) },
    score: { total: s.total, business: s.business, target: s.target, smart: s.smart, pctPar: P(s.pctPar) },
    sales: L(r.sales), prevSales: L(r.prevSales), profit: L(r.profit), premiumShare: P(r.premiumShare), marketShare: P(r.marketShare),
    existingSales: L(r.existingSales), newSales: L(r.newSales), coinsSpent: r.coinsSpent, budget: r.budget,
    topProduct: grew && grew.growth > 0 ? `${grew.name} ${SP(grew.growth)}` : null,
    customersChosen: d.focus.map(id => ({ name: cust(id).name, type: cust(id).typeLabel, group: d.grow.includes(id) ? 'grow' : 'build', product: sku(d.lead[id]) })),
    newCustomersWon: r.wins.map(id => cust(id).name),
    activities: acts.map(a => ({ activity: a.name, where: a.customers.join(', '), whatHappened: a.what, learning: a.learning })),
    relationships: rel.slice(0, 4).map(x => ({ customer: x.name, from: x.before, to: x.after, why: x.reasons.slice(0, 2).map(y => y.text), voice: x.voice })),
    fieldTeam: r.people ? F.report(r.people).mrs.map(m => ({ mr: m.name, type: m.label, moves: m.moves.map(x => `${x.name} (${x.fit} fit)`), reward: m.reward, chosenCustomersOnBeat: m.load, motivation: `${m.will.from} → ${m.will.to}`, skill: `${m.skill.from} → ${m.skill.to}`, voice: m.voice, left: m.left })) : null,
    bigIdea: bi ? { text: bi.idea.slice(0, 300), verdict: bi.verdict, learning: bi.learning, added: L(r.ideaSales), reach: bi.reach, yourOdds: bi.odds, oddsCheck: bi.oddsCheck } : null,
    news: r.news.map(n => ({ title: n.title, kind: n.kind, outcome: n.ok ? (n.kind === 'opportunity' ? 'opportunity taken' : 'threat handled') : (n.kind === 'opportunity' ? 'opportunity missed' : 'threat hit us'), line: n.line })),
    wentWell: ins.right.map(x => x.text), toFix: ins.fix.map(x => x.text), tipsForNextQuarter: ins.tips.map(x => x.text),
    marketSurvey: q === 2 ? 'This report includes a market survey: how the town is changing and where share is moving.' : null,
    lookBack: q === 3 ? (retrospective(team, q) || {}).story : null,
    peers: game ? peers(game, team, q).lessons.slice(0, 1) : [],
    watchOut: { finalQuarter: q === 4, rivalCopiesNext: q < 4 && r.copiedNext ? `QuickBite will copy ${act(r.copiedNext)} next quarter` : null },
  };
}

// Visual data the report player draws.
// The Regional Manager's challenge: what was asked, the answer, and what the joint visit and the perk did.
function rmChallenge(team, q) {
  const h = hist(team, q); if (!h || !h.challenge) return null;
  const ch = h.challenge, r = h.result, town = townOf(team.townId), cname = id => (town.customers.find(c => c.id === id) || {}).name;
  const out = { ask: ch.ask, from: ch.from, status: ch.status, reason: ch.reason || '', met: h.score.met };
  if (ch.status !== 'accepted' || !r.rm) return out;
  const row = r.rows.find(x => x.id === r.rm.visit), perk = C.RM_PERKS.find(p => p.id === r.rm.perk);
  out.visit = row ? { name: row.name, prospect: h.prospectsAtStart.includes(row.id), won: row.won, progress: row.progress, relBefore: row.relBefore, rel: row.rel, sales: row.sales, prev: row.prev,
    text: h.prospectsAtStart.includes(row.id) ? (row.won ? `Your RM opened the door at ${row.name}, and it signed its first order.` : `Your RM opened the door at ${row.name}: it is now ${Math.round(row.progress * 100)}% of the way to signing.`)
      : `Your RM visited ${row.name} with you: relationship ${row.relBefore} → ${row.rel}${row.sales > row.prev ? `, sales ${L(row.prev)} → ${L(row.sales)}` : ''}.${row.focused ? '' : ' A visit opens the door; your own plan has to follow it up.'}` } : null;
  let story = '', worked = true;
  if (r.rm.perk === 'free') { const b = r.rm.bonus; story = b ? `A free ${(C.ACTIVITIES.find(a => a.id === b.act) || {}).name} at ${cname(b.id)}, worth ${C.ACTIVITIES.find(a => a.id === b.act).cost} coins.` : 'You did not use your free activity.'; worked = !!b; }
  if (r.rm.perk === 'intel') { const it = ch.intel; if (!it) story = 'Your RM had no new secret to share: you had already found them all.'; else { const x = r.rows.find(y => y.id === it.id); worked = !!(x && hasL(x.lead, it.sku)); story = worked ? `Your RM said ${it.name}’s shoppers wanted ${it.skuName}. You led with it there${x.cross > 0.3 ? `, and it opened ${L(x.cross)} of new sales` : ''}.` : `Your RM said ${it.name}’s shoppers wanted ${it.skuName}, but you did not lead with it there. Intel only pays when you act on it.`; } }
  if (r.rm.perk === 'shield') { const act = id => (C.ACTIVITIES.find(a => a.id === id) || {}).name; const parts = []; if (r.rm.shieldBlocked.length) parts.push(`QuickBite tried to copy your ${r.rm.shieldBlocked.map(act).join(' and ')} and could not`); if (r.rm.shieldStopped) parts.push(`it will not copy your ${act(r.rm.shieldStopped)} next quarter either`); story = parts.length ? `${parts.join('; ')}.` : 'QuickBite had nothing to copy this time.'; worked = parts.length > 0; }
  if (r.rm.perk === 'hofast') { story = r.rm.hoSaved ? `Head Office support came free: ${L(r.rm.hoSaved)} stayed in your profit.` : 'You did not ask Head Office for support, so the fast-track went unused.'; worked = !!r.rm.hoSaved; }
  if (r.rm.perk === 'pulse') { const n = ((h.decision.pulse || {}).moves || []).filter(m => m && m.act).length; worked = n > C.PULSE_MAX_MOVES; story = worked ? `You used your RM’s extra move: ${n} adjustments at the pulse.` : `You had an extra move at the pulse but made ${n} adjustment${n === 1 ? '' : 's'}.`; }
  out.perk = { id: perk.id, icon: perk.icon, name: perk.name, story, worked };
  return out;
}

function quarterVisual(team, q, game) {
  const town = townOf(team.townId), h = hist(team, q), r = h.result, d = E.normalize(h.decision);
  return {
    q, town: { id: town.id, name: town.name, color: town.color }, team: team.name,
    score: h.score, sales: r.sales, prevSales: r.prevSales, profit: r.profit, premiumShare: r.premiumShare, marketShare: r.marketShare,
    existingSales: r.existingSales, newSales: r.newSales, ideaSales: r.ideaSales, coinsSpent: r.coinsSpent, budget: r.budget,
    salesTrail: [{ q: 0, sales: r.startSales }, ...team.history.filter(x => x.q <= q).map(x => ({ q: x.q, sales: x.result.sales, par: x.score.parSales, target: x.score.targetSales }))],
    customers: r.rows.filter(x => x.focused || x.won).map(x => {
      const c = town.customers.find(y => y.id === x.id);
      return { id: x.id, name: c.name, store: c.store, face: c.face, sales: x.sales, prev: x.prev, won: x.won, lead: x.lead, fit: x.fit, group: x.group, prospect: h.prospectsAtStart.includes(x.id), progress: x.progress, rel: x.rel, relBefore: x.relBefore };
    }),
    news: r.news, copiedNext: r.copiedNext, activities: C.ACTIVITIES.map(a => ({ id: a.id, name: a.name, icon: a.icon })),
    coins: d.coins, idea: d.idea ? { text: d.idea, type: h.idea.type, fit: h.idea.fit, sales: r.ideaSales, summary: h.idea.summary || '' } : null,
    insights: quarterInsights(team, q), summary: execSummary(team, q), relationships: relationships(team, q), skus: skuReport(team, q), bigIdea: bigIdeaReview(team, q), persona: personaFor(team, q, game), thinkBig: thinkBigReview(team, q), field: F.report(r.people),
    rm: rmChallenge(team, q), peers: game ? peers(game, team, q) : null, survey: q === 2 ? marketSurvey(team, q) : null, lookBack: q >= 3 ? retrospective(team, q) : null,
  };
}

function templateQuarterScript(f) {
  const headline = f.target.met ? `${f.team} hit ${f.target.achieved} against a ${f.target.set} target` : `${f.team} reached ${f.target.achieved}, short of ${f.target.set}`;
  const taken = f.news.filter(n => n.outcome === 'opportunity taken' || n.outcome === 'threat handled');
  const missed = f.news.filter(n => n.outcome === 'opportunity missed' || n.outcome === 'threat hit us');
  const good = f.activities.find(a => /^Worked/.test(a.learning)), bad = f.activities.find(a => /^Poor fit|did not translate|wearing out|copied/.test(a.learning));
  const rel = f.relationships.find(x => x.voice);
  return {
    headline,
    scenes: [
      `Quarter ${f.quarter} in ${f.town}. Your quarter score is ${Math.round(f.score.total)} out of 100, at ${f.score.pctPar} of par: what a sensible plan would get here. ${f.summary.split('. ').slice(0, 1).join('')}.`,
      f.target.met ? `You set a ${f.target.band.toLowerCase()} target of ${f.target.set} and delivered ${f.target.achieved}. A promise kept!` : `You set a ${f.target.band.toLowerCase()} target of ${f.target.set} but delivered ${f.target.achieved}. Ambition is good; the plan has to carry it.`,
      `Sales reached ${f.sales}, up from ${f.prevSales}, with profit of ${f.profit}. New customers brought ${f.newSales}.${f.topProduct ? ` The fastest-growing product was ${f.topProduct}.` : ''}`,
      `${f.newCustomersWon.length ? `You won ${f.newCustomersWon.join(' and ')}! ` : ''}${rel ? `Listen to ${rel.customer}: ${rel.voice}` : 'Your customers noticed what you did, and what you did not do.'}`,
      `Now, your activities. ${good ? `${good.activity}: ${good.learning}` : ''} ${bad ? `${bad.activity}: ${bad.learning}` : 'No activity was wasted badly this time.'}`.trim(),
      `${taken.length ? `Well read: ${taken[0].line}` : ''} ${missed.length ? `Oops, you missed one: ${missed[0].line}` : 'You read every news card well.'} ${f.bigIdea ? `Your big idea: ${f.bigIdea.verdict.toLowerCase()}.` : ''}`.trim(),
      `${f.wentWell[0] ? `What went right: ${f.wentWell[0]}` : ''} ${f.toFix[0] ? `What to fix: ${f.toFix[0]}` : ''} ${f.watchOut.finalQuarter ? 'That was the last quarter. Which habit will you change in your own territory?' : f.tipsForNextQuarter[0] ? `For next quarter: ${f.tipsForNextQuarter[0]}` : ''}`.trim(),
    ],
  };
}

// ----------------------------------------------------------------------------- team year
function yearFacts(team) {
  const town = townOf(team.townId);
  const H = team.history;
  const yearScore = H.reduce((s, h) => s + h.score.total, 0) / Math.max(1, H.length);
  const dims = E.profileDims(H);
  const style = E.leaderStyle(dims.year);
  const allNews = H.flatMap(h => h.result.news.map(n => ({ ...n, q: h.q })));
  const best = H.slice().sort((a, b) => b.score.total - a.score.total)[0];
  const worstMiss = allNews.find(n => !n.ok && n.kind === 'opportunity') || allNews.find(n => !n.ok);
  const bestTake = allNews.find(n => n.ok && n.kind === 'opportunity');
  const start = E.initialState(town).lastSales, end = H.length ? H[H.length - 1].result.sales : start;
  return {
    team: team.name, town: town.name, yearScore: Math.round(yearScore), pctPar: P(H.reduce((s, h) => s + h.score.pctPar, 0) / Math.max(1, H.length)),
    salesStart: L(start), salesEnd: L(end), multiple: `${(Math.round(end / start * 100) / 100).toFixed(2)}X`, reached2X: end >= C.TWO_X * start,
    quarters: H.map(h => ({ q: h.q, target: SP(h.score.targetGrowth), band: h.score.band, achieved: SP(h.score.actualGrowth), score: Math.round(h.score.total), wins: h.result.wins.length, idea: h.decision.idea ? h.decision.idea.slice(0, 160) : '' })),
    bestQuarter: best ? best.q : null, bestTake: bestTake ? `Q${bestTake.q}: ${bestTake.line}` : null, biggestMiss: worstMiss ? `Q${worstMiss.q}: ${worstMiss.line}` : null,
    customersWon: H.reduce((s, h) => s + h.result.wins.length, 0),
    hiddenFound: [...new Set(H.flatMap(h => h.result.rows.filter(x => x.cross > 0.3 && hasL(x.lead, x.hidden)).map(x => x.name)))],
    newsSpotted: `${allNews.filter(n => n.ok).length} of ${allNews.length}`,
    style: style.name, styleLine: style.line, dimensions: dims.year, firstQuarter: dims.first, lastQuarter: dims.last,
    competencies: K.fromDims(dims.year), competenciesFirst: K.fromDims(dims.first),
  };
}

function templateYearScript(f) {
  return {
    headline: `${f.team}: ${f.style}`,
    scenes: [
      `This is the year of ${f.team} in ${f.town}. Sales grew from ${f.salesStart} to ${f.salesEnd}, ${f.multiple} the start${f.reached2X ? ': you cracked 2X!' : '.'} The year score was ${f.yearScore} out of 100, ${f.pctPar} of par.`,
      f.quarters.map(q => `In quarter ${q.q} you aimed for ${q.target} and reached ${q.achieved}.`).join(' '),
      `${f.bestTake ? `Your best moment: ${f.bestTake.replace(/^Q\d: /, '')}` : ''} ${f.biggestMiss ? `Your biggest miss: ${f.biggestMiss.replace(/^Q\d: /, '')}` : ''}`.trim(),
      `Across the year you won ${f.customersWon} new customers${f.hiddenFound.length ? ` and found hidden demand at ${list(f.hiddenFound)}` : ''}, and read ${f.newsSpotted} news cards correctly.`,
      `Your leader style: ${f.style}. ${f.styleLine} Take that into your own territory.`,
    ],
  };
}

function templateProfile(f) {
  const d = f.dimensions;
  const ranked = Object.entries(d).sort((a, b) => b[1] - a[1]);
  const S = {
    'Ambition': 'You set targets that stretched you beyond the comfortable.',
    'Realism': 'Your promises matched your results: people can plan around your word.',
    'Risk appetite': 'You were willing to bet on new customers and bold promises.',
    'Innovation': 'You spotted hidden demand and your big ideas added real business.',
    'Customer balance': 'You grew today’s customers while building tomorrow’s.',
    'Agility': 'You read the news quickly and turned it into action.',
    'Discipline': 'You made every coin work and moved effort before it wore out.',
    'Value focus': 'You chose the products that earned profit, not just volume.',
  };
  const W = {
    'Ambition': 'Safe targets felt good but left growth on the table. Next time, stretch a little further.',
    'Realism': 'Some targets ran ahead of the plan behind them. Check the plan before you promise.',
    'Risk appetite': 'Most effort went to familiar customers. Tomorrow’s business needs new names too.',
    'Innovation': 'Listen harder to what customers say: hidden demand was left on the table.',
    'Customer balance': 'One side of the business got most of the attention. Balance keeps growth going.',
    'Agility': 'Some news cards went unanswered. Markets move faster than habits.',
    'Discipline': 'Coins went where they did not pay back. Spend where customers respond.',
    'Value focus': 'Volume came at the cost of value. Ask which product each customer really wants.',
  };
  const comp = f.competencies ? Object.entries(f.competencies).sort((a, b) => b[1] - a[1])[0] : null;
  const over = comp && comp[1] >= K.WATCH_AT ? K.COMPETENCIES.find(c => c.name === comp[0]) : null;
  return { strengths: ranked.slice(0, 3).map(([k]) => S[k]), watchouts: [...(over ? [`${over.name} is your strongest area. ${over.overused}`] : []), ...ranked.slice(-2).map(([k]) => W[k])].slice(0, 2) };
}

// ----------------------------------------------------------------------------- room
function roomFacts(game, q) {
  const teams = game.teams.filter(t => t.history.some(h => h.q === q));
  return {
    quarter: q,
    teams: teams.map(t => {
      const h = t.history.find(x => x.q === q), d = E.normalize(h.decision);
      const town = townOf(t.townId);
      return {
        team: t.name, town: town.name, score: Math.round(h.score.total), pctPar: P(h.score.pctPar), target: SP(h.score.targetGrowth), band: h.score.band, achieved: SP(h.score.actualGrowth), met: h.score.met,
        spotted: `${h.score.spotted}/${h.score.newsCount}`, newCustomersWon: h.result.wins.length, premiumShare: P(h.result.premiumShare),
        idea: h.decision.idea ? h.decision.idea.slice(0, 200) : '', ideaType: (C.IDEA_TYPES[h.idea.type] || {}).name, ideaAdded: L(h.result.ideaSales),
        topActivity: act(C.ACT_IDS.slice().sort((a, b) => (d.coins[b] || 0) - (d.coins[a] || 0))[0]),
        hiddenFound: h.result.rows.filter(x => x.cross > 0.3 && hasL(x.lead, x.hidden)).length,
      };
    }).sort((a, b) => b.score - a.score),
  };
}

function templateRoom(f) {
  const t = f.teams;
  const met = t.filter(x => x.met).length;
  return {
    headline: `Quarter ${f.quarter}: ${t[0] ? t[0].team : ''} leads the room`,
    patterns: [
      `${met} of ${t.length} players met their target this quarter.`,
      `The most popular activity was ${mode(t.map(x => x.topActivity))}. When everyone does the same thing, rivals copy it faster.`,
      `${t.filter(x => x.hiddenFound > 0).length} players found hidden demand by listening to their customers.`,
    ],
    questions: ['Who set the best target, not the highest one?', 'What did a customer tell you that changed your plan?', 'What would you stop doing next quarter?'],
  };
}
function mode(a) { const m = {}; a.forEach(x => { m[x] = (m[x] || 0) + 1; }); return Object.entries(m).sort((x, y) => y[1] - x[1])[0]?.[0] || ''; }

function roomVisual(game, q) {
  return game.teams.filter(t => t.history.some(h => h.q === q)).map(t => {
    const h = t.history.find(x => x.q === q);
    const town = townOf(t.townId);
    const pt = E.strategyPoint(town, t.history.filter(x => x.q <= q));
    return {
      id: t.id, team: t.name, town: town.name, color: town.color, score: h.score, pctPar: h.score.pctPar,
      target: h.score.targetGrowth, achieved: h.score.actualGrowth, news: h.result.news.map(n => ({ id: n.id, title: n.title, kind: n.kind, ok: n.ok, scope: n.scope })),
      idea: h.decision.idea, ideaType: h.idea.type, ideaFit: h.idea.fit, ideaSales: h.result.ideaSales, point: pt,
      trail: t.history.filter(x => x.q <= q).map(x => ({ q: x.q, pctPar: x.score.pctPar, total: x.score.total })),
      yearScore: t.history.filter(x => x.q <= q).reduce((s, x) => s + x.score.total, 0) / t.history.filter(x => x.q <= q).length,
    };
  });
}

function templateRoomFilm(game) {
  const rows = game.teams.map(t => ({ team: t.name, year: Math.round(t.history.reduce((s, h) => s + h.score.total, 0) / Math.max(1, t.history.length)) })).sort((a, b) => b.year - a.year);
  return {
    headline: 'The BOUNDLESS year',
    scenes: [
      `Four quarters, ${rows.length} managers, one company. Here is how the year unfolded.`,
      `The leaderboard moved every quarter. ${rows[0] ? `${rows[0].team} finished on top with ${rows[0].year} points.` : ''}`,
      'Look at the strategy map. Players in different corners both scored well. There was more than one right answer.',
      'The best results came from listening to customers: the right product in the right store. The biggest misses were news nobody acted on.',
      'And one more thing: every town had the same par. The difference was never the town. It was the thinking.',
    ],
  };
}

module.exports = {
  quarterFacts, quarterVisual, quarterInsights, templateQuarterScript, yearFacts, templateYearScript, templateProfile, roomFacts, roomVisual, templateRoom, templateRoomFilm,
  visitNotes, thinkBigPlan, thinkBigReview, personaFor, pathTo2X, execSummary, activityReport, relationships, skuReport, bigIdeaReview, peers, marketSurvey, retrospective, snapshot, flagsFor, customerVoice, startSku,
};
