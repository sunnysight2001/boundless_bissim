// Player screen: the briefing, town / customer / product intelligence, the six-step quarter plan, the pulse, reports.
let META, ME, D = null, step = 0, tab = 'quarter', lastKey = '', custFilter = 'all';
const STEPS = ['Target', 'Customers', 'Products', 'Activities', 'People', 'Big idea', 'Review & lock'];
const key = () => `bt3-draft-${ME.team.id}-${ME.quarter}`;
const cust = id => ME.town.customers.find(c => c.id === id);
const isActive = c => c.status !== 'prospect';
const ACT = id => META.activities.find(a => a.id === id);
const SKU = id => (id === 'range' ? { id: 'range', name: 'Full range' } : String(id).includes('+') ? { id, name: String(id).split('+').map(k => (META.skus.find(s => s.id === k) || {}).name).join(' + ') } : META.skus.find(s => s.id === id));
const leadList = key => (!key || key === 'range' ? [] : String(key).split('+'));
const skuAvail = q => META.skus.filter(s => !s.launchQuarter || q >= s.launchQuarter);
// Same rules as the server: the budget grows with the jump you promise over last quarter (halved after a big miss).
const jumpFor = t => ME.startSales * (1 + t / 100) / ME.lastSalesExact - 1;
const budget = t => Math.min(200, 100 + 5 * Math.round(Math.max(0, jumpFor(t) - 0.05) * 60 * (ME.credible ? 1 : 0.5)));
const bandOf = t => META.targetBands.find(b => b.max == null || t <= b.max);
const BAND_COLOR = { safe: 'var(--teal-2)', stretch: 'var(--gold-2)', bold: '#f7c9a5', verybold: '#f3a7a7' };

async function load(first) {
  try { ME = await api('GET', '/api/me'); } catch (e) { if (e.status === 401) location.href = '/'; return; }
  if (first) META = await api('GET', '/api/meta');
  const k = `${ME.quarter}|${ME.phase}|${!!ME.locked}|${!!ME.pulse}|${ME.reports.length}|${!!ME.film}|${!!ME.leaderboard}|${ME.challenge ? ME.challenge.status : ''}`;
  if (!D || D._q !== ME.quarter) loadDraft();
  if (first || k !== lastKey) { lastKey = k; render(); }
  else updateLight();
}
function blankDraft() {
  return { target: Math.max(0, Math.round(ME.cumulative * 100) + 10), grow: [], build: [], lead: {}, acts: Object.fromEntries(META.customerActs.map(a => [a, []])), digital: 1, ho: '', idea: '', ideaWhy: '', ideaHow: '', ideaGoal: '', ideaCsf: '', ideaOdds: null, people: { moves: [], reward: null } };
}
function loadDraft() {
  const saved = ME.quarter ? localStorage.getItem(key()) : null;
  D = saved ? JSON.parse(saved) : ME.draft ? { ...blankDraft(), ...ME.draft } : blankDraft();
  D._q = ME.quarter;
  D.people = D.people && Array.isArray(D.people.moves) ? D.people : { moves: [], reward: null };
}
let saveTimer = null;
const saveDraft = () => {
  if (!ME.quarter) return;
  localStorage.setItem(key(), JSON.stringify(D));
  clearTimeout(saveTimer); saveTimer = setTimeout(() => { if (ME.phase === 'decide' && !ME.locked) api('POST', '/api/draft', { decision: decision() }).catch(() => {}); }, 1500);
};
const decision = () => { const { _q, ...d } = D; return d; };
const focus = () => [...D.grow, ...D.build];
// What the Regional Manager gave this player after an accepted challenge.
const RM = () => (ME.challenge && ME.challenge.status === 'accepted' && ME.challenge.visit ? ME.challenge : null);
const perkOf = id => META.rmPerks.find(p => p.id === id);
const hoOk = () => (RM() && RM().perk === 'hofast') || (ME.credible && jumpFor(D.target) >= META.hoMinJump);
const spent = () => META.customerActs.reduce((s, a) => s + D.acts[a].length * ACT(a).cost, 0) + META.digitalLevels[D.digital].coins;

function updateLight() {
  const c = $('#clock');
  if (ME.deadline) { const ms = new Date(ME.deadline) - Date.now(); c.classList.remove('hidden'); c.textContent = ms > 0 ? `⏱ ${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')} left` : '⏱ Time is up'; }
  else c.classList.add('hidden');
}
setInterval(updateLight, 1000);
setInterval(() => load(false), 6000);
$('#out').onclick = async () => { await api('POST', '/api/logout'); location.href = '/'; };

function render() {
  $('#who').innerHTML = `<b>${esc(ME.me)}</b> · Area Business Manager, ${esc(ME.town.name)}`;
  const tabs = [['quarter', ME.quarter ? `Quarter ${ME.quarter}` : 'Start'], ['brief', 'Briefing'], ['town', 'My town'], ['customers', 'Customers'], ['team', 'My team'], ['products', 'Products'], ['reports', `Reports${ME.reports.length ? ` (${ME.reports.length})` : ''}`]];
  if (ME.leaderboard) tabs.push(['board', 'The race']);
  $('#tabs').replaceChildren(...tabs.map(([id, t]) => h('button', { class: tab === id ? 'on' : '', onclick: () => { tab = id; render(); window.scrollTo(0, 0); } }, t)));
  const y = window.scrollY; const m = $('#main'); m.replaceChildren();
  ({ quarter: viewQuarter, brief: viewBrief, town: viewTown, customers: viewCustomers, team: viewTeam, products: viewProducts, reports: viewReports, board: viewBoard })[tab](m);
  window.scrollTo(0, y);
  updateLight();
}
const go = t => e => { if (e) e.preventDefault(); tab = t; render(); window.scrollTo(0, 0); };

// ----------------------------------------------------------------------------- briefing (the first impression)
function viewBrief(m) {
  const I = ME.town.intel;
  m.append(h('div', { class: 'hero card' },
    h('div', { class: 'eyebrow' }, 'Your new role'),
    h('h1', {}, `Area Business Manager, ${ME.town.name}`),
    h('p', { class: 'lead' }, `From today you run Cacao Nation’s business in ${ME.town.name}: ${ME.town.customers.filter(isActive).length} stores that already buy from us, ${ME.town.customers.filter(c => !isActive(c)).length} that do not yet, six products and three rivals who want your shelf. Last quarter the town bought ${lakh(ME.startSales)} of our chocolate, out of a market of about ${lakh(I.market)}.`),
    h('p', {}, 'You will run it for one year, played as four quarters. Nobody will tell you what to do. You will read your market, talk to your customers, decide where to put your effort, and live with the results.')));
  const block = (icon, title, items) => h('div', { class: 'card' }, h('h3', {}, `${icon} ${title}`), h('ul', { class: 'clean' }, items.map(x => h('li', {}, x))));
  m.append(h('div', { class: 'grid g2', style: { marginTop: '14px' } },
    block('🧭', 'The challenges you will face', [
      'Customers who differ: a kirana, a café and a gym want different products and respond to different activities.',
      'Hidden demand: some owners tell you what their shoppers want, if you listen on your visits.',
      'Rivals: ChocoZing fights on price, Velvetta on brand, and QuickBite copies whatever works for you.',
      'A market that moves: news every quarter, a surprise mid-quarter, a new product in Q3 and a new rule in Q4.',
      'A Regional Manager who will push you for more.',
    ]),
    block('🧩', 'The decisions you make each quarter', [
      'Your target: how far above where the town started will you take sales? Safe, Stretch, Bold or Very Bold.',
      'Your customers: up to three to grow and up to three new ones to build.',
      'Your products: which product to lead with at each customer.',
      'Your activities: who gets sampling, displays, schemes, events and visits; how much digital; whether to ask Head Office for support.',
      'Your big idea: one bold, local move, with the opportunity, the actions and the outcome you expect.',
    ]),
    block('🎯', 'What you are expected to achieve', [
      `Grow sales towards 2X: ${lakh(ME.startSales * 2)} a quarter by Q4.`,
      'Keep your promises: a bold target you deliver beats a safe one, and both beat a broken one.',
      `Earn profit, not just volume: every Cocoa Coin costs ₹${META.coinRupees.toLocaleString('en-IN')}, and unspent coins stay in profit.`,
      'Build relationships: every customer remembers what you did, and what you did not do.',
    ]),
    block('🌱', 'What you will get better at', [
      'Customer insight: spotting potential that is not obvious.',
      'Prioritisation: choosing where effort pays, and saying no to the rest.',
      'Commercial acumen: linking investment, activity, customer behaviour and results.',
      'Strategic thinking: ambitious targets backed by a plan and a big idea.',
      'Learning fast: every report tells you why; the next quarter shows whether you listened.',
    ])));
  m.append(h('div', { class: 'card', style: { marginTop: '14px' } }, h('h3', {}, '🔁 How a quarter works'),
    h('div', { class: 'flow' }, [['📰', 'Read the news and last quarter’s snapshot'], ['🧩', 'Plan in six steps and lock'], ['📣', 'Your Regional Manager may ask for more'], ['⚡', 'Mid-quarter: one adjustment'], ['🎬', 'Your report: what happened and why']].map(([i, t], k) => h('div', { class: 'fstep' }, h('div', { class: 'fi' }, i), h('div', { class: 'small' }, `${k + 1}. ${t}`)))),
    h('p', { class: 'small muted', style: { marginTop: '10px' } }, 'Your quarter score (out of 100): 60 for business results against a sensible plan for your town, 20 for target quality, 20 for smart moves (reading the news, your big idea, relationships and coins that work hard).'),
    h('div', { class: 'row', style: { marginTop: '8px' } }, h('button', { class: 'gold', onclick: go('town') }, 'Explore my town →'), h('button', { class: 'ghost', onclick: go('customers') }, 'Meet my customers'), h('button', { class: 'ghost', onclick: go('products') }, 'Our products'))));
}

// ----------------------------------------------------------------------------- town intelligence
function viewTown(m) {
  const I = ME.town.intel;
  const cagr = Math.pow(I.history.reduce((p, g) => p * (1 + g / 100), 1), 1 / 3) - 1;
  m.append(h('div', { class: 'row', style: { marginBottom: '12px' } },
    h('div', { class: 'grow' }, h('h1', {}, ME.town.name), h('div', { class: 'muted' }, `${ME.town.character}.`))));
  m.append(h('div', { class: 'grid g6' }, [['Population', `${I.population} lakh`], ['Income per person', `₹${(I.income / 1000).toFixed(0)}k a year`], ['Chocolate market', `${lakh(I.market)} / qtr`], ['Our sales', `${lakh(ME.lastSales)} / qtr`], ['Our share', pct(ME.lastSales / I.market)], ['3-year growth', `~${Math.round(cagr * 100)}% a year`]].map(([l, v]) => h('div', { class: 'kpi' }, h('div', { class: 'l' }, l), h('div', { class: 'v', style: { fontSize: '24px' } }, v)))));
  m.append(h('div', { class: 'grid two-col', style: { marginTop: '14px' } },
    h('div', { class: 'card' }, h('h3', {}, 'Our business history'),
      h('table', { class: 't' }, h('tr', {}, h('th', {}, 'Year'), h('th', {}, 'Business growth')), I.history.map((g, i) => h('tr', {}, h('td', {}, `Year ${i + 1}`), h('td', {}, h('b', {}, `${g}%`)))), h('tr', {}, h('td', {}, '3-year CAGR'), h('td', {}, h('b', {}, `~${Math.round(cagr * 100)}%`)))),
      h('p', { style: { marginTop: '10px' } }, I.brief)),
    h('div', { class: 'card' }, h('h3', {}, 'Who lives here'), h('div', { class: 'small muted' }, 'Age groups (% of people)'), hbars(Object.entries(I.age).map(([k, v]) => ({ label: k, value: v, color: 'var(--s1)' })), { max: 50, fmt: v => `${v}%`, rowH: 28 }),
      h('div', { class: 'small muted', style: { marginTop: '8px' } }, 'Shopper segments (% of chocolate buyers)'), hbars(Object.entries(I.segments).map(([k, v]) => ({ label: k, value: v, color: 'var(--s3)' })), { max: 50, fmt: v => `${v}%`, rowH: 28 }))));
  m.append(h('div', { class: 'grid two-col', style: { marginTop: '14px' } },
    h('div', { class: 'card' }, h('h3', {}, 'Key localities'), I.localities.map(([n, t]) => h('div', { class: 'loc' }, h('b', {}, n), h('div', { class: 'small' }, t)))),
    h('div', { class: 'card' }, h('h3', {}, 'Market trends'), h('ul', { class: 'clean' }, I.trends.map(t => h('li', {}, t))),
      h('h3', { style: { marginTop: '14px' } }, 'Our rivals'), META.rivals.map(r => h('div', { class: 'loc' }, h('b', {}, r.name), ' ', h('span', { class: 'pill' }, r.style), h('div', { class: 'small muted' }, r.blurb))))));
}

// ----------------------------------------------------------------------------- customers
const REL_HELP = 'Relationship: how much the owner trusts us and likes doing business with us, from 0 to 100. It grows when we visit and run activities that suit the store, and falls when we ignore them. The stronger it is, the better every activity works there.';
const relWord = v => (v >= 70 ? 'Strong' : v >= 45 ? 'Good' : v >= 25 ? 'Cooling' : 'Weak');
function relMeter(v, small) {
  const col = v >= 70 ? 'var(--good)' : v >= 45 ? 'var(--gold)' : v >= 25 ? 'var(--copper)' : 'var(--bad)';
  return h('div', { class: `relwrap ${small ? 'sm' : ''}`, title: REL_HELP },
    h('div', { class: 'rellabel' }, h('span', {}, '🤝 Relationship: ', h('b', {}, relWord(v))), h('span', { class: 'muted' }, `${v}/100`)),
    h('div', { class: `relm ${small ? 'sm' : ''}` }, h('i', { style: { width: `${v}%`, background: col } })));
}
const relLegend = () => h('div', { class: 'small muted', style: { margin: '6px 0 10px' } }, h('b', {}, '🤝 Relationship meter: '), 'how much the owner trusts us, from 0 to 100. ', h('b', {}, 'Strong'), ' 70+ · ', h('b', {}, 'Good'), ' 45–69 · ', h('b', {}, 'Cooling'), ' 25–44 · ', h('b', {}, 'Weak'), ' below 25. Visits and activities that suit the store raise it; ignoring a customer lowers it. A strong relationship makes every activity work better there.');
function custCard(c, opts = {}) {
  const badge = c.status === 'prospect' ? h('span', { class: 'pill gold badge' }, 'Prospect') : c.status === 'won' ? h('span', { class: 'pill good badge' }, 'Won ✓') : h('span', { class: 'pill teal badge' }, 'Customer');
  return h('div', { class: `cust ${opts.sel ? 'sel' : ''}`, onclick: opts.onclick || (() => custDetail(c)) },
    h('div', { class: 'shot', style: { backgroundImage: `url(${img(c.store)})` } }),
    h('div', { class: 'face', style: { backgroundImage: `url(${img(c.face)})` } }), badge,
    opts.sel ? h('div', { class: 'tick' }, opts.sel) : null,
    h('div', { class: 'body' },
      h('div', { class: 'name' }, c.name),
      h('div', { class: 'meta' }, `${c.typeLabel} · ${c.owner}`),
      h('div', { class: 'small', style: { marginTop: '4px' } }, c.status === 'prospect' ? `Could buy ${lakh(c.potential)} a quarter` : `Buys ${lakh(c.lastSales)} a quarter`),
      relMeter(c.rel, true),
      c.status === 'prospect' && c.progress > 0 ? h('div', { class: 'tiny muted' }, `${pct(c.progress)} of the way to a first order`) : null,
      opts.onclick ? h('a', { href: '#', class: 'tiny', onclick: e => { e.preventDefault(); e.stopPropagation(); custDetail(c); } }, 'Open profile') : null));
}
function custDetail(c) {
  const v = c.visit, rv = META.rivals.find(r => r.id === c.rival);
  const skus = Object.entries(c.skuNow || {}).filter(([, x]) => x > 0.01).sort((a, b) => b[1] - a[1]);
  const close = () => ov.remove();
  const ov = h('div', { class: 'modal', onclick: e => { if (e.target === ov) close(); } }, h('div', { class: 'box' },
    h('button', { class: 'ghost small x', onclick: close }, '✕'),
    h('div', { class: 'row', style: { alignItems: 'flex-start', gap: '16px' } },
      h('div', { class: 'mshot', style: { backgroundImage: `url(${img(c.store)})` } }),
      h('div', { class: 'grow' }, h('div', { class: 'eyebrow' }, `${c.typeLabel} · ${c.status === 'prospect' ? 'Prospect' : c.status === 'won' ? 'New customer' : 'Customer'}`), h('h2', { style: { margin: '2px 0' } }, c.name),
        h('div', { class: 'row small' }, h('div', { class: 'mface', style: { backgroundImage: `url(${img(c.face)})` } }), h('span', {}, `Owner: ${c.owner}`)), h('p', { class: 'small' }, c.profile), relMeter(c.rel))),
    h('div', { class: 'grid g6', style: { marginTop: '12px' } }, [['Visitors a day', `~${c.visitors}`], ['Average bill', `₹${c.bill}`], ['Our sales', c.status === 'prospect' ? '—' : `${lakh(c.lastSales)}/qtr`], ['Our share of its chocolate', c.status === 'prospect' ? '0%' : pct(c.ourShare)], ['Peak hours', c.peak], ['Season', c.season]].map(([l, x]) => h('div', { class: 'kpi' }, h('div', { class: 'l' }, l), h('div', { class: 'small', style: { fontWeight: 700, marginTop: '4px' } }, x)))),
    h('div', { class: 'grid two-col', style: { marginTop: '12px' } },
      h('div', { class: 'card flat' }, h('h3', {}, 'What it buys from us'), skus.length ? hbars(skus.map(([k, x]) => ({ label: SKU(k).name, value: x, color: 'var(--s1)' })), { fmt: x => lakh(x), rowH: 28 }) : h('p', { class: 'small muted' }, 'Nothing yet.'),
        c.history.length > 1 ? h('div', { class: 'small muted' }, `Sales by quarter: ${c.history.map(x => `${x.q ? `Q${x.q}` : 'Start'} ${lakh(x.sales)}`).join(' · ')}`) : null,
        h('p', { class: 'small', style: { marginTop: '8px' } }, `⚔️ Closest competitor: ${rv ? rv.name : c.rival} (${rv ? rv.style.toLowerCase() : ''}), which ${c.rivalPosition}.`)),
      h('div', { class: 'card flat visit' }, h('h3', {}, `📝 Last visit (${v.when})`),
        [['Mood', v.mood], ['What we discussed', v.discussed], ['Products that got attention', v.products], ['Customer’s response', v.response], ['Commitments', v.commitment], ['What the owner said', v.said ? `“${v.said}”` : ''], ['What we noticed in the store', v.observation]].filter(([, x]) => x).map(([l, x]) => h('div', { class: 'vrow' }, h('div', { class: 'tiny muted' }, l), h('div', { class: 'small' }, x)))))));
  document.body.append(ov);
}
function viewCustomers(m) {
  m.append(h('div', { class: 'row' }, h('h1', { class: 'grow' }, 'My customers'),
    h('div', { class: 'mixbtns' }, [['all', 'All'], ['active', 'Buying from us'], ['prospect', 'Prospects']].map(([k, t]) => h('button', { class: custFilter === k ? 'on' : '', onclick: () => { custFilter = k; render(); } }, t)))));
  m.append(h('p', { class: 'muted' }, 'Open any profile: footfall, what it buys, its competitor, and notes from the last visit. The owner’s words often hint at what its shoppers want.'), relLegend());
  const list = ME.town.customers.filter(c => custFilter === 'all' || (custFilter === 'active' ? isActive(c) : !isActive(c)));
  m.append(h('div', { class: 'grid g3' }, list.map(c => custCard(c))));
}

// ----------------------------------------------------------------------------- products
function viewProducts(m) {
  m.append(h('h1', {}, 'Our products in ' + ME.town.name), h('p', { class: 'muted' }, 'Prices are what shoppers pay in this town. Margin is what we keep. Growth compares last quarter with the one before.'));
  m.append(h('div', { class: 'card', style: { overflowX: 'auto' } }, h('table', { class: 't' },
    h('tr', {}, ['', 'Product', 'Price', 'Our margin', 'Sales last qtr', 'Share of our sales', 'Growth', 'Who buys it'].map(x => h('th', {}, x))),
    ME.town.products.map(p => h('tr', {},
      h('td', {}, h('img', { src: img(p.img), alt: '', style: { width: '64px', borderRadius: '8px' } })),
      h('td', {}, h('b', {}, p.name), p.launchQuarter && ME.quarter < p.launchQuarter ? h('div', { class: 'pill gold' }, `Launches Q${p.launchQuarter}`) : null, h('div', { class: 'tiny muted' }, p.line)),
      h('td', {}, `₹${p.price}`), h('td', {}, pct(p.margin)), h('td', {}, p.sales ? lakh(p.sales) : '—'), h('td', {}, p.sales ? pct(p.contribution) : '—'),
      h('td', {}, p.growth == null ? '—' : h('span', { class: `pill ${p.growth >= 0 ? 'good' : 'bad'}` }, spct(p.growth))), h('td', { class: 'small' }, p.segments))))));
}

// ----------------------------------------------------------------------------- quarter
function newsRow(list) {
  return h('div', { class: 'grid g2' }, list.map(n => h('div', { class: `news ${n.scope === 'flash' ? 'flash' : ''}` },
    h('div', { class: 'pic', style: { backgroundImage: `url(${img(n.img)})` } }),
    h('div', { class: 'txt' }, h('span', { class: `pill ${n.scope === 'town' ? 'gold' : n.scope === 'flash' ? 'dark' : ''}` }, n.scope === 'town' ? `${ME.town.name} only` : n.scope === 'flash' ? 'Flash news' : 'All towns'), h('h3', { style: { marginTop: '6px' } }, n.title), h('div', { class: 'small' }, n.text)))));
}
function snapshotCard(sn) {
  const li = (arr, f) => arr.length ? h('ul', { class: 'clean small' }, arr.map(x => h('li', {}, f ? f(x) : x))) : h('div', { class: 'small muted' }, '—');
  return h('details', { class: 'card snap', open: step === 0 ? '' : null },
    h('summary', {}, h('b', {}, `Last quarter at a glance (Q${sn.q})`), ' ', h('span', { class: `pill ${sn.met ? 'good' : 'bad'}` }, sn.met ? `Target kept: ${spct(sn.target)} → ${spct(sn.achieved)}` : `Target missed: ${spct(sn.target)} → ${spct(sn.achieved)}`), ' ', h('span', { class: 'pill' }, `Sales ${lakh(sn.sales)}`), ' ', h('span', { class: 'pill' }, `Score ${Math.round(sn.score)}`)),
    !sn.credible ? h('div', { class: 'rm' }, '🏢 Head Office noticed the missed target: this quarter your extra budget is halved and HO support is not available. Deliver this quarter to win back their trust.') : null,
    h('div', { class: 'grid g3', style: { marginTop: '10px' } },
      h('div', {}, h('div', { class: 'tiny muted' }, 'Customers that grew'), li(sn.up, x => `${x.name}: ${lakh(x.prev)} → ${lakh(x.sales)}`), sn.wins.length ? h('div', { class: 'small' }, `🤝 Won: ${sn.wins.join(', ')}`) : null),
      h('div', {}, h('div', { class: 'tiny muted' }, 'Customers that declined'), li(sn.down, x => `${x.name}: ${lakh(x.prev)} → ${lakh(x.sales)}`)),
      h('div', {}, h('div', { class: 'tiny muted' }, 'Products'), li(sn.skus, x => `${x.name}: ${lakh(x.sales)}${x.growth == null ? '' : ` (${spct(x.growth)})`}`)),
      h('div', {}, h('div', { class: 'tiny muted' }, 'Relationships'), li([...sn.relUp.map(x => `▲ ${x}`), ...sn.relDown.map(x => `▼ ${x}`)])),
      h('div', {}, h('div', { class: 'tiny muted' }, 'Activities and what they did'), li(sn.activities, x => `${x.verdict === 'good' ? '✓' : x.verdict === 'bad' ? '✗' : '•'} ${x.name}: ${x.learning}`)),
      h('div', {}, h('div', { class: 'tiny muted' }, 'Competitors and open opportunities'), li([...sn.competitor.map(x => `⚔️ ${x}`), ...sn.pending.map(x => `⏳ ${x}`)]))));
}
function viewQuarter(m) {
  if (!ME.quarter) {
    m.append(h('div', { class: 'card hero' }, h('div', { class: 'eyebrow' }, 'Before the game starts'), h('h1', {}, `Welcome, ${ME.me}`),
      h('p', { class: 'lead' }, `You are the new Area Business Manager for ${ME.town.name}. Use this time to learn your market: the facilitator will open Quarter 1 soon.`),
      h('div', { class: 'row' }, h('button', { class: 'gold', onclick: go('brief') }, 'Read my briefing'), h('button', { class: 'ghost', onclick: go('town') }, 'My town'), h('button', { class: 'ghost', onclick: go('customers') }, 'My customers'), h('button', { class: 'ghost', onclick: go('team') }, 'My team'), h('button', { class: 'ghost', onclick: go('products') }, 'Products'))));
    return;
  }
  const phase = ME.phase;
  m.append(h('div', { class: 'row' }, h('h1', { class: 'grow' }, `Quarter ${ME.quarter}`), h('span', { class: 'pill dark' }, { decide: 'Plan', pulse: 'Mid-quarter pulse', review: 'Results being prepared', published: 'Report ready' }[phase] || phase)));
  if (ME.snapshot && phase === 'decide') m.append(snapshotCard(ME.snapshot));
  if (phase === 'decide' && !ME.locked && step > 0) m.append(h('div', { class: 'row', style: { gap: '8px', margin: '8px 0' } }, h('b', { class: 'small' }, 'News:'), ME.news.map(n => h('span', { class: 'pill', title: n.text, style: { display: 'inline-flex', alignItems: 'center', gap: '6px' } }, h('img', { src: img(n.img), style: { width: '22px', height: '22px', borderRadius: '50%', objectFit: 'cover' } }), n.title))));
  else m.append(h('h3', { style: { marginTop: '10px' } }, 'This quarter’s news'), newsRow(ME.news));
  if (ME.copiedActivity) m.append(h('p', { class: 'pill bad', style: { marginTop: '10px' } }, `QuickBite is now copying your ${ACT(ME.copiedActivity).name}.`));
  m.append(h('div', { style: { height: '14px' } }));
  if (phase === 'decide' && ME.challenge && ME.challenge.status === 'open') challengeCard(m);
  if (phase !== 'published' && RM()) m.append(rmBanner());
  if (phase === 'decide' && !ME.locked) return wizard(m);
  if (phase === 'decide' && ME.locked) return lockedView(m);
  if (phase === 'pulse') return pulseView(m);
  if (phase === 'review') return m.append(h('div', { class: 'card' }, h('h2', {}, 'The quarter is closed'), h('p', {}, 'The facilitator is preparing your report. While you wait: what do you expect it to say, and why?')));
  if (phase === 'published') {
    const r = ME.reports.find(x => x.q === ME.quarter);
    return m.append(h('div', { class: 'card', style: { textAlign: 'center', padding: '40px' } }, h('h2', {}, r ? r.headline : 'Your report is ready'), h('p', { class: 'muted' }, 'Watch it, then read the report card below the video: it explains why each result happened.'), h('a', { class: 'btn gold', href: `/show.html?kind=quarter&q=${ME.quarter}` }, '▶ Play my quarter')));
  }
}

// The Regional Manager (the facilitator) asks for a bigger target. Accepting earns a bigger budget; pushing back needs a reason.
function challengeCard(m) {
  const c = ME.challenge, now = ME.locked ? ME.locked.decision.target : c.from;
  const why = h('textarea', { placeholder: 'Why is your current target the right one? (one sentence)', style: { minHeight: '60px' } });
  m.append(h('div', { class: 'card challenge', style: { marginBottom: '16px' } },
    h('div', { class: 'row' }, h('div', { style: { fontSize: '40px' } }, '📣'), h('div', { class: 'grow' }, h('h2', { style: { margin: 0 } }, 'Your Regional Manager is on the line'),
      h('p', { style: { margin: '4px 0 0' } }, c.note || `“+${now}%? I think you can do more. Can you commit to +${c.ask}%?”`))),
    h('div', { class: 'grid g2', style: { marginTop: '12px' } },
      acceptBox(c, now),
      h('div', { class: 'coachbox' }, h('b', {}, 'Push back'), h('p', { class: 'small' }, 'Keep your plan. A good manager can say no, with a reason.'), why,
        h('button', { class: 'ghost', style: { marginTop: '8px' }, onclick: async () => { try { await api('POST', '/api/challenge', { accept: false, reason: why.value }); toast('Your manager has your answer.'); await load(); } catch (e) { toast(e.message, true); } } }, 'Send my reason')))));
}

// Saying yes: the RM visits one customer with you, and you pick one perk.
let ACC = { visit: '', perk: '' };
function acceptBox(c, now) {
  const box = h('div', { class: 'coachbox good' });
  const draw = () => box.replaceChildren(
    h('b', {}, `Accept +${c.ask}% (${bandOf(c.ask).label})`),
    h('p', { class: 'small' }, `Say yes and your RM backs you: a joint visit plus one perk. ${budget(c.ask) > budget(now) ? `Your budget also grows from ${budget(now)} to ${budget(c.ask)} coins. ` : ''}Miss the bigger target and you lose target points.`),
    h('div', { class: 'small', style: { fontWeight: 700, marginTop: '6px' } }, '1. 🤝 Which customer should your RM visit with you?'),
    h('select', { onchange: e => { ACC.visit = e.target.value; } }, [['', '— choose a customer —'], ...ME.town.customers.map(x => [x.id, `${x.name}${x.status === 'prospect' ? ' (prospect: the RM opens the door)' : ` (relationship ${x.rel})`}`])].map(([v, t]) => h('option', { value: v, selected: v === ACC.visit ? '' : null }, t))),
    h('div', { class: 'small', style: { fontWeight: 700, margin: '10px 0 4px' } }, '2. Pick one perk'),
    h('div', { class: 'grid', style: { gap: '6px' } }, META.rmPerks.filter(p => p.id !== 'pulse' || ME.quarter >= 2).map(p => h('div', { class: `ho ${ACC.perk === p.id ? 'on' : ''}`, onclick: () => { ACC.perk = p.id; draw(); } }, h('b', {}, `${p.icon} ${p.name}`), h('div', { class: 'small' }, p.what)))),
    h('button', { class: 'gold', style: { marginTop: '10px' }, onclick: async () => {
      if (!ACC.visit) return toast('Choose the customer your RM will visit.', true);
      if (!ACC.perk) return toast('Pick one perk.', true);
      try { const r = await api('POST', '/api/challenge', { accept: true, visit: ACC.visit, perk: ACC.perk }); D = { ...blankDraft(), ...(ME.locked ? ME.locked.decision : D), target: r.ask, _q: ME.quarter }; saveDraft(); step = 3; ACC = { visit: '', perk: '' }; toast(`Target is now +${r.ask}%. Your RM is on board.`); await load(); } catch (e) { toast(e.message, true); }
    } }, `Accept +${c.ask}%`));
  draw(); return box;
}
// After accepting: what the RM is doing for you this quarter.
function rmBanner() {
  const c = RM(), p = perkOf(c.perk);
  const free = c.perk === 'free' ? (ME.locked ? ME.locked.decision.rmBonus : D.rmBonus) : null;
  return h('div', { class: 'card challenge', style: { marginBottom: '14px' } },
    h('div', { class: 'row' }, h('div', { style: { fontSize: '30px' } }, '📣'), h('div', { class: 'grow' },
      h('b', {}, `You accepted +${c.ask}%. Your Regional Manager is backing you.`),
      h('div', { class: 'small' }, `🤝 Joint visit: ${c.visitName}. ${p.icon} Perk: ${p.name}. ${p.what}`),
      c.perk === 'intel' ? h('div', { class: 'rm', style: { marginTop: '6px' } }, c.intel ? `🔎 Your RM says: ${c.intel.text}` : '🔎 Your RM says: you have already found what every customer is quietly asking for. Well done.') : null,
      c.perk === 'free' && !ME.locked ? h('div', { class: 'small', style: { marginTop: '4px' } }, free && free.act ? `🎁 Free: ${ACT(free.act).name} at ${cust(free.id)?.name}.` : '🎁 Choose your free activity on step 4 (Activities).') : null,
      c.perk === 'free' && ME.locked && free ? h('div', { class: 'small', style: { marginTop: '4px' } }, `🎁 Free: ${ACT(free.act).name} at ${cust(free.id)?.name}.`) : null,
      !ME.locked && ME.phase === 'decide' ? h('div', { class: 'small', style: { marginTop: '4px' } }, 'Adjust your plan, then lock again.') : null)));
}
// The RM's free activity: one more tick for a chosen customer, at no cost.
function freeActCard(F) {
  const ok = id => D.rmBonus && D.rmBonus.id === id;
  if (D.rmBonus && (!F.includes(D.rmBonus.id) || D.acts[D.rmBonus.act].includes(D.rmBonus.id))) { D.rmBonus = null; saveDraft(); }
  const opts = [];
  for (const a of META.customerActs) for (const id of F) if (!D.acts[a].includes(id)) opts.push([`${a}|${id}`, `${ACT(a).icon} ${ACT(a).name} at ${cust(id).name}`]);
  const val = D.rmBonus ? `${D.rmBonus.act}|${D.rmBonus.id}` : '';
  return h('div', { class: 'card challenge', style: { marginTop: '14px' } }, h('h3', {}, '🎁 Your RM’s free activity'),
    h('p', { class: 'small muted' }, 'One extra activity for a chosen customer, at no coin cost. Pick one the customer does not already have.'),
    h('select', { onchange: e => { const [act, id] = e.target.value.split('|'); D.rmBonus = act ? { act, id } : null; saveDraft(); render(); } }, [['', '— choose the free activity —'], ...opts].map(([v, t]) => h('option', { value: v, selected: v === val ? '' : null }, t))));
}

function lockedView(m) {
  m.append(h('div', { class: 'card' }, h('h2', {}, '🔒 Plan locked'), h('p', {}, 'You can unlock and change it until the facilitator closes the quarter.'), summary(ME.locked.decision),
    h('div', { class: 'row', style: { marginTop: '12px' } }, h('button', { class: 'ghost', onclick: async () => { if (!confirm('Unlock your plan?')) return; await api('POST', '/api/unlock'); D = { ...blankDraft(), ...ME.locked.decision, _q: ME.quarter }; saveDraft(); await load(); } }, 'Unlock and edit'))));
}

function wizard(m) {
  const nav = h('div', { class: 'steps' }, STEPS.map((t, i) => h('button', { class: `${i === step ? 'on' : ''} ${doneStep(i) ? 'done' : ''}`, onclick: () => { step = i; render(); window.scrollTo(0, 0); } }, `${i + 1}. ${t}`)));
  const body = h('div');
  m.append(nav, body);
  [stepTarget, stepCustomers, stepProducts, stepActivities, stepPeople, stepIdea, stepReview][step](body);
  const b = budget(D.target), sp = spent();
  m.append(h('div', { class: 'sticky-sum row' },
    step > 0 ? h('button', { class: 'ghost', onclick: () => { step--; render(); window.scrollTo(0, 0); } }, '← Back') : null,
    h('div', { class: 'grow small muted' }, `Target ${spct(D.target / 100)} (${bandOf(D.target).label}) · grow ${D.grow.length}, build ${D.build.length} · ${sp}/${b} coins${D.ho ? ' · HO support' : ''}`),
    step < STEPS.length - 1 ? h('button', { class: 'gold', onclick: () => { step++; render(); window.scrollTo(0, 0); } }, 'Next →') : null));
}
function doneStep(i) { return [true, focus().length > 0, focus().length > 0 && focus().every(id => D.lead[id]), spent() > 0 && spent() <= budget(D.target), !ME.field || D.people.moves.length > 0 || !!D.people.reward, (D.idea || '').trim().length > 10, false][i]; }

// Think Big coach: the 2X path, the money on the table, and the ambition ladder so far.
function thinkBigCard() {
  const T = ME.thinkBig; if (!T) return null;
  const O = T.opps, BC = { Safe: 'safe', Stretch: 'stretch', Bold: 'bold', 'Very Bold': 'verybold' };
  return h('div', { class: 'card thinkbig', style: { marginBottom: '14px' } },
    h('div', { class: 'row' }, h('h2', { class: 'grow', style: { margin: 0 } }, '🚀 Think big'), T.streak >= 1 ? h('span', { class: 'pill gold' }, `Think Big streak: ${T.streak} quarter${T.streak > 1 ? 's' : ''}`) : null),
    h('p', { style: { margin: '6px 0 10px' } }, h('b', {}, 'Unless you think big, you cannot achieve big. '), T.nudge),
    h('div', { class: 'grid g3' },
      h('div', { class: 'kpi' }, h('div', { class: 'l' }, 'The 2X goal'), h('div', { class: 'v', style: { fontSize: '24px' } }, `${lakh(T.twoX)} / qtr`), h('div', { class: 'small muted' }, T.path.reached ? 'You are already there. Go beyond.' : `${lakh(T.gap)} more than today, ${T.path.left} quarter${T.path.left > 1 ? 's' : ''} left`)),
      h('div', { class: 'kpi' }, h('div', { class: 'l' }, 'On the 2X path this quarter'), h('div', { class: 'v', style: { fontSize: '24px' } }, `+${T.path.target}%`), h('div', { class: 'small muted' }, `${spct(T.path.perQuarter)} on last quarter`)),
      h('div', { class: 'kpi' }, h('div', { class: 'l' }, 'Money on the table'), h('div', { class: 'v', style: { fontSize: '24px' } }, lakh(O.prospects.value + O.shelf.value)), h('div', { class: 'small muted' }, 'a quarter, in customers you can already see'))),
    h('ul', { class: 'clean small', style: { marginTop: '10px' } },
      O.prospects.count ? h('li', {}, `🌱 ${O.prospects.count} prospects could buy ${lakh(O.prospects.value)} a quarter (biggest: ${O.prospects.top.join(', ')}).`) : null,
      O.shelf.value > 0 ? h('li', {}, `📈 Shelf our rivals still hold in our own stores: about ${lakh(O.shelf.value)} a quarter (most at ${O.shelf.top.join(', ')}).`) : null,
      O.hints.count ? h('li', {}, `📝 ${O.hints.count} owners have hinted at demand we have not served (${O.hints.names.join(', ')}…). Read their last-visit notes.`) : null),
    T.ladder.length ? h('div', { class: 'row small', style: { gap: '6px', marginTop: '6px' } }, h('b', {}, 'Your ambition so far:'), T.ladder.map(x => h('span', { class: 'bandpill', style: { background: BAND_COLOR[BC[x.band]] } }, `Q${x.q} ${x.band} ${spct(x.target)} ${x.met ? '✓' : '✗'}`))) : null,
    h('div', { class: 'row', style: { marginTop: '10px' } }, h('button', { class: 'gold small', onclick: () => { D.target = Math.min(META.targetMax, T.path.target); saveDraft(); render(); } }, `Aim for the 2X path: +${Math.min(META.targetMax, T.path.target)}%`),
      h('span', { class: 'small muted' }, 'Then build a plan big enough to carry it.')));
}

function stepTarget(b) {
  b.append(thinkBigCard());
  const nowCum = ME.cumulative, pills = h('div'), big = h('div', { class: 'big' }), tgt = h('div', { class: 'serif', style: { fontSize: '28px' } }), jumpEl = h('div', { class: 'serif', style: { fontSize: '28px' } });
  const coinsEl = h('div', { class: 'serif', style: { fontSize: '28px', color: 'var(--teal)' } }), bandBox = h('div', { class: 'bandbox' }), road = h('div', { class: 'small' }), roadBar = h('i'), mark = h('i', { class: 'mk' }), hoNote = h('div', { class: 'small' });
  const paint = () => {
    const t = D.target, band = bandOf(t), aim = ME.startSales * (1 + t / 100), j = jumpFor(t);
    big.textContent = spct(t / 100); tgt.textContent = lakh(aim); jumpEl.textContent = spct(j); coinsEl.textContent = `${budget(t)} coins`;
    bandBox.style.background = BAND_COLOR[band.id]; bandBox.replaceChildren(h('b', {}, band.label), ' ', band.line, t >= 25 ? h('div', { class: 'small', style: { marginTop: '4px' } }, '👏 Ambition noted. Now make sure your customers, products and activities can carry it.') : null);
    const goal = ME.startSales * 2; roadBar.style.width = pct(Math.min(1, aim / goal)); mark.style.left = pct(Math.min(1, ME.lastSalesExact / goal));
    road.textContent = `Road to 2X: today ${lakh(ME.lastSalesExact)} · this target takes you to ${lakh(aim)} · 2X is ${lakh(goal)} a quarter.`;
    hoNote.textContent = !ME.credible ? '🏢 Head Office support is not available this quarter (last target missed by more than 5%).' : j >= META.hoMinJump ? '🏢 This target qualifies for Head Office support (step 4).' : `🏢 Head Office backs plans that promise at least +${Math.round(META.hoMinJump * 100)}% over last quarter.`;
  };
  paint();
  pills.append(...META.targetBands.map(x => h('span', { class: 'bandpill', style: { background: BAND_COLOR[x.id] } }, `${x.label} ${x.id === 'safe' ? '0–20%' : x.id === 'stretch' ? '20–40%' : x.id === 'bold' ? '40–60%' : '60%+'}`)));
  b.append(h('div', { class: 'card' }, h('h2', {}, '1. Set your target'),
    h('p', { class: 'muted' }, `Targets are measured against where the town started: ${lakh(ME.startSales)} a quarter before the game. ${ME.quarter > 1 ? `You are now at ${spct(nowCum)} (${lakh(ME.lastSalesExact)} last quarter).` : ''} +100% is 2X.`),
    pills,
    h('div', { class: 'row', style: { gap: '28px', marginTop: '10px' } }, big, h('div', {}, h('div', { class: 'small muted' }, 'Sales this quarter'), tgt), h('div', {}, h('div', { class: 'small muted' }, 'Jump over last quarter'), jumpEl), h('div', {}, h('div', { class: 'small muted' }, 'Budget you earn'), coinsEl)),
    h('input', { type: 'range', class: 'slider', min: 0, max: META.targetMax, step: 1, value: D.target, 'aria-label': 'Target growth', oninput: e => { D.target = Number(e.target.value); saveDraft(); paint(); } }),
    h('div', { class: 'row small muted' }, h('span', { class: 'grow' }, '+0%'), h('span', { class: 'grow', style: { textAlign: 'center' } }, '+100% = 2X'), h('span', {}, `+${META.targetMax}%`)),
    bandBox,
    h('div', { class: 'road' }, h('div', { class: 'roadbar' }, roadBar, mark), road), hoNote,
    h('p', { class: 'small muted' }, 'Bold plans get backing: the bigger the jump you promise over last quarter, the bigger your Cocoa Coin budget (up to 200). A target is a promise: miss it and you lose target points, and miss it by more than 5% and Head Office trims next quarter’s backing.')));
}

function stepCustomers(b) {
  const toggle = (c, group) => {
    const L = D[group];
    if (L.includes(c.id)) { D[group] = L.filter(x => x !== c.id); delete D.lead[c.id]; for (const a of META.customerActs) D.acts[a] = D.acts[a].filter(x => x !== c.id); }
    else { if (L.length >= 3) return toast(`At most 3 customers to ${group}.`, true); L.push(c.id); D.lead[c.id] = D.lead[c.id] || 'range'; }
    saveDraft(); render();
  };
  b.append(h('div', { class: 'card' }, h('h2', {}, '2. Prioritise your customers'), h('p', { class: 'muted' }, 'Choose up to 3 customers to GROW (they already buy from us) and up to 3 prospects to BUILD (new business). Customers you leave out get no attention this quarter, and they notice.'),
    h('div', { class: 'row' }, h('span', { class: 'pill teal' }, `Grow: ${D.grow.length}/3`), h('span', { class: 'pill gold' }, `Build: ${D.build.length}/3`)), relLegend()));
  if (ME.field) b.append(beatStrip());
  b.append(h('h3', { style: { marginTop: '14px' } }, '📈 Grow existing business'), h('div', { class: 'grid g3' }, ME.town.customers.filter(isActive).map(c => custCard(c, { sel: D.grow.includes(c.id) ? '✓ Grow' : null, onclick: () => toggle(c, 'grow') }))));
  b.append(h('h3', { style: { marginTop: '14px' } }, '🌱 Build new business'), h('div', { class: 'grid g3' }, ME.town.customers.filter(c => !isActive(c)).map(c => custCard(c, { sel: D.build.includes(c.id) ? '✓ Build' : null, onclick: () => toggle(c, 'build') }))));
}

function stepProducts(b) {
  b.append(h('div', { class: 'card' }, h('h2', {}, '3. Choose what to lead with'), h('p', { class: 'muted' }, 'For each chosen customer, pick up to 3 products to push, or the full range. The full range is safe; the right products, where shoppers want them, can open new sales. Too many dilutes your focus. Read what the owner told you.')));
  if (!focus().length) return b.append(h('p', { class: 'card' }, 'Choose customers first.'));
  const opts = [{ id: 'range', name: 'Full range' }, ...skuAvail(ME.quarter)];
  b.append(h('div', { class: 'grid g2', style: { marginTop: '14px' } }, focus().map(id => {
    const c = cust(id), top = Object.entries(c.skuNow || {}).sort((a, x) => x[1] - a[1]).slice(0, 3).filter(x => x[1] > 0.01);
    return h('div', { class: 'card' },
      h('div', { class: 'row', style: { alignItems: 'flex-start' } }, h('div', { class: 'thumb', style: { backgroundImage: `url(${img(c.store)})` } }),
        h('div', { class: 'grow' }, h('b', {}, c.name), h('div', { class: 'tiny muted' }, `${c.typeLabel} · ${D.grow.includes(id) ? 'Grow' : 'Build'}`),
          h('div', { class: 'small', style: { marginTop: '4px' } }, top.length ? `Buys now: ${top.map(([k, x]) => `${SKU(k).name} ${lakh(x)}`).join(', ')}` : 'Does not buy from us yet.'),
          h('div', { class: 'small note' }, `📝 ${c.visit.said ? `“${c.visit.said}” · ` : ''}${c.visit.observation}`))),
      h('div', { class: 'mixbtns', style: { marginTop: '8px' } }, opts.map(o => { const L = leadList(D.lead[id]), on = o.id === 'range' ? !L.length : L.includes(o.id);
        return h('button', { class: on ? 'on' : '', title: o.segments || 'A bit of everything', onclick: () => {
          if (o.id === 'range') D.lead[id] = 'range';
          else { const nl = on ? L.filter(x => x !== o.id) : [...L, o.id]; if (nl.length > 3) return toast('Up to 3 products per customer. Focus wins.', true); D.lead[id] = nl.length ? nl.join('+') : 'range'; }
          saveDraft(); render(); } }, o.price ? `${on && o.id !== 'range' ? '✓ ' : ''}${o.name} · ₹${ME.town.products.find(p => p.id === o.id).price}` : o.name); })),
      leadList(D.lead[id]).length > 1 ? h('div', { class: 'tiny muted', style: { marginTop: '4px' } }, 'Several products: the best fit carries it, a poor fit drags it down.') : null);
  })));
}

function stepActivities(b) {
  const B = budget(D.target), sp = spent(), F = focus();
  b.append(h('div', { class: 'card' }, h('h2', {}, '4. Plan your activities'),
    h('p', { class: 'muted' }, `Decide who gets what. Each tick costs coins for that customer. Your ${bandOf(D.target).label.toLowerCase()} target earns ${B} Cocoa Coins. You do not have to spend them all: every unspent coin stays in your profit (₹${META.coinRupees.toLocaleString('en-IN')} each). Coins work best where the store’s shoppers respond to the activity.`),
    h('div', { class: 'row' }, h('div', { class: 'big', style: { color: sp > B ? 'var(--bad)' : 'var(--teal)' } }, `${sp}`), h('div', { class: 'muted' }, `/ ${B} coins used`), h('div', { class: 'grow' }), h('div', { class: 'meter', style: { width: '40%' } }, h('i', { style: { width: pct(Math.min(1, sp / B)), background: sp > B ? 'var(--bad)' : '' } }))),
    sp > B ? h('div', { class: 'pill bad' }, `Over budget by ${sp - B} coins: untick something.`) : null));
  if (!F.length) return b.append(h('p', { class: 'card' }, 'Choose customers first.'));
  const acts = META.customerActs.map(ACT);
  b.append(h('div', { class: 'card', style: { marginTop: '14px', overflowX: 'auto' } }, h('table', { class: 't matrix' },
    h('tr', {}, h('th', {}, 'Customer'), acts.map(a => h('th', { title: a.blurb }, h('div', {}, `${a.icon} ${a.name}`), h('div', { class: 'tiny muted' }, `${a.cost} coins`), ME.copiedActivity === a.id ? h('div', { class: 'pill bad' }, 'Copied') : null))),
    F.map(id => { const c = cust(id); return h('tr', {},
      h('td', {}, h('b', {}, c.name), h('div', { class: 'tiny muted' }, `${c.typeLabel} · ${D.grow.includes(id) ? 'Grow' : 'Build'} · ${SKU(D.lead[id] || 'range').name}`), relMeter(c.rel, true)),
      acts.map(a => { const on = D.acts[a.id].includes(id), tired = (c.fatigue || {})[a.id] || 0;
        return h('td', { class: `cell ${on ? 'on' : ''}`, onclick: () => { D.acts[a.id] = on ? D.acts[a.id].filter(x => x !== id) : [...D.acts[a.id], id]; saveDraft(); render(); } },
          h('span', { class: 'box' }, on ? '✓' : ''), tired >= 0.3 ? h('div', { class: 'tiny', style: { color: 'var(--copper)' } }, `tired ${pct(tired)}`) : null); })); }))));
  b.append(h('div', { class: 'grid two-col', style: { marginTop: '14px' } },
    h('div', { class: 'card' }, h('h3', {}, '📱 Digital (whole town)'), h('p', { class: 'small muted' }, 'Social posts, WhatsApp groups and delivery apps reach every store’s shoppers, strongest where shoppers are young and online.'),
      h('div', { class: 'mixbtns' }, META.digitalLevels.map(l => h('button', { class: D.digital === l.level ? 'on' : '', onclick: () => { D.digital = l.level; saveDraft(); render(); } }, `${l.name}${l.coins ? ` · ${l.coins} coins` : ''}`)))),
    hoCard()));
  if (RM() && RM().perk === 'free') b.append(freeActCard(F));
  if (ME.field) b.append(h('p', { class: 'small muted', style: { marginTop: '14px' } }, '👥 Your field team’s moves are on the next step: People.'));
}

// ----------------------------------------------------------------------------- field team
function beatStrip() {
  return h('div', { class: 'card', style: { marginTop: '10px' } }, h('div', { class: 'small muted' }, `Your MRs’ beats. More than ${META.field.beatLoad} chosen customers on one beat overloads that MR; none leaves them idle.`),
    h('div', { class: 'row', style: { flexWrap: 'wrap', marginTop: '6px' } }, ME.field.mrs.map(m => { const n = loadOf(m);
      return h('span', { class: `pill ${n > META.field.beatLoad ? 'bad' : n === 0 ? '' : 'teal'}`, title: m.beat.map(x => x.name).join(', ') }, `${m.name.split(' ')[0]}: ${n} chosen${n > META.field.beatLoad ? ' · overloaded' : n === 0 ? ' · idle' : ''}`); })));
}
// The player's own read of each MR on the Skill–Will matrix. The game never tells them; they judge from the file.
const placeKey = () => `bt3-place-${ME.team.id}`;
const PLACE = () => JSON.parse(localStorage.getItem(placeKey()) || '{}');
const setPlace = (mr, qd) => { const p = PLACE(); if (qd) p[mr] = qd; else delete p[mr]; localStorage.setItem(placeKey(), JSON.stringify(p)); render(); };
const QORDER = ['guide', 'delegate', 'direct', 'excite']; // top-left, top-right, bottom-left, bottom-right
const initials = n => n.split(' ').map(x => x[0]).join('').slice(0, 2);
// A photo if one is in public/img/team/<id>.jpg, otherwise the MR's initials.
const avatar = (m, size = 54) => h('div', { class: 'av', style: { width: `${size}px`, height: `${size}px`, fontSize: `${Math.round(size * 0.36)}px` } }, initials(m.name),
  h('img', { src: `/img/team/${m.id.endsWith('-new') ? 'rohan-verma' : m.id}.jpg`, alt: '', onerror: e => e.target.remove() }));

function matrixCard(editable) {
  const Q = META.field.quadrants, place = PLACE(), mrs = ME.field.mrs;
  const chip = m => h('span', { class: 'mxchip', onclick: () => mrDetail(m) }, avatar(m, 26), m.name.split(' ')[0]);
  const cell = k => h('div', { class: `mxcell ${k}` }, h('b', {}, Q[k].name), h('div', { class: 'tiny muted' }, Q[k].when), h('div', { class: 'tiny' }, Q[k].style),
    h('div', { class: 'row', style: { flexWrap: 'wrap', gap: '6px', marginTop: '6px' } }, mrs.filter(m => place[m.id] === k).map(chip)));
  return h('div', { class: 'card', style: { marginTop: '14px' } },
    h('h3', {}, '🧭 Your Skill–Will matrix'),
    h('p', { class: 'small muted' }, 'Where would you place each MR, for the task that matters most this quarter: growing the stores on their beat? Read their file first. This is your judgement: the game does not tell you. Your report will show how each MR responded to what you did.'),
    h('div', { class: 'mxwrap' }, h('div', { class: 'mxy' }, 'Will (motivation) →'), h('div', { class: 'mxgrid' }, QORDER.map(cell)), h('div', { class: 'mxx' }, 'Skill →')),
    editable ? h('div', { class: 'grid g3', style: { marginTop: '10px' } }, mrs.map(m => h('div', { class: 'row small', style: { gap: '8px' } }, avatar(m, 30), h('b', {}, m.name.split(' ')[0]),
      h('select', { onchange: e => setPlace(m.id, e.target.value) }, [['', '— place on the matrix —'], ...QORDER.map(k => [k, `${Q[k].name} (${Q[k].when.toLowerCase()})`])].map(([v, x]) => h('option', { value: v, selected: (place[m.id] || '') === v ? '' : null }, x)))))) : null);
}

function mrDetail(m) {
  const P = m.profile, close = () => ov.remove();
  const sec = (title, ...kids) => h('div', { class: 'card flat', style: { marginTop: '10px' } }, h('h3', {}, title), ...kids);
  const ov = h('div', { class: 'modal', onclick: e => { if (e.target === ov) close(); } }, h('div', { class: 'box' },
    h('button', { class: 'ghost small x', onclick: close }, '✕'),
    h('div', { class: 'row', style: { gap: '16px', alignItems: 'center' } }, avatar(m, 84), h('div', { class: 'grow' }, h('div', { class: 'eyebrow' }, `Field rep (MR) · ${ME.town.name}`), h('h2', { style: { margin: '2px 0' } }, m.name),
      h('div', { class: 'small' }, `In the team: ${P.tenure} · Before: ${P.before}`), m.atRisk ? h('span', { class: 'pill bad' }, 'A rival has made an offer') : null)),
    h('div', { class: 'grid g4', style: { marginTop: '12px' } }, [['Calls', P.calls], ['Beat coverage', P.coverage], ['Product knowledge', P.knowledge], ['Merchandising', P.merch]].map(([l, x]) => h('div', { class: 'kpi' }, h('div', { class: 'l' }, l), h('div', { class: 'small', style: { fontWeight: 700, marginTop: '4px' } }, x)))),
    h('div', { class: 'grid two-col' },
      sec('🗺 Beat: the customers this MR covers', h('ul', { class: 'clean small' }, m.beat.map(x => { const c = cust(x.id); return h('li', {}, h('b', {}, x.name), c ? ` · ${c.typeLabel} · ${c.status === 'prospect' ? 'prospect' : `buys ${lakh(c.lastSales)} a quarter`} · relationship ${relWord(c.rel).toLowerCase()}` : ''); })),
        m.lastGrowth != null ? h('div', { class: 'small muted' }, `Beat growth last quarter: ${spct(m.lastGrowth)}`) : null),
      sec('💪 Strengths and gaps', h('div', { class: 'tiny muted' }, 'Strengths'), h('ul', { class: 'clean small' }, P.strengths.map(x => h('li', {}, x))), h('div', { class: 'tiny muted' }, 'Gaps'), h('ul', { class: 'clean small' }, P.gaps.map(x => h('li', {}, x))))),
    h('div', { class: 'grid two-col' },
      sec(`📋 Last performance review · ${P.review.when}`, h('div', { class: 'small' }, h('b', {}, 'Rating: '), P.review.rating), h('p', { class: 'small' }, P.review.text)),
      sec(`💬 Last coaching conversation · ${P.coaching.when}`, h('p', { class: 'small' }, P.coaching.text))),
    h('div', { class: 'grid two-col' },
      sec('🌱 Their own development plan', h('p', { class: 'small', style: { fontStyle: 'italic' } }, P.plan)),
      sec('📝 My notes', h('ul', { class: 'clean small' }, P.notes.map(x => h('li', {}, x)))))));
  document.body.append(ov);
}

const loadOf = m => m.beat.filter(x => focus().includes(x.id)).length;
function mrCard(m, opts = {}) {
  const P = m.profile, n = loadOf(m);
  return h('div', { class: 'card' },
    h('div', { class: 'row', style: { gap: '12px' } }, avatar(m), h('div', { class: 'grow' }, h('b', {}, m.name), h('div', { class: 'tiny muted' }, `In the team: ${P.tenure}`))),
    h('div', { class: 'small', style: { marginTop: '8px', fontStyle: 'italic' } }, `“${P.plan.replace(/^“|”$/g, '').split('. ')[0].replace(/\.$/, '')}.”`),
    h('div', { class: 'tiny muted', style: { marginTop: '6px' } }, `Beat: ${m.beat.map(x => `${ME.quarter && focus().includes(x.id) ? '✓ ' : ''}${x.name}`).join(', ')}`),
    ME.quarter ? h('div', { class: `pill ${n > META.field.beatLoad ? 'bad' : n ? 'teal' : ''}`, style: { marginTop: '6px' } }, `${n} of your chosen customers${n > META.field.beatLoad ? ': overloaded' : n === 0 ? ': idle' : ''}`) : null,
    m.atRisk ? h('div', { class: 'pill bad', style: { marginTop: '6px' } }, 'A rival has made an offer') : null,
    m.lastGrowth != null ? h('div', { class: 'tiny muted', style: { marginTop: '4px' } }, `Beat growth last quarter: ${spct(m.lastGrowth)}`) : null,
    h('div', { style: { marginTop: '8px' } }, h('button', { class: 'ghost small', onclick: () => mrDetail(m) }, 'Open their file')),
    opts.moves ? opts.moves(m) : null);
}

// Top tab: the team, from day one (including Round 1, before any quarter starts).
function viewTeam(m) {
  if (!ME.field) return m.append(h('p', { class: 'card' }, 'No field team in this game.'));
  m.append(h('h1', {}, 'My team'), h('p', { class: 'muted' }, `Three field reps (MRs) cover ${ME.town.name} for you, each on a fixed beat of four customers. Open each file: their last review, the last coaching conversation, their own development plan and your notes. Then decide how you will lead each of them.`));
  m.append(h('div', { class: 'grid teamgrid' }, ME.field.mrs.map(x => mrCard(x))));
  m.append(matrixCard(true));
  if (ME.field.left.length) m.append(h('p', { class: 'tiny muted' }, `Left the team: ${ME.field.left.map(x => `${x.name} (Q${x.leftQ})`).join(', ')}.`));
}

// Wizard step 5: people moves, guided by where the player placed each MR.
function stepPeople(b) {
  if (!ME.field) return b.append(h('p', { class: 'card' }, 'No field team in this game.'));
  const P = D.people, F = META.field, has = (mr, act) => P.moves.some(x => x.mr === mr && x.act === act), place = PLACE();
  const toggle = (mr, act) => {
    if (has(mr, act)) P.moves = P.moves.filter(x => !(x.mr === mr && x.act === act));
    else { if (P.moves.length >= F.maxMoves) return toast(`You have time for ${F.maxMoves} people moves a quarter. Remove one first.`, true);
      if (act === 'joint' && P.moves.filter(x => x.act === 'joint').length >= F.maxJoint) return toast(`At most ${F.maxJoint} extra joint field-work days a quarter.`, true);
      P.moves.push({ mr, act }); }
    saveDraft(); render();
  };
  const setReward = mr => { if (!ME.field.rewardOpen) return toast(`You have already rewarded an MR in ${ME.field.rewardHalf}.`, true); P.reward = P.reward === mr ? null : mr; saveDraft(); render(); };
  b.append(h('div', { class: 'card' }, h('h2', {}, '5. Lead your people'),
    h('p', { class: 'muted' }, `You already spend one joint field-work day with every MR each quarter. On top of that you have time for ${F.maxMoves} people moves (at most ${F.maxJoint} extra joint days), and one reward each half-year (${ME.field.rewardHalf}: ${ME.field.rewardOpen ? 'available' : 'already used'}). Give each MR the support they actually need.`),
    ME.field.alert ? h('div', { class: 'pill bad', style: { margin: '6px 0' } }, `⚠ ${ME.field.alert.title}: ${ME.field.alert.text}`) : null,
    h('div', { class: 'row small', style: { flexWrap: 'wrap', margin: '6px 0' } }, h('span', { class: 'pill gold' }, `Moves: ${P.moves.length}/${F.maxMoves}`)),
    h('details', { class: 'small' }, h('summary', {}, 'What each move does'), h('ul', { class: 'clean small' }, [...F.moves, F.reward].map(x => h('li', {}, h('b', {}, `${x.icon} ${x.name}: `), `${x.what} ${x.best}`))))));
  b.append(matrixCard(true));
  b.append(h('div', { class: 'grid teamgrid', style: { marginTop: '14px' } }, ME.field.mrs.map(x => mrCard(x, { moves: m => {
    const qd = place[m.id], fits = qd ? F.quadrants[qd].moves : [];
    return h('div', { style: { marginTop: '10px' } },
      h('div', { class: 'tiny muted' }, qd ? `You placed ${m.name.split(' ')[0]} in ${F.quadrants[qd].name}: ${F.quadrants[qd].style} ★ marks moves that usually fit there.` : 'Place this MR on the matrix above to see which moves usually fit.'),
      h('div', { class: 'mixbtns', style: { marginTop: '6px' } }, F.moves.map(x => h('button', { class: has(m.id, x.id) ? 'on' : '', title: `${x.what} ${x.best}`, onclick: () => toggle(m.id, x.id) }, `${has(m.id, x.id) ? '✓ ' : ''}${x.icon} ${x.name}${fits.includes(x.id) ? ' ★' : ''}`)),
        h('button', { class: P.reward === m.id ? 'on' : '', disabled: !ME.field.rewardOpen, title: `${F.reward.what} ${F.reward.best}`, onclick: () => setReward(m.id) }, `${P.reward === m.id ? '✓ ' : ''}${F.reward.icon} Reward`)));
  } }))));
}

function hoCard() {
  const ok = hoOk(), fast = RM() && RM().perk === 'hofast';
  return h('div', { class: 'card' }, h('h3', {}, '🏢 Head Office support (optional, one per quarter)'),
    h('p', { class: 'small muted' }, fast ? '🏢 Fast-tracked by your RM: any one support, at no cost to your profit.' : ok ? 'HO pays for it, but charges the cost to your profit. Ask only when it fits your plan.' : !ME.credible ? 'Not available this quarter: you missed last quarter’s target by more than 5%.' : `Available when your target promises at least +${Math.round(META.hoMinJump * 100)}% over last quarter.`),
    h('div', { class: 'grid', style: { gap: '8px' } }, [{ id: '', name: 'No support', icon: '—', what: 'Keep the profit.', when: '' }, ...META.hoSupport].map(o => h('div', { class: `ho ${D.ho === o.id ? 'on' : ''} ${!ok && o.id ? 'off' : ''}`, onclick: () => { if (!ok && o.id) return toast('Head Office support is not available for this plan.', true); D.ho = o.id; saveDraft(); render(); } },
      h('div', { class: 'row' }, h('b', { class: 'grow' }, `${o.icon} ${o.name}`), o.cost ? h('span', { class: 'pill' }, fast ? 'free (RM)' : `${lakh(o.cost)} from profit`) : null), h('div', { class: 'small' }, o.what), o.when ? h('div', { class: 'tiny muted' }, o.when) : null))));
}

function stepIdea(b) {
  const f = (k, label, ph, rows) => h('div', {}, label ? h('label', {}, label) : null, h('textarea', { maxlength: k === 'idea' ? 1500 : 400, placeholder: ph, style: { minHeight: rows }, oninput: e => { D[k] = e.target.value; saveDraft(); } }, D[k] || ''));
  const ODDS = [[25, 'Long shot'], [50, 'Even chance'], [75, 'Likely'], [90, 'Almost sure']];
  const num = (n, t, sub) => h('div', { class: 'row', style: { gap: '10px', alignItems: 'flex-start', marginTop: '14px' } }, h('div', { class: 'qnum' }, n), h('div', { class: 'grow' }, h('b', {}, t), h('div', { class: 'small muted' }, sub)));
  b.append(h('div', { class: 'card' }, h('h2', {}, '6. Your big idea'),
    h('p', { class: 'muted' }, `One bold move that goes beyond routine and helps you hit your ${spct(D.target / 100)} target. Answer four simple questions. Your report will come back to each answer.`),
    num(1, 'What is your bold move?', 'The idea in one or two lines: where, for whom, and why now.'), f('idea', '', 'e.g. A late-night tasting stall at Brew & Books Café during exam week, with a reel contest for students.', '80px'),
    num(2, 'What needs to be done?', 'The steps, and which customers and activities in your plan carry it.'), f('ideaHow', '', 'e.g. Sampling and an event at the café, digital posts on student groups, Mini Moments on the counter.', '70px'),
    num(3, 'What must go right?', 'The critical success factors: the two or three things without which it fails.'), f('ideaCsf', '', 'e.g. The café owner agrees to stay open late; stock reaches the counter before exam week; students share the reels.', '70px'),
    num(4, 'How likely is it to succeed?', 'Your honest judgement. The report checks it against what happens.'),
    h('div', { class: 'mixbtns', style: { marginTop: '6px' } }, ODDS.map(([v, t]) => h('button', { class: D.ideaOdds === v ? 'on' : '', onclick: () => { D.ideaOdds = v; saveDraft(); render(); } }, `${t} · ${v}%`))),
    h('p', { class: 'small muted', style: { marginTop: '14px' } }, 'An idea with no matching activity in your plan delivers only half its value.')));
}

function summary(d) {
  const F = [...(d.grow || []), ...(d.build || [])];
  return h('div', { class: 'grid g2' },
    h('div', {}, h('div', { class: 'small muted' }, 'Target'), h('div', { class: 'serif', style: { fontSize: '28px' } }, `${spct(d.target / 100)} · ${bandOf(d.target).label}`)),
    h('div', {}, h('div', { class: 'small muted' }, 'Customers and lead product'), F.map(id => h('div', { class: 'small' }, `${(d.grow || []).includes(id) ? '📈' : '🌱'} ${cust(id)?.name} – ${SKU((d.lead || {})[id] || 'range').name}`))),
    h('div', {}, h('div', { class: 'small muted' }, 'Activities'), META.customerActs.filter(a => (d.acts[a] || []).length).map(a => h('div', { class: 'small' }, `${ACT(a).name}: ${d.acts[a].map(id => cust(id)?.name).join(', ')}`)), d.rmBonus ? h('div', { class: 'small' }, `🎁 Free from your RM: ${ACT(d.rmBonus.act).name} at ${cust(d.rmBonus.id)?.name}`) : null, h('div', { class: 'small' }, `Digital: ${META.digitalLevels[d.digital || 0].name}`), d.ho ? h('div', { class: 'small' }, `Head Office: ${META.hoSupport.find(x => x.id === d.ho).name}`) : null),
    ME.field ? h('div', {}, h('div', { class: 'small muted' }, 'Field team'), ((d.people || {}).moves || []).map(x => h('div', { class: 'small' }, `${(META.field.moves.find(y => y.id === x.act) || {}).icon || ''} ${(META.field.moves.find(y => y.id === x.act) || {}).name}: ${(ME.field.mrs.find(y => y.id === x.mr) || {}).name}`)), (d.people || {}).reward ? h('div', { class: 'small' }, `🏅 Reward: ${(ME.field.mrs.find(y => y.id === d.people.reward) || {}).name}`) : null, !((d.people || {}).moves || []).length && !(d.people || {}).reward ? h('div', { class: 'small' }, 'Only the routine joint day') : null) : null,
    h('div', {}, h('div', { class: 'small muted' }, 'Big idea'), h('div', { class: 'small' }, d.idea || '—'), d.ideaHow ? h('div', { class: 'tiny muted' }, `To do: ${d.ideaHow}`) : null, d.ideaCsf ? h('div', { class: 'tiny muted' }, `Must go right: ${d.ideaCsf}`) : null, d.ideaOdds != null ? h('div', { class: 'tiny muted' }, `Your odds: ${d.ideaOdds}%`) : null));
}

function stepReview(b) {
  const problems = [], B = budget(D.target);
  if (!focus().length) problems.push('Choose at least one customer.');
  if (spent() > B) problems.push(`Your plan uses ${spent()} coins; you have ${B}.`);
  if (RM() && RM().perk === 'free' && !D.rmBonus) problems.push('You have not chosen your RM’s free activity (step 4). You can still lock.');
  if (D.ho && !hoOk()) problems.push('Head Office support is not available for this target. Remove it on step 4.');
  if (focus().some(id => !META.customerActs.some(a => D.acts[a].includes(id)))) problems.push('A chosen customer gets no activity at all. It will notice. You can still lock.');
  if (ME.field && ME.field.mrs.some(m => loadOf(m) > META.field.beatLoad)) problems.push(`One MR has more than ${META.field.beatLoad} of your chosen customers: overloaded. You can still lock.`);
  if (ME.field && !D.people.moves.length && !D.people.reward) problems.push('You have made no people moves for your field team (step 5). You can still lock.');
  if ((D.idea || '').trim().length < 12) problems.push('Your big idea is empty or very short. You can still lock, but it will add nothing.');
  else if (!(D.ideaHow || '').trim() || !(D.ideaCsf || '').trim() || D.ideaOdds == null) problems.push('Your big idea is missing what needs to be done, what must go right, or your odds. You can still lock.');
  b.append(h('div', { class: 'card' }, h('h2', {}, '7. Review and lock'), summary(decision()),
    h('p', { class: 'small muted' }, `Coins: ${spent()} of ${B}${B - spent() > 0 ? ` (${B - spent()} unspent stay in profit)` : ''}.`),
    problems.length ? h('div', { style: { marginTop: '10px' } }, problems.map(p => h('div', { class: 'pill bad', style: { margin: '3px 0' } }, p))) : null,
    h('div', { class: 'row', style: { marginTop: '16px' } },
      h('button', { class: 'gold', onclick: async () => { if (!confirm('Lock your plan for this quarter?')) return; try { await api('POST', '/api/lock', { decision: decision() }); toast('Locked!'); step = 0; await load(); } catch (e) { toast(e.message, true); } } }, '🔒 Lock my plan'))));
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
  if (ME.pulse) return m.append(h('div', { class: 'card', style: { marginTop: '14px' } }, h('h2', {}, 'Pulse decision made'), h('p', {}, `You ${ME.pulse.change ? 'adjusted the plan' : 'kept the plan as it is'}. Waiting for the facilitator to close the quarter.`)));
  if (!ME.locked) return m.append(h('p', { class: 'card' }, 'You did not lock a plan; the facilitator used your latest draft or a fallback plan.'));
  const d = JSON.parse(JSON.stringify(ME.locked.decision)), F = [...d.grow, ...d.build];
  if (d.rmBonus) d.acts[d.rmBonus.act].push(d.rmBonus.id); // the RM's free activity can be moved too
  const maxMoves = META.pulseMax + (RM() && RM().perk === 'pulse' ? 1 : 0);
  P = P && P._q === ME.quarter ? P : { _q: ME.quarter, moves: Array.from({ length: maxMoves }, () => ({ act: '', from: '', to: '' })), swapOut: '', swapIn: '', swapLead: 'range' };
  const sel = (val, opts, on) => h('select', { onchange: e => on(e.target.value) }, opts.map(([v, t]) => h('option', { value: v, selected: v === val ? '' : null }, t)));
  const card = h('div', { class: 'card', style: { marginTop: '14px' } }, h('h2', {}, 'One adjustment'), h('p', { class: 'muted' }, `Month 1 is done. You may move up to ${maxMoves} activities${maxMoves > META.pulseMax ? ' (your RM’s extra move)' : ''} from one chosen customer to another, and/or swap one customer. Or keep the plan.`),
    P.moves.map((mv, k) => h('div', { class: 'row', style: { marginBottom: '6px' } }, h('b', { class: 'small' }, `Move ${k + 1}`),
      sel(mv.act, [['', '— activity —'], ...META.customerActs.filter(a => d.acts[a].length).map(a => [a, ACT(a).name])], v => { mv.act = v; mv.from = ''; mv.to = ''; render(); }),
      mv.act ? sel(mv.from, [['', '— from —'], ...d.acts[mv.act].map(id => [id, cust(id).name])], v => { mv.from = v; }) : null,
      mv.act ? sel(mv.to, [['', '— to —'], ...F.filter(id => !d.acts[mv.act].includes(id)).map(id => [id, cust(id).name])], v => { mv.to = v; }) : null)),
    h('div', { class: 'row', style: { marginTop: '8px' } }, h('b', { class: 'small' }, 'Swap'), sel(P.swapOut, [['', '— swap out —'], ...F.map(id => [id, cust(id).name])], v => { P.swapOut = v; }),
      sel(P.swapIn, [['', '— swap in —'], ...ME.town.customers.filter(c => !F.includes(c.id)).map(c => [c.id, `${c.name}${c.status === 'prospect' ? ' (prospect)' : ''}`])], v => { P.swapIn = v; }),
      sel(P.swapLead, [['range', 'Full range'], ...skuAvail(ME.quarter).map(s => [s.id, s.name])], v => { P.swapLead = v; })),
    h('div', { class: 'row', style: { marginTop: '14px' } },
      h('button', { class: 'ghost', onclick: async () => { try { await api('POST', '/api/pulse', { none: true }); toast('Plan kept'); load(); } catch (e) { toast(e.message, true); } } }, 'Keep the plan'),
      h('button', { class: 'gold', onclick: async () => { try { await api('POST', '/api/pulse', { moves: P.moves.filter(x => x.act && x.from && x.to), swapOut: P.swapOut || null, swapIn: P.swapIn || null, swapLead: P.swapLead }); toast('Adjustment locked'); load(); } catch (e) { toast(e.message, true); } } }, 'Lock adjustment')));
  m.append(card);
}

// ----------------------------------------------------------------------------- reports + race
function viewReports(m) {
  m.append(h('h1', {}, 'My reports'));
  if (!ME.reports.length) m.append(h('p', { class: 'card' }, 'Reports appear here after each quarter.'));
  m.append(h('div', { class: 'grid g2' }, ME.reports.map(r => h('div', { class: 'card' }, h('span', { class: 'pill dark' }, `Quarter ${r.q}`), r.q === 2 ? h('span', { class: 'pill gold', style: { marginLeft: '6px' } }, '+ Market survey') : r.q === 3 ? h('span', { class: 'pill gold', style: { marginLeft: '6px' } }, '+ Look-back') : null,
    h('h3', { style: { marginTop: '8px' } }, r.headline), h('div', { class: 'small muted' }, `Quarter score ${Math.round(r.score)}`), h('p'), h('div', { class: 'row', style: { gap: '8px' } }, h('a', { class: 'btn gold', href: `/show.html?kind=quarter&q=${r.q}` }, '▶ Watch and read'), h('a', { class: 'btn ghost', href: `/show.html?kind=quarter&q=${r.q}&print=1`, target: '_blank' }, '🖨 PDF'))))));
  if (ME.film) m.append(h('div', { class: 'card', style: { marginTop: '16px' } }, h('h2', {}, 'My year in review'), h('p', {}, ME.film.headline), h('div', { class: 'row' }, h('a', { class: 'btn gold', href: '/show.html?kind=film' }, '▶ Play my film'), h('a', { class: 'btn ghost', href: '/profile.html', target: '_blank' }, 'Open my Leader Profile'))));
}
function viewBoard(m) {
  const rows = ME.leaderboard.filter(r => r.score != null);
  m.append(h('h1', {}, 'The race'), h('p', { class: 'muted' }, 'Scores are against each town’s par, so every town is compared fairly. The big prize: reach 2X, selling twice what your town sold before the game.'));
  m.append(h('div', { class: 'grid two-col' },
    h('div', { class: 'card' }, h('h3', {}, 'Leaderboard: year so far'), hbars(rows.map(r => ({ label: r.team, value: r.score, color: teamColor(r), note: `${r.town}, ${r.pctPar}% of par, ${r.targetsKept} of ${r.quarters} targets kept` })), { max: 100, fmt: v => Math.round(v) })),
    h('div', { class: 'card' }, h('h3', {}, 'Score quarter by quarter'), h('div', { style: { height: '260px' } }, raceChart(rows, { width: 640, height: 260 })))),
    h('div', { class: 'card', style: { marginTop: '14px' } }, h('h3', {}, 'Road to 2X'), h('p', { class: 'small muted' }, 'Each bar runs from where the town started (1X) to double (2X).'), roadTo2X(rows, { me: ME.team.id })));
}

load(true);
