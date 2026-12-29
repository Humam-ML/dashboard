// Builds the Liquidation page from a view (see liquidation.js). It only draws: it holds no data and makes no request.
// The building blocks are the Sales page's own (render.js, charts.js), so both pages look and behave the same.
import { MONTHS, decimalsFor, esc, num, pct, quarterName, setMeasure, signed, variance, variancePct } from './charts.js?v=20261229b';
import { chip, day, drawCharts, mark, matrixTable, monthTable, moreRow, periodSet, periodText, scopeText, when } from './render.js?v=20261229b';

const BY = { line: 'Company line', employee: 'Employee', geo: 'Geo', province: 'Province', product: 'Product', source: 'Source' };
const NOUN = { line: ['company line', 'company lines'], employee: ['employee', 'employees'], geo: ['Geo', 'Geo'], province: ['province', 'provinces'], product: ['product', 'products'], source: ['source', 'sources'] };
const CMP = { NO: 'Nothing', PL: 'Target', PY: 'Last year' };
const UNIT = 'million IQD';

// "Jul\u2013Sep" for months that follow each other, "Mar, Jun" for months that do not
const monthsText = (list) => {
  const runs = [];
  for (const m of list) { const last = runs.at(-1); if (last && last[1] === m - 1) last[1] = m; else runs.push([m, m]); }
  return runs.map(([a, b]) => (a === b ? MONTHS[a - 1] : `${MONTHS[a - 1]}\u2013${MONTHS[b - 1]}`)).join(', ');
};

// The two headline rows: every order that counts, and the employees who have a target against it.
function scores(v) {
  const t = v.totals, dec = decimalsFor(Math.max(Math.abs(t.acAll), Math.abs(t.pl ?? 0), Math.abs(t.py ?? 0)));
  const compare = v.hasPL || v.hasPY;
  const against = (ac, ref) => { const d = variance(ac, ref), p = variancePct(ac, ref); return `<td>${num(ref, dec)}</td><td>${mark(d)}${signed(d, dec)}</td><td>${p === null ? '' : `${mark(p)}${pct(p)}%`}</td>`; };
  const all = `<tr><th scope="row">All orders${v.hasPY ? '<small>against PY, last year</small>' : ''}</th><td>${num(t.acAll, dec)}</td>${!compare ? '' : v.hasPY ? against(t.acAll, t.py) : '<td colspan="3"></td>'}</tr>`;
  const none = v.blocked ? 'a target cannot be narrowed to this selection' : (v.targetInPeriod.length ? 'no target for this choice' : 'no target in these months');
  const withTarget = !v.hasPL ? '' : `<tr><th scope="row">Employees with a target<small>against PL, their target</small></th>`
    + (v.blocked || t.noTarget ? `<td>${v.blocked ? num(t.acT, dec) : ''}</td><td class="soft" colspan="3">${none}</td>` : `<td>${num(t.acT, dec)}</td>${against(t.acT, t.pl)}`) + '</tr>';
  return `<table class="scores"><caption class="sr">Liquidation in ${UNIT}, ${esc(periodText(v))}</caption>
<thead><tr><th scope="col"></th><th scope="col">AC</th>${compare ? '<th scope="col">against</th><th scope="col">\u0394</th><th scope="col">\u0394%</th>' : ''}</tr></thead><tbody>
${all}${withTarget}
</tbody></table>`;
}

// The figures behind the months chart when there is nothing to compare with: every month, each quarter and the year.
function plainMonthTable(v) {
  const dec = decimalsFor(Math.max(1, ...v.months.map((m) => m.ac ?? 0)));
  const rows = v.quarters.map((q) => [q.q * 3 - 2, q.q * 3 - 1, q.q * 3].map((m) => v.months[m - 1])
    .map((m) => `<tr><th scope="row">${MONTHS[m.m - 1]}${m.partial ? ` <small>to ${v.tdDay}</small>` : ''}</th><td>${num(m.ac, dec)}</td></tr>`).join('')
    + `<tr class="sum"><th scope="row">${esc(quarterName(q))}</th><td>${num(q.ac, dec)}</td></tr>`).join('')
    + `<tr class="sum year"><th scope="row">${v.year}${v.lastM < 12 || v.partialM ? ' <small>so far</small>' : ''}</th><td>${num(v.yearRow.ac, dec)}</td></tr>`;
  return `<details class="numbers"><summary>Show the numbers</summary><div class="scroll"><table><thead><tr><th scope="col">${v.year}</th><th scope="col">AC</th></tr></thead><tbody>${rows}</tbody></table></div></details>`;
}

function notes(v) {
  const out = [], t = v.totals;
  const runningInPeriod = v.partialM && (v.picks.length ? v.picks.includes(v.partialM) : true);
  if (v.hasPL) {
    const months = `${monthsText(v.targetMonths)} ${v.year}`;
    if (v.cmp === 'PL') {
      out.push(`Against the target only the employees who have one are counted, in the months they have it. Targets are set for ${esc(months)}`
        + (t.withTarget ? `; ${t.withTarget.toLocaleString('en-US')} ${t.withTarget === 1 ? 'employee has' : 'employees have'} one in this period.` : '.')
        + (v.matrix ? '' : ' Everything that was ordered is in the row "all orders" under the months.'));
      if (v.blocked) out.push('A target belongs to an employee and a month. It cannot be narrowed to a Geo, a province, a product or a source, so with this selection the page shows the liquidation of those employees without their target.');
    } else out.push(`Some employees have a liquidation target (${esc(months)}). Choose "Target" above to see them against it.`);
  }
  if (!v.hasPY) out.push('This page starts in 2026, so there is no last year to compare with yet.');
  if (runningInPeriod) out.push(`${MONTHS[v.partialM - 1]} is not complete: orders are in up to ${day(v.through)}.${v.cmp === 'PY' ? ' Last year is counted to the same day.' : v.cmp === 'PL' && v.targetMonths.includes(v.partialM) ? ' A target is for the whole month.' : ''}`);
  if (!v.matrix && v.quarters.some((q) => !q.future && !q.whole)) out.push('A quarter is added up over its months that have begun.');
  if (v.matrix) out.push('The table shows every month of the year, whatever period is chosen above; the period applies to the headline rows. A quarter and the year are added up over the months that have begun.');
  return out.map((s) => `<li>${s}</li>`).join('');
}

// root: the element to fill. view: from computeLiqView. who: { email } or null.
export function renderLiquidation(root, view, who = null) {
  const v = view, d = v.dim;
  setMeasure('value');
  if (v.empty) {
    root.innerHTML = '<div class="notice"><h1>No orders in your data</h1><p>Your data folder has no orders that count and no liquidation targets, so this page has nothing to show.</p></div>';
    return;
  }
  const ref = v.cmp === 'PL' ? '<i class="k pl"></i>PL' : v.cmp === 'PY' ? '<i class="k py"></i>PY' : '';
  const legend = `<span class="legend" aria-hidden="true"><i class="k ac"></i>AC${ref}${ref ? '<i class="k good"></i>better<i class="k bad"></i>worse' : ''}</span>`;
  const geoSet = v.geos.length > 1 ? `<div class="set"><span class="set-name">Geo</span>${v.geos.map((g) => chip('geo', g, g, v.sel.geo.includes(g))).join('')}</div>` : '';
  const others = v.picked.filter((x) => !(x.dim === 'geo' && geoSet));
  const picked = others.map((x) => `<button type="button" class="chip on x" data-act="${x.dim}" data-key="${esc(x.key)}" aria-label="Remove ${esc(x.label)} from the selection"><span dir="auto">${esc(x.label)}</span> \u00d7</button>`).join('')
    + (v.picked.length > 1 ? '<button type="button" class="chip" data-act="clear" data-key="">Clear all</button>' : '');
  const bySet = v.dims.length > 1 ? `<div class="set by" role="group" aria-label="Break down by"><span class="set-name">By</span>${v.dims.map((dim) => chip('by', dim, BY[dim], d.name === dim)).join('')}</div>` : '';
  const what = v.cmp === 'PL' ? 'employees with a target, AC against PL (target)' : v.cmp === 'PY' ? 'AC against PY (last year)' : 'value of the orders that count';
  const figures = v.cmp === 'NO' ? '' : `<div class="set" role="group" aria-label="Figure shown in the table"><span class="set-name">Figure</span>${chip('fig', 'ac', 'AC', v.fig === 'ac')}${chip('fig', 'ref', v.cmp, v.fig === 'ref', v.blocked)}${chip('fig', 'd', `\u0394${v.cmp}`, v.fig === 'd', v.blocked)}${chip('fig', 'p', `\u0394${v.cmp}%`, v.fig === 'p', v.blocked)}</div>`;

  root.innerHTML = `
<header class="title">
  <p class="t1">Qimma${scopeText(v, BY, NOUN)}${v.fullAccess ? '' : ' \u00b7 your data'}</p>
  <h1><b>Liquidation</b> in ${UNIT}</h1>
  <p class="t3">${esc(periodText(v))} \u00b7 ${what}</p>
</header>
<div class="filters" role="group" aria-label="Choices for the whole page">
  <div class="set"><span class="set-name">Year</span>${v.years.map((y) => chip('year', y, y, y === v.year)).join('')}</div>
  ${v.cmps.length > 1 ? `<div class="set"><span class="set-name">Compare with</span>${v.cmps.map((c) => chip('cmp', c, CMP[c], v.cmp === c)).join('')}</div>` : ''}
  ${geoSet}
  <div class="set"><span class="set-name">Show as</span>${chip('show', 'charts', 'Charts', !v.matrix)}${chip('show', 'table', 'Table', Boolean(v.matrix))}</div>
  ${periodSet(v)}
  ${picked ? `<div class="set"><span class="set-name">Showing only</span>${picked}</div>` : ''}
</div>
${scores(v)}
${v.matrix ? `<section class="card wide"><div class="card-head"><h2>by ${esc(NOUN[d.name][0])} and month, ${v.year}</h2>${bySet}</div>
  ${figures}
  ${matrixTable(v, 'Liquidation', NOUN)}${moreRow(d)}</section>` : `<section class="card wide"><div class="card-head"><h2>by month and quarter, ${v.year}</h2>${legend}</div><div class="plot scroll" data-chart="time"></div>${v.cmp === 'NO' ? plainMonthTable(v) : monthTable(v, 'All orders')}</section>`}
<div class="cols${v.matrix ? ' one' : ''}">
${v.matrix ? '' : `<section class="card"><div class="card-head"><h2>by ${esc(NOUN[d.name][0])}, ${esc(periodText(v))}</h2>${bySet}</div>
  <div class="plot" data-chart="dim"></div>${moreRow(d)}</section>`}
<section class="card key"><div class="card-head"><h2>How to read this page</h2></div>
<ul class="keylist">
  <li><i class="k ac"></i><span><b>AC</b> is the value of what was ordered (actual): quantity times price of every order line that counts.</span></li>
  ${v.hasPL ? '<li><i class="k pl"></i><span><b>PL</b> is the target: what an employee is to liquidate in the month. Always an empty outline.</span></li>' : ''}
  ${v.hasPY ? '<li><i class="k py"></i><span><b>PY</b> is last year, the same months. Always light grey.</span></li>' : ''}
  ${v.hasPL || v.hasPY ? `<li><i class="k good"></i><span><b>\u0394</b> is AC minus the target or last year. Green with a plus: more than it. Red with a minus: less.</span></li>
  <li><i class="k pinkey"></i><span><b>\u0394%</b> is the same difference in percent, drawn as a pin.</span></li>` : ''}
</ul>
<ul class="notes">
  <li>An order counts when it is new, in process, ready to deliver or delivered, or was placed outside the platforms. Cancelled orders and requests to cancel do not count.</li>
  <li>An order placed through a rep counts for the rep's company line, whatever the product. An order with no rep counts for the company line of its product.</li>
  ${v.dims.includes('source') ? '<li>Source: Mercato and Capsula are the two ordering platforms; NMO are the orders placed outside them.</li>' : ''}
  ${notes(v)}
</ul></section></div>
<footer class="foot">
  <p>${v.builtAt ? `Refreshed ${esc(when(v.builtAt))} Baghdad time. ` : ''}Orders are in up to ${esc(day(v.through))}. Liquidation is counted the way the company's own liquidation measure counts it.</p>
  <p>${v.fullAccess ? 'You have full access: these are the figures of everything in the hub data.' : 'These are the figures of your own data folder, not of the whole company.'}${who?.email ? ` Signed in as ${esc(who.email)}.` : ''} Click a bar to select it, click more bars to add them, and click a selected bar again to take it out. Months and quarters work the same way, in the period row and in the chart, and so does a name in the table.</p>
</footer>`;
  drawCharts(root, v);
}
