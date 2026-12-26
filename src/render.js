// Builds the sales page from a view (see model.js). It only draws: it holds no data and makes no request.
import { INK, MONTHS, barChart, decimalsFor, esc, num, pct, signed, timeChart, variance, variancePct } from './charts.js';

const DIMS = [['company', 'by company'], ['province', 'by province'], ['product', 'by product']];

export function periodText(v) {
  const y = v.year;
  if (v.month) return `${MONTHS[v.month - 1]} ${y}${v.month === v.partialM ? `, days 1\u2013${v.tdDay}` : ''}`;
  if (!v.lastM) return String(y);
  return `${v.lastM === 1 ? 'Jan' : `Jan\u2013${MONTHS[v.lastM - 1]}`} ${y}${v.partialM ? ` (${MONTHS[v.partialM - 1]} to day ${v.tdDay})` : ''}`;
}

const when = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Baghdad' });
};
const day = (t) => `${t.d} ${MONTHS[t.m - 1]} ${t.y}`;
const mark = (v) => (v == null || Math.abs(v) < 1e-9 ? '' : `<i class="sq" style="background:${v > 0 ? INK.good : INK.bad}"></i>`);

function scoreRow(title, hint, ac, ref, name, dec, noTarget = false) {
  const d = variance(ac, ref), p = variancePct(ac, ref);
  return `<tr><th scope="row">${title}${hint ? `<small>${hint}</small>` : ''}</th><td>${num(ac, dec)}</td>`
    + (noTarget ? '<td class="soft" colspan="3">no target for this choice</td>' : ref === null ? `<td class="soft" colspan="3">no ${name} figures</td>` : `<td>${num(ref, dec)}</td><td>${mark(d)}${signed(d, dec)}</td><td>${p === null ? '' : `${mark(p)}${pct(p)}%`}</td>`) + '</tr>';
}

function scores(v) {
  const t = v.totals, dec = decimalsFor(Math.max(Math.abs(t.acAll), Math.abs(t.pl ?? 0), Math.abs(t.py ?? 0)));
  return `<table class="scores"><caption class="sr">Net sales in million IQD, ${esc(periodText(v))}</caption>
<thead><tr><th scope="col"></th><th scope="col">AC</th><th scope="col">against</th><th scope="col">\u0394</th><th scope="col">\u0394%</th></tr></thead><tbody>
${scoreRow('All products', 'against PY, last year', t.acAll, t.py, 'last-year', dec)}
${scoreRow('Products with a target', 'against PL, the plan', t.acT, t.pl, 'plan', dec, t.noTarget)}
</tbody></table>`;
}

function monthTable(v) {
  const dec = decimalsFor(Math.max(1, ...v.months.flatMap((m) => [m.ac ?? 0, m.ref ?? 0])));
  const rows = v.months.map((m) => {
    const d = variance(m.ac, m.ref), p = variancePct(m.ac, m.ref);
    return `<tr><th scope="row">${MONTHS[m.m - 1]}${m.partial ? ` <small>to ${v.tdDay}</small>` : ''}</th><td>${num(m.ac, dec)}</td><td>${num(m.ref, dec)}</td><td>${signed(d, dec)}</td><td>${p === null ? '' : `${pct(p)}%`}</td></tr>`;
  }).join('');
  return `<details class="numbers"><summary>Show the numbers</summary><div class="scroll"><table><thead><tr><th scope="col">${v.year}</th><th scope="col">AC</th><th scope="col">${v.cmp}</th><th scope="col">\u0394${v.cmp}</th><th scope="col">\u0394${v.cmp}%</th></tr></thead><tbody>${rows}</tbody></table></div></details>`;
}

function notes(v) {
  const out = [], t = v.totals;
  if (v.cmp === 'PL') {
    if (!v.hasPL) out.push(`There are no targets for ${v.year} in your data yet, so the plan side is empty.`);
    else {
      out.push(`Against the plan only products that have a target are counted (${v.nTargeted.toLocaleString('en-US')} products${v.targetVersion ? `, targets ${esc(v.targetVersion)}` : ''}).`
        + (Math.abs(t.untargeted) >= 5e5 ? ` Products without a target sold ${num(t.untargeted, decimalsFor(t.untargeted))} million IQD in this period: they are in the last-year view, not in this one.` : ''));
    }
    if (v.hasPL && Object.values(v.dims).some((part) => part.rows.some((r) => r.noTarget))) {
      out.push('"No target" means the plan for that line is zero. Its sales still count in the total against the plan.');
    }
  } else if (!v.hasPY) out.push(`There are no sales of ${v.year - 1} in your data, so there is nothing to compare with.`);
  if (v.partialM && (!v.month || v.month === v.partialM)) {
    out.push(`${MONTHS[v.partialM - 1]} is not complete: sales are in up to ${day(v.through)}. ${v.cmp === 'PY' ? 'Last year is counted to the same day.' : 'The plan is for the whole month.'}`);
  }
  return out.map((s) => `<li>${s}</li>`).join('');
}

const chip = (act, key, label, on, off = false) => `<button type="button" class="chip${on ? ' on' : ''}" data-act="${act}" data-key="${esc(key)}" aria-pressed="${on}"${off ? ' disabled' : ''}>${esc(label)}</button>`;

// root: the element to fill. view: from computeView. who: { email } or null.
export function renderDashboard(root, view, who = null) {
  const v = view, f = v.filters;
  const scope = [f.company, f.province, f.product].filter(Boolean);
  const legend = `<span class="legend" aria-hidden="true"><i class="k ac"></i>AC${v.cmp === 'PL' ? '<i class="k pl"></i>PL' : '<i class="k py"></i>PY'}<i class="k good"></i>better<i class="k bad"></i>worse</span>`;
  const picked = [['company', f.company], ['province', f.province], ['product', f.product]].filter(([, x]) => x)
    .map(([dim, x]) => `<button type="button" class="chip on x" data-act="${dim}" data-key="" aria-label="Remove the filter ${esc(x)}"><span dir="auto">${esc(x)}</span> \u00d7</button>`).join('');

  if (v.empty) {
    root.innerHTML = '<div class="notice"><h1>No sales in your data</h1><p>Your data folder has no sales and no sales targets, so this page has nothing to show. The pages for orders and visits will come later.</p></div>';
    return;
  }
  root.innerHTML = `
<header class="title">
  <p class="t1">Qimma${scope.length ? scope.map((s) => ` \u00b7 <span dir="auto">${esc(s)}</span>`).join('') : ''}${v.fullAccess ? '' : ' \u00b7 your data'}</p>
  <h1><b>Net sales</b> in million IQD</h1>
  <p class="t3">${esc(periodText(v))} \u00b7 AC against ${v.cmp === 'PL' ? 'PL (plan)' : 'PY (last year)'}</p>
</header>
<div class="filters" role="group" aria-label="Choices for the whole page">
  <div class="set"><span class="set-name">Year</span>${v.years.map((y) => chip('year', y, y, y === v.year)).join('')}</div>
  <div class="set"><span class="set-name">Against</span>${chip('cmp', 'PL', 'Plan', v.cmp === 'PL')}${chip('cmp', 'PY', 'Last year', v.cmp === 'PY')}</div>
  <div class="set"><span class="set-name">Period</span>${chip('month', 0, 'Year so far', !v.month)}${MONTHS.map((m, i) => chip('month', i + 1, m, v.month === i + 1, i + 1 > v.lastM)).join('')}</div>
  ${picked ? `<div class="set"><span class="set-name">Showing only</span>${picked}</div>` : ''}
</div>
${scores(v)}
<section class="card wide"><div class="card-head"><h2>by month, ${v.year}</h2>${legend}</div><div class="plot scroll" data-chart="time"></div>${monthTable(v)}</section>
<div class="grid">${DIMS.map(([dim, name]) => `<section class="card"><div class="card-head"><h2>${name}, ${esc(periodText(v))}</h2></div><div class="plot" data-chart="${dim}"></div></section>`).join('')}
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
  <p>${v.builtAt ? `Refreshed ${esc(when(v.builtAt))} Baghdad time. ` : ''}Sales are in up to ${esc(day(v.through))}. Net sales is the value of the bill lines with returns taken off; internal bills are left out. The rules are the same as the ones your Claude uses through the hub connector.</p>
  <p>${v.fullAccess ? 'You have full access: these are the figures of everything in the hub data.' : 'These are the figures of your own data folder, not of the whole company.'}${who?.email ? ` Signed in as ${esc(who.email)}.` : ''} Click a bar to show only that company, province or product; click it again to go back.</p>
</footer>`;

  for (const holder of root.querySelectorAll('[data-chart]')) {         // drawn after the page has its widths
    const kind = holder.dataset.chart, w = Math.floor(holder.clientWidth) || 640;
    holder.innerHTML = kind === 'time' ? timeChart(v, w) : barChart(kind, v.dims[kind], v, w);
    if (kind === 'time' && holder.scrollWidth > holder.clientWidth + 2) {      // a phone: start at the latest months
      holder.scrollLeft = holder.scrollWidth * Math.max(0, (v.month || v.lastM || 12) - 4) / 12;
      holder.insertAdjacentHTML('afterend', '<p class="swipe">Swipe sideways for the other months.</p>');
    }
  }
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
