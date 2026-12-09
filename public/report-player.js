// Motion-graphic player: scenes animate with CSS, each narrated by its Sarvam clip; it moves on when the clip ends.
// kinds: quarter (team report), film (team year), room (whole-room quarter report), roomfilm (whole-room year).
const qs = new URLSearchParams(location.search);
const KIND = qs.get('kind') || 'quarter', Q = Number(qs.get('q') || 0), TEAM = qs.get('team') || '';
let capTimers = [];
let SCENES = [], idx = -1, playing = false, audio = new Audio(), timer = null, captions = true, META = null, recorder = null;

const stage = $('#stage'), sceneEl = $('#scene'), cap = $('#cap');
const fill = node => h('div', { style: { position: 'absolute', inset: '10px 14px' } }, node);
const ACT = id => (META.activities.find(a => a.id === id) || { name: id, icon: '•' });
function countUp(el, to, { dur = 1400, fmt = x => Math.round(x) } = {}) { const t0 = performance.now(); const f = t => { const k = Math.min(1, (t - t0) / dur); el.textContent = fmt(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); }
const verdict = n => n.ok ? (n.kind === 'opportunity' ? '✓ Opportunity taken' : '✓ Threat handled') : (n.kind === 'opportunity' ? 'Oops, you missed it' : '✗ The threat hit us');

// ----------------------------------------------------------------------------- scene builders
function quarterScenes(rep) {
  const v = rep.visual, s = rep.scenes, clip = i => rep.clips && rep.clips[i] ? `/audio/${rep.clips[i]}` : null;
  return [
    { text: s[0], clip: clip(0), build(el) {
      const score = h('div', { class: 'huge rise d1' }, '0');
      el.append(h('div', { class: 'eyebrow rise' }, `${v.team} · ${v.town.name} · Quarter ${v.q}`), h('h1', { class: 'rise d1', style: { maxWidth: '75%' } }, rep.headline),
        h('div', { class: 'row', style: { marginTop: 'auto', alignItems: 'flex-end', gap: '4vw' } },
          h('div', {}, h('div', { class: 'eyebrow' }, 'Quarter score'), score),
          h('div', { class: 'rise d2' }, h('div', { class: 'eyebrow' }, 'Against par'), h('div', { class: 'huge', style: { color: 'var(--cream)', fontSize: 'clamp(40px,6vw,100px)' } }, pct(v.score.pctPar))),
          h('div', { class: 'rise d3' }, h('div', { class: 'eyebrow' }, 'Target → achieved'), h('div', { class: 'serif', style: { fontSize: 'clamp(24px,3.4vw,54px)' } }, `${spct(v.score.targetGrowth)} → ${spct(v.score.actualGrowth)}`))));
      countUp(score, v.score.total);
    } },
    { text: s[1], clip: clip(1), build(el) {
      el.append(h('div', { class: 'eyebrow rise' }, 'Scorecard'), h('h2', { class: 'rise' }, 'The numbers'),
        h('div', { class: 'tiles' }, [['Sales', lakh(v.sales)], ['Profit', lakh(v.profit)], ['From new customers', lakh(v.newSales)], ['Premium share', pct(v.premiumShare)]].map(([l, x], i) => h('div', { class: `tile flip d${i + 1}` }, h('div', { class: 'l' }, l), h('div', { class: 'v' }, x)))),
        h('div', { class: 'panel rise d4', style: { marginTop: '1.4vw', flex: 1, minHeight: 0, position: 'relative' } }, fill(lines([
          { name: 'Our sales', color: 'var(--s1)', points: v.salesTrail.map(p => ({ x: p.q, y: p.sales })) },
          { name: 'Par', color: 'var(--ink-2)', dash: '5 4', points: v.salesTrail.filter(p => p.par).map(p => ({ x: p.q, y: p.par })) }], { width: 900, height: 230, fmt: x => lakh(x) }))));
    } },
    { text: s[2], clip: clip(2), build(el) {
      const best = v.customers.slice().sort((a, b) => (b.sales - b.prev) - (a.sales - a.prev));
      el.append(h('div', { class: 'eyebrow rise' }, 'What worked'), h('h2', { class: 'rise' }, 'Where the growth came from'),
        h('div', { class: 'stores', style: { marginTop: '1vw' } }, best.slice(0, 5).map((c, i) => h('div', { class: `store rise d${i + 1}`, style: i === 0 ? { outline: '4px solid var(--gold)' } : {} },
          h('div', { class: 'p', style: { backgroundImage: `url(${img(c.store)})` } }), c.won ? h('span', { class: 'pill good won' }, 'Won!') : null,
          h('div', { class: 'n' }, c.name), h('div', { class: 'g' }, c.won ? `New: ${lakh(c.sales)}` : c.prospect ? `Relationship ${pct(c.progress)}` : `${lakh(c.prev)} → ${lakh(c.sales)}`)))),
        v.idea ? h('div', { class: 'panel rise d5', style: { marginTop: '1.4vw' } }, h('b', {}, '💡 Big idea: '), v.idea.text.slice(0, 220), v.idea.sales > 0 ? h('span', { class: 'pill gold', style: { marginLeft: '8px' } }, `+${lakh(v.idea.sales)}`) : null) : null);
    } },
    { text: s[3], clip: clip(3), build(el) {
      el.append(h('div', { class: 'eyebrow rise' }, 'The news'), h('h2', { class: 'rise' }, 'Opportunity taken… or missed?'),
        h('div', { class: 'cards', style: { marginTop: '1vw', gridTemplateColumns: `repeat(${v.news.length}, 1fr)` } }, v.news.map((n, i) => h('div', { class: `ncard flip d${i + 2}` },
          h('div', { class: 'p', style: { backgroundImage: `url(${img(n.img)})` } }),
          h('div', { class: 'b' }, h('div', { class: `verdict ${n.ok ? 'ok' : 'no'}` }, verdict(n)), h('div', { style: { fontWeight: 700 } }, n.title), h('div', { class: 'tiny', style: { marginTop: '4px' } }, n.line))))));
    } },
    { text: s[4], clip: clip(4), build(el) {
      const c = ACT(v.copiedNext);
      el.append(h('div', { class: 'eyebrow rise' }, v.q < 4 ? 'Watch out next quarter' : 'Before you go'), h('h2', { class: 'rise' }, 'What will not work for ever'),
        h('div', { class: 'row', style: { gap: '2vw', alignItems: 'stretch', marginTop: '1vw' } },
          h('div', { class: 'panel rise d1', style: { width: '32%' } }, h('img', { src: img('news/rival-van.jpg'), style: { width: '100%', borderRadius: '10px' } }), h('b', {}, v.q < 4 ? `QuickBite will copy your ${c.name}` : `Rivals copy what works: your ${c.name}`), h('div', { class: 'small muted' }, 'What worked for you is now worth less.')),
          h('div', { class: 'panel rise d2 grow' }, h('b', {}, 'Wear-out meters at your chosen stores'),
            h('div', { class: 'meters', style: { marginTop: '10px' } }, v.activities.map(a => h('div', {}, h('div', { class: 'small' }, `${a.icon} ${a.name} · ${pct(v.fatigue[a.id] || 0)}`), h('div', { class: 'meter' }, h('i', { class: 'grow-x', style: { width: pct(v.fatigue[a.id] || 0) } }))))))));
    } },
  ];
}

function filmScenes(f) {
  const y = f.year, s = f.scenes, clip = i => f.clips && f.clips[i] ? `/audio/${f.clips[i]}` : null;
  return [
    { text: s[0], clip: clip(0), build(el) {
      const sc = h('div', { class: 'huge rise d2' }, '0');
      el.append(h('div', { class: 'eyebrow rise' }, `${y.team} · ${y.town.name} · The year in review`), h('h1', { class: 'rise d1' }, f.headline),
        h('div', { class: 'row', style: { marginTop: 'auto', gap: '5vw', alignItems: 'flex-end' } }, h('div', {}, h('div', { class: 'eyebrow' }, 'Year score'), sc), h('div', { class: 'rise d3' }, h('div', { class: 'eyebrow' }, 'Against par'), h('div', { class: 'huge', style: { color: 'var(--cream)' } }, y.facts.pctPar))));
      countUp(sc, y.facts.yearScore);
    } },
    { text: s[1], clip: clip(1), build(el) {
      el.append(h('div', { class: 'eyebrow rise' }, 'Quarter by quarter'), h('h2', { class: 'rise' }, 'Target and result'),
        h('div', { class: 'tiles', style: { marginTop: '1vw' } }, y.quarters.map((q, i) => h('div', { class: `tile flip d${i + 1}` }, h('div', { class: 'l' }, `Quarter ${q.q}`), h('div', { class: 'v' }, `${spct(q.target)} → ${spct(q.achieved)}`), h('div', { class: 'small' }, `Score ${Math.round(q.score)} · ${pct(q.pctPar)} of par${q.wins ? ` · ${q.wins} won` : ''}`)))),
        h('div', { class: 'panel rise d5', style: { marginTop: '1.4vw', flex: 1, minHeight: 0, position: 'relative' } }, fill(lines([{ name: 'Our sales', color: 'var(--s1)', points: y.quarters.map(q => ({ x: q.q, y: q.sales })) }, { name: 'Par', color: 'var(--ink-2)', dash: '5 4', points: y.quarters.map(q => ({ x: q.q, y: q.par })) }], { width: 900, height: 220, fmt: x => lakh(x) }))));
    } },
    { text: s[2], clip: clip(2), build(el) {
      const all = y.quarters.flatMap(q => q.news.map(n => ({ ...n, q: q.q })));
      const best = all.find(n => n.ok && n.kind === 'opportunity'), miss = all.find(n => !n.ok && n.kind === 'opportunity') || all.find(n => !n.ok);
      el.append(h('div', { class: 'eyebrow rise' }, 'Best moment · biggest miss'), h('div', { class: 'row', style: { gap: '2vw', marginTop: '1vw', alignItems: 'stretch' } },
        [best && ['Best moment', best], miss && ['Biggest miss', miss]].filter(Boolean).map(([t, n], i) => h('div', { class: `ncard flip d${i + 1}`, style: { flex: 1 } }, h('div', { class: 'p', style: { backgroundImage: `url(${img(n.img)})` } }), h('div', { class: 'b' }, h('div', { class: `verdict ${n.ok ? 'ok' : 'no'}` }, `${t} · Q${n.q}`), h('h3', {}, n.title), h('div', {}, n.line))))));
    } },
    { text: s[3], clip: clip(3), build(el) {
      el.append(h('div', { class: 'eyebrow rise' }, 'Your strategy path'), h('div', { class: 'panel rise d1', style: { flex: 1, minHeight: 0, display: 'flex', justifyContent: 'center' } },
        fill( strategyMap([{ name: y.team, x: y.point.x, y: y.point.y, color: 'var(--s2)', r: 12, path: y.point.path }], { size: 380 }))));
    } },
    { text: s[4], clip: clip(4), build(el) {
      el.append(h('div', { class: 'row', style: { flex: 1, gap: '3vw', alignItems: 'center' } },
        h('div', { class: 'panel pop', style: { width: '44%' } }, radar(META.dimensions, [{ name: 'Q1', color: 'var(--ink-2)', dash: '4 4', values: y.dims.first }, { name: 'Year', color: 'var(--s1)', fill: 'var(--s1)', values: y.dims.year }], { size: 380 })),
        h('div', { class: 'grow' }, h('div', { class: 'eyebrow rise' }, 'Your leader style'), h('div', { class: 'huge rise d1', style: { fontSize: 'clamp(36px,5.5vw,90px)' } }, y.style.name), h('h2', { class: 'rise d2', style: { color: 'var(--cream)' } }, y.style.line))));
    } },
  ];
}

function roomScenes(r) {
  const T = r.teams.slice().sort((a, b) => b.score.total - a.score.total), col = id => SERIES[TEAMS_ORDER.indexOf(id) % 6], t = r.text || { patterns: [], questions: [] };
  return [
    { text: `Quarter ${r.q}: the leaderboard, scored against par so every town is compared fairly.`, build(el) {
      el.append(h('div', { class: 'eyebrow rise' }, `Whole room · Quarter ${r.q}`), h('h1', { class: 'rise' }, t.headline || 'The room this quarter'),
        h('div', { class: 'panel rise d1', style: { marginTop: '1vw' } }, hbars(T.map(x => ({ label: x.team, value: x.score.total, color: col(x.id), note: `${x.town} · ${pct(x.pctPar)} of par` })), { max: 100, fmt: v => Math.round(v), width: 900 })));
    } },
    { text: 'The strategy map. Across: existing to new customers. Up: everyday to premium. Teams in different corners can both win.', build(el) {
      el.append(h('div', { class: 'eyebrow rise' }, 'Strategy map'), h('div', { class: 'panel rise d1', style: { flex: 1, minHeight: 0, position: 'relative' } }, fill(
        strategyMap(T.filter(x => x.point).map(x => ({ name: x.team, x: x.point.x, y: x.point.y, r: 6 + x.score.total / 9, color: col(x.id), path: x.point.path, note: `score ${Math.round(x.score.total)}` })), { size: 380 }))));
    } },
    { text: 'Targets set against targets achieved, team by team.', build(el) {
      el.append(h('div', { class: 'eyebrow rise' }, 'Ambition and realism'), h('h2', { class: 'rise' }, 'Target set vs achieved'),
        h('div', { class: 'panel rise d1' }, h('table', { class: 't' }, h('tr', {}, h('th', {}, 'Team'), h('th', {}, 'Town'), h('th', {}, 'Target'), h('th', {}, 'Achieved'), h('th', {}, 'Target score')),
          T.map(x => h('tr', {}, h('td', {}, h('b', {}, x.team)), h('td', {}, x.town), h('td', {}, spct(x.target)), h('td', {}, h('b', { style: { color: x.achieved >= x.target ? 'var(--good)' : 'var(--bad)' } }, spct(x.achieved))), h('td', {}, `${Math.round(x.score.target)}/20`))))));
    } },
    { text: 'Who spotted each opportunity and threat, and who missed it.', build(el) {
      const ids = [...new Set(T.flatMap(x => x.news.map(n => n.id)))];
      const title = id => (r.news.find(n => n.id === id) || {}).title || id;
      el.append(h('div', { class: 'eyebrow rise' }, 'Reading the market'), h('h2', { class: 'rise' }, 'Spotted or missed'),
        h('div', { class: 'panel rise d1', style: { overflow: 'auto' } }, h('table', { class: 't' }, h('tr', {}, h('th', {}, 'News'), T.map(x => h('th', {}, x.team))),
          ids.map(id => h('tr', {}, h('td', {}, title(id)), T.map(x => { const n = x.news.find(z => z.id === id); return h('td', {}, n ? (n.ok ? '✅' : '❌') : '—'); }))))));
    } },
    { text: 'The big ideas this quarter.', build(el) {
      el.append(h('div', { class: 'eyebrow rise' }, 'Big ideas'), h('div', { class: 'grid', style: { gridTemplateColumns: 'repeat(3, 1fr)', gap: '1vw', marginTop: '1vw' } },
        T.map((x, i) => h('div', { class: `panel flip d${i % 6 + 1}` }, h('b', {}, x.team), ' ', h('span', { class: 'pill gold' }, (META.ideaTypes[x.ideaType] || {}).name || ''), h('div', { class: 'small', style: { marginTop: '6px' } }, (x.idea || '—').slice(0, 180)), h('div', { class: 'tiny muted' }, x.ideaSales ? `Added ${lakh(x.ideaSales)}` : 'Added nothing')))));
    } },
    { text: t.patterns.join(' '), build(el) {
      el.append(h('div', { class: 'eyebrow rise' }, 'Patterns across the room'), h('div', { class: 'grid', style: { gridTemplateColumns: '1fr 1fr', gap: '2vw', marginTop: '1vw' } },
        h('div', { class: 'panel rise d1' }, h('h3', {}, 'What we see'), t.patterns.map(p => h('p', {}, '• ' + p))),
        h('div', { class: 'panel rise d2' }, h('h3', {}, 'Let’s discuss'), t.questions.map(p => h('p', {}, '❓ ' + p)))));
    } },
  ];
}

let TEAMS_ORDER = [];
function roomFilmScenes(d) {
  const f = d.film, s = f.scenes, clip = i => f.clips && f.clips[i] ? `/audio/${f.clips[i]}` : null, col = id => SERIES[TEAMS_ORDER.indexOf(id) % 6];
  const ranked = d.teams.slice().sort((a, b) => b.facts.yearScore - a.facts.yearScore);
  return [
    { text: s[0], clip: clip(0), build(el) { el.append(h('div', { class: 'eyebrow rise' }, 'BOUNDLESS · The whole room'), h('h1', { class: 'rise d1', style: { fontSize: 'clamp(40px,7vw,120px)' } }, f.headline), h('div', { class: 'stores', style: { marginTop: 'auto', gridTemplateColumns: `repeat(${d.teams.length},1fr)` } }, d.teams.map((t, i) => h('div', { class: `store rise d${i + 1}` }, h('div', { class: 'n' }, t.team), h('div', { class: 'g' }, t.town.name))))); } },
    { text: s[1], clip: clip(1), build(el) {
      el.append(h('div', { class: 'eyebrow rise' }, 'How the leaderboard moved'), h('div', { class: 'panel rise d1', style: { flex: 1, minHeight: 0, position: 'relative' } },
        fill(lines(d.teams.map(t => ({ name: t.team, color: col(t.id), points: t.quarters.map(q => ({ x: q.q, y: q.score })) })), { width: 900, height: 330, fmt: x => Math.round(x), yMin: 0 }))));
    } },
    { text: s[2], clip: clip(2), build(el) {
      el.append(h('div', { class: 'eyebrow rise' }, 'Strategy map: the year'), h('div', { class: 'panel rise d1', style: { flex: 1, minHeight: 0, position: 'relative' } }, fill(
        strategyMap(d.teams.map(t => ({ name: t.team, x: t.point.x, y: t.point.y, r: 6 + t.facts.yearScore / 9, color: col(t.id), path: t.point.path })), { size: 380 }))));
    } },
    { text: s[3], clip: clip(3), build(el) {
      el.append(h('div', { class: 'eyebrow rise' }, 'Best moments · biggest misses'), h('div', { class: 'grid', style: { gridTemplateColumns: 'repeat(3, 1fr)', gap: '1vw', marginTop: '1vw' } },
        ranked.map((t, i) => h('div', { class: `panel flip d${i % 6 + 1}` }, h('b', {}, t.team), h('div', { class: 'tiny' }, t.facts.bestTake ? '✅ ' + t.facts.bestTake : ''), h('div', { class: 'tiny' }, t.facts.biggestMiss ? '❌ ' + t.facts.biggestMiss : '')))));
    } },
    { text: s[4], clip: clip(4), build(el) {
      el.append(h('div', { class: 'eyebrow rise' }, 'One more thing'), h('h1', { class: 'rise d1' }, 'Every town had the same par.'),
        h('div', { class: 'panel rise d2', style: { marginTop: '1vw' } }, hbars(ranked.map(t => ({ label: `${t.team} (${t.town.name})`, value: Math.round(100 * t.quarters.reduce((a, q) => a + q.pctPar, 0) / t.quarters.length), color: col(t.id) })), { width: 900, fmt: v => `${v}%`, marker: { value: 100, label: 'par: the same in every town' } })),
        h('h2', { class: 'rise d4', style: { marginTop: '1vw' } }, 'The difference was never the town. It was the thinking.'));
    } },
  ];
}

// ----------------------------------------------------------------------------- playback
function show(i) {
  clearTimeout(timer); audio.pause();
  if (i >= SCENES.length) { playing = false; $('#pp').textContent = '▶'; finish(); return; }
  idx = Math.max(0, i);
  const sc = SCENES[idx];
  sceneEl.replaceChildren(); const el = h('div', { class: 'scene' }); sceneEl.append(el); sc.build(el);
  capTimers.forEach(clearTimeout); capTimers = [];
  const chunks = capChunks(sc.text || '');
  cap.textContent = chunks[0] || ''; cap.classList.toggle('off', !captions || !sc.text);
  $$('#prog i b').forEach((b, k) => { b.style.transition = 'none'; b.style.width = k < idx ? '100%' : '0'; });
  if (!playing) return;
  const bar = $$('#prog i b')[idx];
  const next = () => { timer = setTimeout(() => show(idx + 1), 900); };
  const animate = ms => {
    requestAnimationFrame(() => { bar.style.transition = `width ${ms}ms linear`; bar.style.width = '100%'; });
    // Long narration: show it a sentence or two at a time, paced by length, so the caption never covers the scene.
    const total = chunks.reduce((a, c) => a + c.length, 0) || 1; let at = 0;
    chunks.forEach((c, k) => { if (k) capTimers.push(setTimeout(() => { cap.textContent = c; }, at * ms / total)); at += c.length; });
  };
  if (sc.clip) {
    audio = new Audio(sc.clip); audio.onended = next;
    audio.onloadedmetadata = () => animate(audio.duration * 1000);
    audio.play().catch(() => { const ms = readTime(sc.text); animate(ms); timer = setTimeout(() => show(idx + 1), ms); });
  } else { const ms = readTime(sc.text); animate(ms); timer = setTimeout(() => show(idx + 1), ms); }
}
// Split text into caption-sized pieces of whole sentences (about two lines each).
function capChunks(t) {
  const sents = t.match(/[\s\S]*?[.!?]+["”’)]*(?=\s|$)\s*|[\s\S]+$/g) || [t]; const out = []; let cur = '';
  sents.forEach(x => { if (cur && (cur + x).length > 150) { out.push(cur.trim()); cur = ''; } cur += x; });
  if (cur.trim()) out.push(cur.trim()); return out;
}
const readTime = t => Math.max(6000, (t || '').split(/\s+/).length / 2.5 * 1000);
function play() { playing = true; $('#pp').textContent = '⏸'; $('#start').classList.add('hidden'); if (idx < 0 || idx >= SCENES.length) show(0); else show(idx); }
function pause() { capTimers.forEach(clearTimeout); playing = false; $('#pp').textContent = '▶'; clearTimeout(timer); audio.pause(); }
function finish() { if (recorder && recorder.state === 'recording') setTimeout(() => recorder.stop(), 1200); }
$('#go').onclick = play; $('#pp').onclick = () => (playing ? pause() : play());
$('#next').onclick = () => show(idx + 1); $('#prev').onclick = () => show(idx - 1);
$('#cc').onclick = () => { captions = !captions; $('#cc').textContent = captions ? 'Captions on' : 'Captions off'; cap.classList.toggle('off', !captions); };
$('#fs').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : stage.requestFullscreen());
$('#back').onclick = () => { history.length > 1 ? history.back() : (location.href = TEAM || KIND.startsWith('room') ? '/admin.html' : '/play.html'); };
document.addEventListener('keydown', e => { if (e.key === ' ') { e.preventDefault(); playing ? pause() : play(); } if (e.key === 'ArrowRight') show(idx + 1); if (e.key === 'ArrowLeft') show(idx - 1); });

// Record: the facilitator shares this tab (with tab audio) and the browser saves a video file.
$('#rec').onclick = async () => {
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30, displaySurface: 'browser' }, audio: true, preferCurrentTab: true, selfBrowserSurface: 'include' });
    const type = ['video/mp4;codecs=avc1,mp4a', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
    const chunks = []; recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6e6 });
    recorder.ondataavailable = e => e.data.size && chunks.push(e.data);
    recorder.onstop = () => {
      stream.getTracks().forEach(t => t.stop()); if (document.fullscreenElement) document.exitFullscreen();
      const blob = new Blob(chunks, { type: recorder.mimeType }); const a = h('a', { href: URL.createObjectURL(blob), download: `${document.title.replace(/[^\w]+/g, '-')}.${type.includes('mp4') ? 'mp4' : 'webm'}` });
      document.body.append(a); a.click(); a.remove(); $('#recnote').textContent = 'Saved to your Downloads.';
    };
    if (!stream.getAudioTracks().length) $('#recnote').textContent = 'No tab audio shared: the video will be silent.';
    await stage.requestFullscreen().catch(() => {});
    recorder.start(1000); idx = -1; await new Promise(r => setTimeout(r, 800)); play();
  } catch (e) { toast('Recording was cancelled or is not supported in this browser. Use Chrome or Edge.', true); }
};

// ----------------------------------------------------------------------------- below the stage: full numbers
function belowQuarter(rep) {
  const v = rep.visual, f = rep.facts;
  $('#below').append(h('div', { class: 'card' }, h('h2', {}, 'The full numbers'),
    h('div', { class: 'grid g3' }, [['Quarter score', `${Math.round(v.score.total)}/100`], ['Business result', `${v.score.business}/60`], ['Target quality', `${v.score.target}/20`], ['Smart moves', `${v.score.smart}/20`], ['% of par', pct(v.score.pctPar)], ['Profit', lakh(v.profit)]].map(([l, x]) => h('div', { class: 'kpi' }, h('div', { class: 'l' }, l), h('div', { class: 'v' }, x)))),
    h('h3', { style: { marginTop: '16px' } }, 'Customers we worked on'),
    h('table', { class: 't' }, h('tr', {}, h('th', {}, 'Customer'), h('th', {}, 'Mix'), h('th', {}, 'Before'), h('th', {}, 'This quarter')), v.customers.map(c => h('tr', {}, h('td', {}, c.name, c.won ? ' 🎉' : ''), h('td', {}, c.mix ? META.mixes[c.mix].name : '—'), h('td', {}, c.prospect ? 'prospect' : lakh(c.prev)), h('td', {}, c.sales ? lakh(c.sales) : `relationship ${pct(c.progress)}`)))),
    h('h3', { style: { marginTop: '16px' } }, 'Narration'), rep.scenes.map(p => h('p', {}, p)), h('p', { class: 'small muted' }, `Natural town growth is ${f.target.natural} a quarter.`)));
}

// ----------------------------------------------------------------------------- load
(async () => {
  try {
    META = await api('GET', '/api/meta');
    const T = TEAM ? `/${TEAM}` : '';
    if (KIND === 'quarter') { const rep = await api('GET', `/api/report/${Q}${T}`); SCENES = quarterScenes(rep); document.title = `${rep.visual.team} – Quarter ${Q}`; $('#startTitle').textContent = rep.headline; belowQuarter(rep); }
    if (KIND === 'film') { const f = await api('GET', `/api/film${T}`); SCENES = filmScenes(f); document.title = `${f.year.team} – Year in review`; $('#startTitle').textContent = `${f.year.team}: the year in review`; }
    if (KIND === 'room') { const r = await api('GET', `/api/admin/room/${Q}`); TEAMS_ORDER = r.teams.map(t => t.id); SCENES = roomScenes(r); document.title = `Whole room – Quarter ${Q}`; $('#startTitle').textContent = `Quarter ${Q}: the whole room`; }
    if (KIND === 'roomfilm') { const d = await api('GET', '/api/admin/roomfilm'); if (!d.film) throw new Error('Draft the year first.'); TEAMS_ORDER = d.teams.map(t => t.id); SCENES = roomFilmScenes(d); document.title = 'BOUNDLESS – The whole year'; $('#startTitle').textContent = d.film.headline; }
    $('#prog').replaceChildren(...SCENES.map(() => h('i', {}, h('b'))));
    if (TEAM || KIND.startsWith('room')) $('#rec').classList.remove('hidden');
  } catch (e) { $('#startTitle').textContent = e.message; $('#go').classList.add('hidden'); }
})();
