// Builds the sales page from a view (see model.js). It only draws: it holds no data and makes no request.
import { INK, MONTHS, barChart, decimalsFor, esc, num, pct, quarterName, setMeasure, signed, timeChart, variance, variancePct } from './charts.js?v=20270101a';
import { PAGE_ROWS } from './model.js?v=20270101a';
import { findWords } from './filter.js?v=20270101a';

const BY = { line: 'Company line', company: 'Company', geo: 'Geo', province: 'Province', product: 'Product' };
const NOUN = { line: ['company line', 'company lines'], company: ['company', 'companies'], geo: ['Geo', 'Geo'], province: ['province', 'provinces'], product: ['product', 'products'] };

export function periodText(v) {
  const y = v.year, running = v.partialM ? ` (${MONTHS[v.partialM - 1]} to day ${v.tdDay})` : '';
  if (v.month) return `${MONTHS[v.month - 1]} ${y}${v.month === v.partialM ? `, days 1\u2013${v.tdDay}` : ''}`;
  if (v.quarter) { const q = v.quarters[v.quarter - 1]; return `${quarterName(q)} ${y}${q.partial ? running : ''}`; }
  if (v.picks.length) {      // several months: months that follow each other are written as a range ("Mar, Jun" or "Jan\u2013Mar, Jun")
    const runs = [];
    for (const m of v.picks) { const last = runs.at(-1); if (last && last[1] === m - 1) last[1] = m; else runs.push([m, m]); }
    return `${runs.map(([a, b]) => (a === b ? MONTHS[a - 1] : `${MONTHS[a - 1]}\u2013${MONTHS[b - 1]}`)).join(', ')} ${y}${v.picks.includes(v.partialM) ? running : ''}`;
  }
  if (!v.lastM) return String(y);
  return `${v.lastM === 1 ? 'Jan' : `Jan\u2013${MONTHS[v.lastM - 1]}`} ${y}${running}`;
}
const unitText = (v) => v.words?.unit ?? (v.measure === 'units' ? 'thousand units' : 'million IQD');

export const when = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Baghdad' });
};
export const day = (t) => `${t.d} ${MONTHS[t.m - 1]} ${t.y}`;
export const mark = (v) => (v == null || Math.abs(v) < 1e-9 ? '' : `<i class="sq" style="background:${v > 0 ? INK.good : INK.bad}"></i>`);

function scoreRow(title, hint, ac, ref, name, dec, noTarget = false) {
  const d = variance(ac, ref), p = variancePct(ac, ref);
  return `<tr><th scope="row">${title}${hint ? `<small>${hint}</small>` : ''}</th><td>${num(ac, dec)}</td>`
    + (noTarget ? '<td class="soft" colspan="3">no target for this choice</td>' : ref === null ? `<td class="soft" colspan="3">no ${name} figures</td>` : `<td>${num(ref, dec)}</td><td>${mark(d)}${signed(d, dec)}</td><td>${p === null ? '' : `${mark(p)}${pct(p)}%`}</td>`) + '</tr>';
}

function scores(v) {
  const t = v.totals, dec = decimalsFor(Math.max(Math.abs(t.acAll), Math.abs(t.pl ?? 0), Math.abs(t.py ?? 0)));
  return `<table class="scores"><caption class="sr">Net sales in ${unitText(v)}, ${esc(periodText(v))}</caption>
<thead><tr><th scope="col"></th><th scope="col">AC</th><th scope="col">against</th><th scope="col">\u0394</th><th scope="col">\u0394%</th></tr></thead><tbody>
${scoreRow('All products', 'against PY, last year', t.acAll, t.py, 'last-year', dec)}
${scoreRow('Products with a target', 'against PL, the plan', t.acT, t.pl, 'plan', dec, t.noTarget)}
</tbody></table>`;
}

// The figures behind the months chart: every month, each quarter under its months, and the year.
// allName heads the last column, which holds everything (the other columns count only what has a target).
export function monthTable(v, allName = 'All products') {
  const showAll = v.cmp === 'PL' && v.hasPL;
  const dec = decimalsFor(Math.max(1, ...v.months.flatMap((m) => [m.ac ?? 0, m.ref ?? 0])));
  const cells = (x) => {
    const d = variance(x.ac, x.ref), p = variancePct(x.ac, x.ref);
    return `<td>${num(x.ac, dec)}</td><td>${x.noTarget ? '<span class="soft">no target</span>' : num(x.ref, dec)}</td><td>${signed(d, dec)}</td><td>${p === null ? '' : `${pct(p)}%`}</td>${showAll ? `<td class="all">${num(x.all, dec)}</td>` : ''}`;
  };
  const rows = v.quarters.map((q) => [q.q * 3 - 2, q.q * 3 - 1, q.q * 3].map((m) => v.months[m - 1])
    .map((m) => `<tr><th scope="row">${MONTHS[m.m - 1]}${m.partial ? ` <small>to ${v.tdDay}</small>` : ''}</th>${cells(m)}</tr>`).join('')
    + `<tr class="sum"><th scope="row">${esc(quarterName(q))}</th>${cells(q)}</tr>`).join('')
    + `<tr class="sum year"><th scope="row">${v.year}${v.lastM < 12 || v.partialM ? ' <small>so far</small>' : ''}</th>${cells(v.yearRow)}</tr>`;
  return `<details class="numbers"><summary>Show the numbers</summary><div class="scroll"><table><thead><tr><th scope="col">${v.year}</th><th scope="col">AC</th><th scope="col">${v.cmp}</th><th scope="col">\u0394${v.cmp}</th><th scope="col">\u0394${v.cmp}%</th>${showAll ? `<th scope="col">${esc(allName)}</th>` : ''}</tr></thead><tbody>${rows}</tbody></table></div></details>`;
}

// The table view: the breakdown down the side, the months across, each quarter after its months and the year at the end.
// It shows one figure at a time: AC, the plan or last year, the variance, or the variance in percent.
export function matrixTable(v, title = 'Net sales', noun = NOUN) {
  const d = v.dim, mx = v.matrix, anySel = d.rows.some((r) => r.selected), cmp = v.cmp;
  const lines = mx.other ? [...mx.rows, mx.other] : mx.rows;
  if (!lines.length) return '<p class="none">Nothing to show for this choice.</p>';
  // decimals follow the largest month of a named row, so they do not change when more rows are listed; one decimal at most in a table
  const dec = Math.min(1, decimalsFor(Math.max(1, ...(mx.rows.length ? mx.rows : lines).flatMap((l) => l.months.flatMap((m) => [m.ac ?? 0, m.ref ?? 0])))));
  const tone = (x, text) => (text ? `<span class="${x >= 0 ? 'pos' : 'neg'}">${text}</span>` : '');
  const cellOf = (x) => {
    if (v.fig === 'ac') return num(x.ac, dec);
    if (v.fig === 'ref') return num(x.ref, dec);
    const dv = variance(x.ac, x.ref), dp = variancePct(x.ac, x.ref);
    return v.fig === 'd' ? (dv === null ? '' : tone(dv, signed(dv, dec))) : (dp === null ? '' : tone(dp, `${pct(dp)}%`));
  };
  const cols = (line) => line.quarters.map((q) => [q.q * 3 - 2, q.q * 3 - 1, q.q * 3].map((m) => `<td${m > v.lastM ? ' class="later"' : ''}>${cellOf(line.months[m - 1])}</td>`).join('')
    + `<td class="q">${cellOf(q)}</td>`).join('') + `<td class="y">${cellOf(line.year)}</td>`;
  const head = v.quarters.map((q) => [q.q * 3 - 2, q.q * 3 - 1, q.q * 3].map((m) => `<th scope="col">${MONTHS[m - 1]}${m === v.partialM ? `<small>to ${v.tdDay}</small>` : ''}</th>`).join('')
    + `<th scope="col" class="q">${esc(quarterName(q))}</th>`).join('') + `<th scope="col" class="y">${v.year}${v.lastM < 12 || v.partialM ? '<small>so far</small>' : ''}</th>`;
  const body = lines.map((r) => `<tr class="${r.selected ? 'on' : ''}${anySel && !r.selected ? ' dim' : ''}${r.key === null ? ' rest' : ''}"><th scope="row">${r.key === null ? esc(r.label)
    : `<button type="button" class="rowpick" data-act="${d.name}" data-key="${esc(r.key)}" aria-pressed="${r.selected}"><span dir="auto">${esc(r.label)}</span></button>`}</th>${cols(r)}</tr>`).join('');
  const picked = d.rows.filter((r) => r.selected).length;
  return `<div class="scroll"><table class="matrix"><caption class="sr">${esc(title)} by ${esc(noun[d.name][0])} and month, ${v.year}, in ${unitText(v)}</caption>
<thead><tr><th scope="col"></th>${head}</tr></thead><tbody>${body}
<tr class="sum"><th scope="row">${picked ? `Selected (${picked})` : 'Total'}</th>${cols(mx.total)}</tr></tbody></table></div>`;
}

// an amount of money, whatever the page shows its figures in
const millions = (iqd) => { const m = iqd / 1e6; return m.toLocaleString('en-US', { maximumFractionDigits: Math.abs(m) >= 100 ? 0 : Math.abs(m) >= 10 ? 1 : 2 }); };

function notes(v) {
  const out = [], t = v.totals;
  // what the plan of the year shown leaves out, as the file names it: the categories that are not part of it, and the products without a code
  const cats = v.leftOut?.categories.length ? `the ${v.leftOut.categories.length === 1 ? 'category' : 'categories'} ${v.leftOut.categories.map(esc).join(', ')}` : '';
  const bare = v.leftOut?.noCode;
  const runningInPeriod = v.partialM && (v.picks.length ? v.picks.includes(v.partialM) : true);
  if (v.cmp === 'PL') {
    if (!v.hasPL) out.push(`There are no targets for ${v.year} in your data yet, so the plan side is empty.${cats ? ` The target rows of ${cats} are not part of the plan.` : ''}`);
    else {
      out.push(`Against the plan only products that have a target are counted (${v.nTargeted.toLocaleString('en-US')} products${v.targetVersion ? `, targets ${esc(v.targetVersion)}` : ''}${cats ? `, without ${cats}` : ''}).`
        + (Math.abs(t.untargeted) >= (v.measure === 'units' ? 500 : 5e5) ? ` Products without a target sold ${num(t.untargeted, decimalsFor(t.untargeted))} ${unitText(v)} in this period: they are in the "all products" figures and in the last-year view.` : ''));
    }
    if (bare) out.push(`Not in the plan: ${bare.products > 0 ? `the targets of ${bare.products.toLocaleString('en-US')} product${bare.products === 1 ? ' that has' : 's that have'} no product code yet` : 'targets that name no product'} (${millions(bare.value)} million IQD in ${v.year}).`);
    if (v.hasPL && v.dim.rows.some((r) => r.noTarget)) out.push('"No target" means the plan for that line is zero. Its sales still count in the total against the plan.');
  } else if (!v.hasPY) out.push(`There are no sales of ${v.year - 1} in your data, so there is nothing to compare with.`);
  if (runningInPeriod) {
    const ly = v.pyWholeMonth ? `Last year's ${MONTHS[v.partialM - 1]} is the whole month here: the file does not hold units up to a day yet.` : 'Last year is counted to the same day.';
    out.push(`${MONTHS[v.partialM - 1]} is not complete: sales are in up to ${day(v.through)}. ${v.cmp === 'PY' ? ly : 'The plan is for the whole month.'}`);
  }
  if (!v.matrix && v.quarters.some((q) => !q.future && !q.whole)) out.push('A quarter is added up over its months that have begun.');
  if (v.matrix) out.push('The table shows every month of the year, whatever period is chosen above; the period applies to the two headline rows. A quarter and the year are added up over the months that have begun.');
  if (v.measure === 'units') out.push('Units are the quantity sold with returns taken off, in thousands. The plan in units is the quantity written in the target.');
  return out.map((s) => `<li>${s}</li>`).join('');
}

export const chip = (act, key, label, on, off = false, cls = '') => `<button type="button" class="chip${cls ? ` ${cls}` : ''}${on ? ' on' : ''}" data-act="${act}" data-key="${esc(key)}" aria-pressed="${on}"${off ? ' disabled' : ''}>${esc(label)}</button>`;

// The filter row: what the page is narrowed to, each name a button that takes it out again, and the button that opens the filter,
// where a name is found by typing it. A Geo that has its own row of choices is not repeated here (ownRows: true for the Geo, or the
// list of the kinds that have a row of their own). A page with nothing to search for (v.finds is empty) has no button, and then no
// row either while nothing is selected.
const LENS = '<svg class="lens" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><circle cx="6.8" cy="6.8" r="4.6" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M10.3 10.3 14 14" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
export function filterRow(v, ownRows = false) {
  const own = Array.isArray(ownRows) ? ownRows : ownRows ? ['geo'] : [];
  const names = v.picked.filter((x) => !own.includes(x.dim));
  const chips = names.map((x) => `<button type="button" class="chip on x" data-act="${x.dim}" data-key="${esc(x.key)}" aria-label="Remove ${esc(x.label)} from the selection"><span dir="auto">${esc(x.label)}</span> \u00d7</button>`).join('');
  const find = v.finds?.length ? `<button type="button" class="chip find" data-act="filter" data-key="open" aria-haspopup="dialog" aria-expanded="false" aria-label="${esc(findWords(v.finds))}">${LENS}<span class="wide" aria-hidden="true">${esc(findWords(v.finds))}</span><span class="narrow" aria-hidden="true">${esc(findWords(v.finds, 2))}</span></button>` : '';
  const clear = v.picked.length > 1 ? '<button type="button" class="chip" data-act="clear" data-key="">Clear all</button>' : '';
  // names that the data never holds together: the page can show nothing, and says why
  const cannot = v.conflict ? '<p class="fwarn" role="status">Nothing in your data is all of this together, so there is nothing to show. Take a name out, or clear all.</p>' : '';
  return chips || find ? `<div class="set filterset" role="group" aria-label="Filter"><span class="set-name">${chips ? 'Showing only' : 'Filter'}</span>${chips}${find}${clear}${cannot}</div>` : '';
}

// The period: the year so far, or any months of it. The quarters stand above their months; a quarter is a shortcut for its three.
export function periodSet(v) {
  const blocks = v.quarters.map((q) => `<div class="qblock">${chip('period', `Q${q.q}`, `Q${q.q}`, v.quartersPicked[q.q - 1], q.future, 'q')}<div class="qm">${[q.q * 3 - 2, q.q * 3 - 1, q.q * 3].map((m) => chip('period', m, MONTHS[m - 1], v.picks.includes(m), m > v.lastM)).join('')}</div></div>`).join('');
  return `<div class="set period"><span class="set-name">Period</span>${chip('period', 0, 'Year so far', !v.picks.length)}<div class="quarters">${blocks}</div></div>`;
}

// What is selected, in words for the first title line: up to two names of a kind, else their number.
export function scopeText(v, by = BY, noun = NOUN) {
  return Object.keys(by).map((dim) => {
    const names = v.picked.filter((x) => x.dim === dim).map((x) => x.label);
    return !names.length ? '' : names.length <= 2 ? names.map((n) => `<span dir="auto">${esc(n)}</span>`).join(', ') : `${names.length} ${noun[dim][1]}`;
  }).filter(Boolean).map((s) => ` \u00b7 ${s}`).join('');
}

// Under a breakdown that does not list everything: how many rows are listed, and the buttons for more and fewer.
export function moreRow(d) {
  return d.hidden || d.opened ? `<div class="more"><span>${d.rows.length} of ${d.total} ${esc(d.noun)} listed.</span>`
    + (d.hidden ? `<button type="button" class="btn small" data-act="more" data-key="step">Show ${Math.min(PAGE_ROWS, d.hidden)} more</button>` : '')
    + (d.hidden > PAGE_ROWS ? '<button type="button" class="btn small" data-act="more" data-key="all">Show all</button>' : '')
    + (d.opened ? '<button type="button" class="btn small" data-act="more" data-key="less">Show fewer</button>' : '') + '</div>' : '';
}

// The charts are drawn after the page has its widths. On a phone the months chart scrolls sideways and starts at the latest months.
export function drawCharts(root, v) {
  const d = v.dim;
  for (const holder of root.querySelectorAll('[data-chart]')) {
    const kind = holder.dataset.chart, w = Math.floor(holder.clientWidth) || 640;
    holder.innerHTML = kind === 'time' ? timeChart(v, w) : barChart(d.name, d, v, w);
    if (kind === 'time' && holder.scrollWidth > holder.clientWidth + 2) {
      holder.scrollLeft = holder.scrollWidth * Math.max(0, (v.picks.at(-1) || v.lastM || 12) - 4) / 12;
      holder.insertAdjacentHTML('afterend', '<p class="swipe">Swipe sideways for the other months.</p>');
    }
  }
}

// root: the element to fill. view: from computeView. who: { email } or null.
export function renderDashboard(root, view, who = null) {
  const v = view, d = v.dim;
  setMeasure(v.measure);
  if (v.empty) {
    root.innerHTML = '<div class="notice"><h1>No sales in your data</h1><p>Your data folder has no sales and no sales targets, so this page has nothing to show. The pages for orders and visits will come later.</p></div>';
    return;
  }
  const legend = `<span class="legend" aria-hidden="true"><i class="k ac"></i>AC${v.cmp === 'PL' ? '<i class="k pl"></i>PL' : '<i class="k py"></i>PY'}<i class="k good"></i>better<i class="k bad"></i>worse</span>`;
  const geoSet = v.geos.length > 1 ? `<div class="set"><span class="set-name">Geo</span>${v.geos.map((g) => chip('geo', g, g, v.sel.geo.includes(g))).join('')}</div>` : '';
  const bySet = `<div class="set by" role="group" aria-label="Break down by"><span class="set-name">By</span>${v.dims.map((dim) => chip('by', dim, BY[dim], d.name === dim)).join('')}</div>`;
  const hasRef = v.cmp === 'PL' ? v.hasPL : v.hasPY;
  const more = moreRow(d);

  root.innerHTML = `
<header class="title">
  <p class="t1">Qimma${scopeText(v)}${v.fullAccess ? '' : ' \u00b7 your data'}</p>
  <h1><b>Net sales</b> in ${unitText(v)}</h1>
  <p class="t3">${esc(periodText(v))} \u00b7 AC against ${v.cmp === 'PL' ? 'PL (plan)' : 'PY (last year)'}</p>
</header>
<div class="filters" role="group" aria-label="Choices for the whole page">
  <div class="set"><span class="set-name">Year</span>${v.years.map((y) => chip('year', y, y, y === v.year)).join('')}</div>
  <div class="set"><span class="set-name">Against</span>${chip('cmp', 'PL', 'Plan', v.cmp === 'PL')}${chip('cmp', 'PY', 'Last year', v.cmp === 'PY')}</div>
  ${v.hasUnits ? `<div class="set"><span class="set-name">Figures in</span>${chip('measure', 'value', 'Value', v.measure === 'value')}${chip('measure', 'units', 'Units', v.measure === 'units')}</div>` : ''}
  ${geoSet}
  <div class="set"><span class="set-name">Show as</span>${chip('show', 'charts', 'Charts', !v.matrix)}${chip('show', 'table', 'Table', Boolean(v.matrix))}</div>
  ${periodSet(v)}
  ${filterRow(v, Boolean(geoSet))}
</div>
${scores(v)}
${v.matrix ? `<section class="card wide"><div class="card-head"><h2>by ${esc(NOUN[d.name][0])} and month, ${v.year}</h2>${bySet}</div>
  <div class="set" role="group" aria-label="Figure shown in the table"><span class="set-name">Figure</span>${chip('fig', 'ac', 'AC', v.fig === 'ac')}${chip('fig', 'ref', v.cmp, v.fig === 'ref', !hasRef)}${chip('fig', 'd', `\u0394${v.cmp}`, v.fig === 'd', !hasRef)}${chip('fig', 'p', `\u0394${v.cmp}%`, v.fig === 'p', !hasRef)}</div>
  ${matrixTable(v)}${more}</section>` : `<section class="card wide"><div class="card-head"><h2>by month and quarter, ${v.year}</h2>${legend}</div><div class="plot scroll" data-chart="time"></div>${monthTable(v)}</section>`}
<div class="cols${v.matrix ? ' one' : ''}">
${v.matrix ? '' : `<section class="card"><div class="card-head"><h2>by ${esc(NOUN[d.name][0])}, ${esc(periodText(v))}</h2>${bySet}</div>
  <div class="plot" data-chart="dim"></div>${more}</section>`}
<section class="card key"><div class="card-head"><h2>How to read this page</h2></div>
<ul class="keylist">
  <li><i class="k ac"></i><span><b>AC</b> is what was really sold (actual).</span></li>
  <li><i class="k pl"></i><span><b>PL</b> is the plan: the sales target. Always an empty outline.</span></li>
  <li><i class="k py"></i><span><b>PY</b> is last year, the same months. Always light grey.</span></li>
  <li><i class="k good"></i><span><b>\u0394</b> is AC minus the plan or last year. Green with a plus: more than it. Red with a minus: less.</span></li>
  <li><i class="k pinkey"></i><span><b>\u0394%</b> is the same difference in percent, drawn as a pin.</span></li>
</ul>
<ul class="notes">${notes(v)}</ul></section></div>
<footer class="foot">
  <p>${v.builtAt ? `Refreshed ${esc(when(v.builtAt))} Baghdad time. ` : ''}Sales are in up to ${esc(day(v.through))}. Net sales is the value of the bill lines with returns taken off; internal bills are left out${v.billsOut ? ', and so are free goods bills and samples' : ''}. The rules are the same as the ones your Claude uses through the hub connector.</p>
  <p>${v.fullAccess ? 'You have full access: these are the figures of everything in the hub data.' : 'These are the figures of your own data folder, not of the whole company.'}${who?.email ? ` Signed in as ${esc(who.email)}.` : ''} Click a bar to select it, click more bars to add them, and click a selected bar again to take it out. Months and quarters work the same way, in the period row and in the chart, and so does a name in the table. To find a name without looking for its bar, use the filter.</p>
</footer>`;

  drawCharts(root, v);
}

// Hover and focus show a small box with the figures; clicks and Enter are passed on as (action, key).
export function wire(root, onAction = () => {}) {
  const tip = document.createElement('div');
  tip.className = 'tip'; tip.setAttribute('role', 'status'); tip.hidden = true;
  document.body.append(tip);
  const show = (el, x, y) => {
    tip.textContent = el.dataset.tip; tip.hidden = false;
    const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    const left = Math.max(8, Math.min((x ?? r.left + r.width / 2) + 14, window.innerWidth - w - 8));
    const top = Math.max(8, Math.min((y ?? r.top) + 14, window.innerHeight - h - 8));
    tip.style.left = `${left}px`; tip.style.top = `${top}px`;
  };
  const hide = () => { tip.hidden = true; };
  root.addEventListener('pointermove', (e) => { const el = e.target.closest?.('[data-tip]'); if (el && e.pointerType !== 'touch') show(el, e.clientX, e.clientY); else hide(); });
  root.addEventListener('pointerleave', hide);
  root.addEventListener('focusin', (e) => { const el = e.target.closest?.('[data-tip]'); if (el) show(el); });
  root.addEventListener('focusout', hide);
  const act = (el) => { hide(); onAction(el.dataset.act, el.dataset.key ?? ''); };
  root.addEventListener('click', (e) => { const el = e.target.closest?.('[data-act]'); if (el && !el.disabled) act(el); });
  root.addEventListener('keydown', (e) => {
    const el = e.target.closest?.('rect[data-act]');
    if (el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); act(el); }
  });
}
