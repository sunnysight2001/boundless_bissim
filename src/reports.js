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
  const best = focused.filter(x => x.sales > 0).sort((a, b) => (b.sales - b.prev) - (a.sales - a.prev))[0];
  const worstFatigue = Object.entries(r.fatigueMeter).sort((a, b) => b[1] - a[1])[0];
  const nextNews = q < 4 ? C.townNews(team.townId, q + 1) : [];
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
    coins: h.decision.coins, idea: h.decision.idea ? { text: h.decision.idea, type: h.idea.type, fit: h.idea.fit, sales: r.ideaSales } : null,
  };
}

function templateQuarterScript(f) {
  const opp = f.news.filter(n => n.kind === 'opportunity');
  const taken = opp.filter(n => n.outcome === 'opportunity taken');
  const missed = f.news.filter(n => n.outcome === 'opportunity missed' || n.outcome === 'threat hit us');
  const headline = f.target.met ? `${f.team} hit ${f.target.achieved} against a ${f.target.set} target` : `${f.team} grew ${f.target.achieved}, short of the ${f.target.set} target`;
  return {
    headline,
    scenes: [
      `Quarter ${f.quarter} in ${f.town}. You set a target of ${f.target.set} and delivered ${f.target.achieved}. That is ${f.score.pctPar} of par, and a quarter score of ${Math.round(f.score.total)} out of 100.`,
      `Sales reached ${f.sales}, with profit of ${f.profit}. Existing customers brought ${f.existingSales} and new customers ${f.newSales}. Premium products were ${f.premiumShare} of what you sold.`,
      f.bestMove ? `Your best move was at ${f.bestMove.customer}, which grew by ${f.bestMove.change}.${f.newCustomersWon.length ? ` And you won ${f.newCustomersWon.join(' and ')} as new customers.` : ''}${f.bigIdea && f.bigIdea.fit >= 0.5 ? ` Your big idea added ${f.bigIdea.addedSales}.` : ''}` : `No single customer stood out this quarter.${f.newCustomersWon.length ? ` But you won ${f.newCustomersWon.join(' and ')}.` : ''}`,
      `${taken.length ? `Opportunity taken: ${taken[0].line}` : ''} ${missed.length ? `Oops, you missed one: ${missed[0].line}` : 'You read every news card well.'}`.trim(),
      f.watchOut.finalQuarter
        ? `That was the last quarter. ${f.watchOut.rivalCopiesNext}.${f.watchOut.mostTiredActivity ? ` ${f.watchOut.mostTiredActivity}.` : ''} In your own territory, the same is true: what works today gets copied tomorrow. Which habit will you drop first?`
        : `Watch out next quarter. ${f.watchOut.rivalCopiesNext}.${f.watchOut.mostTiredActivity ? ` ${f.watchOut.mostTiredActivity}.` : ''}${f.watchOut.comingUp ? ` ${f.watchOut.comingUp}` : ''} A question for your team: what will you stop doing next quarter?`,
    ],
  };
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

module.exports = { quarterFacts, quarterVisual, templateQuarterScript, yearFacts, templateYearScript, templateProfile, roomFacts, roomVisual, templateRoom, templateRoomFilm };
