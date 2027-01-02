// Builds the Visits page from a view (see visits.js). It only draws: it holds no data and makes no request.
// The building blocks are the Sales page's own (render.js, charts.js), so the pages look and behave the same.
import { MONTHS, esc, num, pct, quarterName, setMeasure, signed, variance, variancePct } from './charts.js?v=20270102c';
import { chip, day, drawCharts, filterRow, mark, matrixTable, monthTable, moreRow, periodSet, periodText, scopeText, when } from './render.js?v=20270102c';

const BY = { line: 'Company line', employee: 'Employee', position: 'Position', call: 'Kind of call', geo: 'Geo', province: 'Province', type: 'Customer type', speciality: 'Speciality' };
const NOUN = { line: ['company line', 'company lines'], employee: ['employee', 'employees'], position: ['position', 'positions'], call: ['kind of call', 'kinds of call'], geo: ['Geo', 'Geo'],
  province: ['province', 'provinces'], type: ['customer type', 'customer types'], speciality: ['speciality', 'specialities'] };
const CMP = { NO: 'Nothing', PL: 'Call target' };
const SHOW = { visits: 'Visits', customers: 'Customers visited', perday: 'Visits per rep and day' };
const UNIT = { visits: 'number of visits', customers: 'number of customers', perday: 'visits per rep and day in the field' };
const TIMES = ['once', 'twice', '3 times', '4 times or more'];
const whole = (n) => (n == null ? '' : Math.round(n).toLocaleString('en-US'));
const rate = (x) => (x == null || !Number.isFinite(x) ? '' : x.toFixed(1));

// "Jul\u2013Sep" for months that follow each other, "Mar, Jun" for months that do not
const monthsText = (list) => {
  const runs = [];
  for (const m of list) { const last = runs.at(-1); if (last && last[1] === m - 1) last[1] = m; else runs.push([m, m]); }
  return runs.map(([a, b]) => (a === b ? MONTHS[a - 1] : `${MONTHS[a - 1]}\u2013${MONTHS[b - 1]}`)).join(', ');
};

// The headline. By themselves: the three things the page counts, the one that is shown marked. Against the target: every visit,
// and the reps who have a call target against it.
function scores(v) {
  const t = v.totals;
  if (v.cmp === 'PL') {
    const d = variance(t.vt, t.pl), p = variancePct(t.vt, t.pl);
    const none = v.blocked ? 'a call target cannot be narrowed to this selection' : (v.targetInPeriod.length ? 'no call target for this choice' : 'no call target in these months');
    return `<table class="scores"><caption class="sr">Visits, ${esc(periodText(v))}</caption>
<thead><tr><th scope="col"></th><th scope="col">AC</th><th scope="col">against</th><th scope="col">\u0394</th><th scope="col">\u0394%</th></tr></thead><tbody>
<tr><th scope="row">All visits</th><td>${whole(t.visits)}</td><td colspan="3"></td></tr>
<tr><th scope="row">Reps with a call target<small>against PL, their target</small></th>${v.blocked || t.noTarget ? `<td>${v.blocked ? whole(t.vt) : ''}</td><td class="soft" colspan="3">${none}</td>`
    : `<td>${whole(t.vt)}</td><td>${whole(t.pl)}</td><td>${mark(d)}${signed(d, 0)}</td><td>${p === null ? '' : `${mark(p)}${pct(p)}%`}</td>`}</tr>
</tbody></table>`;
  }
  const types = t.types.slice(0, 3).map((x) => `${whole(x.visits)} ${esc(x.label)}`).join(' \u00b7 ');
  const row = (measure, name, figure, hint) => `<tr${v.measure === measure ? ' class="now"' : ''}><th scope="row">${name}${hint ? `<small>${hint}</small>` : ''}</th><td>${figure}</td></tr>`;
  return `<table class="scores one"><caption class="sr">Visits, customers visited and visits per rep and day, ${esc(periodText(v))}</caption>
<thead><tr><th scope="col"></th><th scope="col">AC</th></tr></thead><tbody>
${row('visits', 'Visits', whole(t.visits), t.types.length > 1 ? types : '')}
${row('customers', 'Customers visited', whole(t.customers), t.perCustomer === null ? '' : `${rate(t.perCustomer)} visits per customer`)}
${row('perday', 'Visits per rep and day', rate(t.perDay), t.days ? `${whole(t.reps)} ${t.reps === 1 ? 'rep' : 'reps'} \u00b7 ${whole(t.days)} days in the field` : '')}
</tbody></table>`;
}

// How often a customer was visited in the period: four groups that add up to the customers visited.
function timesStrip(v) {
  const t = v.totals;
  if (v.cmp === 'PL' || !t.customers) return '';
  const share = (n) => `${Math.round(n / t.customers * 100)}%`;
  return `<div class="times" role="group" aria-label="How often a customer was visited, ${esc(periodText(v))}"><span class="set-name">How often, ${esc(periodText(v))}</span>`
    + t.times.map((n, i) => `<span class="time t${i + 1}"><i style="width:${Math.max(n / t.customers * 100, n ? 2 : 0).toFixed(1)}%"></i><b>${whole(n)}</b> ${TIMES[i]} <small>${share(n)}</small></span>`).join('') + '</div>';
}

// The figures behind the months chart when there is nothing to compare with: every month, each quarter and the year.
function plainMonthTable(v) {
  const show = v.measure === 'perday' ? rate : whole;
  const rows = v.quarters.map((q) => [q.q * 3 - 2, q.q * 3 - 1, q.q * 3].map((m) => v.months[m - 1])
    .map((m) => `<tr><th scope="row">${MONTHS[m.m - 1]}${m.partial ? ` <small>to ${v.tdDay}</small>` : ''}</th><td>${show(m.ac)}</td></tr>`).join('')
    + `<tr class="sum"><th scope="row">${esc(quarterName(q))}</th><td>${show(q.ac)}</td></tr>`).join('')
    + `<tr class="sum year"><th scope="row">${v.year}${v.lastM < 12 || v.partialM ? ' <small>so far</small>' : ''}</th><td>${show(v.yearRow.ac)}</td></tr>`;
  return `<details class="numbers"><summary>Show the numbers</summary><div class="scroll"><table><thead><tr><th scope="col">${v.year}</th><th scope="col">AC</th></tr></thead><tbody>${rows}</tbody></table></div></details>`;
}

function notes(v) {
  const out = [], t = v.totals;
  const runningInPeriod = v.partialM && (v.picks.length ? v.picks.includes(v.partialM) : true);
  if (v.measure === 'customers') out.push('A customer counts once, however many reps came and however often. So the customers of two company lines, two reps or two months cannot be added up: a quarter, the year and a total count each customer once.');
  if (v.measure === 'perday') out.push('A day in the field is one rep on one day with at least one visit. Visits per rep and day are the visits over those days; for a quarter, the year or a company line, all their visits over all their days.');
  if (v.hasPL) {
    const months = `${monthsText(v.targetMonths)} ${v.year}`;
    if (v.cmp === 'PL') {
      out.push(`Against the target only the reps who have a call target are counted, in the months they have it: main calls against their visits to doctors, pharmacy calls against their visits to pharmacies, and a call target for doctors and pharmacies together against all their visits. Targets are set for ${esc(months)}`
        + (t.withTarget ? `; ${t.withTarget.toLocaleString('en-US')} ${t.withTarget === 1 ? 'rep has' : 'reps have'} one in this period.` : '.')
        + (v.matrix ? '' : ' Every visit is in the row "all visits" under the months.'));
      if (v.callKinds.includes(2)) out.push('A call target for doctors and pharmacies together is a team leader\'s. The visits do not say whether a visit was made alone or together with a rep, so every visit of the team leader counts.');
      if (v.blocked) out.push('A call target belongs to a rep, a month and a kind of call. It cannot be narrowed to a Geo, a province, a customer type or a speciality, so with this selection the page shows the visits of those reps without their target. To see one kind of call, break down by kind of call.');
    } else if (v.measure === 'visits') out.push(`Some reps have a call target (${esc(months)}). Choose "Call target" above to see them against it.`);
    else out.push(`Call targets (${esc(months)}) are held against visits: choose "Visits" above to see them.`);
  }
  out.push('This page starts in 2026, so there is no last year to compare with yet.');
  if (runningInPeriod) out.push(`${MONTHS[v.partialM - 1]} is not complete: visits are in up to ${day(v.through)}.${v.cmp === 'PL' && v.targetMonths.includes(v.partialM) ? ' A target is for the whole month.' : ''}`);
  if (v.measure === 'visits' && !v.matrix && v.quarters.some((q) => !q.future && !q.whole)) out.push('A quarter is added up over its months that have begun.');
  if (v.matrix) out.push(`The table shows every month of the year, whatever period is chosen above; the period applies to the headline rows.${v.measure === 'visits' ? ' A quarter and the year are added up over the months that have begun.' : ''}`);
  return out.map((s) => `<li>${s}</li>`).join('');
}

// root: the element to fill. view: from computeVisitsView. who: { email } or null.
export function renderVisits(root, view, who = null) {
  const v = view, d = v.dim;
  setMeasure(v.measure === 'perday' ? 'rate' : 'count');
  if (v.empty) {
    root.innerHTML = '<div class="notice"><h1>No visits in your data</h1><p>Your data folder has no visits and no call targets, so this page has nothing to show.</p></div>';
    return;
  }
  const ref = v.cmp === 'PL' ? '<i class="k pl"></i>PL' : '';
  const legend = `<span class="legend" aria-hidden="true"><i class="k ac"></i>AC${ref}${ref ? '<i class="k good"></i>better<i class="k bad"></i>worse' : ''}</span>`;
  const geoSet = v.geos.length > 1 ? `<div class="set"><span class="set-name">Geo</span>${v.geos.map((g) => chip('geo', g, g, v.sel.geo.includes(g))).join('')}</div>` : '';
  const typeSet = v.typeChoices.length ? `<div class="set"><span class="set-name">Customer type</span>${v.typeChoices.map((t) => chip('type', t.key, t.label, v.sel.type.includes(t.key))).join('')}</div>` : '';
  const bySet = v.dims.length > 1 ? `<div class="set by" role="group" aria-label="Break down by"><span class="set-name">By</span>${v.dims.map((dim) => chip('by', dim, BY[dim], d.name === dim)).join('')}</div>` : '';
  const what = v.cmp === 'PL' ? 'reps with a call target, AC against PL (target)' : v.measure === 'customers' ? 'each customer counted once' : v.measure === 'perday' ? 'visits over the days in the field' : 'one rep at one customer on one day is one visit';
  const figures = v.cmp === 'NO' ? '' : `<div class="set" role="group" aria-label="Figure shown in the table"><span class="set-name">Figure</span>${chip('fig', 'ac', 'AC', v.fig === 'ac')}${chip('fig', 'ref', v.cmp, v.fig === 'ref', v.blocked)}${chip('fig', 'd', `\u0394${v.cmp}`, v.fig === 'd', v.blocked)}${chip('fig', 'p', `\u0394${v.cmp}%`, v.fig === 'p', v.blocked)}</div>`;
  const own = [...(geoSet ? ['geo'] : []), ...(typeSet ? ['type'] : [])];

  root.innerHTML = `
<header class="title">
  <p class="t1">Qimma${scopeText(v, BY, NOUN)}${v.fullAccess ? '' : ' \u00b7 your data'}</p>
  <h1><b>${SHOW[v.measure]}</b> ${v.measure === 'perday' ? 'in the field' : `in ${UNIT[v.measure]}`}</h1>
  <p class="t3">${esc(periodText(v))} \u00b7 ${what}</p>
</header>
<div class="filters" role="group" aria-label="Choices for the whole page">
  <div class="set"><span class="set-name">Year</span>${v.years.map((y) => chip('year', y, y, y === v.year)).join('')}</div>
  <div class="set"><span class="set-name">Show</span>${v.measures.map((m) => chip('measure', m, SHOW[m], v.measure === m)).join('')}</div>
  ${v.cmps.length > 1 ? `<div class="set"><span class="set-name">Compare with</span>${v.cmps.map((c) => chip('cmp', c, CMP[c], v.cmp === c)).join('')}</div>` : ''}
  ${typeSet}
  ${geoSet}
  <div class="set"><span class="set-name">Show as</span>${chip('show', 'charts', 'Charts', !v.matrix)}${chip('show', 'table', 'Table', Boolean(v.matrix))}</div>
  ${periodSet(v)}
  ${filterRow(v, own)}
</div>
${scores(v)}
${timesStrip(v)}
${v.matrix ? `<section class="card wide"><div class="card-head"><h2>by ${esc(NOUN[d.name][0])} and month, ${v.year}</h2>${bySet}</div>
  ${figures}
  ${matrixTable(v, SHOW[v.measure], NOUN)}${moreRow(d)}</section>` : `<section class="card wide"><div class="card-head"><h2>by month and quarter, ${v.year}</h2>${legend}</div><div class="plot scroll" data-chart="time"></div>${v.cmp === 'NO' ? plainMonthTable(v) : monthTable(v, 'All visits')}</section>`}
<div class="cols${v.matrix ? ' one' : ''}">
${v.matrix ? '' : `<section class="card"><div class="card-head"><h2>by ${esc(NOUN[d.name][0])}, ${esc(periodText(v))}</h2>${bySet}</div>
  <div class="plot" data-chart="dim"></div>${moreRow(d)}</section>`}
<section class="card key"><div class="card-head"><h2>How to read this page</h2></div>
<ul class="keylist">
  <li><i class="k ac"></i><span><b>AC</b> is what was done (actual): the visits the reps recorded${v.measure === 'customers' ? ', here as the customers they went to' : v.measure === 'perday' ? ', here for each rep and day in the field' : ''}.</span></li>
  ${v.cmp === 'PL' ? `<li><i class="k pl"></i><span><b>PL</b> is the call target: the calls a rep is to make in the month. Always an empty outline.</span></li>
  <li><i class="k good"></i><span><b>\u0394</b> is AC minus the target. Green with a plus: more than it. Red with a minus: less.</span></li>
  <li><i class="k pinkey"></i><span><b>\u0394%</b> is the same difference in percent, drawn as a pin.</span></li>` : ''}
</ul>
<ul class="notes">
  <li>One rep at one customer on one day is one visit, however many products were shown.</li>
  <li>A visit counts for the rep's company line, whatever product was shown. Province, customer type and speciality are the customer's.</li>
  ${notes(v)}
</ul></section></div>
<footer class="foot">
  <p>${v.builtAt ? `Refreshed ${esc(when(v.builtAt))} Baghdad time. ` : ''}Visits are in up to ${esc(day(v.through))}. They are counted the way the hub's connector counts them.</p>
  <p>${v.fullAccess ? 'You have full access: these are the figures of everything in the hub data.' : 'These are the figures of your own data folder, not of the whole company.'}${who?.email ? ` Signed in as ${esc(who.email)}.` : ''} Click a bar to select it, click more bars to add them, and click a selected bar again to take it out. Months and quarters work the same way, in the period row and in the chart, and so does a name in the table. To find a name without looking for its bar, use the filter.</p>
</footer>`;
  drawCharts(root, v);
}
