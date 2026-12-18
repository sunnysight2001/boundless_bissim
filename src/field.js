// The field team: three medical-rep style field reps (MRs) per town, each covering a fixed beat of four customers
// (two who buy today, two prospects). The manager already spends one joint field-work day with every MR each quarter.
// On top of that, three leadership moves a quarter (extra joint field work, a coaching conversation, a performance
// review) and one reward per half-year. The right support for each MR's actual need (Situational Leadership) builds
// skill and motivation, which carry forward; overloading one MR's beat, or ignoring an MR, costs results.
// Everything here is pure: functions take a state copy and return what changed.

const MOVES = [
  { id: 'joint', name: 'Extra joint field work', icon: '🚶', what: 'One more day in the field together: you show how, they watch and try.', best: 'Best for an MR who is still learning the job.' },
  { id: 'training', name: 'Send for sales training', icon: '🎓', what: 'Two days of classroom sales-skills training at the regional office.', best: 'Best for a new MR with low skill. An experienced MR feels talked down to.' },
  { id: 'refresher', name: 'Product refresher', icon: '📚', what: 'A half-day refresher on the range, the claims and the answers to shopkeepers’ objections.', best: 'Best for an MR whose product knowledge is still building, and for everyone when a new product launches.' },
  { id: 'merch', name: 'Merchandising support', icon: '🧺', what: 'A merchandiser works the MR’s beat for a week: shelves, displays, stock rotation.', best: 'Best for an MR whose chosen stores need better shelf execution. Wasted on a beat with no chosen customers.' },
  { id: 'coach', name: 'Coaching conversation', icon: '💬', what: 'A one-to-one on what is working, what is stuck and what to try next.', best: 'Best for a capable MR who has stalled or lost some energy.' },
  { id: 'review', name: 'Performance review', icon: '📋', what: 'A frank review of results against expectations, with clear next steps.', best: 'Best for an experienced MR who is coasting. Too early for a new MR.' },
  { id: 'mentor', name: 'Give a mentoring role', icon: '🧭', what: 'Ask the MR to mentor a newer colleague and lead one team meeting.', best: 'Best for a highly skilled MR who needs a new challenge. Too early for someone still learning.' },
];
// Where each Skill–Will quadrant points (Situational Leadership): the style and the moves that usually fit.
const QUADRANTS = {
  guide: { name: 'Guide', when: 'Low skill, high motivation', style: 'Show, explain and practise together. Give feedback often.', moves: ['joint', 'training', 'refresher'] },
  excite: { name: 'Excite', when: 'High skill, low motivation', style: 'Find out why. Listen, involve, recognise, give a new challenge.', moves: ['coach', 'review', 'mentor'] },
  delegate: { name: 'Delegate', when: 'High skill, high motivation', style: 'Agree the result, give freedom on the how. Stretch them.', moves: ['mentor', 'merch'] },
  direct: { name: 'Direct', when: 'Low skill, low motivation', style: 'Clear instructions, small tasks, close follow-up, quick wins.', moves: ['joint', 'refresher', 'coach'] },
};
const quadrantOf = m => (m.skill >= 0.55 ? (m.will >= 0.65 ? 'delegate' : 'excite') : (m.will >= 0.55 ? 'guide' : 'direct'));
const REWARD = { id: 'reward', name: 'Reward and recognition', icon: '🏅', what: 'Public recognition and a reward. Once every six months, for one MR.', best: 'Best for an MR whose results grew. Rewarding the wrong person feels unfair to the rest.' };
const MAX_MOVES = 3, MAX_JOINT = 2, BEAT_LOAD = 2; // more than 2 chosen customers on one beat overloads that MR

const KINDS = {
  new: { label: 'New and keen', skill: 0.30, will: 0.85, line: 'Joined this year. Eager, still learning how to open a new store.' },
  steady: { label: 'Steady performer', skill: 0.60, will: 0.60, line: 'Reliable and liked by the trade. Results have been flat for a while.' },
  senior: { label: 'Senior, coasting', skill: 0.85, will: 0.35, line: 'Knows every shopkeeper. Capable, but has gone quiet and does the minimum.' },
};
const NAMES = {
  college: ['Arjun Mehta', 'Kavya Iyer', 'Rohit Bansal'], temple: ['Suresh Pillai', 'Lakshmi Rao', 'Imran Shaikh'],
  tech: ['Neel Desai', 'Ananya Sen', 'Vikas Malhotra'], market: ['Farhan Qureshi', 'Pooja Jain', 'Ramesh Yadav'],
  coastal: ['Anil Fernandes', 'Shreya Nair', 'Joseph DSouza'], industrial: ['Manoj Patil', 'Ritu Sharma', 'Harish Kulkarni'],
};
const ORDER = { college: ['new', 'steady', 'senior'], temple: ['senior', 'new', 'steady'], tech: ['steady', 'senior', 'new'], market: ['new', 'senior', 'steady'], coastal: ['steady', 'new', 'senior'], industrial: ['senior', 'steady', 'new'] };

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const r2 = x => Math.round(x * 100) / 100;

// Beats: MR i covers existing customers 2i, 2i+1 and prospects 6+2i, 6+2i+1 (customers are in slot order).
function initialTeam(town) {
  const kinds = ORDER[town.id] || ['new', 'steady', 'senior'], names = NAMES[town.id] || ['MR One', 'MR Two', 'MR Three'];
  return kinds.map((k, i) => ({
    id: `${town.id}-mr${i + 1}`, name: names[i], kind: k, beat: [i * 2, i * 2 + 1, 6 + i * 2, 6 + i * 2 + 1].map(j => town.customers[j].id),
    skill: KINDS[k].skill, will: KINDS[k].will, atRisk: k === 'senior', left: false, joinedQ: 0, lastGrowth: null,
  }));
}
function ensure(state, town) {
  if (!state.mrs) state.mrs = initialTeam(town);
  if (!state.rewards) state.rewards = [];
  return state;
}
const active = state => (state.mrs || []).filter(m => !m.left);
const half = q => (q <= 2 ? 1 : 2);
const rewardUsed = (state, q) => (state.rewards || []).some(r => half(r.q) === half(q) && r.q !== q);
// effectiveness of an MR on their beat: 0.83 + 0.3 x (skill, motivation); about 0.9 to 1.13
const effOf = m => 0.83 + 0.3 * (0.6 * m.skill + 0.4 * m.will);
const level = x => (x >= 0.75 ? 'high' : x >= 0.5 ? 'good' : x >= 0.35 ? 'developing' : 'low');

function normalizePeople(p) {
  p = p || {};
  const moves = (Array.isArray(p.moves) ? p.moves : []).filter(m => m && m.mr && MOVES.some(x => x.id === m.act)).map(m => ({ mr: String(m.mr), act: String(m.act) })).slice(0, 6);
  return { moves, reward: p.reward ? String(p.reward) : null };
}
function validatePeople(state, town, d, q) {
  const errs = [], st = ensure(JSON.parse(JSON.stringify(state)), town), p = normalizePeople(d.people), ids = active(st).map(m => m.id);
  if (p.moves.length > MAX_MOVES) errs.push(`You have time for ${MAX_MOVES} leadership moves a quarter.`);
  if (p.moves.filter(m => m.act === 'joint').length > MAX_JOINT) errs.push(`At most ${MAX_JOINT} extra joint field-work days a quarter.`);
  if (p.moves.some(m => !ids.includes(m.mr)) || (p.reward && !ids.includes(p.reward))) errs.push('Unknown MR.');
  if (new Set(p.moves.map(m => `${m.mr}:${m.act}`)).size !== p.moves.length) errs.push('Give each MR a move only once a quarter.');
  if (p.reward && rewardUsed(st, q)) errs.push(`You have already rewarded an MR this half-year (${half(q) === 1 ? 'Q1–Q2' : 'Q3–Q4'}). The next reward opens ${half(q) === 1 ? 'in Q3' : 'next year'}.`);
  return errs;
}

// Fit of a move to the MR's need (1 = the right support, low = the wrong one), before the move takes effect.
function moveFit(m, act, ctx = {}) {
  if (act === 'training') return m.skill < 0.5 ? 1 : m.skill < 0.75 ? 0.5 : 0.15;
  if (act === 'refresher') return ctx.q >= 3 ? (m.skill < 0.75 ? 1 : 0.7) : m.skill < 0.6 ? 0.9 : m.skill < 0.75 ? 0.6 : 0.3;
  if (act === 'merch') return !ctx.load ? 0.2 : m.skill < 0.75 ? 0.9 : 0.6;
  if (act === 'mentor') return m.skill >= 0.7 ? 1 : m.skill >= 0.55 ? 0.5 : 0.1;
  if (act === 'joint') return m.skill < 0.5 ? 1 : m.skill < 0.75 ? 0.6 : 0.2;
  if (act === 'coach') return m.skill >= 0.45 && m.will < 0.65 ? 1 : 0.5;
  if (act === 'review') return m.skill >= 0.6 && m.will < 0.5 ? 1 : m.skill < 0.45 ? 0.1 : 0.5;
  return 0.5;
}
function applyMove(m, act) {
  if (act === 'training') { const was = m.skill; m.skill += 0.12 * (1 - m.skill); m.will += was < 0.5 ? 0.03 : -0.04; }
  if (act === 'refresher') { m.skill += 0.06 * (1 - m.skill) + 0.02; m.will += 0.01; }
  if (act === 'merch') { m.merch = true; m.will += 0.02; }
  if (act === 'mentor') m.will += m.skill >= 0.7 ? 0.15 : m.skill >= 0.55 ? 0.05 : -0.05;
  if (act === 'joint') { m.skill += 0.15 * (1 - m.skill); m.will += m.skill > 0.75 ? -0.04 : 0.03; }
  if (act === 'coach') { m.skill += 0.05 * (1 - m.skill) + 0.02; m.will += m.will < 0.6 ? 0.10 : 0.04; }
  if (act === 'review') m.will += m.skill >= 0.6 && m.will < 0.5 ? 0.15 : m.skill < 0.45 ? -0.06 : 0.04;
}

// Runs the people side of one quarter on a state copy. Returns per-customer effectiveness and what happened.
function runPeople(state, town, d, q) {
  ensure(state, town);
  const p = normalizePeople(d.people), focus = d.focus || [];
  const reward = p.reward && !rewardUsed(state, q) ? p.reward : null;
  const out = [];
  let fitSum = 0, fitN = 0;
  for (const m of active(state)) {
    const before = { skill: r2(m.skill), will: r2(m.will) };
    const moves = p.moves.filter(x => x.mr === m.id).map(x => x.act);
    const notes = [];
    m.skill += 0.02; // the default joint field-work day every quarter
    const load0 = m.beat.filter(id => focus.includes(id)).length;
    m.merch = false;
    for (const act of moves) { const f = moveFit(m, act, { q, load: load0 }); fitSum += f; fitN++; applyMove(m, act); notes.push({ act, fit: r2(f) }); }
    let rewardNote = null;
    if (reward === m.id) {
      const deserved = m.lastGrowth == null ? null : m.lastGrowth >= Math.max(0, ...active(state).filter(x => x.lastGrowth != null).map(x => x.lastGrowth)) - 0.02;
      const f = deserved == null ? 0.6 : deserved ? 1 : 0.3; fitSum += f; fitN++;
      m.will += deserved == null ? 0.10 : deserved ? 0.20 : 0.06;
      if (deserved === false) for (const o of active(state)) if (o.id !== m.id) o.will -= 0.04; // the rest see it as unfair
      rewardNote = { deserved, fit: r2(f) };
    }
    const load = m.beat.filter(id => focus.includes(id)).length;
    if (load > BEAT_LOAD) m.will -= 0.06;
    if (!moves.length && reward !== m.id) m.will -= 0.04; // nobody noticed them beyond the routine day
    if (load === 0) m.will -= 0.02;
    if (state.credible === false) m.will -= 0.15; // last quarter's target was missed badly: a number nobody could reach wears the team down
    m.skill = clamp(m.skill, 0, 1); m.will = clamp(m.will, 0, 1);
    const eff = effOf(m) * (load > BEAT_LOAD ? 0.92 : 1) * (m.merch && load ? 1.03 : 1);
    out.push({ id: m.id, name: m.name, kind: m.kind, label: KINDS[m.kind].label, beat: m.beat, load, overloaded: load > BEAT_LOAD, idle: load === 0, moves: notes, reward: rewardNote,
      before, after: { skill: r2(m.skill), will: r2(m.will) }, eff: r2(eff), joinedQ: m.joinedQ, atRisk: m.atRisk });
  }
  if (reward) state.rewards.push({ q, mr: reward });
  const effBy = {};
  for (const r of out) for (const id of r.beat) effBy[id] = r.eff;
  const overloaded = out.filter(r => r.overloaded).length, idle = out.filter(r => r.idle).length;
  const coaching = fitN ? clamp(0.6 * (fitSum / fitN) + 0.4 * Math.min(1, fitN / MAX_MOVES), 0, 1) : 0.15;
  const balance = clamp(1 - 0.35 * overloaded - 0.15 * idle, 0, 1);
  return { mrs: out, effBy, coaching: r2(coaching), balance: r2(balance), missedTarget: state.credible === false };
}
// The senior MR's offer from a rival (Q3 news): they stay if their motivation is at least 0.5 after this quarter's moves.
function retained(people) { const s = people.mrs.find(m => m.atRisk); return !s || s.after.will >= 0.5; }
// After the quarter: record each beat's growth, and let an at-risk MR go if the offer was missed.
function closePeople(state, people, rows, q, offerMissed) {
  for (const m of active(state)) {
    const rs = rows.filter(r => m.beat.includes(r.id)), prev = rs.reduce((s, r) => s + (r.prev || 0), 0), now = rs.reduce((s, r) => s + (r.sales || 0), 0);
    m.lastGrowth = prev ? r2(now / prev - 1) : null;
    const pm = people.mrs.find(x => x.id === m.id); if (pm) pm.beatGrowth = m.lastGrowth;
  }
  if (offerMissed) {
    const s = active(state).find(m => m.atRisk);
    if (s) {
      s.left = true; s.leftQ = q; const pm = people.mrs.find(x => x.id === s.id); if (pm) pm.left = true;
      // a new, untrained MR takes over the beat from next quarter
      const nm = { id: `${s.id}-new`, name: 'Rohan Verma', kind: 'new', beat: s.beat, skill: 0.25, will: 0.8, atRisk: false, left: false, joinedQ: q + 1, lastGrowth: null };
      s.replacedBy = nm.id; state.mrs.push(nm);
    }
  }
}

// The manager's file on each MR: what an ABM would know about a team member on day one.
// Written per kind (new, steady, senior), personalised with the MR's name, town and beat.
function profileOf(m, town) {
  const first = m.name.split(' ')[0], cname = id => (town.customers.find(c => c.id === id) || {}).name || id;
  const [a, b, p1, p2] = m.beat.map(cname);
  if (m.kind === 'new') return {
    tenure: m.joinedQ ? `Joined in Q${m.joinedQ}` : '7 months', before: 'First sales job, after a BBA', calls: '11 a day (team average 12)', coverage: '82% of the beat each month', knowledge: '58% in the last product test (team average 71%)', merch: 'Shelves are tidy, but displays are rarely set up',
    strengths: ['Energetic and punctual; never misses a market day', `Gets on well with younger owners, especially at ${a}`, 'Asks for help and takes feedback well'],
    gaps: ['Struggles to open a new store: has not yet won a first order from a prospect', 'Shy with senior owners; tends to drop samples and leave', 'Not yet confident on product claims and margins'],
    review: { when: 'Probation review, two months ago', rating: 'On track (probation)', text: `${first} has settled in quickly and the trade likes the energy. Calls are close to standard. The next step is converting prospects: ${p1} and ${p2} have been visited but not opened.` },
    coaching: { when: 'Joint field day, three weeks ago', text: `At ${b}, ${first} let the owner end the call before showing the new pack. We agreed to open with the shopper, not the product. ${first} asked to watch how I handle a price objection.` },
    plan: `“I want to open my first new store this quarter and learn how to talk to bigger owners without getting nervous. I would like to know the range as well as the seniors do.”`,
    notes: ['Always first to volunteer for a market day. Came back from the last one excited, with no order.', 'Copies what the seniors say on calls, word for word, even when it does not fit the store.', 'Asked me twice this month: “Can you come with me to the bigger stores?”'],
  };
  if (m.kind === 'steady') return {
    tenure: '4 years', before: 'Joined from a biscuits company', calls: '12 a day (on standard)', coverage: '94% of the beat each month', knowledge: '72% in the last product test (team average 71%)', merch: 'Good on core shelves; displays only when asked',
    strengths: [`Trusted by long-standing customers like ${a} and ${b}`, 'Reliable reporting and stock follow-up', 'Rarely has a bad month'],
    gaps: ['Results flat for three quarters: sells what the store already buys', 'Rarely pitches a new product or a bigger order', `Has visited ${p1} for a year without a first order`],
    review: { when: 'Year-end review, last quarter', rating: 'Meets expectations', text: `Solid, dependable year. ${first} protects the base well, but growth came from price increases, not new business. Agreed to try one new product in every store.` },
    coaching: { when: 'One-to-one, six weeks ago', text: `${first} said the stores are “full” and owners will not take more. We looked at ${b}’s footfall together: the shelf is half rival brands. ${first} agreed to test a display there, but has not done it yet.` },
    plan: `“I want to move up to a key-account role in two years. For that I need to show I can grow a store, not just hold it. Help me with the bigger owners.”`,
    notes: ['Does everything asked, on time. Rarely suggests anything new.', 'Lit up last year when given a store of their own choice to grow.', 'Said in the review: “Tell me what you want and I will do it.”'],
  };
  return {
    tenure: '11 years', before: `With Cacao Nation since we entered ${town.name}`, calls: '9 a day (standard 12)', coverage: '76% of the beat each month', knowledge: '88% in the last product test (best in the team)', merch: 'Excellent when engaged; lately displays are left to the stores',
    strengths: [`Knows every owner on the beat personally, especially at ${a}`, 'Best product knowledge and objection handling in the team', 'Respected by the younger MRs'],
    gaps: ['Has gone quiet in team meetings and does the minimum', 'Call rate and coverage have slipped this year', `Has not tried to open ${p1} or ${p2}`],
    review: { when: 'Year-end review, last quarter', rating: 'Below expectations (first time)', text: `${first} disagreed with the rating and said the target was not realistic. The conversation ended without an agreed plan. ${first} mentioned being passed over for the area role last year.` },
    coaching: { when: 'Informal chat, two months ago', text: `Over tea, ${first} said: “I have done this for eleven years. Nobody asks me anything any more.” We did not follow up.` },
    plan: `“I am not sure what more there is to learn in this role. I would like something different: training the new people, or a bigger account.”`,
    notes: ['When the new MRs are stuck, they still go to this MR, not to me.', 'Left early from two team meetings this month. Came alive only when asked about an old customer story.', 'A rival’s area manager was seen having lunch with this MR last month.'],
  };
}

// What a player sees about their team (labels, never the exact numbers).
function teamView(state, town, q) {
  const st = ensure(JSON.parse(JSON.stringify(state)), town);
  const name = id => (town.customers.find(c => c.id === id) || {}).name || id;
  return {
    mrs: active(st).map(m => ({ id: m.id, name: m.name, beat: m.beat.map(id => ({ id, name: name(id) })),
      tenure: profileOf(m, town).tenure, atRisk: m.atRisk && q >= 3, joinedQ: m.joinedQ, lastGrowth: m.lastGrowth, profile: profileOf(m, town) })),
    left: st.mrs.filter(m => m.left).map(m => ({ name: m.name, leftQ: m.leftQ })),
    rewardOpen: !rewardUsed(st, q), rewardHalf: half(q) === 1 ? 'Q1–Q2' : 'Q3–Q4', rewards: st.rewards,
    alert: alertFor(st, q),
  };
}
function alertFor(st, q) {
  const s = active(st).find(m => m.atRisk);
  if (!s) return null;
  if (q === 2) return { title: `${s.name} seems restless`, text: `${s.name.split(' ')[0]} has gone quiet in team meetings and left early twice this month.` };
  if (q === 3) return { title: `ChocoZing calls ${s.name}`, text: `ChocoZing has offered ${s.name.split(' ')[0]} a bigger territory. ${s.name.split(' ')[0]} decides by the end of this quarter. Will your moves this quarter make them stay?` };
  return null;
}

// One line in each MR's own words about the quarter, for the report.
function voiceOf(m, people) {
  const mv = a => m.moves.find(x => x.act === a);
  if (m.left) return 'ChocoZing offered more, and nobody here seemed to notice me. I have accepted.';
  if (people.offer && m.atRisk && people.offer.kept) return 'I had ChocoZing’s offer on the table. I stayed because you made time for me.';
  if (m.reward && m.reward.deserved === false) return 'Thank you for the award. I know the others worked harder this quarter.';
  if (m.reward) return 'Being recognised in front of the team meant a lot. I want to earn it again.';
  if (m.overloaded) return `You put ${m.load} of your focus customers on my beat. I could not do justice to all of them.`;
  if (mv('review') && mv('review').fit <= 0.2) return 'The review felt harsh. I am still learning the job.';
  if (mv('joint') && mv('joint').fit <= 0.3) return 'Another joint day? I have done this for years. I needed you to trust me.';
  if (mv('training') && mv('training').fit <= 0.2) return 'A classroom course on selling? After all these years? I went, but it felt like a message.';
  if (mv('mentor') && mv('mentor').fit >= 0.9) return 'Being asked to guide the new ones made me feel useful again. I have ideas for the next meeting.';
  if (mv('merch') && mv('merch').fit <= 0.2) return 'The merchandiser came, but none of my stores were in the plan. It did not change much.';
  if (mv('training') && mv('training').fit >= 0.9) return 'The training gave me words for the things I was getting wrong. I tried them on my next call.';
  if (mv('refresher') && mv('refresher').fit >= 0.9) return 'After the refresher I could finally answer the owners’ questions about the range.';
  if (mv('merch') && mv('merch').fit >= 0.9) return 'With the merchandiser’s help my stores looked better than they have in months.';
  if (mv('review') && mv('review').fit >= 0.9) return 'The review was a wake-up call. Fair, and clear about what you expect.';
  if (mv('coach') && mv('coach').fit >= 0.9) return 'That conversation helped me see what was stuck. I have a plan now.';
  if (mv('joint') && mv('joint').fit >= 0.9) return 'The extra day in the field helped. I watched how you opened a new store and tried it myself the next day.';
  if (m.idle) return 'None of my stores were in the plan. I spent the quarter on routine calls.';
  if (!m.moves.length) return 'Apart from our routine day, we did not really talk this quarter.';
  return 'A steady quarter. I could use a bit more of your time.';
}
const ACT_NAME = Object.fromEntries([...MOVES, REWARD].map(x => [x.id, x.name]));
// The report's field-team section for one quarter's result.people.
function report(people) {
  if (!people) return null;
  const lvl = x => level(x);
  return {
    mrs: people.mrs.map(m => ({
      name: m.name, label: m.label, load: m.load, overloaded: m.overloaded, idle: m.idle, left: !!m.left, beatGrowth: m.beatGrowth ?? null,
      moves: m.moves.map(x => ({ act: x.act, name: ACT_NAME[x.act], fit: x.fit >= 0.9 ? 'right' : x.fit <= 0.3 ? 'wrong' : 'partial' })),
      reward: m.reward ? (m.reward.deserved === false ? 'unearned' : 'earned') : null,
      skill: { from: lvl(m.before.skill), to: lvl(m.after.skill), up: m.after.skill > m.before.skill + 0.01, down: m.after.skill < m.before.skill - 0.01 },
      will: { from: lvl(m.before.will), to: lvl(m.after.will), up: m.after.will > m.before.will + 0.01, down: m.after.will < m.before.will - 0.01 },
      voice: voiceOf(m, people),
    })),
    offer: people.offer, coaching: Math.round(people.coaching * 100), balance: Math.round(people.balance * 100), missedTarget: !!people.missedTarget,
  };
}

module.exports = { report, voiceOf, MOVES, QUADRANTS, quadrantOf, profileOf, REWARD, MAX_MOVES, MAX_JOINT, BEAT_LOAD, KINDS, initialTeam, ensure, normalizePeople, validatePeople, runPeople, retained, closePeople, teamView, effOf, level, half };
