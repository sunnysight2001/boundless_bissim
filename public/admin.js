// Facilitator console.
let META = null, OV = null, activeTab = 'control', lastSig = '';
const sel = { subTeam: null, subRound: null, repRound: null, repTeam: null };
const STATUS = { setup: 'Setup – no round open', open: 'Decisions open', closed: 'Decisions closed', resolved: 'Round resolved', finished: 'Game finished' };

async function start() {
  META = await api('/api/meta');
  try { OV = await api('/api/admin/overview'); }
  catch { $('#login-view').classList.remove('hidden'); return; }
  boot();
}
$('#lf').addEventListener('submit', async e => {
  e.preventDefault();
  try { await api('/api/admin/login', { body: { password: $('#pw').value } }); OV = await api('/api/admin/overview'); $('#login-view').classList.add('hidden'); boot(); }
  catch (x) { $('#lerr').textContent = x.message; }
});

function boot() {
  $('#app-view').classList.remove('hidden');
  $('#logout').onclick = async () => { await api('/api/admin/logout', { body: {} }); location.reload(); };
  $('#tb-room').onchange = async e => {
    try { await api('/api/admin/rooms/select', { body: { roomId: e.target.value } }); Object.keys(sel).forEach(k => sel[k] = null); await reload(); toast(`Now working in ${OV.room.name}.`); }
    catch (x) { toast(x.message, true); }
  };
  $('#tb-newroom').onclick = async () => {
    const name = prompt('Name for the new room (for example "Room B – Hall 2"). It starts empty, with its own teams, passkeys and scores.');
    if (!name) return;
    try { await api('/api/admin/rooms', { body: { name } }); Object.keys(sel).forEach(k => sel[k] = null); await reload(); toast(`Room "${OV.room.name}" created. Generate its team passkeys under Teams & passkeys.`); }
    catch (x) { toast(x.message, true); }
  };
  setupTabs($('#app-view'), t => { activeTab = t; renderTab(true); });
  setInterval(poll, 5000);
}

async function poll() {
  try {
    const ov = await api('/api/admin/overview');
    const sig = JSON.stringify(ov);
    OV = ov;
    if (sig !== lastSig) { lastSig = sig; renderTop(); if (!document.activeElement || !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) renderTab(false); }
  } catch (e) { if (e.status === 401) location.reload(); }
}
async function reload() { OV = await api('/api/admin/overview'); lastSig = JSON.stringify(OV); renderTop(); renderTab(true); }

function renderTop() {
  const rs = $('#tb-room');
  const opts = OV.rooms.map(r => `<option value="${r.id}" ${r.id === OV.room.id ? 'selected' : ''}>${esc(r.name)} · R${r.currentRound}/5 · ${r.teams} team${r.teams === 1 ? '' : 's'}</option>`).join('');
  if (document.activeElement !== rs && rs.dataset.opts !== opts) { rs.innerHTML = opts; rs.dataset.opts = opts; }
  document.title = `BOUNDLESS – ${OV.room.name}`;
  $('#tb-status').textContent = `Round ${OV.currentRound}/5 · ${STATUS[OV.status]}`;
  countdown($('#tb-deadline'), OV.status === 'open' ? OV.deadline : null);
  $('#tb-deadline').classList.toggle('hidden', !(OV.status === 'open' && OV.deadline));
}
function renderTab(full) {
  renderTop();
  ({ control: renderControl, teams: renderTeams, submissions: renderSubmissions, reports: renderReports, leaderboard: renderLeaderboard, settings: renderSettings })[activeTab](full);
}
const act = async (path, body, msg) => { try { const r = await api(path, { body: body || {} }); if (msg) toast(msg); await reload(); return r; } catch (x) { toast(x.message, true); throw x; } };
const activeTeams = () => OV.teams.filter(t => !t.revoked);

// ------------------------------------------------------------ control
function renderControl() {
  const r = OV.currentRound, st = OV.status;
  const nextR = r + (st === 'setup' || st === 'resolved' ? 1 : 0);
  const teams = activeTeams();
  const locked = teams.filter(t => t.locked).length;
  const withProps = teams.filter(t => t.proposals > 0).length;
  let actions = '';
  if (st === 'setup' || st === 'resolved') actions = r >= 5 ? '' : `<div class="row"><label class="inline">Timer <input type="number" id="mins" value="30" min="0" style="width:70px"> min</label><button class="primary" id="open">Open round ${r + 1} & reveal event</button></div><p class="hint">Opening reveals the round ${r + 1} event to all teams. Set timer to 0 for no countdown.</p>`;
  if (st === 'open') actions = `<div class="row"><button class="gold" id="close">Close decisions</button><button id="resolve" class="primary">Resolve round ${r} now</button><label class="inline">Reset timer <input type="number" id="mins2" value="10" style="width:70px"> min</label><button id="extend" class="small">Set</button></div><p class="hint">${locked}/${teams.length} teams locked · ${withProps}/${teams.length} have proposals. Unlocked teams use their latest valid proposal; teams with none keep the status-quo plan.</p>`;
  if (st === 'closed') actions = `<div class="row"><button class="primary" id="resolve">Resolve round ${r}</button><button id="reopen">Re-open decisions</button></div>`;
  if (st === 'resolved' || st === 'finished') actions = `<div class="notice">Round ${r} resolved. Review and publish reports under <b>Reports & ratings</b>${st === 'resolved' ? `, then open round ${r + 1}` : ''}.</div><div class="row"><button class="gold" id="pubAll">Publish all round ${r} reports</button><button id="genAll">Draft all with AI (${OV.settings.aiProvider === 'gemini' ? 'Gemini' : 'Claude'})</button></div>` + actions;

  $('#a-control').innerHTML = `
  <div class="grid g2">
    <div class="card"><h2>${STATUS[st]}</h2><p class="muted">${r ? `Round ${r}: ${esc(META.rounds[r - 1].title)} (${META.rounds[r - 1].day})` : 'Create team passkeys, then open Round 1.'}</p>${actions}</div>
    <div class="card"><h3>Event schedule</h3><p class="hint">Events are revealed when the round opens and cannot change afterwards.</p>
      <table>${META.rounds.map(rd => {
        const ev = OV.eventSchedule[rd.n]; const editable = rd.n > r || (rd.n === r && st === 'setup') || (rd.n === nextR && rd.n > r);
        return `<tr><td><b>R${rd.n}</b> ${esc(rd.title)}</td><td>${editable ? `<select data-ev="${rd.n}">${META.events.map(e => `<option value="${e.id}" ${e.id === ev ? 'selected' : ''}>${esc(e.title)}</option>`).join('')}</select>` : `<span class="badge teal">${esc(META.events.find(e => e.id === ev).title)}</span>`}</td></tr>`;
      }).join('')}</table></div>
  </div>
  <div class="card"><h3>Teams this round</h3><div class="tablewrap"><table>
    <tr><th>Team</th><th>Territory</th><th>Members</th><th class="num">Proposals</th><th>Locked</th><th>Report R${r || '-'}</th><th class="num">Business score</th><th></th></tr>
    ${OV.teams.map(t => `<tr class="${t.revoked ? 'muted' : ''}"><td><b>${esc(t.name)}</b>${t.revoked ? ' <span class="badge red">revoked</span>' : ''}</td><td>${t.territoryId}</td><td>${t.members.map(m => esc(m.name)).join(', ') || '<span class="muted">nobody yet</span>'}</td>
      <td class="num">${t.proposals}</td><td>${t.locked ? `<span class="badge green">by ${esc(t.lockedBy)}</span>` : '<span class="badge">no</span>'}</td>
      <td>${t.reportStatus ? `<span class="badge ${t.reportStatus === 'published' ? 'green' : 'gold'}">${t.reportStatus}</span>` : '–'}</td>
      <td class="num">${t.score.business == null ? '–' : num(t.score.business, 0)}</td>
      <td>${t.locked && ['open', 'closed'].includes(st) ? `<button class="small" data-unlock="${t.id}">Unlock</button>` : ''}</td></tr>`).join('')}
  </table></div></div>`;
  const on = (id, f) => { const el = $('#' + id); if (el) el.onclick = f; };
  on('open', () => { if (confirm(`Open round ${r + 1}? The event will be revealed to all teams.`)) act('/api/admin/round/open', { minutes: Number($('#mins').value) }, `Round ${r + 1} open.`); });
  on('close', () => act('/api/admin/round/close', {}, 'Decisions closed.'));
  on('reopen', () => act('/api/admin/round/reopen', {}, 'Decisions re-opened.'));
  on('extend', () => act('/api/admin/round/deadline', { minutes: Number($('#mins2').value) }, 'Timer updated.'));
  on('resolve', async () => {
    if (!confirm(`Resolve round ${r}? The engine will calculate results for all teams. This cannot be undone.`)) return;
    const out = await act('/api/admin/round/resolve', {});
    toast(`Resolved. ${out.summary.filter(s => !s.source.startsWith('locked')).length} team(s) were not locked.`);
  });
  on('pubAll', () => { if (confirm('Publish all reports for this round to the teams?')) act('/api/admin/reports/publish-all', { round: r }, 'Reports published.'); });
  on('genAll', async () => { toast('Generating AI drafts… this can take a minute.'); const o = await act('/api/admin/reports/generate-all', { round: r }); toast(`AI drafts: ${o.done} done${o.failed.length ? `, ${o.failed.length} failed: ${o.failed[0]}` : ''}`, o.failed.length > 0); });
  $$('[data-ev]').forEach(s => s.onchange = () => act('/api/admin/event', { round: Number(s.dataset.ev), eventId: s.value }, 'Event updated.'));
  $$('[data-unlock]').forEach(b => b.onclick = () => { if (confirm('Unlock this team so members can change and re-lock?')) act(`/api/admin/team/${b.dataset.unlock}/unlock`, {}, 'Unlocked.'); });
}

// ------------------------------------------------------------ teams & passkeys
function renderTeams() {
  const origin = location.origin;
  $('#a-teams').innerHTML = `
  <div class="card"><h2>Team passkeys – ${esc(OV.room.name)}</h2>
    <p class="muted">One passkey per team. Every member logs in with the team passkey and their own name, so each person's proposals are recorded. Only passkeys generated here can log in. New teams get the next territory (A–F) – you can change it before Round 1.</p>
    <div class="row"><label class="inline">Generate <input type="number" id="n" value="2" min="1" max="30" style="width:70px"> passkeys</label><button class="primary" id="gen">Generate</button>
      <a class="btn" href="/api/admin/passkeys.csv">Download CSV</a><button id="print">Print passkey cards</button></div>
    ${OV.currentRound > 0 ? '<p class="hint">A team added now starts fresh at the current round in its own territory.</p>' : ''}
  </div>
  <div class="card"><div class="tablewrap"><table>
    <tr><th>Team name</th><th>Territory</th><th>Passkey</th><th>Members (last seen)</th><th></th></tr>
    ${OV.teams.map(t => `<tr>
      <td><input value="${esc(t.name)}" data-name="${t.id}" style="width:150px"></td>
      <td><select data-terr="${t.id}" ${OV.currentRound > 0 ? 'disabled' : ''}>${META.territories.map(x => `<option value="${x.id}" ${x.id === t.territoryId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></td>
      <td><span class="mono"><b>${t.passkey}</b></span> <button class="small ghost" data-copy="${t.passkey}">Copy</button>${t.revoked ? ' <span class="badge red">revoked</span>' : ''}</td>
      <td>${t.members.map(m => `<span title="last seen ${m.lastSeen ? new Date(m.lastSeen).toLocaleTimeString() : '-'}">${esc(m.name)}</span>`).join(', ') || '<span class="muted">–</span>'}</td>
      <td class="row">
        <button class="small" data-revoke="${t.id}" data-v="${!t.revoked}">${t.revoked ? 'Restore' : 'Revoke'}</button>
        <button class="small" data-regen="${t.id}">New passkey</button>
        ${OV.currentRound === 0 ? `<button class="small danger" data-del="${t.id}">Delete</button>` : ''}
      </td></tr>`).join('') || '<tr><td colspan="5" class="muted">No teams yet.</td></tr>'}
  </table></div></div>
  <div id="cards" class="hidden"><div class="printgrid">${OV.teams.filter(t => !t.revoked).map(t => `<div class="passcard"><div class="muted">BOUNDLESS – The Chocolate Brand Challenge · ${esc(OV.room.name)}</div><h2>${esc(t.name)}</h2><div class="key">${t.passkey}</div><p>Go to <b>${esc(origin)}</b><br>Enter this passkey and your own name.</p></div>`).join('')}</div></div>`;
  $('#gen').onclick = () => act('/api/admin/passkeys', { count: Number($('#n').value) }, 'Passkeys created.');
  $('#print').onclick = () => { const w = window.open('', '_blank'); w.document.write(`<html><head><link rel="stylesheet" href="/app.css"></head><body style="padding:20px">${$('#cards').innerHTML}<script>setTimeout(()=>print(),300)<\/script></body></html>`); w.document.close(); };
  $$('[data-copy]').forEach(b => b.onclick = () => { navigator.clipboard.writeText(b.dataset.copy); toast('Copied'); });
  $$('[data-name]').forEach(i => { i.onchange = async () => { try { await api(`/api/admin/team/${i.dataset.name}`, { method: 'PATCH', body: { name: i.value } }); toast('Renamed.'); reload(); } catch (x) { toast(x.message, true); } }; });
  $$('[data-terr]').forEach(s => s.onchange = async () => { try { await api(`/api/admin/team/${s.dataset.terr}`, { method: 'PATCH', body: { territoryId: s.value } }); toast('Territory changed.'); reload(); } catch (x) { toast(x.message, true); } });
  $$('[data-revoke]').forEach(b => b.onclick = async () => { if (!confirm(b.dataset.v === 'true' ? 'Revoke this passkey? Members will be logged out and the team skipped.' : 'Restore this team?')) return; await api(`/api/admin/team/${b.dataset.revoke}`, { method: 'PATCH', body: { revoked: b.dataset.v === 'true' } }); reload(); });
  $$('[data-regen]').forEach(b => b.onclick = async () => { if (!confirm('Issue a new passkey? The old one stops working for new logins.')) return; await api(`/api/admin/team/${b.dataset.regen}`, { method: 'PATCH', body: { regeneratePasskey: true } }); reload(); });
  $$('[data-del]').forEach(b => b.onclick = async () => { if (!confirm('Delete this team?')) return; try { await api(`/api/admin/team/${b.dataset.del}`, { method: 'DELETE' }); reload(); } catch (x) { toast(x.message, true); } });
}

// ------------------------------------------------------------ submissions
async function renderSubmissions(full) {
  if (!OV.teams.length) { $('#a-submissions').innerHTML = '<div class="card muted">No teams yet.</div>'; return; }
  sel.subTeam = sel.subTeam && OV.teams.find(t => t.id === sel.subTeam) ? sel.subTeam : OV.teams[0].id;
  sel.subRound = sel.subRound || Math.max(1, OV.currentRound);
  const data = await api(`/api/admin/team/${sel.subTeam}/round/${sel.subRound}`);
  const tr = data.data;
  const show = d => `<table>
    <tr><td>Segments</td><td>${esc(nameOf(META.segments, d.primarySegment))}${d.secondarySegment ? ' + ' + esc(nameOf(META.segments, d.secondarySegment)) + ` (${d.adSplit}/${100 - d.adSplit})` : ''}</td></tr>
    <tr><td>SKU roles</td><td>${META.skus.map(k => `${esc(k.name)}: ${d.skuRoles[k.id]}${d.priceChange[k.id] ? ` (${d.priceChange[k.id] > 0 ? '+' : ''}${d.priceChange[k.id]}%)` : ''}`).join(' · ')}</td></tr>
    <tr><td>Promo</td><td>${d.promo}%</td></tr>
    <tr><td>Budget</td><td>${Object.entries(d.budget).map(([k, v]) => `${k} ${v}`).join(' · ')}</td></tr>
    <tr><td>Campaign</td><td>${esc(nameOf(META.messages, d.message))} via ${esc(nameOf(META.media, d.media))}${d.refreshCreative ? ' (new creative)' : ''} · contact ${d.engagementFreq}</td></tr>
    <tr><td>Channels</td><td>${Object.entries(d.channelSplit).map(([k, v]) => `${k} ${v}%`).join(' · ')}</td></tr>
    <tr><td>Innovation / research</td><td>${d.innovation || '–'} / ${(d.research || []).join(', ') || '–'}${d.capacityExpansion ? ' · capacity expansion' : ''}</td></tr>
    <tr><td>Production</td><td>${META.skus.map(k => `${k.id} ${d.production[k.id]}`).join(' · ')}</td></tr>
    ${Object.entries(d.notes || {}).filter(([, v]) => v).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}
  </table>`;
  $('#a-submissions').innerHTML = `
  <div class="card noprint"><div class="row">
    <label class="inline">Team <select id="st">${OV.teams.map(t => `<option value="${t.id}" ${t.id === sel.subTeam ? 'selected' : ''}>${esc(t.name)} (${t.territoryId})</option>`).join('')}</select></label>
    <label class="inline">Round <select id="sr">${[1, 2, 3, 4, 5].map(r => `<option ${r === sel.subRound ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
    <button id="srefresh" class="small">Refresh</button></div></div>
  ${!tr ? '<div class="card muted">Nothing recorded for this team and round yet.</div>' : `
  ${tr.locked ? `<div class="card"><h3>Locked team decision</h3><p class="hint">Locked by ${esc(tr.locked.by)} at ${new Date(tr.locked.at).toLocaleString()} – from ${esc(tr.locked.fromProposal)}'s proposal</p>${show(tr.locked.decision)}</div>` : '<div class="notice gold">No locked decision for this round.</div>'}
  ${tr.result ? `<div class="notice">Resolved – decision source: ${esc(tr.result.decisionSource || '')}. Business score ${num(tr.result.scores.total, 0)}.</div>` : ''}
  <h3>Individual proposals (${tr.proposals.length})</h3>
  <div class="grid g2">${tr.proposals.map(p => `<div class="proposal"><div class="section-title"><h3>${esc(p.member)}</h3><span class="badge ${p.valid ? 'green' : 'red'}">${p.valid ? 'valid' : 'errors'}</span></div><p class="hint">${new Date(p.submittedAt).toLocaleString()} · spend ${num(p.spend)} BC</p>${show(p.decision)}${p.errors.length ? `<div class="notice red">${p.errors.map(esc).join('<br>')}</div>` : ''}</div>`).join('') || '<p class="muted">None.</p>'}</div>`}`;
  $('#st').onchange = e => { sel.subTeam = e.target.value; renderSubmissions(); };
  $('#sr').onchange = e => { sel.subRound = Number(e.target.value); renderSubmissions(); };
  $('#srefresh').onclick = () => renderSubmissions();
}

// ------------------------------------------------------------ reports & ratings
async function renderReports(full) {
  const playedRounds = [1, 2, 3, 4, 5].filter(r => OV.teams.some(t => t.roundsReport[r] && t.roundsReport[r] !== null && t.roundsReport[r] !== undefined));
  if (!playedRounds.length) { $('#a-reports').innerHTML = '<div class="card muted">Reports appear here after a round is resolved.</div>'; return; }
  if (!full && $('#a-reports textarea') && document.activeElement && document.activeElement.tagName === 'TEXTAREA') return;
  sel.repRound = sel.repRound && playedRounds.includes(sel.repRound) ? sel.repRound : playedRounds[playedRounds.length - 1];
  const teams = OV.teams.filter(t => t.roundsReport[sel.repRound]);
  sel.repTeam = sel.repTeam && teams.find(t => t.id === sel.repTeam) ? sel.repTeam : (teams[0] || {}).id;
  const data = sel.repTeam ? await api(`/api/admin/team/${sel.repTeam}/round/${sel.repRound}`) : null;
  const prevData = sel.repTeam && sel.repRound > 1 ? await api(`/api/admin/team/${sel.repTeam}/round/${sel.repRound - 1}`) : null;
  const rep = data && data.data && data.data.report;
  const res = data && data.data && data.data.result;
  const prev = prevData && prevData.data && prevData.data.result ? prevData.data.result : (data ? data.dossier.baseline.report : null);
  const ratings = data && data.ratings || {};
  const provider = OV.settings.aiProvider;
  $('#a-reports').innerHTML = `
  <div class="card noprint"><div class="row">
    <label class="inline">Round <select id="rr">${playedRounds.map(r => `<option ${r === sel.repRound ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
    ${teams.map(t => `<button class="${t.id === sel.repTeam ? 'primary' : ''}" data-rt="${t.id}">${esc(t.name)} <span class="badge ${t.roundsReport[sel.repRound] === 'published' ? 'green' : 'gold'}">${t.roundsReport[sel.repRound]}</span></button>`).join('')}
    <div style="flex:1"></div><button class="gold" id="pubAll2">Publish all R${sel.repRound}</button></div></div>
  ${rep ? `<div class="grid g2">
    <div class="card"><div class="section-title"><h3>Narrative report</h3><span class="badge ${rep.status === 'published' ? 'green' : 'gold'}">${rep.status}</span></div>
      <p class="hint">Source: ${esc(rep.source)}${rep.model ? ` (${esc(rep.model)})` : ''}${rep.aiStatus === 'generating' ? ' · <b>AI drafting…</b>' : ''}${rep.aiError ? ` · <span class="down">AI error: ${esc(rep.aiError)}</span>` : ''}</p>
      <textarea id="narr" style="min-height:320px;font-family:Consolas,monospace;font-size:.85rem">${esc(rep.narrative)}</textarea>
      <label style="margin-top:8px">Facilitator note to the team (optional)</label><textarea id="anote" style="min-height:50px">${esc(rep.adminNote || '')}</textarea>
      <div class="row" style="margin-top:8px">
        <button id="ai-claude">Draft with Claude</button><button id="ai-gemini">Draft with Gemini</button><button id="tmpl">Rebuild template</button>
        <div style="flex:1"></div><button id="save">Save</button>
        <button class="${rep.status === 'published' ? '' : 'gold'}" id="pub">${rep.status === 'published' ? 'Unpublish' : 'Publish to team'}</button></div>
      <p class="hint">AI only rewrites the narrative from recorded numbers – it never changes results. Default provider: ${provider === 'gemini' ? 'Gemini' : 'Claude'}.</p>
    </div>
    <div class="card"><h3>BOUNDLESS Leadership rating – Round ${sel.repRound}</h3>
      <p class="hint">Rate the quality of thinking (1 = weak, 5 = excellent). Shown to the team with the report.</p>
      ${META.leadershipWeights.map(w => `<div style="margin-bottom:8px"><label>${esc(w.label)} <span class="muted">(${w.weight}%) – ${esc(w.evidence)}</span></label><div class="row">${[1, 2, 3, 4, 5].map(v => `<label class="inline"><input type="radio" name="lr_${w.id}" value="${v}" ${Number(ratings[w.id]) === v ? 'checked' : ''}> ${v}</label>`).join('')}</div></div>`).join('')}
      <label>Comment</label><textarea id="lr_comment">${esc(ratings.comment || '')}</textarea>
      <div class="row end"><button class="primary" id="saverating">Save rating</button></div>
      <h4 style="margin-top:14px">Preview</h4><div id="prev" style="max-height:360px;overflow:auto;border:1px solid var(--line);border-radius:8px;padding:10px">${md(rep.narrative)}</div>
    </div>
  </div>
  ${res ? `<h2>Numeric report – ${esc(data.team.name)}, round ${sel.repRound}</h2>${renderReport(META, res, prev, null)}` : ''}` : '<div class="card muted">No report.</div>'}`;
  $('#rr').onchange = e => { sel.repRound = Number(e.target.value); renderReports(true); };
  $$('[data-rt]').forEach(b => b.onclick = () => { sel.repTeam = b.dataset.rt; renderReports(true); });
  $('#pubAll2').onclick = () => { if (confirm(`Publish every round ${sel.repRound} report?`)) act('/api/admin/reports/publish-all', { round: sel.repRound }, 'Published.'); };
  if (!rep) return;
  const base = `/api/admin/report/${sel.repTeam}/${sel.repRound}`;
  $('#narr').oninput = () => { $('#prev').innerHTML = md($('#narr').value); };
  const save = async () => { await api(base, { method: 'PUT', body: { narrative: $('#narr').value, adminNote: $('#anote').value } }); };
  $('#save').onclick = async () => { try { await save(); toast('Saved.'); reload(); } catch (x) { toast(x.message, true); } };
  $('#pub').onclick = async () => { try { if (rep.status !== 'published') await save(); await act(base + '/publish', { unpublish: rep.status === 'published' }, rep.status === 'published' ? 'Unpublished.' : 'Published to team.'); } catch { } };
  const gen = p => async () => { toast(`Asking ${p === 'gemini' ? 'Gemini' : 'Claude'} for a draft…`); try { await api(base + '/generate', { body: { provider: p } }); toast('AI draft ready – review before publishing.'); renderReports(true); } catch (x) { toast(x.message, true); } };
  $('#ai-claude').onclick = gen('claude'); $('#ai-gemini').onclick = gen('gemini');
  $('#tmpl').onclick = async () => { if (!confirm('Replace the narrative with the standard template draft?')) return; await api(base + '/template', { body: {} }); renderReports(true); };
  $('#saverating').onclick = async () => {
    const r = {}; for (const w of META.leadershipWeights) { const c = $(`input[name=lr_${w.id}]:checked`); if (c) r[w.id] = Number(c.value); }
    r.comment = $('#lr_comment').value;
    try { const o = await api(`/api/admin/ratings/${sel.repTeam}/${sel.repRound}`, { body: { ratings: r } }); toast(`Saved. Leadership score now ${o.leadership ?? '–'}.`); reload(); } catch (x) { toast(x.message, true); }
  };
}

// ------------------------------------------------------------ leaderboard
function renderLeaderboard() {
  const L = OV.leaderboard;
  $('#a-leaderboard').innerHTML = `
  <div class="card"><h2>Leaderboard – ${esc(OV.room.name)}</h2>
    <p class="muted">Two separate awards. <b>Business Performance</b> is cumulative and normalised to each team's own territory baseline. <b>BOUNDLESS Leadership</b> is the average of facilitator ratings. Teams do not compete for the same consumers.</p>
    <div class="tablewrap"><table>
    <tr><th>#</th><th>Team</th><th>Terr.</th><th class="num">Business</th><th class="num">Leadership</th><th class="num">Growth vs trend</th><th class="num">Share</th><th class="num">Net revenue</th><th class="num">Op. result</th><th class="num">Cash</th>${META.businessWeights.map(w => `<th class="num" title="${esc(w.label)}">${esc(w.label.split(' ')[0])}</th>`).join('')}</tr>
    ${L.map((t, i) => `<tr><td>${i + 1}</td><td><b>${esc(t.team)}</b></td><td>${t.territory}</td><td class="num"><b>${t.business == null ? '–' : num(t.business, 0)}</b></td><td class="num">${t.leadership == null ? '–' : num(t.leadership, 0)}</td>
      <td class="num">${t.growth == null ? '–' : signed(t.growth * 100, x => num(x, 1)) + '%'}</td><td class="num">${pct(t.share)}</td><td class="num">${num(t.netRevenue)}</td><td class="num">${num(t.operatingResult)}</td><td class="num">${num(t.cash)}</td>
      ${META.businessWeights.map(w => `<td class="num">${t.parts ? num(t.parts[w.id], 0) : '–'}</td>`).join('')}</tr>`).join('')}
    </table></div></div>
  <div class="card"><h3>Business score by team</h3>${barList(L.filter(t => t.business != null).map(t => ({ label: `${t.team} (${t.territory})`, value: t.business })), { fmt: v => num(v, 0) })}</div>`;
}

// ------------------------------------------------------------ settings
function renderSettings(full) {
  if (!full && $('#a-settings input')) return;
  const s = OV.settings;
  $('#a-settings').innerHTML = `
  <div class="grid g2">
  <div class="card"><h2>AI report writer</h2>
    <p class="muted">AI drafts the narrative only, from recorded results. Numbers always come from the engine. Keys are stored on the server and never sent to players.</p>
    <div class="stack">
      <div><label>Default provider</label><select id="prov"><option value="claude" ${s.aiProvider === 'claude' ? 'selected' : ''}>Claude (Anthropic)</option><option value="gemini" ${s.aiProvider === 'gemini' ? 'selected' : ''}>Gemini (Google)</option></select></div>
      <div><label>Claude API key ${s.claudeKeyFromEnv ? '<span class="badge green">set on server</span>' : ''}</label><input id="ck" type="password" placeholder="${s.claudeKey || 'sk-ant-…'}" style="width:100%"></div>
      <div><label>Claude model</label><input id="cm" value="${esc(s.claudeModel)}"></div>
      <div><label>Gemini API key ${s.geminiKeyFromEnv ? '<span class="badge green">set on server</span>' : ''}</label><input id="gk" type="password" placeholder="${s.geminiKey || 'AIza…'}" style="width:100%"></div>
      <div><label>Gemini model</label><input id="gm" value="${esc(s.geminiModel)}"></div>
      <label class="inline"><input type="checkbox" id="auto" ${s.autoDraftOnResolve ? 'checked' : ''}> Draft every report with AI automatically when a round is resolved</label>
      <div class="row"><button class="primary" id="saveai">Save</button><button id="testc">Test Claude</button><button id="testg">Test Gemini</button></div>
    </div></div>
  <div class="card"><h2>Game</h2><div class="stack">
    <div><label>Game name</label><input id="gname" value="${esc(s.gameName)}" style="width:100%"></div>
    <label class="inline"><input type="checkbox" id="slb" ${s.showLeaderboard ? 'checked' : ''}> Show leaderboard (published rounds only) to players</label>
    <div class="row"><button class="primary" id="savegame">Save</button></div>
    <h3 style="margin-top:12px">Export this room</h3>
    <div class="row"><a class="btn" href="/api/admin/export.csv">Results CSV</a><a class="btn" href="/api/admin/export">Full audit JSON</a><a class="btn" href="/api/admin/passkeys.csv">Passkeys CSV</a></div>
    <h3 style="margin-top:12px">Reset this room</h3>
    <p class="hint">Deletes this room's teams, passkeys, decisions and results. Other rooms are not touched. Settings and keys are kept. Export first.</p>
    <div class="row"><input id="rst" placeholder="Type RESET"><button class="danger" id="reset">Reset ${esc(OV.room.name)}</button></div>
  </div></div></div>
  <div class="grid g2">
  <div class="card"><h2>Rooms</h2>
    <p class="muted">Each room is a separate game on this server: its own passkeys, rounds, timer, reports and leaderboard. Players are taken to the right room by their passkey. Pick the room you are running from the <b>Room</b> menu at the top. Two facilitators can run two rooms at the same time from two laptops.</p>
    <div class="row"><label class="inline">Name of this room <input id="rname" value="${esc(OV.room.name)}" style="width:220px"></label><button id="saverename">Rename</button></div>
    <table style="margin-top:10px"><tr><th>Room</th><th>Round</th><th class="num">Teams</th><th></th></tr>
    ${OV.rooms.map(r => `<tr><td><b>${esc(r.name)}</b>${r.id === OV.room.id ? ' <span class="badge teal">you are here</span>' : ''}</td><td>${r.currentRound}/5 · ${esc(STATUS[r.status])}</td><td class="num">${r.teams}</td><td>${OV.rooms.length > 1 && r.currentRound === 0 ? `<button class="small danger" data-delroom="${r.id}">Delete</button>` : ''}</td></tr>`).join('')}
    </table></div>
  <div class="card"><h2>Backup & restore (all rooms)</h2>
    <p class="muted">${OV.storage === 'database' ? 'Records are saved <b>in the database</b>, so they survive server restarts.' : 'Records are saved <b>in files on this server</b>. On a host that wipes its disk on restart (such as the free tier of Render), download a backup after every round.'} A backup holds every room, team, decision, report and rating. API keys are left out.</p>
    <div class="row"><a class="btn primary" href="/api/admin/backup">Download full backup</a></div>
    <h3 style="margin-top:12px">Restore from a backup</h3>
    <p class="hint">Rooms in the file replace rooms with the same id on this server. Other rooms are kept.</p>
    <div class="row"><input type="file" id="rfile" accept=".json,application/json"><input id="rconf" placeholder="Type RESTORE" style="width:130px"><button class="danger" id="restore">Restore</button></div>
  </div></div>`;
  $('#saveai').onclick = async () => {
    const body = { aiProvider: $('#prov').value, claudeModel: $('#cm').value, geminiModel: $('#gm').value, autoDraftOnResolve: $('#auto').checked };
    if ($('#ck').value) body.claudeKey = $('#ck').value; if ($('#gk').value) body.geminiKey = $('#gk').value;
    await act('/api/admin/settings', body, 'AI settings saved.'); renderSettings(true);
  };
  const test = p => async () => { toast(`Testing ${p}…`); try { const o = await api('/api/admin/settings/test', { body: { provider: p } }); toast(`${p} OK (${o.model}): ${o.reply}`); } catch (x) { toast(x.message, true); } };
  $('#testc').onclick = test('claude'); $('#testg').onclick = test('gemini');
  $('#savegame').onclick = () => act('/api/admin/settings', { gameName: $('#gname').value, showLeaderboard: $('#slb').checked }, 'Saved.');
  $('#reset').onclick = async () => { if (!confirm(`Really reset ${OV.room.name}? This cannot be undone. Other rooms are not affected.`)) return; await act('/api/admin/reset', { confirm: $('#rst').value }, 'Room reset.'); };
  $('#saverename').onclick = async () => { try { await api('/api/admin/room', { method: 'PATCH', body: { name: $('#rname').value } }); toast('Room renamed.'); await reload(); } catch (x) { toast(x.message, true); } };
  $$('[data-delroom]').forEach(b => b.onclick = async () => {
    if (!confirm('Delete this room and its passkeys? Only rooms where no round has been opened can be deleted.')) return;
    try { await api(`/api/admin/rooms/${b.dataset.delroom}`, { method: 'DELETE' }); toast('Room deleted.'); await reload(); renderSettings(true); } catch (x) { toast(x.message, true); }
  });
  $('#restore').onclick = async () => {
    const f = $('#rfile').files[0];
    if (!f) return toast('Choose a backup file first.', true);
    if (!confirm('Restore from this backup? Rooms in the file replace rooms with the same id on this server.')) return;
    try {
      const backup = JSON.parse(await f.text());
      const o = await api('/api/admin/restore', { body: { backup, confirm: $('#rconf').value } });
      toast(`Restored: ${o.restored.join(', ')}`); await reload(); renderSettings(true);
    } catch (x) { toast(x.message, true); }
  };
}

start();
