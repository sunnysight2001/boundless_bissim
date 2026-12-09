// Report facts and template scripts. Every number comes from the engine; text never changes a number.
const C = require('./config');
const E = require('./engine');

const L = x => `₹${(Math.round(x * 10) / 10).toLocaleString('en-IN')} lakh`;
const P = x => `${Math.round(x * 100)}%`;
const SP = x => `${x >= 0 ? '+' : ''}${Math.round(x * 100)}%`;
const act = id => (C.ACTIVITIES.find(a => a.id === id) || {}).name || id;

// ----------------------------------------------------------------------------- team quarter
function quarterFacts(team, q) {
  const town = E.buildTown(team.townId);
  const h = team.history.find(x => x.q === q);
  if (!h) return null;
  const { result: r, score: s, decision: d } = h;
  const cust = id => town.customers.find(c => c.id === id);
  const focused = r.rows.filter(x => x.focused);
  const best = focused.filter(x => x.sales > 0 && x.prev > 0).sort((a, b) => (b.sales - b.prev) - (a.sales - a.prev))[0];
  const worstFatigue = Object.entries(r.fatigueMeter).sort((a, b) => b[1] - a[1])[0];
  const ins = quarterInsights(team, q);
  return {
    team: team.name, town: town.name, quarter: q,
    target: { set: SP(s.targetGrowth), achieved: SP(s.actualGrowth), met: s.actualGrowth >= s.targetGrowth, natural: SP(C.NATURAL_TARGET) },
    score: { total: s.total, business: s.business, target: s.target, smart: s.smart, pctPar: P(s.pctPar) },
    sales: L(r.sales), prevSales: L(r.prevSales), profit: L(r.profit), premiumShare: P(r.premiumShare),
    existingSales: L(r.existingSales), newSales: L(r.newSales),
    customersChosen: d.focus.map(id => ({ name: cust(id).name, type: cust(id).typeLabel, mix: C.MIXES[d.mix[id]].name, prospect: h.prospectsAtStart.includes(id) })),
    newCustomersWon: r.wins.map(id => cust(id).name),
    coins: Object.fromEntries(C.ACT_IDS.filter(a => d.coins[a]).map(a => [act(a), d.coins[a]])),
    bestMove: best ? { customer: best.name, change: L(best.sales - best.prev) } : null,
    bigIdea: d.idea ? { text: d.idea.slice(0, 400), type: (C.IDEA_TYPES[h.idea.type] || {}).name, fit: h.idea.fit, reach: h.idea.reach || '', addedSales: L(r.ideaSales) } : null,
    news: r.news.map(n => ({ title: n.title, kind: n.kind, outcome: n.ok ? (n.kind === 'opportunity' ? 'opportunity taken' : 'threat handled') : (n.kind === 'opportunity' ? 'opportunity missed' : 'threat hit us'), line: n.line })),
    pulseUsed: !!r.pulseUsed,
    wentWell: ins.right.map(x => x.text), toFix: ins.fix.map(x => x.text), tipsForNextQuarter: ins.tips.map(x => x.text),
    coinFit: ins.activities.filter(a => a.coins).map(a => `${a.name}: ${a.coins} coins, ${a.fit} fit with the chosen stores`),
    watchOut: {
      rivalCopiesNext: q < 4 ? `QuickBite will copy ${act(r.copiedNext)} next quarter` : `By now QuickBite would be copying ${act(r.copiedNext)}`, finalQuarter: q === 4,
      mostTiredActivity: worstFatigue && worstFatigue[1] > 0.3 ? `${act(worstFatigue[0])} is wearing out (${P(worstFatigue[1])} tired)` : null,
      comingUp: q === 3 ? 'A new rule about schools is being discussed.' : q === 2 ? 'The company is preparing a new product.' : null,
    },
  };
}

// Visual data the report player draws (numbers only, no words to translate).
function quarterVisual(team, q) {
  const town = E.buildTown(team.townId);
  const h = team.history.find(x => x.q === q);
  const r = h.result;
  return {
    q, town: { id: town.id, name: town.name, color: town.color }, team: team.name,
    score: h.score, sales: r.sales, prevSales: r.prevSales, profit: r.profit, premiumShare: r.premiumShare,
    existingSales: r.existingSales, newSales: r.newSales, ideaSales: r.ideaSales,
    salesTrail: [{ q: 0, sales: team.history.length ? E.initialState(town).lastSales : 0 }, ...team.history.filter(x => x.q <= q).map(x => ({ q: x.q, sales: x.result.sales, par: x.score.parSales }))],
    customers: r.rows.filter(x => x.focused || x.won).map(x => {
      const c = town.customers.find(y => y.id === x.id);
      return { id: x.id, name: c.name, store: c.store, face: c.face, sales: x.sales, prev: x.prev, won: x.won, mix: x.mix, prospect: h.prospectsAtStart.includes(x.id), progress: x.progress };
    }),
    news: r.news, fatigue: r.fatigueMeter, copiedNext: r.copiedNext, activities: C.ACTIVITIES.map(a => ({ id: a.id, name: a.name, icon: a.icon })),
    coins: h.decision.coins, idea: h.decision.idea ? { text: h.decision.idea, type: h.idea.type, fit: h.idea.fit, sales: r.ideaSales, summary: h.idea.summary || '' } : null,
    insights: quarterInsights(team, q), mixes: C.MIXES,
  };
}

function templateQuarterScript(f) {
  const headline = f.target.met ? `${f.team} hit ${f.target.achieved} against a ${f.target.set} target` : `${f.team} grew ${f.target.achieved}, short of the ${f.target.set} target`;
  const taken = f.news.filter(n => n.outcome === 'opportunity taken' || n.outcome === 'threat handled');
  const missed = f.news.filter(n => n.outcome === 'opportunity missed' || n.outcome === 'threat hit us');
  const coinLine = Object.entries(f.coins).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k, v]) => `${v} on ${k}`).join(' and ');
  return {
    headline,
    scenes: [
      `Quarter ${f.quarter} in ${f.town}. Your quarter score is ${Math.round(f.score.total)} out of 100, and you finished at ${f.score.pctPar} of par. Par is what a sensible plan would get in your town.`,
      f.target.met ? `You promised ${f.target.set} and delivered ${f.target.achieved}. A promise kept! Without any extra effort, the town grows about ${f.target.natural} a quarter, so everything above that is your work.` : `You promised ${f.target.set} but delivered ${f.target.achieved}. Without any extra effort, the town grows about ${f.target.natural} a quarter. A target is a promise, so check that your plan can carry it.`,
      `Sales reached ${f.sales}, up from ${f.prevSales}, with profit of ${f.profit}. Existing customers brought ${f.existingSales} and new customers ${f.newSales}. Premium products were ${f.premiumShare} of what you sold.`,
      f.bestMove ? `Your star customer was ${f.bestMove.customer}, up ${f.bestMove.change}.${f.newCustomersWon.length ? ` And you won ${f.newCustomersWon.join(' and ')} as ${f.newCustomersWon.length > 1 ? 'new customers' : 'a new customer'}!` : ' No new customer signed this time.'}${f.bigIdea && f.bigIdea.fit >= 0.5 ? ` Your big idea added ${f.bigIdea.addedSales}.` : ''}` : `No single customer stood out this quarter.${f.newCustomersWon.length ? ` But you won ${f.newCustomersWon.join(' and ')}.` : ''}`,
      `Now, the Cocoa Coins. Most went to ${coinLine || 'nothing'}. The chart shows how much your chosen stores like each activity. Coins in activities they love work hard; coins in the rest are mostly wasted.`,
      `${taken.length ? `Well read: ${taken[0].line}` : ''} ${missed.length ? `Oops, you missed one: ${missed[0].line}` : 'You read every news card well.'}`.trim(),
      `${f.wentWell[0] ? `What went right: ${f.wentWell[0]}` : ''} ${f.toFix[0] ? `What to fix: ${f.toFix[0]}` : ''} ${f.watchOut.finalQuarter ? 'That was the last quarter. What works today gets copied tomorrow, in your own territory too.' : f.tipsForNextQuarter[0] ? `For next quarter: ${f.tipsForNextQuarter[0]}` : ''}`.replace(/\s+/g, ' ').trim(),
    ],
  };
}

// ----------------------------------------------------------------------------- plain-language insights
// What went right, what to fix and tips for next quarter, worked out from the numbers. Each item has a weight so the
// strongest points come first. Also the coach view of each activity (how well it suited the chosen stores) and each mix.
function quarterInsights(team, q) {
  const town = E.buildTown(team.townId);
  const h = team.history.find(x => x.q === q);
  const { result: r, score: s, decision: d } = h;
  const cust = id => town.customers.find(c => c.id === id);
  const focus = d.focus.map(cust);
  const right = [], fix = [], tips = [];
  const add = (list, w, icon, text) => list.push({ w, icon, text });

  // activities: coins, how much the chosen stores like each one (store affinity 0.3–1.6), wear-out and copying
  const activities = C.ACTIVITIES.map(a => {
    const aff = focus.length ? focus.reduce((t, c) => t + c.aff[a.id], 0) / focus.length : 0;
    const fit = aff >= 1.15 ? 'great' : aff >= 0.8 ? 'ok' : 'poor';
    return { id: a.id, name: a.name, icon: a.icon, coins: Number(d.coins[a.id] || 0), aff: Math.round(aff * 100) / 100, fit,
      tired: Math.round((r.fatigueMeter[a.id] || 0) * 100) / 100, copied: (r.copyActive || []).includes(a.id) };
  });
  const used = activities.filter(a => a.coins > 0);
  const bestFit = activities.slice().sort((a, b) => b.aff - a.aff)[0];

  // mix check per chosen customer
  const mixes = focus.map(c => {
    const row = r.rows.find(x => x.id === c.id); const best = E.bestMix(c);
    const ok = E.mixVolume(c, d.mix[c.id]) * C.MIXES[d.mix[c.id]].margin >= 0.93 * E.mixVolume(c, best) * C.MIXES[best].margin;
    return { id: c.id, name: c.name, mix: d.mix[c.id], mixName: C.MIXES[d.mix[c.id]].name, best, bestName: C.MIXES[best].name, ok, sales: row.sales, prev: row.prev };
  });

  // target and par
  const t = s.targetGrowth, a = s.actualGrowth;
  if (a >= t && t >= 0.12) add(right, 9, '🎯', `You set a bold target (${SP(t)}) and ${Math.round(a * 100) > Math.round(t * 100) ? 'beat' : 'hit'} it (${SP(a)}). That is what a good sales manager does.`);
  else if (a >= t) add(right, 6, '🎯', `You kept your promise: target ${SP(t)}, achieved ${SP(a)}.`);
  if (a >= t && t < 0.08 && a - t >= 0.06) add(fix, 7, '📏', `Your target (${SP(t)}) was too safe. You actually grew ${SP(a)}. A braver target would have earned more points.`);
  if (a < t) add(fix, 8 + Math.min(4, (t - a) * 40), '📏', `You promised ${SP(t)} but delivered ${SP(a)}. Before you promise, check that your customers and coins can really carry the number.`);
  if (s.pctPar >= 1.05) add(right, 8, '🏆', `You beat a sensible plan for your town by ${Math.round((s.pctPar - 1) * 100)}%. Your choices added real business.`);
  else if (s.pctPar < 0.95) add(fix, 9, '📉', `You were ${Math.round((1 - s.pctPar) * 100)}% behind a sensible plan for your town. The tips below show where the gap came from.`);

  // the Regional Manager's challenge
  const ch = h.challenge;
  if (ch && ch.status === 'accepted') a >= t ? add(right, 10, '📣', `Your manager asked for +${ch.ask}% and you said yes, then delivered ${SP(a)}. That is how careers are made.`) : add(fix, 9, '📣', `You accepted your manager's +${ch.ask}% but delivered ${SP(a)}. Saying yes is only half the job: the plan must carry it.`);
  if (ch && ch.status === 'declined') Math.round(a * 100) >= ch.ask ? add(fix, 7, '📣', `You pushed back on +${ch.ask}%, then grew ${SP(a)}. You could have said yes and had a bigger budget.`) : add(right, 6, '📣', `You pushed back on +${ch.ask}% with a reason, and the result (${SP(a)}) proved you right.`);

  // customers
  const grown = mixes.filter(m => m.prev > 0 && m.sales > m.prev).sort((x, y) => (y.sales - y.prev) - (x.sales - x.prev));
  if (grown[0]) add(right, 6, '🏪', `${grown[0].name} was your star customer: ${L(grown[0].prev)} → ${L(grown[0].sales)}.`);
  r.wins.forEach(id => add(right, 9, '🤝', `You won ${cust(id).name} as a new customer. New customers are tomorrow’s sales.`));
  const prospects = focus.filter(c => h.prospectsAtStart.includes(c.id) && !r.wins.includes(c.id));
  prospects.forEach(c => { const p = r.rows.find(x => x.id === c.id).progress; if (p >= 0.5) add(tips, 7, '🤝', `${c.name} is ${Math.round(p * 100)}% won. Keep going next quarter and it will sign.`); });
  if (!d.focus.some(id => h.prospectsAtStart.includes(id)) && q < 4) add(fix, 6, '🧭', 'You did not work on any new customer. Today’s customers alone cannot carry growth for long.');

  // mix
  const wrong = mixes.filter(m => !m.ok);
  if (!wrong.length && mixes.length) add(right, 5, '🍫', 'You gave each customer the product mix that suits its shoppers.');
  wrong.slice(0, 2).forEach(m => add(fix, 5, '🍫', `${m.name}: ${m.mixName} did not suit its shoppers. Try ${m.bestName} there.`));

  // coins
  const great = used.filter(x => x.fit === 'great').sort((x, y) => y.coins - x.coins)[0];
  if (great) add(right, 6, great.icon, `${great.name} suited your chosen stores, and you backed it with ${great.coins} coins.`);
  used.filter(x => x.fit === 'poor' && x.coins >= 15).forEach(x => add(fix, 6, x.icon, `${x.coins} coins went to ${x.name}, which your chosen stores do not respond to much. Move them to an activity they like.`));
  if (bestFit && bestFit.coins < 10 && bestFit.fit === 'great') add(tips, 6, bestFit.icon, bestFit.coins ? `Your stores love ${bestFit.name}, but you used only ${bestFit.coins} coins on it.` : `Your stores love ${bestFit.name}, but you did not use it at all.`);
  used.filter(x => x.copied && x.coins >= 20).forEach(x => add(fix, 5, '🚐', `QuickBite was copying your ${x.name}, so those ${x.coins} coins earned less.`));
  const tired = activities.filter(x => x.tired >= 0.45).sort((x, y) => y.tired - x.tired)[0];
  if (tired) add(tips, 6, '🔋', `${tired.name} is ${Math.round(tired.tired * 100)}% worn out at these stores. Rest it or move it to other customers.`);
  if (q < 4 && r.copiedNext) add(tips, 5, '🚐', `QuickBite will copy your ${act(r.copiedNext)} next quarter. Have a plan B ready.`);

  // news
  r.news.forEach(n => n.ok ? add(right, n.kind === 'opportunity' ? 7 : 6, n.kind === 'opportunity' ? '📰' : '🛡️', n.line) : add(fix, 7, '📰', `Oops, you missed it: ${n.line}`));

  // big idea
  if (d.idea && h.idea.fit >= 0.5 && r.ideaSales > 0) add(right, 6, '💡', `Your big idea added ${L(r.ideaSales)}.`);
  else if (!d.idea) add(fix, 4, '💡', 'No big idea this quarter. A local, specific idea can add up to 10% to your sales.');
  else if (h.idea.fit < 0.4) add(tips, 4, '💡', 'Your big idea was a weak fit for this town. The best ideas name a real place, a real group of shoppers and a reason to buy now.');

  if (q === 2) add(tips, 4, '🆕', 'A new product is coming next quarter. Think now about which of your customers it suits.');
  if (q === 3) add(tips, 4, '🏫', 'A new rule about promotions near schools is being discussed. Check which of your customers it could touch.');

  const by = l => l.sort((x, y) => y.w - x.w).map(({ icon, text }) => ({ icon, text }));
  const scoreParts = [
    { id: 'business', name: 'Business result', got: s.business, max: 60, how: 'Sales and profit against a sensible plan for your town.' },
    { id: 'target', name: 'Target quality', got: s.target, max: 20, how: 'A bold target that you then hit. Safe targets and broken promises both cost points.' },
    { id: 'smart', name: 'Smart moves', got: s.smart, max: 20, how: 'Reading the news, a good big idea, and not wearing activities out.' },
  ];
  return { right: by(right).slice(0, 4), fix: by(fix).slice(0, 3), tips: by(tips).slice(0, 3), activities, mixes, scoreParts,
    target: { natural: C.NATURAL_TARGET, set: t, achieved: a, met: a >= t } };
}

// ----------------------------------------------------------------------------- team year
function yearFacts(team) {
  const town = E.buildTown(team.townId);
  const H = team.history;
  const yearScore = H.reduce((s, h) => s + h.score.total, 0) / Math.max(1, H.length);
  const dims = E.profileDims(H);
  const style = E.leaderStyle(dims.year);
  const allNews = H.flatMap(h => h.result.news.map(n => ({ ...n, q: h.q })));
  const best = H.slice().sort((a, b) => b.score.total - a.score.total)[0];
  const worstMiss = allNews.find(n => !n.ok && n.kind === 'opportunity') || allNews.find(n => !n.ok);
  const bestTake = allNews.find(n => n.ok && n.kind === 'opportunity');
  return {
    team: team.name, town: town.name, yearScore: Math.round(yearScore), pctPar: P(H.reduce((s, h) => s + h.score.pctPar, 0) / Math.max(1, H.length)),
    salesStart: L(E.initialState(town).lastSales), salesEnd: L(H.length ? H[H.length - 1].result.sales : 0),
    quarters: H.map(h => ({ q: h.q, target: SP(h.score.targetGrowth), achieved: SP(h.score.actualGrowth), score: Math.round(h.score.total), wins: h.result.wins.length, idea: h.decision.idea ? h.decision.idea.slice(0, 160) : '' })),
    bestQuarter: best ? best.q : null, bestTake: bestTake ? `Q${bestTake.q}: ${bestTake.line}` : null, biggestMiss: worstMiss ? `Q${worstMiss.q}: ${worstMiss.line}` : null,
    customersWon: H.reduce((s, h) => s + h.result.wins.length, 0),
    newsSpotted: `${allNews.filter(n => n.ok).length} of ${allNews.length}`,
    style: style.name, styleLine: style.line, dimensions: dims.year, firstQuarter: dims.first, lastQuarter: dims.last,
  };
}

function templateYearScript(f) {
  return {
    headline: `${f.team}: ${f.style}`,
    scenes: [
      `This is the year of ${f.team} in ${f.town}. Sales grew from ${f.salesStart} to ${f.salesEnd}, and the year score was ${f.yearScore} out of 100, ${f.pctPar} of par.`,
      f.quarters.map(q => `In quarter ${q.q} you aimed for ${q.target} and delivered ${q.achieved}.`).join(' '),
      `${f.bestTake ? `Your best moment: ${f.bestTake.replace(/^Q\d: /, '')}` : ''} ${f.biggestMiss ? `Your biggest miss: ${f.biggestMiss.replace(/^Q\d: /, '')}` : ''}`.trim(),
      `Across the year you won ${f.customersWon} new customers and read ${f.newsSpotted} news cards correctly. The map shows the path your strategy took.`,
      `Your leader style: ${f.style}. ${f.styleLine} Take that into your own territory.`,
    ],
  };
}

function templateProfile(f) {
  const d = f.dimensions;
  const ranked = Object.entries(d).sort((a, b) => b[1] - a[1]);
  const S = {
    'Ambition': 'You set targets that stretched the team beyond the comfortable.',
    'Realism': 'Your promises matched your results: people can plan around your word.',
    'Risk appetite': 'You were willing to bet on new customers and new moves.',
    'Innovation': 'Your big ideas fitted the town and added real business.',
    'Customer balance': 'You grew today’s customers while building tomorrow’s.',
    'Agility': 'You read the news quickly and turned it into action.',
    'Discipline': 'You moved effort before activities wore out.',
    'Value focus': 'You chose the product mix that earned profit, not just volume.',
  };
  const W = {
    'Ambition': 'Safe targets felt good but left growth on the table. Next time, stretch a little further.',
    'Realism': 'Some targets ran ahead of the plan behind them. Check the plan before you promise.',
    'Risk appetite': 'Most effort went to familiar customers. Tomorrow’s business needs new names too.',
    'Innovation': 'The big idea box was not used to its full power. The best ideas are local and specific.',
    'Customer balance': 'One side of the business got most of the attention. Balance keeps growth going.',
    'Agility': 'Some news cards went unanswered. Markets move faster than habits.',
    'Discipline': 'You repeated what worked until it wore out. What worked in Q1 rarely works in Q4.',
    'Value focus': 'Volume came at the cost of value. Ask which product each customer really wants.',
  };
  return { strengths: ranked.slice(0, 3).map(([k]) => S[k]), watchouts: ranked.slice(-2).map(([k]) => W[k]) };
}

// ----------------------------------------------------------------------------- room
function roomFacts(game, q) {
  const teams = game.teams.filter(t => t.history.some(h => h.q === q));
  return {
    quarter: q,
    teams: teams.map(t => {
      const h = t.history.find(x => x.q === q);
      const town = E.buildTown(t.townId);
      return {
        team: t.name, town: town.name, score: Math.round(h.score.total), pctPar: P(h.score.pctPar), target: SP(h.score.targetGrowth), achieved: SP(h.score.actualGrowth),
        spotted: `${h.score.spotted}/${h.score.newsCount}`, newCustomersWon: h.result.wins.length, premiumShare: P(h.result.premiumShare),
        idea: h.decision.idea ? h.decision.idea.slice(0, 200) : '', ideaType: (C.IDEA_TYPES[h.idea.type] || {}).name, ideaAdded: L(h.result.ideaSales),
        topActivity: act(C.ACT_IDS.slice().sort((a, b) => (h.decision.coins[b] || 0) - (h.decision.coins[a] || 0))[0]),
      };
    }).sort((a, b) => b.score - a.score),
  };
}

function templateRoom(f) {
  const t = f.teams;
  const met = t.filter(x => parseInt(x.achieved) >= parseInt(x.target)).length;
  return {
    headline: `Quarter ${f.quarter}: ${t[0] ? t[0].team : ''} leads the room`,
    patterns: [
      `${met} of ${t.length} teams met their target this quarter.`,
      `The most popular activity was ${mode(t.map(x => x.topActivity))}. When everyone does the same thing, rivals copy it faster.`,
      `${t.filter(x => x.newCustomersWon > 0).length} teams won new customers.`,
    ],
    questions: ['Which team set the best target, not the highest one?', 'Which news card did most teams miss, and why?', 'What would you stop doing next quarter?'],
  };
}
function mode(a) { const m = {}; a.forEach(x => { m[x] = (m[x] || 0) + 1; }); return Object.entries(m).sort((x, y) => y[1] - x[1])[0]?.[0] || ''; }

function roomVisual(game, q) {
  return game.teams.filter(t => t.history.some(h => h.q === q)).map(t => {
    const h = t.history.find(x => x.q === q);
    const town = E.buildTown(t.townId);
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
      `Four quarters, ${rows.length} towns, one company. Here is how the year unfolded.`,
      `The leaderboard moved every quarter. ${rows[0] ? `${rows[0].team} finished on top with ${rows[0].year} points.` : ''}`,
      'Look at the strategy map. Teams in different corners both scored well. There was more than one right answer.',
      'The best ideas were local and specific. The biggest misses were news cards nobody acted on.',
      'And one more thing: every town had the same par. The difference was never the town. It was the thinking.',
    ],
  };
}

module.exports = { quarterFacts, quarterVisual, quarterInsights, templateQuarterScript, yearFacts, templateYearScript, templateProfile, roomFacts, roomVisual, templateRoom, templateRoomFilm };
