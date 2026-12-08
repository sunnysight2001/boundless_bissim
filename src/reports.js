// Report builders. Numbers always come from the engine result; narrative never changes numbers.
const C = require('./config');
const Eng = require('./engine');

const pct = x => `${Math.round(x * 1000) / 10}%`;
const fmt = x => (Math.round(x * 10) / 10).toLocaleString('en-IN');
const segName = Eng.segName;
const skuName = id => (C.SKUS.find(s => s.id === id) || {}).name || id;

// Compact facts the AI may use (and nothing else).
function factsFor(team, round) {
  const st = team.state;
  const res = team.rounds[round].result;
  const prev = round > 1 && team.rounds[round - 1] && team.rounds[round - 1].result ? team.rounds[round - 1].result : st.baseline.report;
  const T = C.TERRITORIES.find(t => t.id === st.territoryId);
  const d = res.decisionUsed;
  const ev = C.EVENTS[res.eventId];
  return {
    company: 'Cacao Nation', team: team.name, territory: T.name, territoryPuzzle: T.puzzle,
    round, roundTitle: C.ROUNDS[round - 1].title, event: { title: ev.title, description: ev.text },
    decision: {
      primarySegment: segName(d.primarySegment), secondarySegment: d.secondarySegment ? segName(d.secondarySegment) : 'none',
      skuRoles: Object.fromEntries(Object.entries(d.skuRoles).map(([k, v]) => [skuName(k), v])),
      priceChangesPct: Object.fromEntries(Object.entries(d.priceChange).filter(([, v]) => v).map(([k, v]) => [skuName(k), v])),
      promotionPct: d.promo, budget: d.budget, media: (C.MEDIA.find(m => m.id === d.media) || {}).name, message: (C.MESSAGES.find(m => m.id === d.message) || {}).name,
      refreshCreative: d.refreshCreative, channelSplitPct: d.channelSplit, engagementFrequency: ['Low', 'Medium', 'High'][d.engagementFreq - 1],
      innovationStarted: d.innovation ? (C.INNOVATIONS.find(i => i.id === d.innovation) || {}).name : 'none', research: d.research, capacityExpansion: d.capacityExpansion,
      teamNotes: d.notes,
      usedFallback: res.fallbackDecision,
    },
    results: {
      netRevenueRU: res.finance.netRevenue, previousNetRevenueRU: prev.finance.netRevenue, operatingResultRU: res.finance.operatingResult, previousOperatingResultRU: prev.finance.operatingResult,
      contributionRU: res.finance.contribution, grossMargin: res.finance.grossMargin, closingCashRU: res.finance.closingCash, nextRoundBudgetBC: res.finance.nextBudget,
      brandedShare: res.market.share, previousShare: prev.market.share, fillRate: res.supply.fillRate, lostUnitsK: res.supply.lostUnits,
      brand: res.brand, executionQuality: res.execution,
      segments: Object.fromEntries(Object.entries(res.segments).map(([k, v]) => [segName(k), { share: v.share, previousShare: prev.segments[k].share, awareness: v.awareness, preference: v.preference, availability: v.availability, productFit: v.productFit, priceValue: v.priceValue, campaignRelevance: v.campaign }])),
      skus: Object.fromEntries(Object.entries(res.skus).map(([k, v]) => [skuName(k), { role: v.role, revenueRU: v.revenue, fillRate: v.fill, unitsSoldK: v.sold, lostK: v.lost, endInventoryK: v.endInventory, wastageK: v.wastage }])),
      drivers: res.drivers,
      competitorMovesThisRound: res.competition.movesThisRound.map(m => m.text),
      competitors: res.competition.competitors.map(c => ({ name: c.name, archetype: c.archetype, estimatedShare: c.estimatedShare, imitating: c.imitationActive })),
      scores: res.scores,
      engineNotes: res.notes,
    },
  };
}

// Deterministic narrative draft (used when AI is off or fails). Answers the five report questions.
function templateNarrative(team, round) {
  const f = factsFor(team, round);
  const r = f.results;
  const up = (a, b) => a >= b ? 'up' : 'down';
  const lines = [];
  lines.push(`## Round ${round}: ${f.roundTitle}`);
  lines.push(`**Market event:** ${f.event.title}. ${f.event.description}`);
  lines.push('');
  lines.push('### What happened?');
  lines.push(`Net revenue was ${fmt(r.netRevenueRU)} RU (${up(r.netRevenueRU, r.previousNetRevenueRU)} from ${fmt(r.previousNetRevenueRU)}). Operating result was ${fmt(r.operatingResultRU)} RU and closing cash ${fmt(r.closingCashRU)} RU. Branded market share moved from ${pct(r.previousShare)} to ${pct(r.brandedShare)}. ${r.fillRate < 0.95 ? `Only ${pct(r.fillRate)} of demand could be supplied (${fmt(r.lostUnitsK)}k units lost).` : 'Supply kept up with demand.'}`);
  lines.push('');
  lines.push('### Why?');
  for (const s of r.drivers.segments) {
    lines.push(`- **${s.segment}** (share ${s.shareChange >= 0 ? '+' : ''}${pct(s.shareChange)}): ` + s.topFactors.map(t => `${t.factor} ${t.effect} (${t.size})`).join('; ') + '.');
  }
  for (const fl of r.drivers.flags) lines.push(`- ${fl}`);
  lines.push('');
  lines.push('### Which decision mattered most?');
  const top = r.drivers.segments[0] && r.drivers.segments[0].topFactors[0];
  lines.push(top ? `In your primary segment the biggest single influence was **${top.factor.toLowerCase()}**, which ${top.effect} your position. Execution quality was ${r.executionQuality.E} (focus ${r.executionQuality.focus}, readiness ${r.executionQuality.readiness}, coordination ${r.executionQuality.coordination}).` : 'No single lever dominated this round.');
  lines.push('');
  lines.push('### What changed competitively?');
  lines.push(r.competitorMovesThisRound.length ? r.competitorMovesThisRound.map(m => `- ${m}`).join('\n') : '- No visible competitor moves this round. Remember: competitors watch visible results and respond after a delay.');
  lines.push('');
  lines.push('### What should you consider next?');
  lines.push('- Which evidence in this report supports or challenges your growth thesis?');
  lines.push('- Where did extra spend stop creating incremental value?');
  lines.push('- Does your supply plan match the demand you are trying to create?');
  return lines.join('\n');
}

const SYSTEM_PROMPT = `You write round reports for "BOUNDLESS – The Chocolate Brand Challenge", a fictional chocolate-brand business simulation used in a leadership workshop. Teams run Cacao Nation in their own territory against fictional competitors.

Rules:
- Use only the numbers and facts in the JSON you are given. Never invent, estimate or change a number. If something is not in the data, do not mention it.
- This is a chocolate consumer-goods simulation only: no pharmaceutical, medical or health claims.
- Do not prescribe a winning strategy. Explain cause and effect and end with 3 sharp coaching questions the team should debate.
- Revenue units are RU and budget units are BC (abstract units, not money).
- Write for a business team in plain, energetic, professional English. Around 300-450 words.
- Use Markdown with exactly these headings: "### What happened?", "### Why?", "### Which decision mattered most?", "### What changed competitively?", "### Questions for your next round". You may add one short fictional consumer quote in italics in the "Why?" section, clearly labelled as a fictional shopper voice, consistent with the segment data.`;

function aiPrompt(team, round) {
  return `Write the round ${round} report for team "${team.name}". Data (JSON):\n\n${JSON.stringify(factsFor(team, round), null, 1)}`;
}

module.exports = { factsFor, templateNarrative, SYSTEM_PROMPT, aiPrompt };
