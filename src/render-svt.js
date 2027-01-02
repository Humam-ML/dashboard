// Draws the SVT page from a view (see svt.js). It only draws: it holds no data and makes no request.
import { INK, MONTHS, decimalsFor, esc, num, setMeasure } from './charts.js?v=20270102c';
import { COLUMNS } from './svt.js?v=20270102c';
import { chip, day, filterRow, periodSet, periodText, scopeText, when } from './render.js?v=20270102c';

const BY = { line: 'Company line', company: 'Company', geo: 'Geo', area: 'Area', province: 'Province', product: 'Product' };
const NOUN = { line: ['company line', 'company lines'], company: ['company', 'companies'], geo: ['Geo', 'Geo'], area: ['area', 'areas'], province: ['province', 'provinces'], product: ['product', 'products'] };
const MINUS = '\u2212';
const SHADE = { up: '#C2C4C5', surplus: '#C6EBD6', gap: '#F299B7' };      // the old chart's three fills: sales up to the target, sales above it, what is missing

// Whole numbers and percentages with one decimal, as the old dashboard writes them. Nothing stays empty.
const away = (x, places = 0) => { const f = 10 ** places; return Math.sign(x) * Math.round(Math.abs(x) * f + 1e-9) / f; };      // a half goes away from zero
export const whole = (x) => { if (x === null || !Number.isFinite(x)) return ''; const r = away(x); return (r < 0 ? MINUS : '') + Math.abs(r).toLocaleString('en-US'); };
export const percent = (x) => {
  if (x === null || !Number.isFinite(x)) return '';
  const r = away(x * 100, 1);
  return `${r < 0 ? MINUS : ''}${Math.abs(r).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
};
// How a target was met, as the old dashboard colours it: met, within a tenth of it, or short of that.
export const met = (ach) => (ach === null ? '' : ach >= 1 ? 'met' : ach >= 0.9 ? 'near' : 'short');
const MET_WORD = { met: 'target met', near: 'within 10% of the target', short: 'more than 10% under the target' };

function cells(c) {
  return COLUMNS.map((col) => {
    const text = col.pct ? percent(c[col.key]) : whole(c[col.key]);
    if (col.key !== 'ach') return `<td>${text}</td>`;
    const how = met(c.ach);
    return `<td class="ach${how ? ` ${how}` : ''}"${how ? ` title="${MET_WORD[how]}"` : ''}>${text}</td>`;
  }).join('');
}

function rowOf(r) {
  const name = `<span class="nm"><span dir="auto">${esc(r.label)}</span>${r.kind === 'product' && r.sub ? ` <small>${esc(r.sub)}</small>` : ''}</span>`;
  const head = r.open === null ? name
    : `<button type="button" class="rowopen" data-act="open" data-key="${esc(r.key)}" aria-expanded="${r.open}"><i class="tw" aria-hidden="true"></i>${name}</button>`;
  return `<tr class="lv${r.level}${r.open ? ' opened' : ''}"><th scope="row">${head}</th>${cells(r.cells)}</tr>`;
}

// The matrix: company line, company, product and province down the side, the eleven figures across.
function matrix(v) {
  const unit = v.measure === 'units' ? 'units' : 'IQD';
  const head = COLUMNS.map((col) => `<th scope="col">${esc(col.name)}</th>`).join('');
  const picked = v.picked.length > 0;
  const apart = v.apartRows.length ? `<tr class="aparthead"><th scope="colgroup" colspan="${COLUMNS.length + 1}"><span class="apartword">Shown to people with full access only, and not part of the total</span></th></tr>${v.apartRows.map(rowOf).join('')}` : '';
  if (!v.rows.length && !v.apartRows.length) return '<p class="none">Nothing to show for this choice.</p>';
  return `<div class="scroll"><table class="svt"><caption class="sr">Sales against targets by company line, ${esc(periodText(v))}, in ${unit}</caption>
<thead><tr><th scope="col">Company line</th>${head}</tr></thead><tbody>
${v.rows.map(rowOf).join('')}
<tr class="sum"><th scope="row">${picked ? 'Total of the selection' : 'Total'}</th>${cells(v.total)}</tr>${apart}</tbody></table></div>`;
}

// The top of the chart's axis: the next round number at or above the largest figure, so that the top and its half are easy to read.
export function roundTop(x) {
  const p = 10 ** Math.floor(Math.log10(x));
  return [1, 1.2, 1.6, 2, 2.4, 3, 4, 5, 6, 8, 10].map((f) => f * p).find((t) => t >= x * (1 - 1e-12));
}

// The months of the year: sales against the target in value, as the old chart draws it. Grey up to the smaller of the two, green
// above the target, pink for what is missing, a dash at the target. A month that has not begun shows its target only.
export function svtChart(v, width) {
  setMeasure('value');
  const left = 46, top = 10, bottom = 24, w = Math.max(width, 560), h = 190, plot = h - top - bottom, step = (w - left - 8) / 12, bar = Math.min(44, step * 0.62);
  const max = roundTop(Math.max(1, ...v.chart.flatMap((c) => [c.sales ?? 0, c.target ?? 0])));
  const y = (x) => top + plot - Math.max(0, x) / max * plot, dec = decimalsFor(max / 2);
  const ticks = [0, 0.5, 1].map((f) => `<line x1="${left}" x2="${w - 8}" y1="${y(max * f)}" y2="${y(max * f)}" stroke="#DDE2E8" stroke-width="1"/><text class="tier" x="${left - 6}" y="${y(max * f) + 4}" text-anchor="end">${num(max * f, f ? dec : 0)}</text>`).join('');
  const cols = v.chart.map((c, i) => {
    const x = left + i * step + (step - bar) / 2, s = c.sales, t = c.target;
    const both = s !== null && t !== null, low = both ? Math.min(s, t) : s ?? 0, diff = both ? s - t : null;
    const words = [`${MONTHS[i]}${c.partial ? ` (to day ${v.tdDay})` : ''}`, s === null ? (c.future ? 'not begun' : 'no sales') : `Sales ${whole(s)}`, t === null ? 'no target' : `Target ${whole(t)}`,
      diff === null ? '' : `${diff >= 0 ? 'Surplus' : 'Gap'} ${whole(diff)}`].filter(Boolean).join(' \u00b7 ');
    const rect = (from, to, fill) => (to - from > 0 ? `<rect x="${x}" y="${y(to)}" width="${bar}" height="${Math.max(1, y(from) - y(to) - (from > 0 ? 2 : 0))}" rx="2" fill="${fill}"/>` : '');
    return `<g class="svtcol" data-tip="${esc(words)}" tabindex="0" role="img" aria-label="${esc(words)}"><rect x="${left + i * step}" y="${top}" width="${step}" height="${plot}" fill="transparent"/>
${rect(0, low, SHADE.up)}${both && diff > 0 ? rect(t, s, SHADE.surplus) : ''}${both && diff < 0 ? rect(s, t, SHADE.gap) : ''}
${t === null ? '' : `<line x1="${x - 4}" x2="${x + bar + 4}" y1="${y(t)}" y2="${y(t)}" stroke="${INK.ac}" stroke-width="2.5"/>`}
<text x="${x + bar / 2}" y="${h - 7}" text-anchor="middle"${c.future ? ' class="soft"' : ''}>${MONTHS[i]}</text></g>`;
  }).join('');
  return `<svg class="ibcs svtchart" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="group" aria-label="Sales against the target by month, ${v.year}, in million IQD">${ticks}${cols}</svg>`;
}

export function chartTable(v) {
  const rows = v.chart.map((c, i) => {
    const diff = c.sales === null || c.target === null ? null : c.sales - c.target;
    return `<tr><th scope="row">${MONTHS[i]}${c.partial ? ` <small>to ${v.tdDay}</small>` : ''}</th><td>${whole(c.sales)}</td><td>${whole(c.target)}</td><td>${whole(diff)}</td></tr>`;
  }).join('');
  return `<details class="numbers"><summary>Show the numbers</summary><div class="scroll"><table><thead><tr><th scope="col">${v.year}</th><th scope="col">Sales</th><th scope="col">Target</th><th scope="col">Surplus or gap</th></tr></thead><tbody>${rows}</tbody></table></div></details>`;
}

function notes(v) {
  const out = [], unit = v.measure === 'units' ? 'units' : 'IQD', amount = (x) => `${whole(x)} ${unit}`;
  out.push('Sales are counted as in the Power BI report (Sales vs Target): in the KRG provinces a product counts only where it has a target above zero in that province; in every other province every sale counts, with or without a target.');
  const left = [Math.abs(v.out.rule) >= 0.5 ? `${amount(v.out.rule)} sold in KRG provinces of products without a target there` : '',
    Math.abs(v.out.place) >= 0.5 ? `${amount(v.out.place)} sold without a province` : '', Math.abs(v.out.line) >= 0.5 ? `${amount(v.out.line)} of products that have no company line` : ''].filter(Boolean);
  if (left.length) out.push(`Not counted here, ${esc(periodText(v))}: ${left.join('; ')}.`);
  out.push('<b>FYR</b> is the full year. <b>PYR</b> is the whole year before. <b>Gr%</b> is growth. <b>YTD</b> is the year to date, or the months chosen. <b>SPLY</b> is the same period of last year.');
  if (v.targetVersion) out.push(`Targets: ${esc(v.targetVersion)}${v.leftOut?.categories.length ? `, without the ${v.leftOut.categories.length === 1 ? 'category' : 'categories'} ${v.leftOut.categories.map(esc).join(', ')}` : ''}.`);
  if (v.partialM && (v.picks.length ? v.picks.includes(v.partialM) : true)) {
    out.push(`${MONTHS[v.partialM - 1]} is not complete: sales are in up to ${day(v.through)}. Its target is for the whole month. ${v.toDay ? 'Last year is counted to the same day.' : `Last year's ${MONTHS[v.partialM - 1]} is the whole month here.`}`);
  }
  if (!v.free) out.push(v.measure === 'units' ? 'The free units are not in your file yet: they come with the next data run.' : 'The value of the free units is not in your file yet: it comes with the next data run.');
  else if (v.measure === 'value' && Math.abs(v.unpriced.none) >= 0.5) {
    const share = Math.abs(v.unpriced.free) >= 0.5 ? ` (${percent((v.unpriced.free - v.unpriced.none) / v.unpriced.free)} of them)` : '';
    out.push(`Sales FOC in value holds the free units that have a price in the targets of ${v.year}: ${whole(v.unpriced.free - v.unpriced.none)} of ${whole(v.unpriced.free)} free units${share}. The others have no price there yet, so they have no value.`);
  }
  if (v.measure === 'units') out.push('FOC% in units is the free units against the units that were paid for.');
  if (v.apartLines.length) out.push(`The ${v.apartLines.length === 1 ? 'line' : 'lines'} ${v.apartLines.map(esc).join(', ')} ${v.apartLines.length === 1 ? 'is' : 'are'} shown to people with full access only: under the total, and not part of it or of the chart.`);
  out.push('The chart is always in value and holds every sale of the lines shown, with or without a target, so it adds up to more than the matrix where sales without a target are left out.');
  out.push('The Sales page counts differently: against the plan it takes only the products that have a target, in every province. So its figures against the plan are not these.');
  return out.map((s) => `<li>${s}</li>`).join('');
}

// root: the element to fill. view: from computeSvtView. who: { email } or null.
export function renderSvt(root, view, who = null) {
  const v = view;
  if (v.empty) {
    root.innerHTML = '<div class="notice"><h1>No sales in your data</h1><p>Your data folder has no sales and no sales targets, so this page has nothing to show.</p></div>';
    return;
  }
  const sideways = root.querySelector('.svt')?.parentElement.scrollLeft ?? 0;      // how far the matrix was scrolled sideways: it stays there when a row is opened
  const set = (name, label, keys) => (keys.length > 1 ? `<div class="set"><span class="set-name">${label}</span>${keys.map((k) => chip(name, k, k, v.sel[name].includes(k))).join('')}</div>` : '');
  const geoSet = set('geo', 'Geo', v.geos), areaSet = set('area', 'Area', v.areas);
  const own = [geoSet ? 'geo' : '', areaSet ? 'area' : ''].filter(Boolean);
  root.innerHTML = `
<header class="title">
  <p class="t1">Qimma${scopeText(v, BY, NOUN)}${v.fullAccess ? '' : ' \u00b7 your data'}</p>
  <h1><b>Sales against targets</b> in ${v.measure === 'units' ? 'units' : 'IQD'}</h1>
  <p class="t3">${esc(periodText(v))} \u00b7 counted as in the Power BI report</p>
</header>
<div class="filters" role="group" aria-label="Choices for the whole page">
  <div class="set"><span class="set-name">Year</span>${v.years.map((y) => chip('year', y, y, y === v.year)).join('')}</div>
  ${v.hasUnits ? `<div class="set"><span class="set-name">Figures in</span>${chip('measure', 'value', 'Value', v.measure === 'value')}${chip('measure', 'units', 'Units', v.measure === 'units')}</div>` : ''}
  ${geoSet}${areaSet}
  ${periodSet(v)}
  ${filterRow(v, own)}
</div>
<section class="card wide"><div class="card-head"><h2>by company line, company, product and province</h2>
  <div class="set" role="group" aria-label="Rows shown"><span class="set-name">Open down to</span><button type="button" class="chip" data-act="depth" data-key="0">Lines</button><button type="button" class="chip" data-act="depth" data-key="1">Companies</button><button type="button" class="chip" data-act="depth" data-key="2">Products</button></div></div>
  ${matrix(v)}
  <p class="legend svtkey"><span class="kv"><i class="k met"></i>target met</span><span class="kv"><i class="k near"></i>within 10% of it</span><span class="kv"><i class="k short"></i>more than 10% under</span></p></section>
<section class="card wide"><div class="card-head"><h2>by month, ${v.year}, in million IQD</h2>
  <span class="legend" aria-hidden="true"><span class="kv"><i class="k" style="background:${SHADE.up}"></i>sales up to the target</span><span class="kv"><i class="k" style="background:${SHADE.surplus}"></i>sales surplus</span><span class="kv"><i class="k" style="background:${SHADE.gap}"></i>sales gap</span><span class="kv"><i class="k dash"></i>target</span></span></div>
  <div class="plot scroll" data-chart="svt"></div>${chartTable(v)}</section>
<section class="card key"><div class="card-head"><h2>How to read this page</h2></div><ul class="notes">${notes(v)}</ul></section>
<footer class="foot">
  <p>${v.builtAt ? `Refreshed ${esc(when(v.builtAt))} Baghdad time. ` : ''}Sales are in up to ${esc(day(v.through))}. Net sales is the value of the bill lines with returns taken off; internal bills are left out${v.billsOut ? ', and so are free goods bills and samples' : ''}.</p>
  <p>${v.fullAccess ? 'You have full access: these are the figures of everything in the hub data.' : 'These are the figures of your own data folder, not of the whole company.'}${who?.email ? ` Signed in as ${esc(who.email)}.` : ''} Click a row to open it.</p>
</footer>`;
  const wide = root.querySelector('.svt')?.parentElement;
  if (wide && wide.scrollWidth > wide.clientWidth + 2) {
    wide.insertAdjacentHTML('afterend', '<p class="swipe">Swipe sideways for the other columns.</p>');
    wide.scrollLeft = sideways;
  }
  for (const holder of root.querySelectorAll('[data-chart="svt"]')) {
    holder.innerHTML = svtChart(v, Math.floor(holder.clientWidth) || 640);
    if (holder.scrollWidth > holder.clientWidth + 2) {
      holder.scrollLeft = holder.scrollWidth * Math.max(0, (v.picks.at(-1) || v.lastM || 12) - 4) / 12;
      holder.insertAdjacentHTML('afterend', '<p class="swipe">Swipe sideways for the other months.</p>');
    }
  }
}
