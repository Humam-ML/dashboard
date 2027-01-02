// Builds the Stock page from a view (see stock.js). It only draws: it holds no data and makes no request.
// The building blocks are the Sales page's own (render.js, charts.js), so the pages look and behave the same.
import { FLAG_WORDS, MONTHS, decimalsFor, esc, flagMark, months1, num, numSome, setMeasure, stockBars, timeChart } from './charts.js?v=20270102c';
import { chip, day, filterRow, moreRow, scopeText, when } from './render.js?v=20270102c';
import { FLAGS, PAGE_ROWS_OF_BATCHES } from './stock.js?v=20270102c';

const BY = { line: 'Company line', company: 'Company', product: 'Product', store: 'Store', depot: 'Depot', geo: 'Geo', province: 'Province', expiry: 'Expiry' };
const NOUN = {
  line: ['company line', 'company lines'], company: ['company', 'companies'], product: ['product', 'products'], store: ['store', 'stores'], depot: ['depot', 'depots'],
  geo: ['Geo', 'Geo'], province: ['province', 'provinces'], expiry: ['expiry', 'expiry classes'],
};
const KIND = { office: 'Office', depots: 'Depots' };
const UNIT = 'thousand units';

const monthYear = (w) => `${MONTHS[w.m - 1]}${w.y ? ` ${w.y}` : ''}`;
// "Sep\u2013Nov 2026", or "Nov 2025\u2013Jan 2026" when the three months run over the turn of a year
const windowText = (w) => (!w.length ? '' : w[0].y === w.at(-1).y ? `${MONTHS[w[0].m - 1]}\u2013${MONTHS[w.at(-1).m - 1]} ${w[0].y}` : `${monthYear(w[0])}\u2013${monthYear(w.at(-1))}`);
const coverWords = (c, none) => (c.cover !== null ? `${months1(c.cover)} months` : c.noOut ? none : '');
const dateWords = (v, kind, t) => (!t.has ? `no ${kind === 'office' ? 'snapshot' : 'list'} in ${v.year}` : kind === 'office' ? `on ${day(t.date)}` : `list of ${day(t.date)}`);

// The headline: the two stocks side by side, each with its own date. They are never added together.
function scores(v) {
  const o = v.totals.office, d = v.totals.depots;
  const dec = decimalsFor(Math.max(1, Math.abs(o?.stock ?? 0), Math.abs(d?.stock ?? 0)));
  const row = (kind, t, title, none) => {
    if (!t) return '';
    const why = !t.has ? '' : !t.flows ? (t.blocked ? 'not known for a store or an expiry class' : 'held against the sellable stock only') : '';
    return `<tr${kind === v.kind ? ' class="now"' : ''}><th scope="row">${title}<small>${esc(dateWords(v, kind, t))}${t.depots !== null && t.has ? ` \u00b7 ${t.depots} ${t.depots === 1 ? 'depot' : 'depots'}` : ''}`
      + `${t.behind ? ` \u00b7 not on the newest list, of ${esc(day(t.newest))}` : t.past ? ` \u00b7 no list in ${v.year}` : ''}</small></th>`
      + `<td>${numSome(t.stock, dec)}</td>` + (!t.has ? '<td colspan="2"></td>' : why ? `<td class="soft" colspan="2">${why}</td>` : `<td>${numSome(t.rate, dec)}</td><td>${coverWords(t, none)}</td>`) + '</tr>';
  };
  const status = v.kind === 'office' && o ? v.statuses.find((s) => s.on)?.label ?? '' : 'Sellable';
  const aside = o?.aside.length ? `<p class="aside">Office stock that is not ${esc(status)}, in ${UNIT}: ${o.aside.map((a) => `${esc(a.label)} <b>${numSome(a.units, dec)}</b>`).join(' \u00b7 ')}</p>` : '';
  // company lines that the depot list shown does not hold: each at its own latest list, with that list's date, outside the figures above
  const older = d?.older.length ? `<p class="aside older">Not on the depot list of ${esc(day(d.date))}, so shown at their own latest list and not in the figures above: ${d.older.map((x) => `<span dir="auto"><b>${esc(x.line)}</b></span>, list of ${esc(day(x.date))}: <b>${numSome(x.stock, dec)}</b>`
    + (!d.flows ? '' : x.cover !== null ? ` \u00b7 ${numSome(x.rate, dec)} a month \u00b7 cover ${months1(x.cover)} months` : ' \u00b7 no orders in the three months before')).join('; ')}</p>` : '';
  // the office stock shown in its four expiry flags; each is a choice that narrows the page to it
  const flags = v.kind === 'office' && o?.split ? `<div class="flags" role="group" aria-label="Expiry of the ${esc(status)} stock, counted from ${esc(day(o.date))}"><span class="set-name">Expiry</span>${FLAGS
    .filter((f) => f !== 'none' || Math.abs(o.split.none) > 1e-9 || v.flagsOn.none)
    .map((f) => `<button type="button" class="flagchip f-${f}${v.flagsOn[f] ? ' on' : ''}" data-act="flag" data-key="${f}" aria-pressed="${v.flagsOn[f]}">${flagMark(f)}<span>${FLAG_WORDS[f][0]}</span><b>${numSome(o.split[f], dec)}</b></button>`).join('')}${v.batches?.total
      ? `<button type="button" class="tolist" data-act="tobatches" data-key="">${v.batches.total} ${v.batches.total === 1 ? 'batch' : 'batches'} at risk: see the list</button>` : ''}</div>` : '';
  return `<table class="scores three"><caption class="sr">Stock in ${UNIT}</caption>
<thead><tr><th scope="col"></th><th scope="col">Stock</th><th scope="col">Going out per month</th><th scope="col">Cover</th></tr></thead><tbody>
${row('office', o, `Office stock${o ? `, ${esc(status)}` : ''}`, 'no sales')}${row('depots', d, 'Depot stock', 'no orders')}
</tbody></table>${aside}${older}${flags}`;
}

// A year without a date of the stock shown has no month to draw and no column for the table. The depots then show the latest
// list that holds something, which is one of an earlier year: the newest list there is, unless a newer one holds none of it.
const emptyYear = (v) => {
  const t = v.totals[v.kind];
  if (v.kind === 'office') return `<p class="none">No office snapshot in ${v.year}.</p>`;
  if (!t?.past) return `<p class="none">No depot list in ${v.year}.</p>`;
  return `<p class="none">${t.behind ? `No depot list of ${v.year} holds any of your data: the figures on this page are of the latest list that does` : `No depot list in ${v.year}: the figures on this page are of the newest list there is`}, `
    + `of ${esc(day(v.date))}. The lists before it are under the year ${v.date.y}.</p>`;
};
const anyMonth = (v) => v.months.some((m) => !m.future);

// The figures behind the months chart: the stock at each date, what went out in the month, the rate and the cover.
function monthNumbers(v) {
  const dec = decimalsFor(Math.max(1, ...v.months.map((m) => Math.abs(m.ac ?? 0))));
  const rows = v.months.filter((m) => !m.future).map((m) => `<tr${m.m === v.shownM ? ' class="sum"' : ''}><th scope="row">${m.date.d} ${MONTHS[m.m - 1]}</th><td>${num(m.ac, dec)}</td>`
    + (v.flows ? `<td>${num(m.all, dec)}</td><td>${num(m.rate, dec)}</td><td>${coverWords(m, v.words.noOut)}</td>` : '') + '</tr>').join('');
  return `<details class="numbers"><summary>Show the numbers</summary><div class="scroll"><table><thead><tr><th scope="col">${v.year}</th><th scope="col">Stock</th>`
    + (v.flows ? '<th scope="col">Went out in the month</th><th scope="col">Going out per month</th><th scope="col">Cover</th>' : '') + `</tr></thead><tbody>${rows}</tbody></table></div></details>`;
}

// The table view: the breakdown down the side, the dates of the year across. One figure at a time; nothing is added up over the months.
function stockMatrix(v) {
  const d = v.dim, mx = v.matrix, anySel = d.rows.some((r) => r.selected);
  const lines = mx.other ? [...mx.rows, mx.other] : mx.rows;
  if (!anyMonth(v)) return emptyYear(v);
  if (!lines.length) return '<p class="none">Nothing to show for this choice.</p>';
  const dec = Math.min(1, decimalsFor(Math.max(1, ...(mx.rows.length ? mx.rows : lines).flatMap((l) => l.months.map((m) => Math.abs(m.ac ?? 0))))));
  const cellOf = (x) => (v.fig === 'out' ? numSome(x.out, dec) : v.fig === 'cover' ? (x.cover !== null ? months1(x.cover) : x.noOut ? `<span class="soft">${v.words.noOut}</span>` : '') : numSome(x.ac, dec));
  const shown = v.months.filter((m) => !m.future);
  const cols = (line) => shown.map((m) => `<td${m.m === v.shownM ? ' class="q"' : ''}>${cellOf(line.months[m.m - 1])}</td>`).join('');
  const head = shown.map((m) => `<th scope="col"${m.m === v.shownM ? ' class="q"' : ''}>${MONTHS[m.m - 1]}<small>${m.date.d}</small></th>`).join('');
  const body = lines.map((r) => `<tr class="${r.selected ? 'on' : ''}${anySel && !r.selected ? ' dim' : ''}${r.key === null ? ' rest' : ''}"><th scope="row">${r.key === null ? esc(r.label)
    : `<button type="button" class="rowpick" data-act="${d.name}" data-key="${esc(r.key)}" aria-pressed="${r.selected}"><span dir="auto">${esc(r.label)}</span></button>`}</th>${cols(r)}</tr>`).join('');
  const picked = d.rows.filter((r) => r.selected).length;
  const what = v.fig === 'out' ? `units that went out in the month, in ${UNIT}` : v.fig === 'cover' ? 'cover in months' : `stock in ${UNIT}`;
  return `<div class="scroll"><table class="matrix"><caption class="sr">${esc(v.words.title)} by ${esc(NOUN[d.name][0])} and date, ${v.year}: ${what}</caption>
<thead><tr><th scope="col"></th>${head}</tr></thead><tbody>${body}
<tr class="sum"><th scope="row">${picked ? `Selected (${picked})` : 'Total'}</th>${cols(mx.total)}</tr></tbody></table></div>`;
}

function notes(v) {
  const out = [], office = v.kind === 'office', t = v.totals[v.kind];
  out.push('The office stock and the depot stock are two different stocks. They are shown side by side and never added together.');
  if (office) {
    if (v.partialM) out.push(`${MONTHS[v.partialM - 1]} is not over: its column is the stock on ${day(v.date)}, the latest there is. The other columns are month ends.`);
    if (!v.sellable) out.push('Going out per month and the cover are held against the sellable stock only. Choose "Sellable" to see them.');
    else if (v.blocked) out.push('What goes out is known by product and by Geo, not by store or expiry date. With a store or an expiry class selected the page shows the stock alone.');
    else if (!v.rowsHaveOut && !v.matrix) out.push(`What goes out is known by product and by Geo, so this breakdown by ${NOUN[v.dim.name][0]} shows the stock alone.`);
    out.push('Expiry is counted from the date of the stock: "under 3 months" expires within three months of that date. Stock without an expiry date is a flag of its own, not "not at risk".');
    out.push('A row\u2019s flag is that of its worst batch: expired when any of it has expired, else under 3 months when any of it expires that soon. The figure beside the flag is the units concerned, so one small batch does not read as the whole stock.');
  } else {
    out.push('The depot list is kept by hand, one list a month. The lists do not hold the same lines and depots every month, so the months are not strictly comparable.');
    out.push('The depot lists name no expiry dates: the expiry flags and the list of batches are for the office stock.');
    if (v.flows) out.push('What went out of a depot counts only for the products the list holds for that depot, so each list is held against its own rows. A depot that lists a product with nothing in stock counts too: a cover of 0 means it ran out there.');
    for (const x of v.missing) out.push(`<span dir="auto">${esc(x.line)}</span> is not on this list: no depot reported it. The last list that had it is the one of ${esc(day(x.last))}.`);
    for (const x of t?.older ?? []) out.push(`<span dir="auto">${esc(x.line)}</span> is not on the list of ${esc(day(v.date))}: no depot reported it. It is shown at its own latest list, of ${esc(day(x.date))}, outside the figures of the list shown`
      + (v.flows && x.window.length ? `; its going out per month is the average of ${esc(windowText(x.window))}, the three full months before that list.` : '.') + ' Select it to see that list whole.');
    if (t?.behind) out.push(`The newest depot list is of ${esc(day(t.newest))}. Nothing of what is shown here is on it, so this is the latest list that holds it, of ${esc(day(v.date))}.`);
    if (!v.fullAccess && v.flows) out.push('What went out of the depots is the liquidation in your own data. Orders of your products that count for another line\'s rep are not in it, so the cover can read higher than it is.');
  }
  if (v.flows && t?.window.length) out.push(`Going out per month on ${day(v.date)} is the average of ${esc(windowText(t.window))}, the three full months before it.`);
  out.push('Units are added as the tables hold them (packs, vials, bottles), in thousands.');
  return out.map((s) => `<li>${s}</li>`).join('');
}

// The batches of the stock shown that are expired or expire within three months, one by one, soonest first.
function batchCard(v, dateText) {
  const b = v.batches, units = (u) => Math.round(u).toLocaleString('en-US').replace('-', '\u2212');
  const dec = decimalsFor(Math.max(1, Math.abs(v.totals.office?.stock ?? 0)));
  const daysWords = (n) => (n < 0 ? `${-n} ${n === -1 ? 'day' : 'days'} ago` : n === 0 ? 'on the day of the stock' : `in ${n} ${n === 1 ? 'day' : 'days'}`);
  let body;
  if (!v.hasBatches) body = '<p class="none">The list of batches is not in your figures yet. It comes with the next data refresh.</p>';
  else if (!b || !b.total) body = '<p class="none">No batch of the stock shown has expired or expires within three months.</p>';
  else {
    body = `<div class="scroll"><table class="batches"><caption class="sr">Batches that have expired or expire within three months, ${esc(dateText)}</caption>
<thead><tr><th scope="col">Flag</th><th scope="col">Expiry date</th><th scope="col">Product</th><th scope="col">Batch no.</th><th scope="col">Store</th><th scope="col" class="n">Units</th></tr></thead><tbody>${b.rows.map((r) => `<tr class="f-${r.flag}">
<td><span class="flag">${flagMark(r.flag)}<span>${FLAG_WORDS[r.flag][0]}</span></span></td><td>${esc(day(r.expiry))}<small>${daysWords(r.days)}</small></td>
<td><span dir="auto">${esc(r.product)}</span>${r.company ? `<small dir="auto">${esc(r.company)}</small>` : ''}</td><td class="bn">${r.batch ? `<span dir="ltr">${esc(r.batch)}</span>` : '<span class="soft">no number</span>'}</td><td><span dir="auto">${esc(r.store)}</span>${r.place ? `<small dir="auto">${esc(r.place)}</small>` : ''}</td>
<td class="n">${units(r.units)}</td></tr>`).join('')}</tbody></table></div>`
      + (b.hidden || b.opened ? `<div class="more"><span>${b.rows.length} of ${b.total} batches listed.</span>`
        + (b.hidden ? `<button type="button" class="btn small" data-act="morebatches" data-key="step">Show ${Math.min(PAGE_ROWS_OF_BATCHES, b.hidden)} more</button>` : '')
        + (b.hidden > PAGE_ROWS_OF_BATCHES ? '<button type="button" class="btn small" data-act="morebatches" data-key="all">Show all</button>' : '')
        + (b.opened ? '<button type="button" class="btn small" data-act="morebatches" data-key="less">Show fewer</button>' : '') + '</div>' : '');
  }
  const sum = b && b.total ? `<span class="legend one">${b.counts.expired} expired (${numSome(b.expired, dec)} ${UNIT}) \u00b7 ${b.counts.near} under 3 months (${numSome(b.near, dec)})</span>` : '';
  return `<section class="card wide batchcard" id="batches" tabindex="-1"><div class="card-head"><h2>Batches at risk, ${esc(dateText)}</h2>${sum}</div>
<p class="soft">A batch is one batch number of a product in one store. Soonest first; the units are single units, not thousands.</p>${body}</section>`;
}

// What a month of the chart says when it is pointed at, besides its stock: the date of that stock, how fast it moves and how long it lasts.
function withTips(v) {
  const dec = decimalsFor(Math.max(1, ...v.months.map((m) => Math.abs(m.ac ?? 0))));
  return { ...v, months: v.months.map((m) => (m.future || !m.date ? m : { ...m, tips: [
    `${v.kind === 'office' ? 'Stock on' : 'List of'}  ${day(m.date)}`,
    v.flows ? `Going out per month  ${num(m.rate, dec)}` : '',
    v.flows ? (m.cover !== null ? `Cover  ${months1(m.cover)} months` : m.noOut ? `Cover  none: ${v.words.noOut} in the three months` : '') : '',
  ] })) };
}

// The charts are drawn after the page has its widths. On a phone the months chart scrolls sideways and starts at the latest months.
function draw(root, v) {
  const d = v.dim;
  for (const holder of root.querySelectorAll('[data-chart]')) {
    const kind = holder.dataset.chart, w = Math.floor(holder.clientWidth) || 640;
    holder.innerHTML = kind === 'time' ? timeChart(withTips(v), w) : stockBars(d.name, d, v, w);
    if (kind === 'time' && holder.scrollWidth > holder.clientWidth + 2) {
      holder.scrollLeft = holder.scrollWidth * Math.max(0, (v.shownM || 12) - 4) / 12;
      holder.insertAdjacentHTML('afterend', '<p class="swipe">Swipe sideways for the other months.</p>');
    }
  }
  // on a phone the list of batches is wider than the screen: say that the store and the units are to the side
  const list = root.querySelector('.batchcard .scroll');
  if (list && list.scrollWidth > list.clientWidth + 2) list.insertAdjacentHTML('afterend', '<p class="swipe">Swipe sideways for the store and the units.</p>');
}

// root: the element to fill. view: from computeStockView. who: { email } or null.
export function renderStock(root, view, who = null) {
  const v = view, d = v.dim, office = v.kind === 'office', t = v.totals[v.kind];
  setMeasure('units');
  if (v.empty) {
    root.innerHTML = '<div class="notice"><h1>No stock in your data</h1><p>Your data folder has no office stock and no depot stock, so this page has nothing to show.</p></div>';
    return;
  }
  const kindSet = v.kinds.length > 1 ? `<div class="set"><span class="set-name">Stock</span>${v.kinds.map((k) => chip('kind', k, KIND[k], v.kind === k)).join('')}</div>` : '';
  const statusSet = office && v.statuses.length > 1 ? `<div class="set"><span class="set-name">Status</span>${v.statuses.map((s) => chip('status', s.key, s.label, s.on)).join('')}</div>` : '';
  const geoSet = office && v.geos.length > 1 ? `<div class="set"><span class="set-name">Geo</span>${v.geos.map((g) => chip('geo', g, g, v.sel.geo.includes(g))).join('')}</div>` : '';
  const bySet = v.dims.length > 1 ? `<div class="set by" role="group" aria-label="Break down by"><span class="set-name">By</span>${v.dims.map((dim) => chip('by', dim, BY[dim], d.name === dim)).join('')}</div>` : '';
  const orderSet = (v.canOrder || v.canRisk) && !v.matrix ? `<div class="set" role="group" aria-label="Order of the rows"><span class="set-name">Order</span>${chip('order', 'stock', 'Largest stock', v.order === 'stock')}`
    + `${v.canOrder ? chip('order', 'cover', 'Lowest cover', v.order === 'cover') : ''}${v.canRisk ? chip('order', 'risk', 'Expiry risk', v.order === 'risk') : ''}</div>` : '';
  const dateSet = `<div class="set period dates"><span class="set-name">Stock on</span>${chip('period', 0, 'Latest', !v.pinned)}<div class="qm">${v.months.map((m) => chip('period', m.m, MONTHS[m.m - 1], v.pinned && v.shownM === m.m, m.future)).join('')}</div></div>`;
  const title = office ? 'Office stock' : 'Depot stock';
  const state = office ? `${esc(v.statuses.find((s) => s.on)?.label ?? 'Sellable')}, ` : '';
  const dateText = t.has ? (office ? `on ${day(v.date)}` : `list of ${day(v.date)}`) : `no ${office ? 'snapshot' : 'list'} in ${v.year}`;
  const figures = `<div class="set" role="group" aria-label="Figure shown in the table"><span class="set-name">Figure</span>${chip('fig', 'ac', 'Stock', v.fig === 'ac')}${chip('fig', 'out', 'Went out', v.fig === 'out', !v.rowsHaveOut)}${chip('fig', 'cover', 'Cover', v.fig === 'cover', !v.rowsHaveOut)}</div>`;
  const legend = `<span class="legend one" aria-hidden="true"><i class="k ac"></i>AC, the stock${v.flows ? ' \u00b7 under it the units that went out in the month' : ''}</span>`;
  const out = office ? 'units sold, with returns taken off' : 'units of the orders that count as liquidation, for the products each depot has on the list';

  root.innerHTML = `
<header class="title">
  <p class="t1">Qimma${scopeText(v, BY, NOUN)}${v.fullAccess ? '' : ' \u00b7 your data'}</p>
  <h1><b>${title}</b> in ${UNIT}</h1>
  <p class="t3">${state}${esc(dateText)}${v.flows ? ' \u00b7 with the units going out per month and the cover' : ''}</p>
</header>
<div class="filters" role="group" aria-label="Choices for the whole page">
  ${kindSet}
  <div class="set"><span class="set-name">Year</span>${v.years.map((y) => chip('year', y, y, y === v.year)).join('')}</div>
  ${statusSet}
  ${geoSet}
  <div class="set"><span class="set-name">Show as</span>${chip('show', 'charts', 'Charts', !v.matrix)}${chip('show', 'table', 'Table', Boolean(v.matrix))}</div>
  ${dateSet}
  ${filterRow(v, Boolean(geoSet))}
</div>
${scores(v)}
${v.matrix ? `<section class="card wide"><div class="card-head"><h2>by ${esc(NOUN[d.name][0])} and date, ${v.year}</h2>${bySet}</div>
  ${figures}
  ${stockMatrix(v)}${moreRow(d)}</section>` : `<section class="card wide"><div class="card-head"><h2>${office ? 'at each month end' : 'on each month\u2019s list'}, ${v.year}</h2>${anyMonth(v) ? legend : ''}</div>${anyMonth(v) ? `<div class="plot scroll" data-chart="time"></div>${monthNumbers(v)}` : emptyYear(v)}</section>`}
<div class="cols${v.matrix ? ' one' : ''}">
${v.matrix ? '' : `<section class="card"><div class="card-head"><h2>by ${esc(NOUN[d.name][0])}, ${esc(dateText)}</h2>${bySet}</div>
  ${orderSet}
  <div class="plot" data-chart="dim"></div>${moreRow(d)}</section>`}
<section class="card key"><div class="card-head"><h2>How to read this page</h2></div>
<ul class="keylist">
  <li><i class="k ac"></i><span><b>AC</b> is the stock on the date shown (actual): ${office ? 'the units in the company\u2019s own warehouses' : 'the units of the company\u2019s products that the depots hold'}.</span></li>
  <li><i class="k flow"></i><span><b>Going out per month</b> is how fast the stock moves: the ${out}, as the average of the three full months before the date.</span></li>
  <li><i class="k cover"></i><span><b>Cover</b> is the stock divided by what goes out per month: how many months it lasts at that rate. A low cover is running out; a high one is not moving.</span></li>
</ul>
${office ? `<ul class="keylist flagkey">${FLAGS.map((f) => `<li>${flagMark(f)}<span><b>${FLAG_WORDS[f][0]}</b>${{ expired: ': the expiry date lies before the date of the stock.', near: ': expires within three months of the date of the stock.',
    ok: ': three months or more to go.', none: ': the stock table names no expiry date.' }[f]}</span></li>`).join('')}</ul>` : ''}
<ul class="notes">${notes(v)}</ul></section></div>
${office ? batchCard(v, dateText) : ''}
<footer class="foot">
  <p>${v.builtAt ? `Refreshed ${esc(when(v.builtAt))} Baghdad time. ` : ''}${v.latest.office && v.kinds.includes('office') ? `The latest office stock is of ${esc(day(v.latest.office))}. ` : ''}${v.latest.depots && v.kinds.includes('depots') ? `The latest depot list is of ${esc(day(v.latest.depots))}. ` : ''}The two stocks are read by the rules your Claude uses through the hub connector; going out per month and the cover are worked out by this page.</p>
  <p>${v.fullAccess ? 'You have full access: these are the figures of everything in the hub data.' : 'These are the figures of your own data folder, not of the whole company.'}${who?.email ? ` Signed in as ${esc(who.email)}.` : ''} Click a bar to select it, click more bars to add them, and click a selected bar again to take it out. A click on a month shows the stock of that month; "Latest" goes back. To find a name without looking for its bar, use the filter.</p>
</footer>`;
  draw(root, v);
}

