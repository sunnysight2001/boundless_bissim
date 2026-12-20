// Facilitator console: run the quarters, review ideas and reports, play films, record, settings.
let S = null, META = null, tab = 'game', editing = false;
const PHASE = { setup: 'Not started', decide: 'Teams deciding', pulse: 'Mid-quarter pulse', review: 'Reviewing reports', published: 'Reports published' };

async function load() {
  try { S = await api('GET', '/api/admin/state'); } catch (e) { if (e.status === 401) return loginView(); toast(e.message, true); return; }
  META = META || await api('GET', '/api/meta');
  $('#out').classList.remove('hidden');
  renderRoomMenu();
  $('#status').textContent = S.quarter ? `Q${S.quarter} · ${PHASE[S.phase]}` : 'Setup';
  if (!editing) render();
}
setInterval(() => { if (S && !editing && document.visibilityState === 'visible') load(); }, 5000);
$('#out').onclick = async () => { await api('POST', '/api/admin/logout'); location.reload(); };

// Rooms: each room is a separate game on the same server, with its own players, passkeys and scores.
function renderRoomMenu() {
  $('#roombox').classList.remove('hidden');
  const sel = $('#room');
  if (document.activeElement !== sel) sel.replaceChildren(...S.rooms.map(r => h('option', { value: r.id, selected: r.id === S.roomInfo.id }, `${r.name} · ${r.quarter ? `Q${r.quarter}` : 'setup'} · ${r.players} players`)));
  document.title = `BOUNDLESS – ${S.roomInfo.name}`;
}
$('#room').onchange = async e => { try { await api('POST', '/api/admin/rooms/select', { roomId: e.target.value }); editing = false; await load(); toast(`Now working in ${S.roomInfo.name}`); } catch (err) { toast(err.message, true); } };
$('#newroom').onclick = async () => {
  const name = prompt('Name the new room (for example "Room B – Hall 2"). It starts empty, with its own players and scores.');
  if (!name) return;
  try { await api('POST', '/api/admin/rooms', { name }); editing = false; await load(); toast(`Created ${name}. Add its players in the Players tab.`); } catch (err) { toast(err.message, true); }
};
const act = (label, fn, cls = 'gold') => h('button', { class: cls, onclick: async e => { const b = e.currentTarget; b.disabled = true; const t = b.textContent; b.textContent = '…working'; try { await fn(); } catch (err) { toast(err.message, true); } finally { b.disabled = false; b.textContent = t; load(); } } }, label);

function loginView() {
  $('#main').replaceChildren(h('form', { class: 'card', style: { maxWidth: '420px', margin: '60px auto' }, onsubmit: async e => { e.preventDefault(); try { await api('POST', '/api/admin/login', { password: $('#pw').value }); load(); } catch (err) { toast(err.message, true); } } },
    h('h2', {}, 'Facilitator login'), h('label', { for: 'pw' }, 'Admin password'), h('input', { id: 'pw', type: 'password', autocomplete: 'current-password' }), h('p'), h('button', { class: 'gold' }, 'Log in')));
}

function render() {
  const tabs = [['game', 'Run the game'], ['reports', 'Reports'], ['year', 'Year & films'], ['teams', 'Players'], ['settings', 'Settings'], ['log', 'Log']];
  $('#tabs').replaceChildren(...tabs.map(([id, t]) => h('button', { class: tab === id ? 'on' : '', onclick: () => { tab = id; editing = false; render(); } }, t)));
  const m = $('#main'); m.replaceChildren();
  ({ game: viewGame, reports: viewReports, year: viewYear, teams: viewTeams, settings: viewSettings, log: viewLog })[tab](m);
}

// ----------------------------------------------------------------------------- run the game
function nextAction() {
  const q = S.quarter, p = S.phase;
  if (!S.teams.length) return [h('p', {}, 'Add teams first (Teams tab).')];
  if (q === 0) return [h('p', {}, 'Teams can log in and explore their towns. Start Quarter 1 when you have briefed the room.'), act('▶ Start Quarter 1', () => api('POST', '/api/admin/quarter/start', { minutes: Number($('#mins').value) || 0 })), minutes()];
  if (p === 'decide') {
    const locked = S.teams.filter(t => t.locked).length;
    const btns = [h('p', {}, `${locked} of ${S.teams.length} players locked. Players who do not lock get their latest draft (or last quarter's plan).`)];
    if (q >= 2) btns.push(act('⏸ Close decisions and open the mid-quarter pulse', () => api('POST', '/api/admin/quarter/pulse')), act('Skip the pulse and resolve', () => confirm('Resolve without a pulse?') && api('POST', '/api/admin/quarter/resolve', { skipPulse: true }), 'ghost'));
    else btns.push(act('✓ Close decisions and resolve Q1', () => confirm('Close decisions and calculate results?') && api('POST', '/api/admin/quarter/resolve', {})));
    btns.push(h('div', { class: 'rm' }, h('b', {}, '📣 Play the Regional Manager. '), 'Ask locked teams for more: accepting raises their target and unlocks a bigger coin budget; pushing back needs a reason.',
      h('div', { class: 'row', style: { marginTop: '6px' } }, act('Challenge every locked player: +5 points', async () => { const r = await api('POST', '/api/admin/challenge-all', { plus: 5 }); toast(`${r.count} players challenged`); }, 'ghost small'))));
    btns.push(h('div', { class: 'row', style: { marginTop: '8px' } }, minutes(), act('Set timer', () => api('POST', '/api/admin/deadline', { minutes: Number($('#mins').value) || 0 }), 'ghost small'), act('+5 min', () => api('POST', '/api/admin/deadline/extend', { minutes: 5 }), 'ghost small')));
    return btns;
  }
  if (p === 'pulse') return [h('p', {}, `${S.teams.filter(t => t.pulse).length} of ${S.teams.length} teams have made their pulse choice.`), act('✓ Close the quarter and resolve', () => confirm('Close the quarter?') && api('POST', '/api/admin/quarter/resolve', {}))];
  if (p === 'review') {
    const all = S.teams.filter(t => !t.revoked && t.reports[q]), ready = all.filter(t => t.reports[q].status !== 'drafting'), drafting = ready.length < all.length;
    const fromClaude = ready.filter(t => t.reports[q].source === 'claude').length;
    const publish = async force => { const r = await api('POST', '/api/admin/quarter/publish', force ? { force: true } : {}); if (r.voiceErrors.length) toast('Published. Voice problems: ' + r.voiceErrors[0], true); else toast('Published'); };
    return [h('p', {}, h('b', {}, `Reports ready: ${ready.length} of ${all.length}`), ready.length ? ` (${fromClaude} written by Claude, ${ready.length - fromClaude} template text)` : '', '. ',
        drafting ? 'Claude is writing the rest. Usually about a minute.' : 'Check the reports in the Reports tab, then publish. Publishing creates the Sarvam voice (about a minute).'),
      act('↻ Re-run results (after an idea override)', () => api('POST', '/api/admin/quarter/resolve', { skipPulse: true }), 'ghost'),
      drafting ? act('📣 Publish now (template text for the rest)', () => confirm(`${all.length - ready.length} report(s) are still being written. Publish now with the built-in text for those? You can ask Claude to rewrite them afterwards in the Reports tab.`) && publish(true), 'ghost') : act('📣 Publish reports to teams', () => publish(false))];
  }
  if (p === 'published') {
    const items = [h('div', { class: 'row' }, h('a', { class: 'btn teal', href: `/show.html?kind=room&q=${q}`, target: '_blank' }, '▶ Play the whole-room report'), h('a', { class: 'btn gold', href: `/composite.html?q=${q}`, target: '_blank' }, '📋 Composite report'), q < 4 ? act(`▶ Start Quarter ${q + 1}`, () => api('POST', '/api/admin/quarter/start', { minutes: Number($('#mins').value) || 0 })) : act('Go to Year & films', async () => { tab = 'year'; }, 'gold'), q < 4 ? minutes() : null)];
    return items;
  }
  return [];
}
const minutes = () => h('span', { class: 'row small' }, 'Timer (min)', h('input', { id: 'mins', type: 'number', min: 0, value: 20, style: { width: '80px' } }));

function viewGame(m) {
  m.append(h('div', { class: 'card' }, h('div', { class: 'row' }, h('h2', { class: 'grow' }, S.quarter ? `Quarter ${S.quarter} – ${PHASE[S.phase]}` : 'Ready to start'), S.deadline ? h('span', { class: 'pill gold' }, `Timer ends ${new Date(S.deadline).toLocaleTimeString()}`) : null), nextAction()));
  m.append(h('div', { class: 'card', style: { marginTop: '14px', overflowX: 'auto' } }, h('h3', {}, 'Players'),
    h('table', { class: 't' }, h('tr', {}, ['Player', 'Town', 'Logged in as', 'Status', 'Target', 'Big idea (AI judgement)'].map(x => h('th', {}, x))),
      S.teams.map(t => h('tr', {},
        h('td', {}, h('b', {}, t.name), t.revoked ? h('span', { class: 'pill bad' }, 'revoked') : null), h('td', {}, t.town), h('td', { class: 'small' }, t.members.map(x => x.name).join(', ') || '—'),
        h('td', {}, t.locked ? h('span', { class: 'pill good' }, `🔒 ${t.fallback ? 'auto' : t.locked.by}`) : h('span', { class: 'pill' }, t.proposals ? 'drafting' : 'not started'), S.phase === 'pulse' ? h('div', { class: 'tiny' }, t.pulse ? (t.pulse.change ? 'adjusted' : 'kept plan') : 'pulse pending') : null),
        h('td', {}, t.locked ? spct(t.locked.decision.target / 100) : '—', challengeCell(t)),
        h('td', { class: 'small', style: { maxWidth: '360px' } }, t.locked ? ideaCell(t) : '—'),
        )))));
  if (S.leaderboard.some(r => r.score != null)) m.append(h('div', { class: 'card', style: { marginTop: '14px' } }, h('div', { class: 'row' }, h('h3', { class: 'grow' }, 'Leaderboard (year so far)'),
    h('label', { class: 'row small' }, h('input', { type: 'checkbox', checked: S.settings.showLeaderboard, style: { width: 'auto' }, onchange: async e => { await api('POST', '/api/admin/leaderboard', { show: e.target.checked }); toast(e.target.checked ? 'Teams can see the leaderboard' : 'Leaderboard hidden'); } }), 'Show to teams')),
    h('button', { class: 'gold small', onclick: () => window.open('/show.html?kind=race', '_blank') }, '▶ Show the race on the big screen'),
    h('div', { class: 'grid two-col', style: { marginTop: '10px' } },
      hbars(S.leaderboard.filter(r => r.score != null).map(r => ({ label: r.team, value: r.score, color: teamColor(r), note: `${r.town}, ${r.pctPar}% of par, ${r.targetsKept} of ${r.quarters} targets kept` })), { max: 100, fmt: v => v.toFixed(1) }),
      roadTo2X(S.leaderboard.filter(r => r.score != null)))));
}
function challengeCell(t) {
  const c = t.challenge;
  if (c) return h('div', { class: 'tiny', style: { marginTop: '4px', maxWidth: '200px' } }, `📣 asked +${c.ask}%: `,
    h('b', {}, { open: 'waiting', accepted: 'accepted ✓', declined: 'pushed back' }[c.status]), c.reason ? h('div', { class: 'muted' }, `“${c.reason}”`) : null,
    c.visit ? h('div', { class: 'muted' }, `🤝 ${c.visitName} · ${(META.rmPerks.find(p => p.id === c.perk) || {}).icon || ''} ${(META.rmPerks.find(p => p.id === c.perk) || {}).name || ''}`) : null);
  if (S.phase !== 'decide' || !t.locked || t.locked.decision.target >= META.targetMax) return null;
  const inp = h('input', { type: 'number', min: t.locked.decision.target + 1, max: META.targetMax, value: Math.min(META.targetMax, t.locked.decision.target + 10), style: { width: '64px', padding: '4px' }, onfocus: () => { editing = true; } });
  return h('div', { class: 'row', style: { marginTop: '4px', gap: '4px' } }, inp, h('button', { class: 'ghost small', onclick: async () => { try { await api('POST', `/api/admin/challenge/${t.id}`, { ask: Number(inp.value) }); editing = false; toast(`${t.name} challenged to +${inp.value}%`); await load(); } catch (e) { toast(e.message, true); } } }, '📣 Challenge'));
}
function ideaCell(t) {
  const d = t.locked.decision, i = t.idea || {};
  const sel = h('select', { style: { width: 'auto', padding: '4px' } }, Object.entries(META.ideaTypes).map(([k, v]) => h('option', { value: k, selected: i.type === k }, v.name)));
  const fit = h('input', { type: 'number', min: 0, max: 1, step: 0.1, value: i.fit ?? 0, style: { width: '70px', padding: '4px' } });
  return h('div', {}, h('div', {}, (d.idea || '—').slice(0, 160)),
    i.pending ? h('div', { class: 'pill' }, 'Claude is judging…') : h('div', { class: 'tiny muted' }, `${(META.ideaTypes[i.type] || {}).name || '?'} · fit ${i.fit ?? 0}${i.override ? ' · overridden' : i.source === 'template' ? ' · keyword judge' : ''}${i.summary ? ' · ' + i.summary : ''}`),
    ['decide', 'pulse', 'review'].includes(S.phase) ? h('div', { class: 'row', style: { gap: '4px', marginTop: '4px' }, onfocusin: () => { editing = true; }, onfocusout: () => { editing = false; } }, sel, fit,
      act('Override', () => api('POST', `/api/admin/idea/${t.id}`, { type: sel.value, fit: Number(fit.value) }), 'ghost small'),
      S.phase !== 'review' ? act('Re-judge', () => api('POST', `/api/admin/idea/${t.id}/rejudge`), 'ghost small') : null) : null);
}

// ----------------------------------------------------------------------------- reports
let repQ = null;
function viewReports(m) {
  const qsDone = [...new Set(S.teams.flatMap(t => Object.keys(t.reports).map(Number)))].sort();
  if (!qsDone.length) return m.append(h('p', { class: 'card' }, 'Reports appear here after a quarter is resolved.'));
  repQ = repQ && qsDone.includes(repQ) ? repQ : qsDone[qsDone.length - 1];
  m.append(h('div', { class: 'row' }, h('h2', { class: 'grow' }, 'Quarter reports'), qsDone.map(q => h('button', { class: q === repQ ? '' : 'ghost', onclick: () => { repQ = q; render(); } }, `Q${q}`)),
    h('a', { class: 'btn gold', href: `/composite.html?q=${repQ}`, target: '_blank' }, '📋 Composite report: all players'),
    h('a', { class: 'btn teal', href: `/show.html?kind=room&q=${repQ}`, target: '_blank' }, '▶ Whole-room video')));
  m.append(h('p', { class: 'small muted' }, 'Composite report: every player side by side, patterns across the room, printable. Each player card below has “Full report”: exactly what that player sees.'));
  const room = S.room[repQ];
  if (room) m.append(roomEditor(room));
  S.teams.forEach(t => { const r = t.reports[repQ]; if (r) m.append(reportEditor(t, r)); });
}
function reportEditor(t, r) {
  if (r.status === 'drafting') return h('div', { class: 'card', style: { marginTop: '14px' } }, h('b', {}, t.name), ' – Claude is writing…');
  const head = h('input', { value: r.headline || '' });
  const areas = (r.scenes || []).map((s, i) => h('textarea', { style: { minHeight: '70px' } }, s));
  const names = ['1 · The quarter in one line', '2 · The target', '3 · The numbers', '4 · Customers and their voice', '5 · Activities', '6 · News and big idea', '7 · Coach’s corner'];
  const clips = (r.clips || []).filter(Boolean).length;
  return h('div', { class: 'card', style: { marginTop: '14px' }, onfocusin: () => { editing = true; } },
    h('div', { class: 'row' }, h('h3', { class: 'grow' }, t.name, ' ', h('span', { class: `pill ${r.status === 'published' ? 'good' : 'gold'}` }, r.status), ' ', h('span', { class: 'pill' }, r.source === 'claude' ? 'written by Claude' : 'template text'), ' ', h('span', { class: 'pill teal' }, clips ? `🔊 ${clips}/5 clips` : 'no voice yet')),
      h('a', { class: 'btn ghost small', href: `/show.html?kind=quarter&q=${repQ}&team=${t.id}`, target: '_blank' }, '▶ Full report')),
    r.aiError ? h('div', { class: 'pill bad' }, `Claude: ${r.aiError}`) : null, r.voiceError ? h('div', { class: 'pill bad' }, `Voice: ${r.voiceError}`) : null,
    h('label', {}, 'Headline'), head, areas.map((a, i) => [h('label', {}, names[i]), a]),
    h('div', { class: 'row', style: { marginTop: '10px' } },
      act('Save edits', async () => { await api('POST', `/api/admin/report/${t.id}/${repQ}`, { headline: head.value, scenes: areas.map(a => a.value) }); editing = false; toast('Saved. Voice will be re-made.'); }),
      act('🔊 Make voice now', async () => { await api('POST', `/api/admin/report/${t.id}/${repQ}`, { headline: head.value, scenes: areas.map(a => a.value) }); const v = await api('POST', `/api/admin/report/${t.id}/${repQ}/voice`); editing = false; toast(v.ok ? 'Voice ready' : v.error, !v.ok); }, 'teal'),
      act('↻ Ask Claude to rewrite', async () => { await api('POST', `/api/admin/report/${t.id}/${repQ}/redraft`); editing = false; }, 'ghost')));
}
function roomEditor(room) {
  const pats = (room.patterns || []).map(p => h('input', { value: p })), qs = (room.questions || []).map(p => h('input', { value: p }));
  return h('div', { class: 'card', style: { marginTop: '14px', background: 'var(--teal-2)' }, onfocusin: () => { editing = true; } }, h('h3', {}, 'Whole room: patterns and debrief questions'),
    h('label', {}, 'Patterns'), pats, h('label', {}, 'Questions'), qs,
    h('div', { class: 'row', style: { marginTop: '10px' } }, act('Save', async () => { await api('POST', `/api/admin/room/${repQ}`, { patterns: pats.map(x => x.value), questions: qs.map(x => x.value) }); editing = false; }), act('↻ Ask Claude again', async () => { await api('POST', `/api/admin/room/${repQ}`, { redraft: true }); editing = false; }, 'ghost')));
}

// ----------------------------------------------------------------------------- year
function viewYear(m) {
  const ready = S.quarter === 4 && S.phase === 'published';
  m.append(h('div', { class: 'card' }, h('h2', {}, 'Year-in-review films and Leader Profiles'),
    h('p', {}, ready ? 'Draft all films and profiles, check the text, make the voice, then publish to each team. Record each film to keep it as a video file.' : 'Available after Q4 is published.'),
    ready ? act(S.teams.some(t => t.film) ? '↻ Re-draft everything with Claude' : '✍ Draft all films and profiles', () => api('POST', '/api/admin/year/draft', {})) : null,
    h('p', { class: 'small muted' }, 'To record: open a film, press ⏺ Record video, choose “This tab” and tick “Share tab audio”. The video downloads when the film ends (about 3 minutes). Use Chrome or Edge.')));
  if (S.roomFilm) m.append(filmEditor({ id: 'room', name: 'Whole room – the year', film: S.roomFilm }, true));
  S.teams.filter(t => t.film).forEach(t => m.append(filmEditor(t)));
}
function filmEditor(t, room) {
  const f = t.film; const head = h('input', { value: f.headline || '' });
  const areas = f.scenes.map(s => h('textarea', { style: { minHeight: '70px' } }, s));
  const str = !room ? f.profile.strengths.map(x => h('input', { value: x })) : [], wo = !room ? f.profile.watchouts.map(x => h('input', { value: x })) : [];
  const body = () => ({ headline: head.value, scenes: areas.map(a => a.value), ...(room ? {} : { profile: { strengths: str.map(x => x.value), watchouts: wo.map(x => x.value) } }) });
  const clips = (f.clips || []).filter(Boolean).length;
  return h('div', { class: 'card', style: { marginTop: '14px' }, onfocusin: () => { editing = true; } },
    h('div', { class: 'row' }, h('h3', { class: 'grow' }, t.name, ' ', h('span', { class: `pill ${f.status === 'published' ? 'good' : 'gold'}` }, room ? 'for the main screen' : f.status), ' ', h('span', { class: 'pill teal' }, clips ? `🔊 ${clips}/5 clips` : 'no voice yet')),
      h('a', { class: 'btn teal small', href: room ? '/show.html?kind=roomfilm' : `/show.html?kind=film&team=${t.id}`, target: '_blank' }, '▶ Play / ⏺ Record'),
      !room ? h('a', { class: 'btn ghost small', href: `/profile.html?team=${t.id}`, target: '_blank' }, '🖨 Profile') : null),
    f.voiceError ? h('div', { class: 'pill bad' }, `Voice: ${f.voiceError}`) : null,
    h('label', {}, 'Headline'), head, areas.map((a, i) => [h('label', {}, `Scene ${i + 1}`), a]),
    !room ? [h('label', {}, 'Profile strengths'), str, h('label', {}, 'Profile watch-outs'), wo] : null,
    h('div', { class: 'row', style: { marginTop: '10px' } },
      act('Save', async () => { await api('POST', `/api/admin/film/${t.id}`, body()); editing = false; toast('Saved'); }),
      act('🔊 Save and make voice', async () => { const r = await api('POST', `/api/admin/film/${t.id}`, { ...body(), voice: true }); editing = false; toast(r.voiceError || 'Voice ready', !!r.voiceError); }, 'teal'),
      !room ? act(f.status === 'published' ? 'Published ✓' : '📣 Publish to team', async () => { await api('POST', `/api/admin/film/${t.id}`, { ...body(), publish: true }); editing = false; }, 'ghost') : null,
      !room ? act('↻ Claude rewrite', async () => { await api('POST', '/api/admin/year/draft', { teamId: t.id }); editing = false; }, 'ghost') : null));
}

// ----------------------------------------------------------------------------- teams
function viewTeams(m) {
  const names = h('textarea', { placeholder: 'One name per line, e.g.\nAsha Rao\nVikram Singh', style: { minHeight: '110px' } });
  const count = id => S.teams.filter(x => x.townId === id && !x.revoked).length;
  const town = h('select', {}, h('option', { value: '' }, 'Spread players across towns'), META.towns.map(t => h('option', { value: t.id }, `${t.name} – ${t.character} (${count(t.id)} players)`)));
  if (!S.quarter) m.append(h('div', { class: 'card', onfocusin: () => { editing = true; } }, h('h3', {}, 'Add players'),
    h('p', { class: 'small muted' }, 'Each player runs their own copy of a town and gets their own passkey. Several players can share a town: they face exactly the same market, so their reports compare them fairly.'),
    h('div', { class: 'row', style: { alignItems: 'flex-start' } }, h('div', { class: 'grow' }, names), h('div', { class: 'grow' }, town,
      act('Add players', async () => { const list = names.value.split('\n').map(x => x.trim()).filter(Boolean); for (const n of list) await api('POST', '/api/admin/teams', { name: n, townId: town.value || undefined }); toast(`${list.length} players added`); editing = false; })))));
  m.append(h('div', { class: 'grid g2', style: { marginTop: '14px' } }, S.teams.map(t => h('div', { class: 'card' },
    h('div', { class: 'row' }, h('h3', { class: 'grow' }, t.name), t.revoked ? h('span', { class: 'pill bad' }, 'revoked') : null),
    h('div', { class: 'serif', style: { fontSize: '30px', letterSpacing: '.05em' } }, t.passkey), h('div', { class: 'small muted' }, `${t.town} · ${t.members.length} members: ${t.members.map(x => x.name).join(', ')}`),
    !S.quarter ? h('select', { onchange: e => api('POST', `/api/admin/teams/${t.id}`, { townId: e.target.value }).then(load, err => toast(err.message, true)) }, META.towns.map(x => h('option', { value: x.id, selected: x.id === t.townId }, x.name))) : null,
    h('div', { class: 'row', style: { marginTop: '10px' } },
      act('Rename', async () => { const n = prompt('New name', t.name); if (n) await api('POST', `/api/admin/teams/${t.id}`, { name: n }); }, 'ghost small'),
      act('New passkey', async () => { if (confirm('Make a new passkey? The old one stops working.')) await api('POST', `/api/admin/teams/${t.id}`, { newPasskey: true }); }, 'ghost small'),
      act(t.revoked ? 'Restore' : 'Revoke', () => api('POST', `/api/admin/teams/${t.id}`, { revoked: !t.revoked }), 'ghost small'),
      !S.quarter ? act('Delete', async () => { if (confirm(`Delete ${t.name}?`)) await api('DELETE', `/api/admin/teams/${t.id}`); }, 'danger small') : null)))));
  m.append(h('p', { class: 'small muted', style: { marginTop: '14px' } }, 'Teams log in at the home page with their passkey and their own name. Towns can be changed until Quarter 1 starts. Tip: let teams draw towns from sealed envelopes and set them here.'));
}

// ----------------------------------------------------------------------------- settings
function viewSettings(m) {
  const st = S.settings; const f = {};
  const field = (k, label, attrs = {}) => [h('label', {}, label), f[k] = h('input', { value: st[k] ?? '', ...attrs })];
  m.append(h('div', { class: 'grid g2', onfocusin: () => { editing = true; } },
    h('div', { class: 'card' }, h('h3', {}, 'Claude (reports and big ideas)'),
      h('p', { class: 'small' }, st.hasClaudeKey ? h('span', { class: 'pill good' }, 'Key set on the server') : h('span', { class: 'pill bad' }, 'No key: template text is used')),
      h('p', { class: 'tiny muted' }, 'The key is set on the server only: in Render, Environment → ANTHROPIC_API_KEY.'),
      field('claudeModel', 'Report model'), field('ideaModel', 'Idea-judging model'),
      h('div', { class: 'row', style: { marginTop: '10px' } }, act('Test Claude', async () => { await api('POST', '/api/admin/test-claude'); toast('Claude is connected'); }, 'ghost'))),
    h('div', { class: 'card' }, h('h3', {}, 'Sarvam (voice)'),
      h('p', { class: 'small' }, st.hasSarvamKey ? h('span', { class: 'pill good' }, 'Key set on the server') : h('span', { class: 'pill bad' }, 'No key: reports play with captions only')),
      h('p', { class: 'tiny muted' }, 'The key is set on the server only: in Render, Environment → SARVAM_API_KEY.'),
      field('sarvamModel', 'Voice model (bulbul:v3)'), field('sarvamSpeaker', 'Speaker (e.g. priya, kavya, rahul, aditya)'), field('sarvamPace', 'Pace (0.5–2)', { type: 'number', step: 0.1 }),
      h('label', {}, 'Narration language'), f.narrationLanguage = h('select', {}, h('option', { value: 'english', selected: st.narrationLanguage === 'english' }, 'Indian English'), h('option', { value: 'hinglish', selected: st.narrationLanguage === 'hinglish' }, 'Hinglish')),
      h('div', { class: 'row', style: { marginTop: '10px' } }, act('Test voice', async () => { const r = await api('POST', '/api/admin/test-sarvam'); new Audio(r.clip).play(); toast('Playing a test clip'); }, 'ghost'))),
    h('div', { class: 'card' }, h('h3', {}, 'Game'), field('gameName', 'Game name'),
      h('div', { class: 'row', style: { marginTop: '14px' } }, act('Save settings', async () => {
        const body = {}; for (const [k, el] of Object.entries(f)) body[k] = el.value;
        body.sarvamPace = Number(body.sarvamPace); await api('POST', '/api/admin/settings', body); editing = false; toast('Saved');
      })),
      h('hr'), h('h3', {}, `Data – ${S.roomInfo.name}`), h('a', { class: 'btn ghost small', href: '/api/admin/export' }, '⬇ Export this room'),
      h('p', { class: 'small muted' }, 'Reset affects this room only, and cannot be undone. Export the room first if you want to keep the results.'),
      h('div', { class: 'row' }, ...[
        ['quarters', 'Clear results, keep teams', 'all quarters, reports and scores. Teams and passkeys stay'],
        ['teams', 'Clear results and teams', 'all quarters, reports, scores, teams and passkeys. Settings stay'],
        ['fresh', 'Fresh game (everything)', 'all quarters, reports, scores, teams, passkeys and settings. API keys are on the server and are not affected'],
      ].map(([mode, label, what]) => act(label + '…', async () => {
        const c = prompt(`This deletes ${what} in ${S.roomInfo.name}. It cannot be undone.\n\nType RESET to confirm.`); if (c !== 'RESET') return;
        await api('POST', '/api/admin/reset', { confirm: 'RESET', mode }); editing = false; toast(mode === 'fresh' ? 'Fresh game ready' : 'Room reset');
      }, 'danger small')))),
    viewRooms()));
}
function viewRooms() {
  const file = h('input', { type: 'file', accept: '.json,application/json' });
  return h('div', { class: 'card' }, h('h3', {}, 'Rooms'),
    h('p', { class: 'small muted' }, `Each room is a separate game with its own players, passkeys, quarters and leaderboard. A player's passkey takes them to their room. Saved in ${S.storage === 'database' ? 'the database (DATABASE_URL)' : 'files on this server'}.`),
    h('table', { class: 't' }, S.rooms.map(r => h('tr', {}, h('td', {}, h('b', {}, r.name), r.id === S.roomInfo.id ? h('span', { class: 'pill gold', style: { marginLeft: '6px' } }, 'open') : null),
      h('td', { class: 'small' }, `${r.players} players · ${r.quarter ? `Q${r.quarter}` : 'not started'}`),
      h('td', {}, r.id !== S.roomInfo.id && !r.quarter && S.rooms.length > 1 ? act('Delete', async () => { if (confirm(`Delete ${r.name}? Its players and passkeys go too.`)) await api('DELETE', `/api/admin/rooms/${r.id}`); }, 'danger small') : null)))),
    h('div', { class: 'row', style: { marginTop: '10px' } },
      act('Rename this room', async () => { const n = prompt('New name for this room', S.roomInfo.name); if (n) await api('POST', '/api/admin/rooms/rename', { name: n }); }, 'ghost small'),
      act('+ New room', async () => { $('#newroom').click(); }, 'ghost small')),
    h('hr'), h('h3', {}, 'Backup & restore (all rooms)'),
    h('p', { class: 'small muted' }, 'Download a backup after each session. It holds every room, player, decision and report, but not your API keys. Restore puts the rooms in the file back; other rooms are left as they are.'),
    h('a', { class: 'btn ghost small', href: '/api/admin/backup' }, '⬇ Download backup'),
    h('div', { style: { marginTop: '10px' } }, file),
    act('Restore from file…', async () => {
      if (!file.files[0]) throw new Error('Choose a backup file first.');
      const backup = JSON.parse(await file.files[0].text());
      if (prompt(`Type RESTORE to put back ${(backup.rooms || []).length} room(s) from this file`) !== 'RESTORE') return;
      const r = await api('POST', '/api/admin/restore', { confirm: 'RESTORE', backup }); toast(`Restored ${r.rooms} room(s)`);
    }, 'ghost small'));
}
function viewLog(m) { m.append(h('div', { class: 'card' }, h('h3', {}, 'Recent activity'), h('table', { class: 't' }, S.audit.map(a => h('tr', {}, h('td', { class: 'small' }, new Date(a.ts).toLocaleTimeString()), h('td', {}, a.actor), h('td', {}, a.action), h('td', { class: 'small muted' }, a.detail)))))); }

load();
