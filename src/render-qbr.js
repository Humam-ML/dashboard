// Draws the QBR page from a view (see qbr.js). It only draws: it holds no data and makes no request.
import { MONTHS, esc } from './charts.js?v=20270102b';
import { COLUMNS, FOC_COLUMNS, TOP_PRODUCTS, TOP_SPECIALITIES } from './qbr.js?v=20270102b';
import { chartTable, met, percent, svtChart, whole } from './render-svt.js?v=20270102b';
import { chip, day, filterRow, scopeText, when } from './render.js?v=20270102b';

const BY = { line: 'Company line', company: 'Company', geo: 'Geo', area: 'Area', province: 'Province', product: 'Product' };
const NOUN = { line: ['company line', 'company lines'], company: ['company', 'companies'], geo: ['Geo', 'Geo'], area: ['area', 'areas'], province: ['province', 'provinces'], product: ['product', 'products'] };
const FIRST = { line: 'Company line', company: 'Company', province: 'Province', product: 'Product' };
const SHADE = { up: '#C2C4C5', surplus: '#C6EBD6', gap: '#F299B7' };      // the chart's three fills, as on the SVT page
// The fills of the bar's parts, in a fixed order: the speciality with the most rows takes the first, and so on. The last part, the
// specialities that are not named, is grey. (The order is the one the palette was checked in: neighbours stay apart for every kind of sight.)
export const PART_FILLS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2'];
export const REST_FILL = '#A6A6A6';
const MET_WORD = { met: 'target met', near: 'within 10% of the target', short: 'more than 10% under the target' };
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const one = (x) => (x === null || !Number.isFinite(x) ? '' : x.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));

// The quarter in words: "Q4 2026", and its months, "October to December 2026"; a quarter that is running names the months that have begun.
export const quarterName = (v) => (v.quarter ? `Q${v.quarter} ${v.year}` : String(v.year));
export function monthsText(v) {
  if (!v.months.length) return `${v.year} has not begun`;
  const a = MONTH_NAMES[v.months[0] - 1], b = MONTH_NAMES[v.months.at(-1) - 1];
  return `${a === b ? a : `${a} to ${b}`} ${v.year}`;
}
const ytdText = (v) => (v.upTo > 1 ? `${MONTHS[0]}\u2013${MONTHS[v.upTo - 1]} ${v.year}` : `${MONTHS[0]} ${v.year}`);

function cellsOf(c, cols) {
  return cols.map((col) => {
    const x = c[col.key], text = col.pct ? percent(x) : whole(x);
    if (!col.ach) return `<td>${text}</td>`;
    const how = met(x);
    return `<td class="ach${how ? ` ${how}` : ''}"${how ? ` title="${MET_WORD[how]}"` : ''}>${text}</td>`;
  }).join('');
}

function rowOf(r, cols) {
  const name = `<span class="nm"><span dir="auto">${esc(r.label)}</span>${r.kind === 'product' && r.sub ? ` <small>${esc(r.sub)}</small>` : ''}</span>`;
  const head = r.open === null ? name
    : `<button type="button" class="rowopen" data-act="open" data-key="${esc(r.key)}" aria-expanded="${r.open}"><i class="tw" aria-hidden="true"></i>${name}</button>`;
  return `<tr class="lv${r.level}${r.open ? ' opened' : ''}"><th scope="row">${head}</th>${cellsOf(r.cells, cols)}</tr>`;
}

// One of the tables: its levels down the side, row by row as they are opened; its figures across; its own total.
function tableOf(v, name, caption) {
  const t = v.tables[name], free = name === 'foc', cols = free ? FOC_COLUMNS : COLUMNS;
  if (!t.rows.length && !t.apartRows.length) return '<p class="none">Nothing to show for this choice.</p>';
  const first = FIRST[t.levels[0]];
  const head = free
    ? `<tr><th scope="col" rowspan="2">${first}</th><th scope="colgroup" colspan="2" class="grp">Free units <small>against the units paid for</small></th><th scope="colgroup" colspan="2" class="grp">Their value <small>against the sales, or the target</small></th></tr>
<tr><th scope="col">Given</th><th scope="col">Plan</th><th scope="col">Given</th><th scope="col">Plan</th></tr>`
    : `<tr><th scope="col" rowspan="2">${first}</th><th scope="colgroup" colspan="5" class="grp">${esc(quarterName(v))}${v.running ? ` <small>${esc(monthsText(v))}</small>` : ''}</th><th scope="colgroup" colspan="5" class="grp">Year to date <small>${esc(ytdText(v))}</small></th></tr>
<tr>${cols.map((col) => `<th scope="col">${esc(col.name)}</th>`).join('')}</tr>`;
  const apart = t.apartRows.length ? `<tr class="aparthead"><th scope="colgroup" colspan="${cols.length + 1}"><span class="apartword">Shown to people with full access only, and not part of the total</span></th></tr>${t.apartRows.map((r) => rowOf(r, cols)).join('')}` : '';
  return `<div class="scroll"><table class="svt two${free ? ' foc' : ' ten'}" data-table="${name}"><caption class="sr">${esc(caption)}</caption>
<thead>${head}</thead><tbody>
${t.rows.map((r) => rowOf(r, cols)).join('')}
<tr class="sum"><th scope="row">${v.picked.length ? 'Total of the selection' : 'Total'}</th>${cellsOf(t.total, cols)}</tr>${apart}</tbody></table></div>`;
}

// ---- the Activity Review
const WAIT = {
  loading: 'Reading the visits\u2026',
  off: 'This part is not switched on yet: the hub does not hand out its figures. Nothing is wrong on your side.',
  none: 'There is no file for this part in your data folder yet. It is written after the next data refresh. If it is still missing tomorrow, tell Humam.',
  failed: 'This part could not be read just now. The page tries again by itself.',
};

function specialityTable(a) {
  const row = (label, r, cls = '') => `<tr${cls ? ` class="${cls}"` : ''}><th scope="row"><span dir="auto">${esc(label)}</span></th><td>${whole(r.rows)}</td><td>${percent(r.share)}</td><td>${whole(r.clients)}</td><td>${whole(r.universe)}</td><td>${one(r.frequency)}</td></tr>`;
  return `<div class="scroll"><table class="svt act" data-table="specialities"><caption class="sr">Products shown to doctors by speciality</caption>
<thead><tr><th scope="col">Speciality</th><th scope="col"># Visits</th><th scope="col">% Visits</th><th scope="col"># Client</th><th scope="col">Universe</th><th scope="col">Call frequency</th></tr></thead>
<tbody>${a.specialities.map((r) => row(r.label, r)).join('')}${row(`Total of the ${a.specialities.length} shown`, a.specTotal, 'sum')}</tbody></table></div>`;
}

function productTable(a) {
  const row = (label, sub, r, cls = '') => `<tr${cls ? ` class="${cls}"` : ''}><th scope="row"><span class="nm"><span dir="auto">${esc(label)}</span>${sub ? ` <small>${esc(sub)}</small>` : ''}</span></th><td>${whole(r.rows)}</td><td>${percent(r.share)}</td><td>${whole(r.clients)}</td><td>${one(r.frequency)}</td></tr>`;
  return `<div class="scroll"><table class="svt act" data-table="products"><caption class="sr">Products shown to doctors by product</caption>
<thead><tr><th scope="col">Product</th><th scope="col"># Visits</th><th scope="col">% Visits</th><th scope="col"># Client</th><th scope="col">Call frequency</th></tr></thead>
<tbody>${a.products.map((r) => row(r.label, r.sub, r)).join('')}${row(`Total of the ${a.products.length} shown`, '', a.prodTotal, 'sum')}</tbody></table></div>`;
}

// The ten products, each as one bar of the same length, split by speciality in percent.
// The fill of a part of the bar: the specialities that are named take the fills in their fixed order; the last part is grey when it
// holds the others together (the model says so: barRest). The bar and its legend both ask here.
const partFill = (a, i) => (a.barRest && i === a.barParts.length - 1 ? REST_FILL : PART_FILLS[i]);

export function partsChart(a, width) {
  const w = Math.max(width, 420), names = Math.min(220, Math.max(120, Math.floor(w * 0.3))), left = names + 8, right = 10, rowH = 26, barH = 18, top = 18;
  const span = w - left - right, h = top + a.bar.length * rowH + 6;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => `<line x1="${left + span * f}" x2="${left + span * f}" y1="${top - 4}" y2="${h - 4}" stroke="#DDE2E8" stroke-width="1"/><text class="tier" x="${left + span * f}" y="10" text-anchor="${f === 0 ? 'start' : f === 1 ? 'end' : 'middle'}">${f * 100}%</text>`).join('');
  const rows = a.bar.map((r, at) => {
    const y = top + at * rowH;
    let x = left;
    const parts = r.parts.map((p, i) => {
      const len = span * (p.share ?? 0), from = x;
      x += len;
      if (!(len > 0)) return '';
      const words = `${r.label} \u00b7 ${a.barParts[i]} ${percent(p.share)} \u00b7 ${whole(p.rows)} of ${whole(r.rows)}`;
      return `<g class="part" data-tip="${esc(words)}" tabindex="0" role="img" aria-label="${esc(words)}"><rect x="${from + (i ? 1 : 0)}" y="${y}" width="${Math.max(1, len - (i ? 1 : 0) - 1)}" height="${barH}" fill="${partFill(a, i)}"/></g>`;
    }).join('');
    const label = r.label.length > 30 ? `${r.label.slice(0, 29)}\u2026` : r.label;
    return `<text class="nm" x="${names}" y="${y + barH - 5}" text-anchor="end" direction="ltr"><title>${esc(r.label)}</title>${esc(label)}</text>${parts}`;
  }).join('');
  return `<svg class="ibcs partschart" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="group" aria-label="The products shown most, split by speciality in percent">${ticks}${rows}</svg>`;
}

function partsTable(a) {
  const head = a.barParts.map((p) => `<th scope="col">${esc(p)}</th>`).join('');
  const rows = a.bar.map((r) => `<tr><th scope="row"><span dir="auto">${esc(r.label)}</span></th>${r.parts.map((p) => `<td>${percent(p.share)}</td>`).join('')}<td>${whole(r.rows)}</td></tr>`).join('');
  return `<details class="numbers"><summary>Show the numbers</summary><div class="scroll"><table><thead><tr><th scope="col">Product</th>${head}<th scope="col"># Visits</th></tr></thead><tbody>${rows}</tbody></table></div></details>`;
}

function activity(v) {
  const a = v.activity;
  if (a.state !== 'ok') return `<section class="card wide activity"><div class="card-head"><h2>Activity review</h2></div><p class="none" data-activity="${a.state}">${WAIT[a.state] ?? WAIT.failed}</p></section>`;
  const none = a.before ? `The activity review starts with ${a.firstYear}.` : a.all === 0 ? 'No product was shown to a doctor in this quarter, for this choice.' : '';
  if (none) return `<section class="card wide activity"><div class="card-head"><h2>Activity review: products shown to doctors, ${esc(quarterName(v))}</h2></div><p class="none" data-activity="empty">${none}</p></section>`;
  const legend = a.barParts.map((p, i) => `<span class="kv"><i class="k" style="background:${partFill(a, i)}"></i><span dir="auto">${esc(p)}</span></span>`).join('');
  return `<section class="card wide activity"><div class="card-head"><h2>Activity review: products shown to doctors, ${esc(quarterName(v))}</h2><span class="legend">${whole(a.all)} rows in all, visits up to ${esc(day(a.through))}</span></div>
  <div class="pair"><div><h3>by speciality, the ${TOP_SPECIALITIES} with the most # Visits</h3>${specialityTable(a)}</div><div><h3>by product, the ${TOP_PRODUCTS} with the most # Visits</h3>${productTable(a)}</div></div></section>
<section class="card wide activity"><div class="card-head"><h2># Visits by speciality, the ${a.bar.length} products shown most, in percent</h2><span class="legend" aria-hidden="true">${legend}</span></div>
  <div class="plot scroll" data-chart="parts"></div>${partsTable(a)}</section>`;
}

function notes(v) {
  const out = [], q = quarterName(v), amount = (x) => `${whole(x)} IQD`;
  out.push(`The tables count as the Power BI report's page of this name: a product counts in a province only where the targets of ${v.year} hold a row for it in that province (a row of nothing counts). Sales of a product in a province without such a row are not in the tables.`);
  const left = [Math.abs(v.out.rule) >= 0.5 ? `${amount(v.out.rule)} sold of products in provinces where they have no target row` : '',
    Math.abs(v.out.place) >= 0.5 ? `${amount(v.out.place)} sold without a province` : '', Math.abs(v.out.line) >= 0.5 ? `${amount(v.out.line)} of products that have no company line` : ''].filter(Boolean);
  if (left.length) out.push(`Not counted in the tables, ${esc(q)}: ${left.join('; ')}.`);
  out.push('The SVT page counts differently (outside KRG every sale, with or without a target), and so does the Sales page (every sale of a product that has a target anywhere). So their figures against the target are not these, and none of the three is wrong.');
  out.push('<b>Target</b>, <b>Sales</b> and <b>Ach%</b> are those of the quarter. <b>SPLY</b> is the same quarter of last year, for the same products and provinces. <b>Gr%</b> is growth. <b>YTD</b> runs from January to the end of the quarter.');
  if (v.targetVersion) out.push(`Targets: ${esc(v.targetVersion)}${v.leftOut?.categories.length ? `, without the ${v.leftOut.categories.length === 1 ? 'category' : 'categories'} ${v.leftOut.categories.map(esc).join(', ')}` : ''}.`);
  if (v.running && v.months.length) {
    const last = v.months.at(-1), partial = v.months.includes(v.partialM);
    out.push(`${esc(q)} is not finished: it stands for ${esc(monthsText(v))}${partial ? `, and sales are in up to ${day(v.through)}. The target of ${MONTH_NAMES[last - 1]} is for the whole month. ${v.toDay ? 'Last year is counted to the same day.' : `Last year's ${MONTH_NAMES[last - 1]} is the whole month here.`}` : '.'}`);
  }
  out.push('<b>Free units</b>: "given" is the free units of the bills against the units that were paid for, and their value against net sales; "plan" is the free units the targets name against the plan\u2019s units that are to be paid for, and their value against the target.');
  if (!v.free.units) out.push('The free units of the bills are not in your file yet: they come with the next data run.');
  else if (Math.abs(v.unpriced.none) >= 0.5) {
    const share = Math.abs(v.unpriced.free) >= 0.5 ? ` (${percent((v.unpriced.free - v.unpriced.none) / v.unpriced.free)} of them)` : '';
    out.push(`The value of the free units given holds the ones that have a price in the targets of ${v.year}: ${whole(v.unpriced.free - v.unpriced.none)} of ${whole(v.unpriced.free)} free units${share}. The others have no price there yet, so they have no value. The Power BI report values them by the product list\u2019s price instead, so this column is not its column.`);
  }
  if (!v.planFree.units) out.push('The free units of the plan are not in your file yet: they come with the next data run.');
  else if (!v.planFree.value) out.push('The plan\u2019s free units have no value in your file: the targets carry no price.');
  if (v.apartLines.length) out.push(`The ${v.apartLines.length === 1 ? 'line' : 'lines'} ${v.apartLines.map(esc).join(', ')} ${v.apartLines.length === 1 ? 'is' : 'are'} shown to people with full access only: under each total, and not part of it, of the chart or of the activity review.`);
  out.push('The chart is always in value and holds every sale of the lines shown, with or without a target row, so it adds up to more than the tables.');
  if (v.activity.state === 'ok') {
    out.push('<b>Activity review</b>: <b># Visits</b> counts products shown, as the Power BI report does: a visit in which two products were shown counts twice. The Visits page counts visits, so its figures are lower. Only visits to doctors count, and only the products of the lines shown.');
    out.push('<b>% Visits</b> of a speciality is its share of the rows of all specialities; of a product, its share of the products listed. <b># Client</b> is the doctors who were shown a product, each counted once, also in a total. <b>Universe</b> is every customer of that speciality that was ever visited, whatever the product. <b>Call frequency</b> is # Visits over # Client.');
    out.push('A visit belongs to the province of its customer, as on the Visits page. The Power BI report goes by the province of the rep, so the two differ when a Geo, an area or a province is chosen.');
    const left = v.activity.barLeftOut ?? [];
    if (left.length) out.push(`The bar by speciality leaves out ${left.map((s) => `<span dir="auto">${esc(s)}</span>`).join(', ')}, as the Power BI report\u2019s bar does. The two tables count ${left.length > 1 ? 'them' : 'it'}.`);
  }
  return out.map((s) => `<li>${s}</li>`).join('');
}

// root: the element to fill. view: from computeQbrView. who: { email } or null.
export function renderQbr(root, view, who = null) {
  const v = view;
  if (v.empty) {
    root.innerHTML = '<div class="notice"><h1>No sales in your data</h1><p>Your data folder has no sales and no sales targets, so this page has nothing to show.</p></div>';
    return;
  }
  // how far each table was scrolled sideways: it stays there when a row is opened
  const sideways = Object.fromEntries([...root.querySelectorAll('table[data-table]')].map((t) => [t.dataset.table, t.parentElement.scrollLeft]));
  const set = (name, label, keys) => (keys.length > 1 ? `<div class="set"><span class="set-name">${label}</span>${keys.map((k) => chip(name, k, k, v.sel[name].includes(k))).join('')}</div>` : '');
  const geoSet = set('geo', 'Geo', v.geos), areaSet = set('area', 'Area', v.areas);
  const own = [geoSet ? 'geo' : '', areaSet ? 'area' : ''].filter(Boolean);
  const quarters = v.quarters.map((q) => chip('period', `Q${q.q}`, `Q${q.q}${q.future || q.whole ? '' : ` (${q.from === q.to ? MONTHS[q.from - 1] : `${MONTHS[q.from - 1]}\u2013${MONTHS[q.to - 1]}`})`}`, q.q === v.quarter, q.future)).join('');
  const key = '<p class="legend svtkey"><span class="kv"><i class="k met"></i>target met</span><span class="kv"><i class="k near"></i>within 10% of it</span><span class="kv"><i class="k short"></i>more than 10% under</span></p>';
  root.innerHTML = `
<header class="title">
  <p class="t1">Qimma${scopeText(v, BY, NOUN)}${v.fullAccess ? '' : ' \u00b7 your data'}</p>
  <h1><b>Quarter business review</b> ${esc(quarterName(v))}</h1>
  <p class="t3">${esc(monthsText(v))} \u00b7 counted as in the Power BI report</p>
</header>
<div class="filters" role="group" aria-label="Choices for the whole page">
  <div class="set"><span class="set-name">Year</span>${v.years.map((y) => chip('year', y, y, y === v.year)).join('')}</div>
  <div class="set"><span class="set-name">Quarter</span>${quarters}</div>
  ${geoSet}${areaSet}
  ${filterRow(v, own)}
</div>
<section class="card wide"><div class="card-head"><h2>Sales against targets in IQD, by company, product and province</h2></div>
  ${tableOf(v, 'value', `Sales against targets by company, ${quarterName(v)}, in IQD`)}${key}</section>
${v.hasUnits ? `<section class="card wide"><div class="card-head"><h2>Sales against targets in units, by company line, company, product and province</h2></div>
  ${tableOf(v, 'units', `Sales against targets by company line, ${quarterName(v)}, in units`)}${key}</section>` : ''}
<section class="card wide"><div class="card-head"><h2>Sales against targets in IQD, by province, company and product</h2></div>
  ${tableOf(v, 'province', `Sales against targets by province, ${quarterName(v)}, in IQD`)}${key}</section>
<section class="card wide"><div class="card-head"><h2>Sales against targets by month, ${v.year}, in million IQD</h2>
  <span class="legend" aria-hidden="true"><span class="kv"><i class="k" style="background:${SHADE.up}"></i>sales up to the target</span><span class="kv"><i class="k" style="background:${SHADE.surplus}"></i>sales surplus</span><span class="kv"><i class="k" style="background:${SHADE.gap}"></i>sales gap</span><span class="kv"><i class="k dash"></i>target</span></span></div>
  <div class="plot scroll" data-chart="svt"></div>${chartTable(v)}</section>
<section class="card wide"><div class="card-head"><h2>Free units, ${esc(quarterName(v))}, in percent, by company line, company and product</h2></div>
  ${tableOf(v, 'foc', `Free units by company line, ${quarterName(v)}, in percent`)}</section>
${activity(v)}
<section class="card key"><div class="card-head"><h2>How to read this page</h2></div><ul class="notes">${notes(v)}</ul></section>
<footer class="foot">
  <p>${v.builtAt ? `Refreshed ${esc(when(v.builtAt))} Baghdad time. ` : ''}Sales are in up to ${esc(day(v.through))}. Net sales is the value of the bill lines with returns taken off; internal bills are left out${v.billsOut ? ', and so are free goods bills and samples' : ''}.</p>
  <p>${v.fullAccess ? 'You have full access: these are the figures of everything in the hub data.' : 'These are the figures of your own data folder, not of the whole company.'}${who?.email ? ` Signed in as ${esc(who.email)}.` : ''} Click a row to open it.</p>
</footer>`;
  for (const table of root.querySelectorAll('table[data-table]')) {
    const wide = table.parentElement;
    if (wide.scrollWidth > wide.clientWidth + 2) {
      wide.insertAdjacentHTML('afterend', '<p class="swipe">Swipe sideways for the other columns.</p>');
      wide.scrollLeft = sideways[table.dataset.table] ?? 0;
    }
  }
  for (const holder of root.querySelectorAll('[data-chart="svt"]')) {
    holder.innerHTML = svtChart(v, Math.floor(holder.clientWidth) || 640);
    if (holder.scrollWidth > holder.clientWidth + 2) {
      holder.scrollLeft = holder.scrollWidth * Math.max(0, (v.upTo || v.lastM || 12) - 4) / 12;
      holder.insertAdjacentHTML('afterend', '<p class="swipe">Swipe sideways for the other months.</p>');
    }
  }
  for (const holder of root.querySelectorAll('[data-chart="parts"]')) {
    holder.innerHTML = partsChart(v.activity, Math.floor(holder.clientWidth) || 640);
    if (holder.scrollWidth > holder.clientWidth + 2) holder.insertAdjacentHTML('afterend', '<p class="swipe">Swipe sideways for the rest of the bars.</p>');
  }
}
