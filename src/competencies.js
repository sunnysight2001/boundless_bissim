// The seven leadership competencies on the spider graph. Each one blends one or two of the ten game measures
// (engine.DIMENSIONS) and is aligned with a recognised leadership model. It is a behaviour-based reading of how the
// player ran the simulation, like an assessment-centre exercise, not a psychometric or personality test.
// For every quarter the report shows what shapes each score, the player's own evidence (+ / -), an imbalance note
// when a blended competency's two measures are far apart, and a watch-out for the strongest area.
const C = require('./config');
const E = require('./engine');

const COMPETENCIES = [
  {
    name: 'Achievement orientation', model: 'Achievement motivation (McClelland)', from: ['Ambition', 'Realism'],
    shape: 'How much growth you commit to over last quarter, and how close your sales land to that promise.',
    overused: 'Big promises can make you overlook what is really achievable. A missed target costs you budget and Head Office support.',
    ask: 'Which customers will deliver this number, and how much from each?',
    tip: 'Set a target you have to stretch for, then name the customers, products and activities that carry it.',
    imbalance: { Ambition: 'You aim higher than you plan for.', Realism: 'You keep your promises, but you promise little.' },
  },
  {
    name: 'Entrepreneurial courage', model: 'Entrepreneurial orientation (Lumpkin and Dess)', from: ['Risk appetite', 'Customer balance'],
    shape: 'How much you back new customers and a bold jump, and how you balance new customers against the ones who buy today.',
    overused: 'Chasing new ground can starve the customers who pay today, and prospects take time to convert.',
    ask: 'Which of today’s customers could slip while you chase new ones?',
    tip: 'Build one or two prospects every quarter while you keep your best customers growing.',
    imbalance: { 'Risk appetite': 'You back new ground, but your customer mix leans too far one way.', 'Customer balance': 'Your customer mix is balanced, but you take little risk.' },
  },
  {
    name: 'Innovative thinking', model: 'Openness to experience (Big Five)', from: ['Innovation'],
    shape: 'How well your big idea fits the situation and your plan, and whether you found demand nobody was asking about.',
    overused: 'Ideas without execution stay ideas. A clever plan with scattered coins delivers little.',
    ask: 'What has to go right for this idea, and who makes sure it does?',
    tip: 'Read each customer’s notes for what shoppers ask for, lead with that product, and link your big idea to your plan.',
  },
  {
    name: 'Learning agility', model: 'Learning agility (Lombardo and Eichinger)', from: ['Agility'],
    shape: 'How many of this quarter’s market changes (news cards) you spotted and acted on in your plan.',
    overused: 'Reacting to every signal can leave nothing in place long enough to compound.',
    ask: 'Is this a real shift in the market, or noise?',
    tip: 'Before you lock, read every news card and change at least one part of your plan for it.',
  },
  {
    name: 'Execution discipline', model: 'Conscientiousness (Big Five)', from: ['Discipline'],
    shape: 'How hard each coin worked, and whether you kept spending on activities that had worn out at the same stores.',
    overused: 'Efficient but predictable: QuickBite copies what you repeat, and a safe plan rarely reaches 2X.',
    ask: 'What would you try if you were not worried about wasting coins?',
    tip: 'Rest activities that are tiring, and move coins to stores that like the activity.',
  },
  {
    name: 'Commercial acumen', model: 'Business acumen', from: ['Value focus'],
    shape: 'How profitable your growth was: the share of premium products and your profit margin.',
    overused: 'Profit from a few premium stores can leave volume and new customers behind.',
    ask: 'Where are you giving up volume to protect margin?',
    tip: 'Push premium products where shoppers want them, and use retailer schemes only where they pay back.',
  },
  {
    name: 'People leadership', model: 'Situational Leadership (Hersey and Blanchard)', from: ['Coaching', 'Team balance'],
    shape: 'Whether each MR got the support they needed (joint field work for the new, coaching for the stalled, a review for the coasting, reward for the deserving), and whether your plan spread the work fairly across their beats.',
    overused: 'Spending all your time on people can pull you away from customers, and leaning on your star MR lets the rest of the team stall.',
    ask: 'Which MR have you not really seen this quarter, and what do they need from you?',
    tip: 'Match each move to the MR’s need: show the new one how, coach the stalled one, review the coasting one, and reward results.',
    imbalance: { Coaching: 'You support your MRs well, but your plan overloads some beats and leaves others idle.', 'Team balance': 'You spread the work fairly, but your support does not match what each MR needs.' },
  },
];
const NAMES = COMPETENCIES.map(c => c.name);
const WATCH_AT = 75, GAP_AT = 25;

const r0 = x => Math.round(x);
const P = x => `${Math.round(x * 100)}%`;
const SP = x => `${x >= 0 ? '+' : ''}${Math.round(x * 100)}%`;
const list = a => (a.length <= 1 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
const sum = a => a.reduce((s, x) => s + x, 0);

// dims {Ambition: 0-100, ...} -> {"Achievement orientation": 0-100, ...}
function fromDims(dims) {
  if (!dims) return null;
  return Object.fromEntries(COMPETENCIES.map(c => [c.name, r0(sum(c.from.map(k => dims[k] || 0)) / c.from.length)]));
}

// The player's own evidence for one quarter: up to two lines that helped and two that held the score back.
function evidence(team, q, town, activities) {
  const h = team.history.find(x => x.q === q); if (!h) return {};
  const d = E.normalize(h.decision), r = h.result, s = h.score;
  const name = id => (town.customers.find(c => c.id === id) || {}).name || id;
  const skuName = id => (C.SKUS.find(k => k.id === id) || {}).name || id;
  const out = {}; const add = (k, sign, line) => { out[k] = out[k] || { plus: [], minus: [] }; out[k][sign].push(line); };

  // Achievement orientation
  const A = NAMES[0], jump = s.promisedJump || 0, qg = s.quarterGrowth ?? s.actualGrowth;
  const miss = 1 - (1 + s.actualGrowth) / (1 + s.targetGrowth);
  if (jump >= 0.15) add(A, 'plus', `You promised ${SP(jump)} over last quarter${s.band ? ` (target band: ${s.band})` : ''}.`);
  else add(A, 'minus', `You promised only ${SP(jump)} over last quarter.`);
  if (miss > 0.02) add(A, 'minus', `Your sales grew ${SP(qg)} and missed your target by ${P(miss)}.`);
  else if (miss < -0.1) add(A, 'minus', `You beat your target by ${P(-miss)}: you could have promised more.`);
  else add(A, 'plus', `Your sales grew ${SP(qg)} and you kept your promise.`);
  if (h.challenge && h.challenge.status === 'declined' && h.challenge.reason) add(A, 'plus', 'You pushed back on your Regional Manager with a reason.');
  if (h.challenge && h.challenge.status === 'accepted') add(A, miss > 0.02 ? 'minus' : 'plus', miss > 0.02 ? 'You took your Regional Manager’s bigger number, but the plan did not carry it.' : 'You took your Regional Manager’s bigger number and delivered it.');

  // Entrepreneurial courage
  const B = NAMES[1], wins = r.wins.map(name);
  if (d.build.length) add(B, 'plus', `You built ${d.build.length} new customer${d.build.length > 1 ? 's' : ''} (${list(d.build.map(name))})${wins.length ? ` and won ${list(wins)}` : ''}.`);
  else add(B, 'minus', 'You backed no new customers this quarter.');
  if (!d.grow.length && d.build.length) add(B, 'minus', 'You grew none of the customers who buy today.');
  const slipped = r.rows.filter(x => x.status !== 'prospect' && !x.focused && x.prev > 0 && x.rel - x.relBefore <= -5).sort((a, b) => b.prev - a.prev)[0];
  if (slipped) add(B, 'minus', `${slipped.name} got no attention and its relationship fell ${r0(slipped.relBefore - slipped.rel)} points.`);
  if (d.grow.length && d.build.length) add(B, 'plus', `You balanced ${d.grow.length} customer${d.grow.length > 1 ? 's' : ''} to grow with ${d.build.length} to build.`);

  // Innovative thinking
  const I = NAMES[2], type = (C.IDEA_TYPES[(h.idea || {}).type] || {}).name;
  if (!h.idea || h.idea.type === 'none') add(I, 'minus', 'You gave no big idea.');
  else if (r.ideaValue >= 0.45) add(I, 'plus', `Your big idea (${String(type).toLowerCase()}) fitted the situation${r.ideaLinked ? ' and your plan' : ''}.`);
  else add(I, 'minus', `Your big idea (${String(type).toLowerCase()}) added little${r.ideaLinked ? '' : ': it was not linked to your plan'}.`);
  const hidden = r.rows.filter(x => x.focused && x.cross > 0.3 && x.hidden && E.hasLead(x.lead, x.hidden));
  if (hidden.length) add(I, 'plus', `You found hidden demand: ${list(hidden.slice(0, 2).map(x => `${skuName(x.hidden)} at ${x.name}`))}.`);
  else add(I, 'minus', 'You did not unlock any hidden demand.');
  const nour = r.rows.filter(x => x.focused && x.lead && E.hasLead(x.lead, 'nourish'));
  if (q >= 3 && nour.length && !r.news.some(n => n.id === 'launch' && n.ok)) add(I, 'minus', 'Nourish Cacao went where shoppers were not asking for it.');

  // Learning agility
  const G = NAMES[3];
  r.news.filter(n => n.ok).slice(0, 2).forEach(n => add(G, 'plus', `You acted on “${n.title}”.`));
  r.news.filter(n => !n.ok).slice(0, 2).forEach(n => add(G, 'minus', `You missed “${n.title}”.`));

  // Execution discipline
  const D = NAMES[4];
  (activities || []).filter(a => a.verdict === 'good').slice(0, 1).forEach(a => add(D, 'plus', `${a.name}: ${a.learning}`));
  (activities || []).filter(a => /wearing out|copied/.test(a.learning)).slice(0, 2).forEach(a => add(D, 'minus', `${a.name}: ${a.learning}`));
  if ((s.efficiency ?? 0) >= 0.7) add(D, 'plus', 'Your coins worked hard: strong growth for what you spent.');
  else if ((s.efficiency ?? 0) < 0.35 && r.coinsSpent) add(D, 'minus', 'Your coins bought little growth for what you spent.');

  // Commercial acumen
  const V = NAMES[5], margin = r.sales ? r.profit / r.sales : 0;
  if (r.premiumShare >= 0.3) add(V, 'plus', `Premium products made ${P(r.premiumShare)} of your sales.`);
  else add(V, 'minus', `Premium products made only ${P(r.premiumShare)} of your sales.`);
  if (margin >= 0.15) add(V, 'plus', `Your profit margin was ${P(margin)}.`);
  else add(V, 'minus', `Your profit margin was only ${P(margin)}${d.acts.scheme && d.acts.scheme.length >= 2 ? `; retailer schemes at ${d.acts.scheme.length} customers ate into it` : ''}.`);

  // People leadership
  const L = NAMES[6], pp = r.people;
  if (pp) {
    const MV = { joint: 'extra joint field work', coach: 'a coaching conversation', review: 'a performance review' };
    const good = [], bad = [];
    for (const m of pp.mrs) for (const x of m.moves) (x.fit >= 0.9 ? good : x.fit <= 0.3 ? bad : []).push(`${MV[x.act]} with ${m.name} (${m.label.toLowerCase()})`);
    if (good.length) add(L, 'plus', `The right support: ${list(good.slice(0, 2))}.`);
    if (bad.length) add(L, 'minus', `Support that did not fit the need: ${list(bad.slice(0, 2))}.`);
    const rw = pp.mrs.find(m => m.reward);
    if (rw) add(L, rw.reward.deserved === false ? 'minus' : 'plus', rw.reward.deserved === false ? `You rewarded ${rw.name}, whose beat did not grow the most: the team noticed.` : `You rewarded ${rw.name}${rw.reward.deserved ? ', whose beat grew the most' : ''}.`);
    const over = pp.mrs.filter(m => m.overloaded), idle = pp.mrs.filter(m => m.idle);
    if (over.length) add(L, 'minus', `${list(over.map(m => m.name))} had ${over[0].load} of your chosen customers on one beat: overloaded.`);
    if (idle.length) add(L, 'minus', `${list(idle.map(m => m.name))} had none of your chosen customers this quarter.`);
    if (!over.length && !idle.length) add(L, 'plus', 'Your chosen customers were spread fairly across your MRs’ beats.');
    if (pp.offer) add(L, pp.offer.kept ? 'plus' : 'minus', pp.offer.kept ? `${pp.offer.mr} turned down ChocoZing’s offer and stayed.` : `${pp.offer.mr} accepted ChocoZing’s offer and left.`);
    if (pp.missedTarget) add(L, 'minus', 'Last quarter’s target was missed by more than 5%: a number nobody could reach wore your MRs down.');
    if (!pp.mrs.some(m => m.moves.length) && !rw) add(L, 'minus', 'You made no leadership moves beyond the routine joint day.');
  }

  for (const k of Object.keys(out)) { out[k].plus = out[k].plus.slice(0, 2); out[k].minus = out[k].minus.slice(0, 2); }
  return out;
}

// Everything the report needs for the competency section of one quarter.
// dimsNow/dimsPrev: the eight measures; room: average competencies of the room (or null).
function profile({ team, q, town, dimsNow, dimsPrev, room, activities }) {
  const now = fromDims(dimsNow), prev = fromDims(dimsPrev), ev = evidence(team, q, town, activities);
  const items = COMPETENCIES.map(c => {
    const parts = c.from.map(k => ({ name: k, value: dimsNow[k] }));
    let imbalance = null;
    if (parts.length === 2 && Math.abs(parts[0].value - parts[1].value) >= GAP_AT) {
      const hi = parts[0].value > parts[1].value ? parts[0] : parts[1], lo = hi === parts[0] ? parts[1] : parts[0];
      imbalance = `${c.imbalance[hi.name]} ${hi.name} is ${hi.value - lo.value} points ahead of ${lo.name}.`;
    }
    return {
      name: c.name, model: c.model, from: c.from, parts, shape: c.shape, score: now[c.name], prev: prev ? prev[c.name] : null, room: room ? room[c.name] : null,
      plus: (ev[c.name] || {}).plus || [], minus: (ev[c.name] || {}).minus || [], imbalance,
    };
  });
  const ranked = items.slice().sort((a, b) => b.score - a.score);
  const top = ranked[0], low = ranked[ranked.length - 1], def = COMPETENCIES.find(c => c.name === top.name);
  const watch = top.score >= WATCH_AT ? {
    name: top.name, score: top.score, vsRoom: top.room != null ? top.score - top.room : null, overused: def.overused, ask: def.ask,
    evidence: top.plus[0] || null,
  } : null;
  const growDef = COMPETENCIES.find(c => c.name === low.name);
  return { now, prev, room, items, strongest: top.name, watch, grow: { dim: low.name, tip: growDef.tip, evidence: low.minus[0] || null } };
}

// Average competencies across the room for one quarter. teams: game.teams.
function roomAverage(teams, q) {
  const rows = (teams || []).filter(t => !t.revoked && t.history.some(h => h.q === q)).map(t => fromDims(E.profileDims(t.history.filter(h => h.q <= q)).last));
  if (rows.length < 2) return null;
  return Object.fromEntries(NAMES.map(n => [n, r0(sum(rows.map(r => r[n])) / rows.length)]));
}

module.exports = { COMPETENCIES, NAMES, WATCH_AT, fromDims, evidence, profile, roomAverage };
