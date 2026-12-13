// Team player app.
let META = null, ME = null, REPORTS = {}, formDirty = false, lastSig = '';

const BUDGET_KEYS = [
  ['advertising', 'Advertising', 'Builds awareness and salience in your target segments. Diminishing returns at high weight; repeated creative wears out.'],
  ['trade', 'Trade activation', 'Shelf visibility and merchandising in the channels you choose. Short-lived; saturates if repeated.'],
  ['distribution', 'Distribution', 'Opens outlets and improves availability in chosen channels. Lasting, but each extra outlet is less productive.'],
  ['engagement', 'Consumer engagement', 'Sampling, digital reminders, loyalty contact. Builds preference; wrong frequency causes fatigue.'],
  ['capability', 'People & execution', 'Retail execution routines and coordination. Improves delivery of everything else.'],
];

async function init() {
  try { [META, ME] = await Promise.all([api('/api/meta'), api('/api/me')]); }
  catch { location.href = '/'; return; }
  setupTabs(document.body, tab => { if (tab === 'reports') renderReports(); });
  $('#logout').onclick = async () => { await api('/api/logout', { body: {} }); location.href = '/'; };
  renderAll(true);
  setInterval(refresh, 5000);
}

async function refresh() {
  try {
    const me = await api('/api/me');
    const sig = JSON.stringify([me.game, me.proposals.map(p => [p.id, p.submittedAt]), me.locked && me.locked.at, me.publishedRounds, me.team.members.length, me.leaderboard]);
    const roundChanged = !ME || me.game.round !== ME.game.round || me.game.status !== ME.game.status;
    ME = me;
    if (sig !== lastSig) { lastSig = sig; renderAll(roundChanged); }
  } catch (e) { if (e.status === 401) location.href = '/'; }
}

function renderAll(resetForm) {
  $('#tb-team').textContent = `${ME.team.name} · Territory ${ME.team.territoryId}${ME.game.room ? ` · ${ME.game.room}` : ''}`;
  const published = ME.publishedRounds.includes(ME.game.round);
  $('#tb-round').textContent = ME.game.round ? `Round ${ME.game.round}/${ME.game.totalRounds} · ${published && ['resolved', 'finished'].includes(ME.game.status) ? 'report published' : statusLabel(ME.game.status)}` : 'Waiting to start';
  $('#tb-member').textContent = `Signed in as ${ME.member}`;
  countdown($('#tb-deadline'), ME.game.status === 'open' ? ME.game.deadline : null);
  $('#tb-deadline').classList.toggle('hidden', !(ME.game.status === 'open' && ME.game.deadline));
  renderOverview();
  if (resetForm || !formDirty) renderDecide();
  else updateDecideLockState();
  renderTeam();
  renderDossier();
  renderRules();
  if (!$('#p-reports').classList.contains('hidden')) renderReports();
}

function statusLabel(s) { return { setup: 'not started', open: 'decisions open', closed: 'decisions closed', resolved: 'results being prepared', finished: 'game complete' }[s] || s; }

// ------------------------------------------------------------ overview
function renderOverview() {
  const g = ME.game, D = ME.dossier, B = D.baseline;
  const lastPub = ME.publishedRounds[ME.publishedRounds.length - 1];
  const myProp = ME.proposals.find(p => p.member === ME.member);
  let statusHtml = '';
  if (g.status === 'setup') statusHtml = '<div class="notice">The facilitator has not opened Round 1 yet. Read your <b>Territory dossier</b> and agree team roles.</div>';
  else if (g.status === 'open') statusHtml = ME.locked
    ? `<div class="notice"><b>Your team decision is locked</b> (by ${esc(ME.locked.by)}, based on ${esc(ME.locked.fromProposal)}'s proposal). Wait for results.</div>`
    : `<div class="notice gold"><b>Decisions are open.</b> ${myProp ? 'You have submitted a proposal.' : 'Submit your own proposal under <b>Make my proposal</b>.'} Then agree on one and lock it under <b>Team decision</b>. ${ME.proposals.length} proposal(s) so far.</div>`;
  else if (g.status === 'closed') statusHtml = '<div class="notice">Decisions are closed. The facilitator is running the market engine.</div>';
  else if (g.status === 'resolved') statusHtml = '<div class="notice">Results calculated. Your report will appear under <b>Reports</b> when the facilitator publishes it.</div>';
  else if (g.status === 'finished') statusHtml = '<div class="notice">The simulation is complete. Review your reports and build your 30/60/90-day roadmap.</div>';

  // trend chart from baseline trend + published reports
  const labels = B.trend.map((t, i) => ['P-2', 'P-1', 'Base'][i]);
  const rev = B.trend.map(t => t.netRevenue);
  const op = [null, null, B.operatingResult];
  const share = [null, null, B.share];
  for (const r of ME.publishedRounds) {
    const rep = REPORTS[r];
    labels.push(`R${r}`); rev.push(rep ? rep.result.finance.netRevenue : null); op.push(rep ? rep.result.finance.operatingResult : null); share.push(rep ? rep.result.market.share : null);
  }
  const last = lastPub && REPORTS[lastPub] ? REPORTS[lastPub].result : null;
  const ri = g.roundInfo;
  $('#p-overview').innerHTML = `
    <div class="grid g2">
      <div class="card">
        <h2>${ri ? `Round ${g.round}: ${esc(ri.title)}` : 'Welcome to Cacao Nation'}</h2>
        ${ri ? `<p class="muted">${esc(ri.day)} · ${esc(ri.theme)} · Output: ${esc(ri.output)}</p>` : `<p>You are the leadership team of <b>Cacao Nation</b> in <b>${esc(D.territory.name)}</b>. Your task is not simply to spend more or sell more. Understand the market, choose where to play, decide how to win, execute with discipline and build a brand that can grow sustainably. Your territory is independent of the other workshop teams: you compete only against the external brands in your own market.</p>`}
        ${statusHtml}
        <p class="hint">Team members online: ${ME.team.members.map(m => esc(m.name)).join(', ') || '–'}</p>
      </div>
      ${g.event ? `<div class="card event"><h3>Market event: ${esc(g.event.title)}</h3><p>${esc(g.event.text)}</p></div>` : `<div class="card"><h3>Your territory puzzle</h3><p><b>${esc(D.territory.archetype)}</b>: ${esc(D.territory.puzzle)}.</p><p class="muted">Category demand index ${D.territory.demandIndex}, growth ${pct(D.territory.growth, 0)} a year, our starting share ${pct(D.territory.startShare, 0)}.</p></div>`}
    </div>
    <div class="kpis" style="margin-bottom:16px">
      ${kpi('Budget this round', num(ME.state.budget, 0) + ' BC')}
      ${kpi('Cash', num(ME.state.cash) + ' RU')}
      ${kpi('Capacity', num(ME.state.capacity) + 'k units')}
      ${kpi('Last net revenue', num(last ? last.finance.netRevenue : B.netRevenue) + ' RU', last ? deltaHtml(last.finance.netRevenue, B.netRevenue) : '', last ? 'vs baseline' : 'baseline')}
      ${kpi('Branded share', pct(last ? last.market.share : B.share), last ? deltaHtml(last.market.share, B.share, x => pct(x)) : '')}
      ${kpi('Business score', last ? num(last.scores.total, 0) + '/100' : '–')}
    </div>
    <div class="grid g2">
      <div class="card"><h3>Net revenue & operating result (RU)</h3>${lineChart([{ name: 'Net revenue', values: rev }, { name: 'Operating result', values: op }], labels, { zero: true })}</div>
      <div class="card"><h3>Branded market share</h3>${lineChart([{ name: 'Share', values: share }], labels, { fmt: v => pct(v, 0) })}</div>
    </div>
    ${ME.state.pendingInnovation ? `<div class="notice">Innovation in development: <b>${esc(ME.state.pendingInnovation.name)}</b> – launches in round ${ME.state.pendingInnovation.launchRound}.</div>` : ''}
    ${ME.state.launched.length ? `<p class="muted">Launched innovations: ${ME.state.launched.map(esc).join(', ')}</p>` : ''}
    ${ME.leaderboard ? `<div class="card"><h3>Leaderboard (for learning and recognition)</h3><p class="hint">Teams play different territories and do not compete for the same consumers. Scores are normalised against each team's own baseline.</p><table><tr><th>#</th><th>Team</th><th>Territory</th><th class="num">Business score</th><th class="num">After round</th></tr>${ME.leaderboard.map((t, i) => `<tr><td>${i + 1}</td><td>${esc(t.team)}</td><td>${t.territory}</td><td class="num">${t.business == null ? '–' : num(t.business, 0)}</td><td class="num">${t.round}</td></tr>`).join('')}</table></div>` : ''}`;
  // fetch reports for chart if missing
  const missing = ME.publishedRounds.filter(r => !REPORTS[r]);
  if (missing.length) Promise.all(missing.map(r => api(`/api/report/${r}`).then(x => { REPORTS[r] = x; }))).then(renderOverview).catch(() => {});
}

// ------------------------------------------------------------ decision form
function segOptions(sel, allowNone) {
  return (allowNone ? `<option value="">– none –</option>` : '') + META.segments.map(s => `<option value="${s.id}" ${s.id === sel ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
}

function currentDraft() {
  const mine = ME.proposals.find(p => p.member === ME.member);
  return mine ? mine.decision : ME.defaultDecision;
}

function renderDecide(source) {
  const g = ME.game, S = ME.state, costs = S.costs;
  const d = source || currentDraft();
  const canSubmit = g.status === 'open' && !ME.locked;
  const others = ME.proposals.filter(p => p.member !== ME.member);
  formDirty = false;
  $('#p-decide').innerHTML = `
  ${!canSubmit ? `<div class="notice ${g.status === 'open' ? '' : 'gold'}">${g.status === 'open' ? 'Your team has locked its decision for this round. You can still explore the form, but proposals are closed.' : 'Decisions are not open right now. You can prepare your thinking; submission opens when the facilitator starts the round.'}</div>` : ''}
  <div class="card">
    <div class="section-title"><h2>My proposal${g.round ? ` – Round ${g.round}` : ''}</h2>
      <div class="row noprint">
        <button class="small" id="load-default">Reset to last round's plan</button>
        ${others.length ? `<select id="copy-from" class="small"><option value="">Copy a teammate's proposal…</option>${others.map(p => `<option value="${p.id}">${esc(p.member)}</option>`).join('')}</select>` : ''}
      </div></div>
    <p class="muted">Each member submits a full proposal with reasons. Then the team compares proposals and locks one under <b>Team decision</b>.</p>
  </div>
  <form id="df">
  <div class="card"><h3>1 · Where will we play?</h3>
    <div class="formgrid">
      <div><label>Primary consumer segment</label><select name="primarySegment">${segOptions(d.primarySegment)}</select></div>
      <div><label>Secondary segment (optional)</label><select name="secondarySegment">${segOptions(d.secondarySegment, true)}</select></div>
      <div><label>Share of advertising & engagement on primary: <span id="adsplit-v">${d.adSplit}%</span></label><input type="range" name="adSplit" min="50" max="100" step="5" value="${d.adSplit}" style="width:100%"></div>
    </div>
    <p class="hint">Advertising and consumer engagement reach only the segments you choose. A segment is attractive only if we can serve it credibly and profitably.</p>
  </div>

  <div class="card"><h3>2 · Portfolio, price & supply</h3>
    <div class="tablewrap"><table>
      <tr><th>SKU</th><th>Role</th><th>List price change</th><th class="num">Expected demand (k)</th><th class="num">Stock on hand (k)</th><th>Produce (k units)</th></tr>
      ${META.skus.map(k => `<tr><td><b>${esc(k.name)}</b><div class="hint">${esc(k.role)} · list ${k.price} RU · cost ${k.cost} RU</div></td>
        <td><select name="role_${k.id}">${Object.entries(META.skuRoles).map(([id, r]) => `<option value="${id}" ${d.skuRoles[k.id] === id ? 'selected' : ''}>${r.label}</option>`).join('')}</select></td>
        <td><select name="price_${k.id}">${META.priceChangeOptions.map(p => `<option value="${p}" ${Number(d.priceChange[k.id]) === p ? 'selected' : ''}>${p > 0 ? '+' : ''}${p}%</option>`).join('')}</select></td>
        <td class="num">${num(S.expectedSales[k.id])}</td><td class="num">${num(S.inventory[k.id])}</td>
        <td><input type="number" step="0.1" min="0" name="prod_${k.id}" value="${d.production[k.id]}"></td></tr>`).join('')}
    </table></div>
    <div class="formgrid" style="margin-top:10px">
      <div><label>Consumer promotion (discount on all SKUs)</label><select name="promo">${META.promoOptions.map(p => `<option value="${p}" ${Number(d.promo) === p ? 'selected' : ''}>${p}%</option>`).join('')}</select><div class="hint">Last round: ${S.lastPromo}%. Discounts lift volume short-term but cut margin, build deal-seeking and invite retaliation.</div></div>
      <div><label>Production vs capacity</label><div class="bar" id="cap-bar"><span></span></div><div class="hint" id="cap-text"></div></div>
      <div><label class="inline"><input type="checkbox" name="capacityExpansion" ${d.capacityExpansion ? 'checked' : ''}> Expand capacity (+12% from next round) – ${costs.capacityExpansion} BC</label></div>
    </div>
    <p class="hint">Expected demand is a naive forecast (last round's demand plus market trend). Sales cannot exceed stock on hand plus production; unsold stock costs holding and some wastage.</p>
  </div>

  <div class="card"><h3>3 · Brand building & consumer engagement</h3>
    <div class="formgrid">
      <div><label>Media mix</label><select name="media">${META.media.map(m => `<option value="${m.id}" ${d.media === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></div>
      <div><label>Campaign message</label><select name="message">${META.messages.map(m => `<option value="${m.id}" ${d.message === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select><div class="hint">Last round's message: ${esc(nameOf(META.messages, S.lastMessage))}. Repeating it without a refresh wears it out.</div></div>
      <div><label class="inline"><input type="checkbox" name="refreshCreative" ${d.refreshCreative ? 'checked' : ''}> New creative (${costs.creativeRefresh} BC)</label></div>
      <div><label>Consumer contact frequency</label><select name="engagementFreq">${[1, 2, 3].map(f => `<option value="${f}" ${Number(d.engagementFreq) === f ? 'selected' : ''}>${['Low', 'Medium', 'High'][f - 1]}</option>`).join('')}</select><div class="hint">Too little weakens recall; too much or irrelevant contact causes fatigue. The best level differs by segment.</div></div>
    </div>
  </div>

  <div class="card"><h3>4 · Channel focus</h3>
    <p class="hint">How your trade activation and distribution spend is split across channels (must total 100%).</p>
    <div class="formgrid">${META.channels.map(c => `<div><label>${esc(c.name)}</label><input type="number" min="0" max="100" step="5" name="ch_${c.id}" value="${d.channelSplit[c.id]}"> %</div>`).join('')}</div>
    <div class="hint" id="ch-total"></div>
  </div>

  <div class="card"><h3>5 · Budget allocation (BC)</h3>
    <div class="formgrid">${BUDGET_KEYS.map(([k, l, h]) => `<div><label>${l}</label><input type="number" min="0" step="0.5" name="b_${k}" value="${d.budget[k]}"><div class="hint">${h}</div></div>`).join('')}</div>
    <div class="formgrid" style="margin-top:12px">
      <div><label>Innovation project (launches next round)</label><select name="innovation"><option value="">– none –</option>${META.innovations.map(i => {
        const done = S.launchedIds.includes(i.id) || (S.pendingInnovation && S.pendingInnovation.id === i.id);
        return `<option value="${i.id}" ${d.innovation === i.id ? 'selected' : ''} ${done ? 'disabled' : ''}>${esc(i.name)} – ${costs.innovation[i.id]} BC${done ? ' (done)' : ''}</option>`; }).join('')}</select>
        <div class="hint">Each launched product adds ${costs.innovationComplexity} BC/round of complexity cost. Competitors may imitate visible successes.</div></div>
      <div><label>Research (reported back after this round)</label>${META.research.map(r => `<label class="inline"><input type="checkbox" name="research_${r.id}" ${(d.research || []).includes(r.id) ? 'checked' : ''}> ${esc(r.name)} – ${costs.research[r.id]} BC</label><div class="hint" style="margin:-2px 0 6px 24px">${esc(r.reveals)}</div>`).join('')}</div>
    </div>
    <div style="margin-top:12px"><div class="row" style="justify-content:space-between"><b>Total spend</b><span id="spend-text"></span></div><div class="bar" id="spend-bar"><span></span></div></div>
  </div>

  <div class="card"><h3>6 · Our reasoning</h3>
    <div class="grid g2">
      <div><label>Strategy: where will we play and how will we win?</label><textarea name="n_strategy">${esc(d.notes.strategy || '')}</textarea></div>
      <div><label>Evidence: what data supports this?</label><textarea name="n_evidence">${esc(d.notes.evidence || '')}</textarea></div>
      <div><label>What will we deliberately not pursue / stop?</label><textarea name="n_stop">${esc(d.notes.stop || '')}</textarea></div>
      <div><label>Expected competitor response</label><textarea name="n_competitorResponse">${esc(d.notes.competitorResponse || '')}</textarea></div>
      <div><label>Key risk and mitigation</label><textarea name="n_risk">${esc(d.notes.risk || '')}</textarea></div>
    </div>
    ${g.round >= 5 ? `<h4 style="margin-top:12px">30/60/90-day roadmap</h4><div class="grid g3">
      <div><label>First 30 days</label><textarea name="n_roadmap30">${esc(d.notes.roadmap30 || '')}</textarea></div>
      <div><label>Days 31–60</label><textarea name="n_roadmap60">${esc(d.notes.roadmap60 || '')}</textarea></div>
      <div><label>Days 61–90</label><textarea name="n_roadmap90">${esc(d.notes.roadmap90 || '')}</textarea></div></div>` : ''}
  </div>

  <div class="card noprint"><div id="val" class="stack"></div>
    <div class="row end"><button type="button" id="check">Check my plan</button><button class="primary" id="submit" ${canSubmit ? '' : 'disabled'}>Submit my proposal</button></div>
  </div>
  </form>`;
  const f = $('#df');
  f.addEventListener('input', () => { formDirty = true; liveTotals(); });
  f.addEventListener('change', () => { formDirty = true; liveTotals(); });
  liveTotals();
  $('#load-default').onclick = () => renderDecide(ME.defaultDecision);
  const cf = $('#copy-from'); if (cf) cf.onchange = () => { const p = ME.proposals.find(x => x.id === cf.value); if (p) { renderDecide(p.decision); toast(`Copied ${p.member}'s proposal – adjust and submit as your own.`); } };
  $('#check').onclick = async () => { const v = await api('/api/validate', { body: { decision: readForm() } }); showValidation(v); };
  f.addEventListener('submit', async e => {
    e.preventDefault();
    try { const v = await api('/api/proposal', { body: { decision: readForm() } }); showValidation(v); formDirty = false; toast(v.valid ? 'Proposal submitted to your team.' : 'Saved, but it has errors – fix them before it can be locked.', !v.valid); refresh(); }
    catch (x) { toast(x.message, true); }
  });
}

function updateDecideLockState() { const b = $('#submit'); if (b) b.disabled = !(ME.game.status === 'open' && !ME.locked); }

function readForm() {
  const f = $('#df'); const v = n => f.elements[n] ? f.elements[n].value : '';
  const d = {
    primarySegment: v('primarySegment'), secondarySegment: v('secondarySegment'), adSplit: Number(v('adSplit')),
    skuRoles: {}, priceChange: {}, production: {}, promo: Number(v('promo')), budget: {}, media: v('media'), message: v('message'),
    refreshCreative: f.elements.refreshCreative.checked, engagementFreq: Number(v('engagementFreq')), channelSplit: {}, innovation: v('innovation'),
    research: META.research.filter(r => f.elements['research_' + r.id].checked).map(r => r.id), capacityExpansion: f.elements.capacityExpansion.checked, notes: {},
  };
  for (const k of META.skus) { d.skuRoles[k.id] = v('role_' + k.id); d.priceChange[k.id] = Number(v('price_' + k.id)); d.production[k.id] = Number(v('prod_' + k.id)); }
  for (const [k] of BUDGET_KEYS) d.budget[k] = Number(v('b_' + k));
  for (const c of META.channels) d.channelSplit[c.id] = Number(v('ch_' + c.id));
  for (const n of ['strategy', 'evidence', 'stop', 'competitorResponse', 'risk', 'roadmap30', 'roadmap60', 'roadmap90']) if (f.elements['n_' + n]) d.notes[n] = f.elements['n_' + n].value;
  return d;
}

function spendOf(d) {
  const c = ME.state.costs;
  let t = Object.values(d.budget).reduce((a, b) => a + (Number(b) || 0), 0);
  if (d.innovation) t += c.innovation[d.innovation] || 0;
  for (const r of d.research) t += c.research[r] || 0;
  if (d.refreshCreative) t += c.creativeRefresh;
  if (d.capacityExpansion) t += c.capacityExpansion;
  return t;
}

function liveTotals() {
  const d = readForm(), S = ME.state;
  $('#adsplit-v').textContent = d.secondarySegment ? `${d.adSplit}% / ${100 - d.adSplit}%` : '100% (no secondary)';
  const sp = spendOf(d);
  $('#spend-text').innerHTML = `<b class="${sp > S.budget ? 'down' : ''}">${num(sp)}</b> of ${num(S.budget, 0)} BC${sp > S.budget ? ' – over budget' : ` · ${num(S.budget - sp)} unspent`}`;
  $('#spend-bar').classList.toggle('over', sp > S.budget);
  $('#spend-bar span').style.width = Math.min(100, sp / S.budget * 100) + '%';
  const prod = Object.values(d.production).reduce((a, b) => a + b, 0);
  $('#cap-bar').classList.toggle('over', prod > S.capacity);
  $('#cap-bar span').style.width = Math.min(100, prod / S.capacity * 100) + '%';
  $('#cap-text').textContent = `${num(prod)}k of ${num(S.capacity)}k units${prod > S.capacity ? ' – will be scaled down' : ''}`;
  const ch = Object.values(d.channelSplit).reduce((a, b) => a + b, 0);
  $('#ch-total').innerHTML = `Total: <b class="${ch === 100 ? 'up' : 'down'}">${ch}%</b>`;
}

function showValidation(v) {
  $('#val').innerHTML = (v.errors || []).map(e => `<div class="notice red">${esc(e)}</div>`).join('') + (v.warnings || []).map(w => `<div class="notice gold">${esc(w)}</div>`).join('') + ((v.ok || v.valid) && !(v.warnings || []).length ? '<div class="notice">Plan is valid.</div>' : '');
}

// ------------------------------------------------------------ team decision
function proposalSummary(p) {
  const d = p.decision;
  const grow = META.skus.filter(k => d.skuRoles[k.id] === 'grow').map(k => k.name);
  const cut = META.skus.filter(k => d.skuRoles[k.id] === 'deprioritise').map(k => k.name);
  const prices = META.skus.filter(k => d.priceChange[k.id]).map(k => `${k.name} ${d.priceChange[k.id] > 0 ? '+' : ''}${d.priceChange[k.id]}%`);
  return `<table>
    <tr><td>Segments</td><td><b>${esc(nameOf(META.segments, d.primarySegment))}</b>${d.secondarySegment ? ` + ${esc(nameOf(META.segments, d.secondarySegment))} (${d.adSplit}/${100 - d.adSplit})` : ''}</td></tr>
    <tr><td>Grow</td><td>${grow.map(esc).join(', ') || '–'}${cut.length ? `<div class="hint">Deprioritise: ${cut.map(esc).join(', ')}</div>` : ''}</td></tr>
    <tr><td>Price / promo</td><td>${prices.map(esc).join(', ') || 'no list price change'} · promo ${d.promo}%</td></tr>
    <tr><td>Spend (BC)</td><td>Ads ${d.budget.advertising} · Trade ${d.budget.trade} · Dist ${d.budget.distribution} · Engage ${d.budget.engagement} · People ${d.budget.capability} = <b>${num(p.spend)}</b></td></tr>
    <tr><td>Campaign</td><td>${esc(nameOf(META.messages, d.message))} via ${esc(nameOf(META.media, d.media))}${d.refreshCreative ? ' (new creative)' : ''} · contact ${['low', 'medium', 'high'][d.engagementFreq - 1]}</td></tr>
    <tr><td>Innovation / research</td><td>${d.innovation ? esc(nameOf(META.innovations, d.innovation)) : '–'} / ${d.research.map(r => esc(nameOf(META.research, r))).join(', ') || '–'}</td></tr>
    <tr><td>Production</td><td>${num(Object.values(d.production).reduce((a, b) => a + b, 0))}k units${d.capacityExpansion ? ' + capacity expansion' : ''}</td></tr>
  </table>
  ${d.notes.strategy ? `<p style="margin-top:8px"><b>Strategy:</b> ${esc(d.notes.strategy)}</p>` : ''}
  ${d.notes.evidence ? `<p><b>Evidence:</b> ${esc(d.notes.evidence)}</p>` : ''}
  ${d.notes.risk ? `<p><b>Risk:</b> ${esc(d.notes.risk)}</p>` : ''}`;
}

function renderTeam() {
  const g = ME.game;
  const open = g.status === 'open';
  $('#p-team').innerHTML = `
    <div class="card"><h2>Team decision${g.round ? ` – Round ${g.round}` : ''}</h2>
      <p class="muted">Compare everyone's proposals, debate the trade-offs, then any member can lock <b>one</b> proposal as the company plan. Once locked it cannot be changed (only the facilitator can unlock).</p>
      ${ME.locked ? `<div class="notice"><b>Locked</b> by ${esc(ME.locked.by)} at ${new Date(ME.locked.at).toLocaleTimeString()} – based on ${esc(ME.locked.fromProposal)}'s proposal.</div>` : open ? '<div class="notice gold">Not locked yet. If nothing is locked when the round closes, the most recent valid proposal is used.</div>' : ''}
    </div>
    ${ME.proposals.length ? `<div class="grid g2">${ME.proposals.map(p => `
      <div class="proposal ${ME.locked && ME.locked.fromProposal === p.member ? 'locked' : ''}">
        <div class="section-title"><h3>${esc(p.member)}${p.member === ME.member ? ' (you)' : ''}</h3><span class="badge ${p.valid ? 'green' : 'red'}">${p.valid ? 'valid' : 'has errors'}</span></div>
        <p class="hint">Submitted ${new Date(p.submittedAt).toLocaleTimeString()}</p>
        ${proposalSummary(p)}
        ${p.errors.length ? `<div class="notice red">${p.errors.map(esc).join('<br>')}</div>` : ''}
        ${open && !ME.locked && p.valid ? `<div class="row end"><button class="gold" data-lock="${p.id}">Lock as our team decision</button></div>` : ''}
      </div>`).join('')}</div>` : '<div class="card muted">No proposals yet this round.</div>'}`;
  $$('[data-lock]').forEach(b => b.onclick = async () => {
    const p = ME.proposals.find(x => x.id === b.dataset.lock);
    if (!confirm(`Lock ${p.member}'s proposal as the team's final decision for this round? This cannot be undone by the team.`)) return;
    try { await api('/api/lock', { body: { proposalId: p.id } }); toast('Team decision locked.'); refresh(); } catch (x) { toast(x.message, true); }
  });
}

// ------------------------------------------------------------ reports
let selectedReport = null;
async function renderReports() {
  const pubs = ME.publishedRounds;
  if (!pubs.length) { $('#p-reports').innerHTML = '<div class="card muted">No reports published yet. They appear here after each round once the facilitator releases them.</div>'; return; }
  if (!selectedReport || !pubs.includes(selectedReport)) selectedReport = pubs[pubs.length - 1];
  for (const r of pubs) if (!REPORTS[r]) REPORTS[r] = await api(`/api/report/${r}`);
  const rep = REPORTS[selectedReport];
  const prevRes = selectedReport > 1 && REPORTS[selectedReport - 1] ? REPORTS[selectedReport - 1].result : ME.dossier.baseline.report;
  $('#p-reports').innerHTML = `<div class="card noprint"><div class="row">${pubs.map(r => `<button class="${r === selectedReport ? 'primary' : ''}" data-r="${r}">Round ${r}</button>`).join('')}<div class="spacer" style="flex:1"></div><button onclick="window.print()">Print / save PDF</button></div></div>
    ${renderReport(META, rep.result, prevRes, rep.narrative, { ratings: rep.ratings, adminNote: rep.adminNote })}`;
  $$('[data-r]').forEach(b => b.onclick = () => { selectedReport = Number(b.dataset.r); renderReports(); });
}

// ------------------------------------------------------------ dossier
function renderDossier() {
  const D = ME.dossier, B = D.baseline, T = D.territory;
  $('#p-dossier').innerHTML = `
  <div class="card"><h2>${esc(T.name)}</h2><p><b>Strategic puzzle:</b> ${esc(T.puzzle)}. <b>Likely opportunity:</b> ${esc(T.opportunity)}.</p>
    <div class="kpis">${kpi('Category demand index', T.demandIndex)}${kpi('Category growth', pct(T.growth, 0) + '/yr')}${kpi('Our starting share', pct(T.startShare, 0))}${kpi('Baseline net revenue', num(B.netRevenue) + ' RU')}${kpi('Baseline operating result', num(B.operatingResult) + ' RU')}${kpi('Budget / round', num(B.budget, 0) + ' BC')}${kpi('Capacity', num(B.capacity) + 'k units')}${kpi('Starting cash', num(B.cash) + ' RU')}</div>
    <p class="hint" style="margin-top:8px">Recent trend (net revenue): ${B.trend.map(t => `${t.period}: ${num(t.netRevenue)}`).join(' · ')}. RU and BC are abstract units, not real currency. Fixed operating costs ${num(B.fixedCost)} RU per round.</p></div>
  <div class="card"><h3>Consumer segments</h3><div class="tablewrap"><table><tr><th>Segment</th><th>Needs</th><th>Occasions</th><th class="num">Demand (k units)</th><th class="num">Growth/yr</th><th class="num">Our share</th><th class="num">Awareness</th><th class="num">Availability</th><th>Price sensitivity</th></tr>
    ${D.segments.map(s => `<tr><td><b>${esc(s.name)}</b><div class="hint">${esc(s.levers)}</div></td><td>${esc(s.needs)}</td><td>${esc(s.occasions)}</td><td class="num">${num(s.demand)}</td><td class="num">${pct(s.growth, 0)}</td><td class="num">${pct(s.ourShare, 0)}</td><td class="num">${pct(s.awareness, 0)}</td><td class="num">${pct(s.availability, 0)}</td><td>${s.priceSensitivity}</td></tr>`).join('')}</table></div></div>
  <div class="card"><h3>Our portfolio</h3><div class="tablewrap"><table><tr><th>SKU</th><th>Role</th><th>Consumer proposition</th><th>Tier</th><th class="num">Price</th><th class="num">Unit cost</th><th class="num">Baseline sales (RU)</th><th>Best-fit segments</th></tr>
    ${D.skus.map(k => `<tr><td><b>${esc(k.name)}</b></td><td>${esc(k.role)}</td><td>${esc(k.proposition)}</td><td>${esc(k.tier)}</td><td class="num">${k.price}</td><td class="num">${k.cost}</td><td class="num">${num(k.baselineRevenue)}</td><td>${Object.entries(k.fit).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([s]) => esc(nameOf(META.segments, s))).join(', ')}</td></tr>`).join('')}</table></div>
    <p class="hint">Nourish Cacao is a fictional consumer proposition, not a health or medical claim.</p></div>
  <div class="grid g2">
    <div class="card"><h3>Channels</h3><table><tr><th>Channel</th><th class="num">Our distribution</th><th class="num">Channel cost</th></tr>${D.channels.map(c => `<tr><td>${esc(c.name)}</td><td class="num">${pct(c.distribution, 0)}</td><td class="num">${pct(c.cost, 0)} of sales</td></tr>`).join('')}</table>
      <h4 style="margin-top:12px">Where each segment shops</h4><div class="tablewrap"><table><tr><th>Segment</th>${META.channels.map(c => `<th class="num">${c.id}</th>`).join('')}</tr>${META.segments.map(s => `<tr><td>${esc(s.short)}</td>${META.channels.map(c => `<td class="num">${pct(META.channelAffinity[s.id][c.id], 0)}</td>`).join('')}</tr>`).join('')}</table></div>
      <p class="hint">GT General Trade · MT Modern Trade · EC E-commerce/Quick Commerce · CV Convenience/Impulse · OG Occasion/Gifting partners</p></div>
    <div class="card"><h3>External competitors</h3>${D.competitors.map(c => `<div style="margin-bottom:10px"><b>${esc(c.name)}</b> – ${esc(c.archetype)}${c.strongest ? ' <span class="badge gold">strongest</span>' : ''}${c.niche ? ` <span class="badge">niche: ${esc(c.niche)}</span>` : ''}<div class="hint">Strength: ${esc(c.strength)} · Typical response: ${esc(c.typicalResponse)} · Weakness: ${esc(c.weakness)}</div></div>`).join('')}
      <p class="hint">You see market signals, not competitor budgets or future moves. Competitors observe your visible results and respond after a delay.</p></div>
  </div>`;
}

function renderRules() {
  $('#p-rules').innerHTML = `<div class="card md">
  <h2>How the simulation works</h2>
  <p>You run Cacao Nation for <b>five connected rounds</b>. Every decision carries forward – nothing resets. Each round: read the briefing and market event, diagnose, each member submits a proposal, the team locks one decision, the engine calculates the market, and the facilitator releases your report.</p>
  <h3>What drives sales</h3>
  <p>In each segment, shoppers choose between Cacao Nation, three external competitors and not buying at all. Your pull depends on <b>product fit</b>, <b>price/value</b>, <b>awareness</b>, <b>preference</b>, <b>availability</b> and <b>campaign relevance</b>. Sales are then limited by stock and production capacity.</p>
  <h3>Things that matter</h3>
  <ul>
  <li>Advertising, trade activation, distribution, discounts and consumer contact all have <b>diminishing returns</b>. More is not always better.</li>
  <li>Advertising the wrong segment, with an irrelevant message, or repeating a tired creative wastes money.</li>
  <li>Advertising a product that is out of stock wastes demand and damages trust.</li>
  <li>Discounts buy short-term volume, but cut margin, build deal-seeking and invite retaliation.</li>
  <li>Innovation takes a round to launch, costs money and adds complexity. Competitors may copy it, but they can't copy your trust or execution.</li>
  <li>Focus matters: too many priority SKUs, segments or channels lower execution quality.</li>
  <li>Competitors see only your visible results and respond after a delay. They are limited by their own budgets.</li>
  </ul>
  <h3>Scoring</h3>
  <p><b>Business Performance</b> compares you with your <b>own territory baseline</b>, not with other teams' market sizes: growth 25%, growth vs potential 20%, profitability & cash 15%, brand & portfolio health 15%, consumer & channel development 10%, budget effectiveness 10%, adaptation 5%. <b>BOUNDLESS Leadership</b> is rated by the facilitators: diagnosis, strategic focus, differentiation, execution discipline, learning agility and team leadership.</p>
  <p class="hint">The engine is deterministic and auditable: the same decisions in the same market always give the same result. AI may help write reports, but it never changes the numbers.</p>
  </div>`;
}

init();
