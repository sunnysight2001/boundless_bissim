// Player screen: town, the five decisions, the mid-quarter pulse, reports.
let META, ME, D = null, step = 0, tab = 'quarter', lastKey = '';
// Bold targets get backing (same rule as the server's coinBudget): 0–14% → 100 coins, +15 per 5 points, up to 160.
const budget = t => Math.min(160, 100 + 15 * Math.max(0, Math.floor((Number(t) - 10) / 5)));
const STEPS = ['Target', 'Customers', 'Product mix', 'Cocoa Coins', 'Big idea', 'Review & lock'];
const key = () => `bt-draft-${ME.team.id}-${ME.quarter}`;
const cust = id => ME.town.customers.find(c => c.id === id);
const isActive = c => c.status !== 'prospect';

async function load(first) {
  try { ME = await api('GET', '/api/me'); } catch (e) { if (e.status === 401) location.href = '/'; return; }
  if (first) META = await api('GET', '/api/meta');
  const k = `${ME.quarter}|${ME.phase}|${!!ME.locked}|${!!ME.pulse}|${ME.reports.length}|${!!ME.film}|${!!ME.leaderboard}|${ME.challenge ? ME.challenge.status : ''}`;
  if (!D || D._q !== ME.quarter) loadDraft();
  if (first || k !== lastKey) { lastKey = k; render(); }
  else updateLight();
}
function loadDraft() {
  const saved = ME.quarter ? localStorage.getItem(key()) : null;
  D = saved ? JSON.parse(saved) : { target: 10, focus: [], mix: {}, coins: Object.fromEntries(META.activities.map(a => [a.id, 0])), nourish: [], idea: '' };
  D._q = ME.quarter;
}
const saveDraft = () => { if (ME.quarter) localStorage.setItem(key(), JSON.stringify(D)); };
const decision = () => { const { _q, ...d } = D; return d; };

function updateLight() {
  const c = $('#clock');
  if (ME.deadline) { const ms = new Date(ME.deadline) - Date.now(); c.classList.remove('hidden'); c.textContent = ms > 0 ? `⏱ ${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')} left` : '⏱ Time is up'; }
  else c.classList.add('hidden');
}
setInterval(updateLight, 1000);
setInterval(() => load(false), 6000);
$('#out').onclick = async () => { await api('POST', '/api/logout'); location.href = '/'; };

function render() {
  $('#who').innerHTML = `<b>${esc(ME.team.name)}</b> · ${esc(ME.town.name)} · ${esc(ME.me)}`;
  const tabs = [['quarter', ME.quarter ? `Quarter ${ME.quarter}` : 'Start'], ['town', 'Our town'], ['reports', `Reports${ME.reports.length ? ` (${ME.reports.length})` : ''}`]];
  if (ME.leaderboard) tabs.push(['board', 'Leaderboard']);
  $('#tabs').replaceChildren(...tabs.map(([id, t]) => h('button', { class: tab === id ? 'on' : '', onclick: () => { tab = id; render(); } }, t)));
  const y = window.scrollY; const m = $('#main'); m.replaceChildren();
  ({ quarter: viewQuarter, town: viewTown, reports: viewReports, board: viewBoard })[tab](m);
  window.scrollTo(0, y);
  updateLight();
}

// ----------------------------------------------------------------------------- town
function custCard(c, opts = {}) {
  const tagBadge = c.status === 'prospect' ? h('span', { class: 'pill gold badge' }, 'Prospect') : c.status === 'won' ? h('span', { class: 'pill good badge' }, 'Won ✓') : h('span', { class: 'pill teal badge' }, 'Customer');
  return h('div', { class: `cust ${opts.sel ? 'sel' : ''} ${opts.off ? 'off' : ''}`, onclick: opts.onclick || null, title: c.profile },
    h('div', { class: 'shot', style: { backgroundImage: `url(${img(c.store)})` } }),
    h('div', { class: 'face', style: { backgroundImage: `url(${img(c.face)})` } }), tagBadge,
    opts.sel ? h('div', { class: 'tick' }, '✓ Chosen') : null,
    h('div', { class: 'body' },
      h('div', { class: 'name' }, c.name),
      h('div', { class: 'meta' }, `${c.typeLabel} · ${c.owner}`),
      h('div', { class: 'small', style: { marginTop: '4px' } }, c.status === 'prospect' ? `Could buy ${lakh(c.potential)} a quarter` : `Buys ${lakh(c.lastSales)} a quarter`),
      c.status === 'prospect' ? [h('div', { class: 'bar' }, h('i', { style: { width: `${Math.round(c.progress * 100)}%` } })), h('div', { class: 'tiny muted' }, c.progress > 0 ? `Relationship ${Math.round(c.progress * 100)}% of the way to a first order` : 'Not yet approached')] : null,
      opts.extra || null));
}
function viewTown(m) {
  m.append(h('div', { class: 'row', style: { marginBottom: '12px' } },
    h('div', { class: 'grow' }, h('h1', {}, ME.town.name), h('div', { class: 'muted' }, `${ME.town.character}. Naturally invites: ${ME.town.invites}.`)),
    h('div', { class: 'kpi' }, h('div', { class: 'l' }, 'Last quarter sales'), h('div', { class: 'v' }, lakh(ME.lastSales)))));
  m.append(h('h3', {}, 'Customers who buy from us'), h('div', { class: 'grid g3' }, ME.town.customers.filter(isActive).map(c => custCard(c, { extra: h('div', { class: 'tiny muted', style: { marginTop: '6px' } }, c.profile) }))));
  m.append(h('h3', { style: { marginTop: '22px' } }, 'Prospects to win'), h('div', { class: 'grid g3' }, ME.town.customers.filter(c => !isActive(c)).map(c => custCard(c, { extra: h('div', { class: 'tiny muted', style: { marginTop: '6px' } }, c.profile) }))));
  m.append(h('h3', { style: { marginTop: '22px' } }, 'Our products'), h('div', { class: 'grid g6' }, META.products.map(p => h('div', { class: 'card', style: { padding: '8px' } }, h('img', { src: img(p.img), style: { width: '100%', borderRadius: '10px' }, alt: p.name })))));
  m.append(h('h3', { style: { marginTop: '22px' } }, 'Our rivals'), h('div', { class: 'grid g3' }, META.rivals.map(r => h('div', { class: 'card' }, h('b', {}, r.name), ' ', h('span', { class: 'pill' }, r.style), h('div', { class: 'small muted' }, r.blurb)))));
}

// ----------------------------------------------------------------------------- quarter
function newsRow(list) {
  return h('div', { class: 'grid g2' }, list.map(n => h('div', { class: `news ${n.scope === 'flash' ? 'flash' : ''}` },
    h('div', { class: 'pic', style: { backgroundImage: `url(${img(n.img)})` } }),
    h('div', { class: 'txt' }, h('span', { class: `pill ${n.scope === 'town' ? 'gold' : n.scope === 'flash' ? 'dark' : ''}` }, n.scope === 'town' ? `${ME.town.name} only` : n.scope === 'flash' ? 'Flash news' : 'All towns'), h('h3', { style: { marginTop: '6px' } }, n.title), h('div', { class: 'small' }, n.text)))));
}
function viewQuarter(m) {
  if (!ME.quarter) {
    m.append(h('div', { class: 'card' }, h('h1', {}, `Welcome to ${ME.town.name}`), h('p', {}, `${ME.town.character}. You will run Cacao Nation's business here for one year, played as four quarters.`),
      h('p', {}, 'Each quarter your team sets a target, chooses customers, sets the product mix, spends Cocoa Coins (bold targets earn more of them) and adds one big idea. The big challenge: end the year selling 2X what your town sells today. Look around ', h('a', { href: '#', onclick: e => { e.preventDefault(); tab = 'town'; render(); } }, 'your town'), ' while you wait for the facilitator to start Quarter 1.')));
    return;
  }
  const phase = ME.phase;
  m.append(h('div', { class: 'row' }, h('h1', { class: 'grow' }, `Quarter ${ME.quarter}`), h('span', { class: 'pill dark' }, { decide: 'Decide', pulse: 'Mid-quarter pulse', review: 'Results being prepared', published: 'Report ready' }[phase] || phase)));
  if (phase === 'decide' && !ME.locked && step > 0) m.append(h('div', { class: 'row', style: { gap: '8px' } }, h('b', { class: 'small' }, 'News:'), ME.news.map(n => h('span', { class: 'pill', title: n.text, style: { display: 'inline-flex', alignItems: 'center', gap: '6px' } }, h('img', { src: img(n.img), style: { width: '22px', height: '22px', borderRadius: '50%', objectFit: 'cover' } }), n.title))));
  else m.append(h('h3', {}, 'This quarter’s news'), newsRow(ME.news));
  if (ME.copiedActivity) m.append(h('p', { class: 'pill bad', style: { marginTop: '10px' } }, `QuickBite is now copying your ${META.activities.find(a => a.id === ME.copiedActivity).name}.`));
  m.append(h('div', { style: { height: '18px' } }));
  if (phase === 'decide' && ME.challenge && ME.challenge.status === 'open') challengeCard(m);
  if (phase === 'decide' && !ME.locked && ME.challenge && ME.challenge.status === 'accepted') m.append(h('div', { class: 'card challenge', style: { marginBottom: '14px' } }, h('b', {}, `📣 You accepted +${ME.challenge.ask}%. `), `Your budget is now ${budget(ME.challenge.ask)} coins: spend them on the Cocoa Coins step, then lock again.`));
  if (phase === 'decide' && !ME.locked) return wizard(m);
  if (phase === 'decide' && ME.locked) return lockedView(m);
  if (phase === 'pulse') return pulseView(m);
  if (phase === 'review') return m.append(h('div', { class: 'card' }, h('h2', {}, 'The quarter is closed'), h('p', {}, 'The facilitator is preparing your report. Talk as a team: what do you expect to see?')));
  if (phase === 'published') {
    const r = ME.reports.find(x => x.q === ME.quarter);
    return m.append(h('div', { class: 'card', style: { textAlign: 'center', padding: '40px' } }, h('h2', {}, r ? r.headline : 'Your report is ready'), h('p', { class: 'muted' }, 'Watch it together. Sound on, or read the captions.'), h('a', { class: 'btn gold', href: `/show.html?kind=quarter&q=${ME.quarter}` }, '▶ Play my quarter')));
  }
}

// The Regional Manager (the facilitator) asks for a bigger target. Accepting earns a bigger budget; pushing back needs a reason.
function challengeCard(m) {
  const c = ME.challenge, now = ME.locked ? ME.locked.decision.target : c.from;
  const why = h('textarea', { placeholder: 'Why is your current target the right one? (one sentence)', style: { minHeight: '60px' } });
  m.append(h('div', { class: 'card challenge', style: { marginBottom: '16px' } },
    h('div', { class: 'row' }, h('div', { style: { fontSize: '40px' } }, '📣'), h('div', { class: 'grow' }, h('h2', { style: { margin: 0 } }, 'Your Regional Manager is on the line'),
      h('p', { style: { margin: '4px 0 0' } }, c.note || `“+${now}%? I think this team can do more. Can you commit to +${c.ask}%?”`))),
    h('div', { class: 'grid g2', style: { marginTop: '12px' } },
      h('div', { class: 'coachbox good' }, h('b', {}, `Accept +${c.ask}%`), h('p', { class: 'small' }, `Your budget grows from ${budget(now)} to ${budget(c.ask)} Cocoa Coins. Your plan unlocks so you can spend them, then you lock again. Miss the bigger target and you lose target points.`),
        h('button', { class: 'gold', onclick: async () => { try { const r = await api('POST', '/api/challenge', { accept: true }); D = { ...(ME.locked ? ME.locked.decision : D), target: r.ask, _q: ME.quarter }; saveDraft(); step = 3; toast(`Target is now +${r.ask}%. Spend your ${budget(r.ask)} coins.`); await load(); } catch (e) { toast(e.message, true); } } }, `Accept +${c.ask}%`)),
      h('div', { class: 'coachbox' }, h('b', {}, 'Push back'), h('p', { class: 'small' }, 'Keep your plan. A good manager can say no, with a reason.'), why,
        h('button', { class: 'ghost', style: { marginTop: '8px' }, onclick: async () => { try { await api('POST', '/api/challenge', { accept: false, reason: why.value }); toast('Your manager has your answer.'); await load(); } catch (e) { toast(e.message, true); } } }, 'Send my reason')))));
}

function lockedView(m) {
  m.append(h('div', { class: 'card' }, h('h2', {}, '🔒 Decision locked'), h('p', {}, `Locked by ${ME.locked.by}. You can unlock to change it until the facilitator closes the quarter.`), summary(ME.locked.decision),
    h('div', { class: 'row', style: { marginTop: '12px' } }, h('button', { class: 'ghost', onclick: async () => { if (!confirm('Unlock the team decision?')) return; await api('POST', '/api/unlock'); D = { ...ME.locked.decision, _q: ME.quarter }; saveDraft(); await load(); } }, 'Unlock and edit'))));
}

function wizard(m) {
  const nav = h('div', { class: 'steps' }, STEPS.map((t, i) => h('button', { class: `${i === step ? 'on' : ''} ${doneStep(i) ? 'done' : ''}`, onclick: () => { step = i; render(); window.scrollTo(0, 0); } }, `${i + 1}. ${t}`)));
  const body = h('div');
  m.append(nav, body);
  [stepTarget, stepCustomers, stepMix, stepCoins, stepIdea, stepReview][step](body);
  m.append(h('div', { class: 'sticky-sum row' },
    step > 0 ? h('button', { class: 'ghost', onclick: () => { step--; render(); window.scrollTo(0, 0); } }, '← Back') : null,
    h('div', { class: 'grow small muted' }, `Target ${spct(D.target / 100)} · ${D.focus.length} customers · ${coinsUsed()}/${budget(D.target)} coins`),
    step < 5 ? h('button', { class: 'gold', onclick: () => { step++; render(); window.scrollTo(0, 0); } }, 'Next →') : null));
  if (ME.proposals.length) m.append(h('div', { class: 'card', style: { marginTop: '16px' } }, h('h3', {}, 'Proposals from your team'), ME.proposals.map(p => h('div', { class: 'row', style: { borderTop: '1px solid var(--line)', padding: '8px 0' } },
    h('div', { class: 'grow' }, h('b', {}, p.by), h('span', { class: 'small muted' }, ` · target ${spct(p.decision.target / 100)} · ${p.decision.focus.map(id => cust(id)?.name).join(', ')}`)),
    h('button', { class: 'ghost small', onclick: () => { D = { ...p.decision, _q: ME.quarter }; saveDraft(); toast(`Loaded ${p.by}'s proposal`); render(); } }, 'Load')))));
}
const coinsUsed = () => Object.values(D.coins).reduce((a, b) => a + (Number(b) || 0), 0);
function doneStep(i) { return [D.target >= 0, D.focus.length > 0, D.focus.length && D.focus.every(id => D.mix[id]), coinsUsed() === budget(D.target), D.idea.trim().length > 10, false][i]; }

function stepTarget(b) {
  const moodOf = t => t < 5 ? ['Safe', 'Below the town’s natural growth. Easy to hit, but it shows little ambition.'] : t <= 20 ? ['Stretch', 'Above natural growth. This is where the best targets usually sit.'] : t <= 30 ? ['Bold', 'Ambitious. Make sure your customers and coins can really deliver it.'] : ['Very bold', 'Only a strong plan and some luck from the news gets you here.'];
  const big = h('div', { class: 'big' }), tgt = h('div', { class: 'serif', style: { fontSize: '28px' } }), pill = h('span', { class: 'pill gold' }), line = h('span');
  const coinsEl = h('div', { class: 'serif', style: { fontSize: '28px', color: 'var(--teal)' } }), road = h('div', { class: 'small' }), roadBar = h('i'), mark = h('i', { class: 'mk' });
  const paint = () => {
    big.textContent = spct(D.target / 100); tgt.textContent = lakh(ME.lastSales * (1 + D.target / 100)); const m = moodOf(D.target); pill.textContent = m[0]; line.textContent = ' ' + m[1];
    coinsEl.textContent = `${budget(D.target)} coins`;
    const goal = ME.startSales * 2, now = ME.lastSales, aim = ME.lastSales * (1 + D.target / 100);
    roadBar.style.width = pct(Math.min(1, aim / goal)); mark.style.left = pct(Math.min(1, now / goal));
    road.textContent = `Road to 2X: today ${lakh(now)} · this target takes you to ${lakh(aim)} · 2X is ${lakh(goal)} a quarter by Q4.`;
  };
  if (D.coins && Object.values(D.coins).reduce((a, x) => a + x, 0) > budget(D.target)) { /* coins are re-checked on the coins step */ }
  paint();
  b.append(h('div', { class: 'card' }, h('h2', {}, '1. Set our target'), h('p', { class: 'muted' }, `Last quarter your town sold ${lakh(ME.lastSales)}. The town grows about ${pct(ME.naturalGrowth)} a quarter on its own. How much growth will you commit to?`),
    h('div', { class: 'row', style: { gap: '28px' } }, big, h('div', {}, h('div', { class: 'small muted' }, 'Target sales'), tgt), h('div', {}, h('div', { class: 'small muted' }, 'Budget you earn'), coinsEl)),
    h('input', { type: 'range', class: 'slider', min: 0, max: 40, step: 1, value: D.target, 'aria-label': 'Target growth', oninput: e => { D.target = Number(e.target.value); saveDraft(); paint(); } }),
    h('div', { class: 'row small muted' }, h('span', { class: 'grow' }, '+0%'), h('span', {}, '+40%')),
    h('p', {}, pill, line),
    h('div', { class: 'road' }, h('div', { class: 'roadbar' }, roadBar, mark), road),
    h('p', { class: 'small muted' }, 'Bold targets get backing: up to +14% → 100 coins, +15% → 115, +20% → 130, +25% → 145, +30% or more → 160. But a target is a promise: miss it and you lose target points.')));
}

function stepCustomers(b) {
  const act = D.focus.filter(id => isActive(cust(id))).length, pro = D.focus.length - act;
  const toggle = c => {
    if (D.focus.includes(c.id)) { D.focus = D.focus.filter(x => x !== c.id); delete D.mix[c.id]; D.nourish = D.nourish.filter(x => x !== c.id); }
    else { if (isActive(c) ? act >= 3 : pro >= 2) return toast(isActive(c) ? 'At most 3 existing customers.' : 'At most 2 prospects.', true); D.focus.push(c.id); D.mix[c.id] = D.mix[c.id] || 'balanced'; }
    saveDraft(); render();
  };
  b.append(h('div', { class: 'card' }, h('h2', {}, '2. Choose our customers'), h('p', { class: 'muted' }, 'Pick up to 3 customers to grow and up to 2 prospects to win. Effort spread across more customers is thinner. Hover a card to read the profile.'),
    h('div', { class: 'row' }, h('span', { class: 'pill teal' }, `Existing: ${act}/3`), h('span', { class: 'pill gold' }, `Prospects: ${pro}/2`))));
  b.append(h('h3', { style: { marginTop: '14px' } }, 'Grow existing customers'), h('div', { class: 'grid g3' }, ME.town.customers.filter(isActive).map(c => custCard(c, { sel: D.focus.includes(c.id), onclick: () => toggle(c) }))));
  b.append(h('h3', { style: { marginTop: '14px' } }, 'Win new customers'), h('div', { class: 'grid g3' }, ME.town.customers.filter(c => !isActive(c)).map(c => custCard(c, { sel: D.focus.includes(c.id), onclick: () => toggle(c) }))));
}

function stepMix(b) {
  const card = h('div', { class: 'card' }, h('h2', {}, '3. Set the product mix'), h('p', { class: 'muted' }, 'For each chosen customer: push everyday products (volume), premium products (value), or a balance. Each store has shoppers who prefer one or the other.'),
    h('div', { class: 'row', style: { gap: '8px' } }, META.products.filter(p => p.kind !== 'new').map(p => h('img', { src: img(p.img), alt: p.name, style: { width: '110px', borderRadius: '8px' } }))));
  b.append(card);
  if (!D.focus.length) return b.append(h('p', { class: 'card' }, 'Choose customers first.'));
  b.append(h('div', { class: 'grid g2', style: { marginTop: '14px' } }, D.focus.map(id => {
    const c = cust(id);
    return h('div', { class: 'card row', style: { alignItems: 'flex-start' } },
      h('div', { style: { width: '90px', height: '90px', borderRadius: '12px', backgroundImage: `url(${img(c.store)})`, backgroundSize: 'cover', flex: 'none' } }),
      h('div', { class: 'grow' }, h('b', {}, c.name), h('div', { class: 'tiny muted' }, c.profile),
        h('div', { class: 'mixbtns', style: { marginTop: '8px' } }, Object.entries(META.mixes).map(([k, v]) => h('button', { class: D.mix[id] === k ? 'on' : '', onclick: () => { D.mix[id] = k; saveDraft(); render(); } }, v.name)))));
  })));
  if (ME.quarter >= 3) {
    const nourishable = ME.town.customers.filter(isActive);
    b.append(h('div', { class: 'card', style: { marginTop: '14px' } }, h('div', { class: 'row' }, h('img', { src: img('products/nourish-cacao.jpg'), style: { width: '120px', borderRadius: '10px' } }),
      h('div', { class: 'grow' }, h('h3', {}, 'New: Nourish Cacao'), h('p', { class: 'small' }, 'The company has launched a healthy cocoa snack bar. Choose up to 3 of your current customers to get it first.'))),
      h('div', { class: 'mixbtns' }, nourishable.map(c => h('button', { class: D.nourish.includes(c.id) ? 'on' : '', onclick: () => { if (D.nourish.includes(c.id)) D.nourish = D.nourish.filter(x => x !== c.id); else if (D.nourish.length < 3) D.nourish.push(c.id); else return toast('At most 3 stores.', true); saveDraft(); render(); } }, c.name)))));
  }
}

function fatigueFor(a) { const f = D.focus.map(id => (cust(id).fatigue || {})[a] || 0); return f.length ? Math.max(...f) : 0; }
function stepCoins(b) {
  const used = coinsUsed();
  b.append(h('div', { class: 'card' }, h('h2', {}, '4. Plan the engagement'), h('p', { class: 'muted' }, `Split ${budget(D.target)} Cocoa Coins across six activities. (Your +${D.target}% target earns ${budget(D.target)} coins: bigger targets get bigger budgets.)` + ' ' + ' Each store responds to some activities more than others, and every activity wears out if you repeat it at the same stores.'),
    h('div', { class: 'row' }, h('div', { class: 'big', style: { color: used === budget(D.target) ? 'var(--good)' : 'var(--copper)' } }, `${used}`), h('div', { class: 'muted' }, `/ ${budget(D.target)} coins spent`), h('div', { class: 'grow' }), h('button', { class: 'ghost small', onclick: () => { META.activities.forEach(a => { D.coins[a.id] = 0; }); saveDraft(); render(); } }, 'Clear'))));
  b.append(h('div', { class: 'grid g3', style: { marginTop: '14px' } }, META.activities.map(a => {
    const f = fatigueFor(a.id); const copied = ME.copiedActivity === a.id;
    const set = v => { D.coins[a.id] = Math.max(0, Math.min(budget(D.target), v)); saveDraft(); render(); };
    return h('div', { class: 'card coin' }, a.img ? h('div', { class: 'pic', style: { backgroundImage: `url(${img(a.img)})` } }) : h('div', { class: 'ico' }, a.icon),
      h('b', {}, a.name), copied ? h('div', { class: 'pill bad' }, 'Copied by QuickBite') : null, h('div', { class: 'tiny muted', style: { minHeight: '34px' } }, a.blurb),
      h('div', { class: 'row', style: { justifyContent: 'center' } }, h('button', { class: 'ghost small', onclick: () => set((D.coins[a.id] || 0) - 5) }, '−5'), h('div', { class: 'val' }, D.coins[a.id] || 0), h('button', { class: 'ghost small', onclick: () => set((D.coins[a.id] || 0) + Math.max(0, Math.min(5, budget(D.target) - used))) }, '+5')),
      h('div', { class: 'tiny muted', style: { textAlign: 'left' } }, `Wear-out at your chosen stores: ${pct(f)}`), h('div', { class: 'meter' }, h('i', { style: { width: pct(f) } })));
  })));
}

function stepIdea(b) {
  b.append(h('div', { class: 'card' }, h('h2', {}, '5. Our big idea'), h('p', { class: 'muted' }, 'One idea that goes beyond the obvious. Be specific: who, where, what happens.'),
    h('textarea', { maxlength: 1500, placeholder: 'Our idea this quarter…', oninput: e => { D.idea = e.target.value; saveDraft(); } }, D.idea)));
}

function summary(d) {
  return h('div', { class: 'grid g2' },
    h('div', {}, h('div', { class: 'small muted' }, 'Target'), h('div', { class: 'serif', style: { fontSize: '28px' } }, spct(d.target / 100))),
    h('div', {}, h('div', { class: 'small muted' }, 'Customers and mix'), d.focus.map(id => h('div', { class: 'small' }, `${cust(id)?.name} – ${META.mixes[d.mix[id]]?.name || '?'}${cust(id)?.status === 'prospect' ? ' (prospect)' : ''}`))),
    h('div', {}, h('div', { class: 'small muted' }, 'Cocoa Coins'), META.activities.filter(a => d.coins[a.id]).map(a => h('div', { class: 'small' }, `${a.name}: ${d.coins[a.id]}`))),
    h('div', {}, h('div', { class: 'small muted' }, 'Big idea'), h('div', { class: 'small' }, d.idea || '—'), d.nourish && d.nourish.length ? h('div', { class: 'small' }, `Nourish Cacao: ${d.nourish.map(id => cust(id)?.name).join(', ')}`) : null));
}

function stepReview(b) {
  const problems = [];
  if (!D.focus.length) problems.push('Choose at least one customer.');
  if (coinsUsed() !== budget(D.target)) problems.push(`Spend exactly ${budget(D.target)} coins (now ${coinsUsed()}).`);
  if (D.idea.trim().length < 12) problems.push('Your big idea is empty or very short. You can still lock, but it will add nothing.');
  b.append(h('div', { class: 'card' }, h('h2', {}, 'Review and lock'), summary(decision()),
    problems.length ? h('div', { style: { marginTop: '10px' } }, problems.map(p => h('div', { class: 'pill bad', style: { margin: '3px 0' } }, p))) : null,
    h('div', { class: 'row', style: { marginTop: '16px' } },
      h('button', { class: 'ghost', onclick: async () => { try { const r = await api('POST', '/api/proposal', { decision: decision() }); toast(r.problems.length ? 'Saved. Still to fix: ' + r.problems[0] : 'Proposal shared with your team'); load(); } catch (e) { toast(e.message, true); } } }, 'Share as my proposal'),
      h('button', { class: 'gold', onclick: async () => { if (!confirm('Lock this as the TEAM decision?')) return; try { await api('POST', '/api/lock', { decision: decision() }); toast('Locked!'); step = 0; await load(); } catch (e) { toast(e.message, true); } } }, '🔒 Lock team decision'))));
}

// ----------------------------------------------------------------------------- pulse
let P = null;
function pulseView(m) {
  if (ME.flash) m.append(h('h3', {}, 'Flash news'), newsRow([ME.flash]));
  const pv = ME.preview;
  if (pv) m.append(h('div', { class: 'grid g3', style: { marginTop: '14px' } },
    h('div', { class: 'kpi' }, h('div', { class: 'l' }, 'Month 1 sales'), h('div', { class: 'v' }, lakh(pv.monthSales))),
    h('div', { class: 'kpi' }, h('div', { class: 'l' }, 'Month 1 target'), h('div', { class: 'v' }, lakh(pv.monthTarget))),
    h('div', { class: 'kpi' }, h('div', { class: 'l' }, 'Pace'), h('div', { class: 'v', style: { color: pv.onTrack ? 'var(--good)' : 'var(--bad)' } }, pv.onTrack ? 'On track' : 'Behind'))));
  if (ME.pulse) return m.append(h('div', { class: 'card', style: { marginTop: '14px' } }, h('h2', {}, 'Pulse decision made'), h('p', {}, `${ME.pulse.by} ${ME.pulse.change ? 'adjusted the plan' : 'kept the plan as it is'}. Waiting for the facilitator to close the quarter.`)));
  if (!ME.locked) return m.append(h('p', { class: 'card' }, 'Your team did not lock a decision; the facilitator used a fallback plan.'));
  const d = ME.locked.decision;
  P = P && P._q === ME.quarter ? P : { _q: ME.quarter, moves: Object.fromEntries(META.activities.map(a => [a.id, 0])), swapOut: '', swapIn: '', swapMix: 'balanced' };
  const moved = Object.values(P.moves).filter(v => v > 0).reduce((a, b) => a + b, 0), net = Object.values(P.moves).reduce((a, b) => a + b, 0);
  const card = h('div', { class: 'card', style: { marginTop: '14px' } }, h('h2', {}, 'One adjustment'), h('p', { class: 'muted' }, `Month 1 is done. You may move up to ${META.pulseMax} coins between activities, and/or swap one customer. Or keep the plan.`),
    h('div', { class: 'grid g3' }, META.activities.map(a => h('div', { class: 'row card', style: { padding: '10px' } }, h('div', { class: 'grow' }, h('b', {}, a.name), h('div', { class: 'tiny muted' }, `${d.coins[a.id]} → ${d.coins[a.id] + P.moves[a.id]}`)),
      h('button', { class: 'ghost small', onclick: () => { if (d.coins[a.id] + P.moves[a.id] >= 5) { P.moves[a.id] -= 5; render(); } } }, '−5'),
      h('button', { class: 'ghost small', onclick: () => { P.moves[a.id] += 5; render(); } }, '+5')))),
    h('p', { class: 'small' }, `Moved: ${moved}/${META.pulseMax} · balance ${net === 0 ? 'OK' : (net > 0 ? `take ${net} from somewhere` : `put ${-net} somewhere`)}`),
    h('div', { class: 'row' }, h('label', {}, 'Swap out'), h('select', { onchange: e => { P.swapOut = e.target.value; } }, h('option', { value: '' }, '— none —'), d.focus.map(id => h('option', { value: id, selected: P.swapOut === id }, cust(id).name))),
      h('label', {}, 'Swap in'), h('select', { onchange: e => { P.swapIn = e.target.value; } }, h('option', { value: '' }, '— none —'), ME.town.customers.filter(c => !d.focus.includes(c.id)).map(c => h('option', { value: c.id, selected: P.swapIn === c.id }, `${c.name}${c.status === 'prospect' ? ' (prospect)' : ''}`))),
      h('select', { onchange: e => { P.swapMix = e.target.value; } }, Object.entries(META.mixes).map(([k, v]) => h('option', { value: k, selected: P.swapMix === k }, v.name)))),
    h('div', { class: 'row', style: { marginTop: '14px' } },
      h('button', { class: 'ghost', onclick: async () => { try { await api('POST', '/api/pulse', { none: true }); toast('Plan kept'); load(); } catch (e) { toast(e.message, true); } } }, 'Keep the plan'),
      h('button', { class: 'gold', onclick: async () => { try { await api('POST', '/api/pulse', { moves: P.moves, swapOut: P.swapOut || null, swapIn: P.swapIn || null, swapMix: P.swapMix }); toast('Adjustment locked'); load(); } catch (e) { toast(e.message, true); } } }, 'Lock adjustment')));
  m.append(card);
}

// ----------------------------------------------------------------------------- reports + board
function viewReports(m) {
  m.append(h('h1', {}, 'Our reports'));
  if (!ME.reports.length) m.append(h('p', { class: 'card' }, 'Reports appear here after each quarter.'));
  m.append(h('div', { class: 'grid g2' }, ME.reports.map(r => h('div', { class: 'card' }, h('span', { class: 'pill dark' }, `Quarter ${r.q}`), h('h3', { style: { marginTop: '8px' } }, r.headline), h('div', { class: 'small muted' }, `Quarter score ${Math.round(r.score)}`), h('p'), h('a', { class: 'btn gold', href: `/show.html?kind=quarter&q=${r.q}` }, '▶ Play')))));
  if (ME.film) m.append(h('div', { class: 'card', style: { marginTop: '16px' } }, h('h2', {}, 'Our year in review'), h('p', {}, ME.film.headline), h('div', { class: 'row' }, h('a', { class: 'btn gold', href: '/show.html?kind=film' }, '▶ Play our film'), h('a', { class: 'btn ghost', href: '/profile.html', target: '_blank' }, 'Our Leader Profile'))));
}
function viewBoard(m) {
  const rows = ME.leaderboard.filter(r => r.score != null);
  m.append(h('h1', {}, 'The race'), h('p', { class: 'muted' }, 'Scores are against each town’s par, so every town is compared fairly. The big prize: reach 2X, selling twice what your town sold before the game.'));
  m.append(h('div', { class: 'grid two-col' },
    h('div', { class: 'card' }, h('h3', {}, 'Leaderboard: year so far'), hbars(rows.map(r => ({ label: r.team, value: r.score, color: r.id === ME.team.id ? 'var(--gold)' : teamColor(r), note: `${r.town}, ${r.pctPar}% of par, ${r.targetsKept} of ${r.quarters} targets kept` })), { max: 100, fmt: v => Math.round(v) })),
    h('div', { class: 'card' }, h('h3', {}, 'Score quarter by quarter'), h('div', { style: { height: '260px' } }, raceChart(rows, { width: 640, height: 260 })))),
    h('div', { class: 'card', style: { marginTop: '14px' } }, h('h3', {}, 'Road to 2X'), h('p', { class: 'small muted' }, 'Each bar runs from where your town started (1X) to double (2X).'), roadTo2X(rows, { me: ME.team.id })));
}

load(true);
