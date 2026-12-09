// Renders a round's numeric report (shared by player and admin screens).
function nameOf(list, id) { return (list.find(x => x.id === id) || {}).name || id; }

function renderReport(META, res, prev, narrative, opts = {}) {
  const f = res.finance, pf = prev ? prev.finance : null;
  const ev = META.events.find(e => e.id === res.eventId);
  const segRows = META.segments.map(s => {
    const a = res.segments[s.id], b = prev ? prev.segments[s.id] : null;
    return `<tr><td>${esc(s.name)}</td><td class="num">${num(a.demand)}</td><td class="num">${num(a.ourSold)}</td><td class="num">${pct(a.share)} ${b ? deltaHtml(a.share, b.share, x => pct(x)) : ''}</td>
      <td class="num">${pct(a.awareness, 0)}</td><td class="num">${pct(a.preference, 0)}</td><td class="num">${pct(a.availability, 0)}</td><td class="num">${num(a.productFit, 2)}</td><td class="num">${num(a.priceValue, 2)}</td><td class="num">${num(a.campaign, 2)}</td></tr>`;
  }).join('');
  const skuRows = META.skus.map(k => {
    const a = res.skus[k.id];
    return `<tr><td>${esc(k.name)}</td><td><span class="badge">${esc(a.role)}</span></td><td class="num">${num(a.price, 1)}</td><td class="num">${num(a.demand)}</td><td class="num">${num(a.produced)}</td><td class="num">${num(a.sold)}</td>
      <td class="num ${a.fill < 0.95 ? 'down' : ''}">${pct(a.fill, 0)}</td><td class="num">${num(a.endInventory)}</td><td class="num">${num(a.wastage)}</td><td class="num">${num(a.revenue)}</td><td class="num">${pct(a.revenueShare, 0)}</td></tr>`;
  }).join('');
  const chRows = META.channels.map(c => {
    const a = res.channels[c.id];
    return `<tr><td>${esc(c.name)}</td><td class="num">${pct(a.distribution, 0)} ${deltaHtml(a.distribution, a.distribution - a.distributionChange, x => pct(x, 1))}</td><td class="num">${pct(a.visibility, 0)}</td><td class="num">${num(a.spend)}</td><td class="num">${pct(a.salesShare, 0)}</td><td class="num">${pct(a.cost, 0)}</td></tr>`;
  }).join('');
  const pl = [
    ['Gross sales', f.grossSales], ['– Consumer discounts', -f.consumerDiscounts], ['– Trade discounts', -f.tradeDiscounts], ['– Returns', -f.returns], ['= Net revenue', f.netRevenue, 1],
    ['– Cost of goods sold', -f.cogs], ['= Gross profit', f.grossProfit, 1], ['– Channel & fulfilment', -f.fulfilment], ['– Trade activation', -f.tradeActivation], ['– Consumer engagement', -f.engagement],
    ['– Wastage & markdown', -f.wastage], ['– Inventory holding', -f.holding], ['= Contribution', f.contribution, 1], ['– Advertising', -f.advertising], ['– Innovation', -f.innovation], ['– Research', -f.research],
    ['– Distribution investment', -f.distributionInvest], ['– Capability', -f.capability], ['– Capacity expansion', -f.capacityExpansion], ['– Fixed costs', -f.fixedCosts], ['= Operating result', f.operatingResult, 1],
  ].map(([l, v, b]) => `<tr${b ? ' style="font-weight:700"' : ''}><td>${l}</td><td class="num">${num(v)}</td></tr>`).join('');
  const sc = res.scores;
  const scoreRows = META.businessWeights.map(w => `<div><div class="row" style="justify-content:space-between;font-size:.88rem"><span>${esc(w.label)} <span class="muted">(${w.weight}%)</span></span><b>${num(sc.parts[w.id], 0)}</b></div><div class="bar"><span style="width:${sc.parts[w.id]}%"></span></div></div>`).join('');
  const comp = res.competition;
  const research = res.research || {};
  const resHtml = [
    research.consumer ? `<h4>Consumer insight study</h4><div class="tablewrap"><table><tr><th>Segment</th><th>Price sensitivity</th><th>Best message</th><th>Best media</th><th>Ideal contact</th></tr>${research.consumer.map(r => `<tr><td>${esc(r.segment)}</td><td>${r.priceSensitivity}</td><td>${esc(r.bestMessage)}</td><td>${esc(r.bestMedia)}</td><td>${r.idealContactFrequency}</td></tr>`).join('')}</table></div>` : '',
    research.competitor ? `<h4>Competitor intelligence</h4><ul>${research.competitor.map(r => `<li>${esc(r.signal)}</li>`).join('')}</ul>` : '',
    research.channel ? `<h4>Channel audit</h4><div class="tablewrap"><table><tr><th>Channel</th><th class="num">Distribution</th><th class="num">Visibility</th><th>Trade saturation</th></tr>${research.channel.map(r => `<tr><td>${esc(r.channel)}</td><td class="num">${pct(r.distribution, 0)}</td><td class="num">${pct(r.visibility, 0)}</td><td>${r.saturation}</td></tr>`).join('')}</table></div>` : '',
  ].join('');
  const X = res.execution;
  return `
  <div class="card event"><h3>Round ${res.round} event: ${esc(ev ? ev.title : res.eventId)}</h3><p>${esc(ev ? ev.text : '')}</p>
    ${res.fallbackDecision ? '<div class="notice red">The submitted plan was invalid, so the status-quo plan was used.</div>' : ''}
    ${res.decisionSource ? `<p class="hint">Decision used: ${esc(res.decisionSource)}</p>` : ''}
  </div>
  <div class="kpis" style="margin-bottom:16px">
    ${kpi('Net revenue (RU)', num(f.netRevenue), pf ? deltaHtml(f.netRevenue, pf.netRevenue) : '')}
    ${kpi('Operating result (RU)', num(f.operatingResult), pf ? deltaHtml(f.operatingResult, pf.operatingResult) : '', `Margin ${pct(f.operatingMargin)}`)}
    ${kpi('Contribution (RU)', num(f.contribution), pf ? deltaHtml(f.contribution, pf.contribution) : '')}
    ${kpi('Closing cash (RU)', num(f.closingCash), deltaHtml(f.closingCash, f.openingCash))}
    ${kpi('Branded share', pct(res.market.share), prev ? deltaHtml(res.market.share, prev.market.share, x => pct(x)) : '')}
    ${kpi('Demand fulfilled', pct(res.supply.fillRate, 0), '', `${num(res.supply.lostUnits)}k units lost`)}
    ${kpi('Business score', num(sc.total, 0) + '<span class="muted" style="font-size:.9rem">/100</span>', '', 'Cumulative, vs own baseline')}
    ${kpi('Next round budget', num(f.nextBudget, 0) + ' BC')}
  </div>
  ${narrative ? `<div class="card">${md(narrative)}${opts.adminNote ? `<div class="notice gold"><b>Facilitator note:</b> ${esc(opts.adminNote)}</div>` : ''}</div>` : ''}
  <div class="grid g2">
    <div class="card"><h3>Business performance score</h3><div class="stack">${scoreRows}</div>
      ${opts.ratings ? `<h4 style="margin-top:14px">BOUNDLESS Leadership rating (facilitator)</h4><div class="stack">${META.leadershipWeights.map(w => `<div class="row" style="justify-content:space-between;font-size:.88rem"><span>${esc(w.label)}</span><b>${opts.ratings[w.id] || '–'}/5</b></div>`).join('')}${opts.ratings.comment ? `<p class="hint">${esc(opts.ratings.comment)}</p>` : ''}</div>` : ''}
    </div>
    <div class="card"><h3>Profit & loss (RU)</h3><table>${pl}</table><p class="hint">Opening cash ${num(f.openingCash)} → closing ${num(f.closingCash)}. Production paid this round: ${num(f.productionCost)} RU.${f.interest ? ` Overdraft interest ${num(f.interest)}.` : ''}</p></div>
  </div>
  <div class="card"><h3>Consumer segments</h3><div class="tablewrap"><table>
    <tr><th>Segment</th><th class="num">Demand (k)</th><th class="num">Our sales (k)</th><th class="num">Share</th><th class="num">Aware</th><th class="num">Prefer</th><th class="num">Available</th><th class="num">Product fit</th><th class="num">Price/value</th><th class="num">Campaign</th></tr>${segRows}</table></div>
    <p class="hint">Fit, price/value and campaign are 0–1 indices. Share is our share of branded chocolate sales in the segment.</p></div>
  <div class="card"><h3>Portfolio & supply</h3><div class="tablewrap"><table>
    <tr><th>SKU</th><th>Role</th><th class="num">Price</th><th class="num">Demand (k)</th><th class="num">Produced</th><th class="num">Sold</th><th class="num">Fill</th><th class="num">End stock</th><th class="num">Wasted</th><th class="num">Gross sales</th><th class="num">Mix</th></tr>${skuRows}</table></div>
    <p class="hint">Capacity ${num(res.supply.capacity)}k units; requested ${num(res.supply.requested)}k${res.supply.scaledTo < 1 ? ` – scaled to ${pct(res.supply.scaledTo, 0)}` : ''}.</p></div>
  <div class="grid g2">
    <div class="card"><h3>Channels</h3><div class="tablewrap"><table><tr><th>Channel</th><th class="num">Distribution</th><th class="num">Visibility</th><th class="num">Spend</th><th class="num">Our sales</th><th class="num">Cost</th></tr>${chRows}</table></div></div>
    <div class="card"><h3>Brand health & execution</h3>
      <div class="kpis">${kpi('Awareness', pct(res.brand.awareness, 0))}${kpi('Preference', pct(res.brand.preference, 0))}${kpi('Trust', pct(res.brand.trust, 0))}${kpi('Availability', pct(res.brand.availability, 0))}</div>
      <p style="margin-top:10px">Execution quality <b>${X.E}</b> – focus ${X.focus}, readiness ${X.readiness}, coordination ${X.coordination}, capability ${X.capability}, measurement ${X.measurement}.</p>
      <p class="hint">Promotion dependence ${pct(res.brand.promoDependence, 0)} · discount response fatigue ${pct(res.brand.promoFatigue, 0)} · message: ${esc(nameOf(META.messages, res.marketing.message))} via ${esc(nameOf(META.media, res.marketing.media))}${res.marketing.overFrequency ? ' · <b class="down">over-frequency</b>' : ''}</p>
    </div>
  </div>
  <div class="card"><h3>Competition</h3>
    ${comp.movesThisRound.length ? `<div class="notice gold"><b>Visible competitor moves this round:</b><ul>${comp.movesThisRound.map(m => `<li>${esc(m.text)}</li>`).join('')}</ul></div>` : '<p class="muted">No visible competitor moves this round.</p>'}
    <div class="tablewrap"><table><tr><th>Competitor</th><th>Type</th><th class="num">Est. share</th><th>Imitating us?</th><th>Typical response</th></tr>
    ${comp.competitors.map(c => `<tr><td>${esc(c.name)}${c.strongest ? ' <span class="badge gold">strongest</span>' : ''}</td><td>${esc(c.archetype)}</td><td class="num">~${pct(c.estimatedShare, 0)}</td><td>${c.imitationActive ? '<span class="badge red">yes</span>' : 'no'}</td><td class="hint">${esc(c.archetypeInfo.typicalResponse)}</td></tr>`).join('')}</table></div>
  </div>
  ${resHtml ? `<div class="card"><h3>Research findings</h3>${resHtml}</div>` : ''}
  ${(res.notes || []).length || (res.drivers.flags || []).length ? `<div class="card"><h3>Engine notes</h3><ul>${[...res.notes, ...res.drivers.flags].map(n => `<li>${esc(n)}</li>`).join('')}</ul></div>` : ''}`;
}
