// Checks of the liquidation model. Run: node dev/test-liq.mjs
// Part 1: a tiny file whose answers are worked out by hand. Part 2: made-up files, recounted in a second, longhand way.
import { LIQ_DIMS, NO_EMPLOYEE, buildLiqModel, computeLiqView } from '../src/liquidation.js';
import { PAGE_ROWS } from '../src/model.js';
import { makeLiq } from './make-sample-liq.mjs';

let checks = 0, problems = 0;
const eq = (name, got, want) => {
  checks++;
  const same = typeof want === 'number' && typeof got === 'number' ? Math.abs(got - want) < 1e-6 : JSON.stringify(got) === JSON.stringify(want);
  if (!same) { problems++; if (problems <= 40) console.log(`PROBLEM ${name}: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`); }
};
const fails = (name, fn, word) => { checks++; try { fn(); problems++; console.log(`PROBLEM ${name}: no error`); } catch (e) { if (!String(e.message).includes(word)) { problems++; console.log(`PROBLEM ${name}: ${e.message}`); } } };

// ---- part 1: by hand. Baghdad (BGD) and Erbil (KRG), two products, three reps, orders to 10 Aug 2026.
const BAGHDAD = 'بغداد', ERBIL = 'اربيل';
const tiny = {
  format: 1, page: 'liquidation', built_at: '2026-08-10T04:00:00Z', full_access: false, through: '2026-08-10', td_day: 10,
  provinces: [BAGHDAD, ERBIL], sources: ['Mercato', 'Capsula', 'NMO', 'Other'], lines: ['L1', 'l1', 'L2'],
  products: [['c1', 'P1', 'Co X', 'L1', 'x1'], ['c2', 'P2', 'Co Y', 'L2', 'x2']],
  employees: [['E1', 'Rep A', 0, 'T'], ['E2', 'Rep B', 2, 'T'], ['E3', 'Rep C', 2, 'T']],
  orders: {
    ym:       [202607, 202607, 202607, 202608, 202608, 202608, 202606, 202609],
    prov:     [0,      1,      0,      0,      0,      1,      0,      0],
    prod:     [0,      0,      1,      1,      0,      1,      0,      0],
    emp:      [-1,     0,      1,      -1,     0,      1,      -1,     -1],
    src:      [0,      1,      2,      0,      0,      1,      0,      0],
    line:     [0,      1,      2,      2,      1,      2,      0,      0],
    value:    [100,    50,     30,     60,     20,     8,      500,    999],
    value_td: [40,     20,     10,     60,     20,     8,      200,    999],
  },
  // Rep C has a target and no order; Rep B's July target is written in two rows and his August target is nothing;
  // Rep A has one for September and one for October, which have not begun
  targets: { ym: [202607, 202607, 202608, 202607, 202608, 202610, 202607, 202609], emp: [0, 1, 0, 2, 1, 0, 1, 0], value: [40, 35, 25, 10, 0, 70, 25, 15] },
};
const T = buildLiqModel(tiny);
const rowsOf = (view) => view.dim.rows.map((r) => [r.label, r.ac, r.ref]);
eq('tiny: years', T.years, [2026]);
eq('tiny: two spellings of a line are one line', [...T.lines].sort(), ['L1', 'L2']);
eq('tiny: every breakdown is offered', T.dims, LIQ_DIMS);
eq('tiny: the running month', T.through.complete, false);
let v = computeLiqView(T, { year: 2026 });
eq('tiny: opens with nothing to compare with', [v.cmp, v.cmps], ['NO', ['NO', 'PL']]);
eq('tiny: last month and running month', [v.lastM, v.partialM], [8, 8]);
eq('tiny: June, July, August', [v.months[5].ac, v.months[6].ac, v.months[7].ac], [500, 180, 88]);
eq('tiny: a month after the last day is not counted', v.months[8].ac, null);
eq('tiny: nothing to compare with means no reference anywhere', v.months.every((m) => m.ref === null && !m.noTarget), true);
eq('tiny: the year so far', v.totals.acAll, 768);
eq('tiny: the employees with a target and their target, under the headline', [v.totals.acT, v.totals.pl, v.totals.withTarget], [100, 135, 3]);
eq('tiny: by company line', rowsOf(v), [['L1', 670, null], ['L2', 98, null]]);
eq('tiny: by source', rowsOf(computeLiqView(T, { year: 2026, by: 'source' })), [['Mercato', 680, null], ['Capsula', 58, null], ['NMO', 30, null]]);
eq('tiny: by Geo', rowsOf(computeLiqView(T, { year: 2026, by: 'geo' })), [['BGD', 710, null], ['KRG', 58, null]]);
eq('tiny: by employee, orders with no rep as one row', rowsOf(computeLiqView(T, { year: 2026, by: 'employee' })), [[NO_EMPLOYEE, 660, null], ['Rep A', 70, null], ['Rep B', 38, null]]);
eq('tiny: an employee row names its line', computeLiqView(T, { year: 2026, by: 'employee' }).dim.rows[1].sub, 'L1');
eq('tiny: only the orders with no rep', computeLiqView(T, { year: 2026, sel: { employee: ['-1'] } }).totals.acAll, 660);
eq('tiny: Q3 so far', computeLiqView(T, { year: 2026, period: 'Q3' }).totals.acAll, 268);
eq('tiny: last year is not offered: 2025 is outside the page', [v.hasPY, computeLiqView(T, { year: 2026, cmp: 'PY' }).cmp], [false, 'NO']);

v = computeLiqView(T, { year: 2026, cmp: 'PL' });
eq('tiny PL: only line and employee are offered', v.dims, ['line', 'employee']);
eq('tiny PL: July counts the reps who have a target', [v.months[6].ac, v.months[6].ref, v.months[6].all], [80, 110, 180]);
eq('tiny PL: August leaves out the rep whose target is nothing', [v.months[7].ac, v.months[7].ref, v.months[7].all], [20, 25, 88]);
eq('tiny PL: June has no target: no figure, and the words', [v.months[5].ac, v.months[5].ref, v.months[5].noTarget, v.months[5].all], [null, null, true, 500]);
eq('tiny PL: October has not begun: its target only', [v.months[9].ac, v.months[9].ref, v.months[9].future], [null, 70, true]);
eq('tiny PL: the headline', [v.totals.acT, v.totals.pl, v.totals.noTarget], [100, 135, false]);
eq('tiny PL: the months with a target', [v.targetMonths, v.targetInPeriod], [[7, 8, 9, 10], [7, 8]]);
eq('tiny PL: September has not begun: its target only, and it is not in the quarter so far', [v.months[8].ac, v.months[8].ref, v.quarters[2].ac, v.quarters[2].ref], [null, 15, 100, 135]);
eq('tiny PL: by company line', rowsOf(v), [['L1', 70, 65], ['L2', 30, 70]]);
eq('tiny PL: by employee, with the one who ordered nothing', rowsOf(computeLiqView(T, { year: 2026, cmp: 'PL', by: 'employee' })), [['Rep A', 70, 65], ['Rep B', 30, 60], ['Rep C', 0, 10]]);
eq('tiny PL: August by employee', rowsOf(computeLiqView(T, { year: 2026, cmp: 'PL', by: 'employee', period: [8] })), [['Rep A', 20, 25]]);
v = computeLiqView(T, { year: 2026, cmp: 'PL', period: [6] });
eq('tiny PL: a period with no target', [v.totals.noTarget, v.totals.pl, v.targetInPeriod, v.dim.rows.length], [true, 0, [], 0]);
v = computeLiqView(T, { year: 2026, cmp: 'PL', sel: { line: ['L2'] } });
eq('tiny PL: one line selected', [v.totals.acT, v.totals.pl, v.totals.withTarget], [30, 70, 2]);
eq('tiny PL: the other line stays in view', rowsOf(v), [['L1', 70, 65], ['L2', 30, 70]]);
v = computeLiqView(T, { year: 2026, cmp: 'PL', sel: { province: ['1'] } });
eq('tiny PL: a target cannot be narrowed to a province', [v.blocked, v.totals.pl, v.totals.acT, v.totals.noTarget], [true, null, 50, false]);
eq('tiny PL: ... so the rows have no target side', rowsOf(v), [['L1', 50, null]]);
eq('tiny PL: ... and the months neither', [v.months[6].ac, v.months[6].ref, v.months[6].noTarget], [50, null, false]);
v = computeLiqView(T, { year: 2026, cmp: 'PL', by: 'province' });
eq('tiny PL: a breakdown a target does not have falls back to the first that it has', v.by, 'line');
v = computeLiqView(T, { year: 2026, cmp: 'PL', by: 'employee', matrix: true, fig: 'd' });
eq('tiny PL: the table keeps the rep with a target and no order', v.matrix.rows.map((r) => [r.label, r.year.ac, r.year.ref]), [['Rep A', 70, 65], ['Rep B', 30, 60], ['Rep C', 0, 10]]);
eq('tiny PL: the table, a month with no target', [v.matrix.rows[1].months[7].ac, v.matrix.rows[1].months[7].ref, v.matrix.rows[1].months[7].noTarget], [null, null, true]);
eq('tiny PL: the table total', [v.matrix.total.year.ac, v.matrix.total.year.ref, v.matrix.total.quarters[2].ac, v.matrix.total.quarters[2].ref], [100, 135, 100, 135]);
eq('tiny: the table shows one figure when there is nothing to compare with', [computeLiqView(T, { year: 2026, matrix: true, fig: 'd' }).fig, v.fig], ['ac', 'd']);

// a file that still holds 2025 (written before the page's scope was set): the page starts at 2026 all the same
const old = buildLiqModel({ ...tiny, orders: Object.fromEntries(Object.entries(tiny.orders).map(([c, list]) => [c, [...list, c === 'ym' ? 202507 : c === 'value' || c === 'value_td' ? 4000 : list[0]]])) });
eq('a year before the page starts is not offered, and is not last year', [old.years, computeLiqView(old, { year: 2026, cmp: 'PY' }).cmp, computeLiqView(old, { year: 2026 }).hasPY, computeLiqView(old, { year: 2026 }).totals.acAll], [[2026], 'NO', false, 768]);

// a second year: last year to the same day
const two = {
  ...tiny, through: '2027-02-10', built_at: '2027-02-10T04:00:00Z',
  orders: { ym: [202601, 202602, 202701, 202702, 202612], prov: [0, 0, 0, 0, 0], prod: [0, 0, 0, 0, 0], emp: [-1, -1, -1, -1, -1], src: [0, 0, 0, 0, 0], line: [0, 0, 0, 0, 0], value: [100, 300, 150, 20, 77], value_td: [30, 110, 150, 20, 7] },
  targets: { ym: [], emp: [], value: [] },
};
const T2 = buildLiqModel(two);
eq('two years: both are offered', T2.years, [2026, 2027]);
v = computeLiqView(T2, { year: 2027, cmp: 'PY' });
eq('two years: last year is offered, a target is not', [v.cmps, v.cmp], [['NO', 'PY'], 'PY']);
eq('two years: January against last January', [v.months[0].ac, v.months[0].ref], [150, 100]);
eq('two years: the running month against last year to the same day', [v.months[1].ac, v.months[1].ref], [20, 110]);
eq('two years: a month to come shows last year only', [v.months[11].ac, v.months[11].ref], [null, 77]);
eq('two years: the headline', [v.totals.acAll, v.totals.py], [170, 210]);
eq('two years: the first year has nothing before it', computeLiqView(T2, { year: 2026, cmp: 'PY' }).cmp, 'NO');
const noTd = { ...two, orders: { ...two.orders } }; delete noTd.orders.value_td;
v = computeLiqView(buildLiqModel(noTd), { year: 2027, cmp: 'PY' });
eq('two years: a file with no figures to the day compares with the whole month, and says so', [v.months[1].ref, v.pyWholeMonth], [300, true]);

// someone with one line, one Geo, one source and no employee: those breakdowns are not offered
const narrow = { ...tiny, employees: [], orders: { ym: [202607, 202608], prov: [0, 0], prod: [0, 0], emp: [-1, -1], src: [0, 0], line: [0, 0], value: [5, 6], value_td: [5, 6] }, targets: { ym: [], emp: [], value: [] } };
const TN = buildLiqModel(narrow);
eq('narrow: only province and product are offered', [TN.dims, TN.geos], [['province', 'product'], ['BGD']]);
eq('narrow: opens by province, with nothing to compare with', [computeLiqView(TN, { year: 2026 }).by, computeLiqView(TN, { year: 2026 }).cmps], ['province', ['NO']]);
eq('an empty file is told apart', [buildLiqModel({ ...narrow, orders: { ym: [], prov: [], prod: [], emp: [], src: [], line: [], value: [] } }).empty, TN.empty], [true, false]);
fails('a sales file is refused', () => buildLiqModel({ ...tiny, page: 'sales' }), 'not a liquidation file');
fails('a file without orders is refused', () => buildLiqModel({ ...tiny, orders: undefined }), 'no "orders" part');
fails('a column of another length is refused', () => buildLiqModel({ ...tiny, orders: { ...tiny.orders, emp: [1] } }), 'damaged');
fails('a file without its last day is refused', () => buildLiqModel({ ...tiny, through: '' }), 'up to which day');

// ---- part 2: made-up files, every view recounted longhand from the file itself
const HAS = 0.5;
function longhand(file, st) {
  // line names: the spelling most order rows and employees carry; the first one met when two are as common
  const tally = new Map();
  const note = (raw) => { const name = String(raw ?? '').trim(); if (!name) return; const k = name.toUpperCase(); if (!tally.has(k)) tally.set(k, []); const list = tally.get(k); const hit = list.find((x) => x[0] === name); if (hit) hit[1]++; else list.push([name, 1]); };
  file.orders.line.forEach((i) => note(file.lines[i])); file.employees.forEach((e) => note(file.lines[e[2]]));
  const nameOf = (raw) => { const name = String(raw ?? '').trim(); if (!name) return '(no company line)'; let best = null; for (const x of tally.get(name.toUpperCase())) if (!best || x[1] > best[1]) best = x; return best[0]; };
  const geo = (p) => (['اربيل', 'السليمانية', 'دهوك'].includes(p) ? 'KRG' : p ? 'BGD' : '(no Geo)');
  const [ty, tm, td] = file.through.split('-').map(Number), days = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
  const lastM = st.year === ty ? tm : st.year < ty ? 12 : 0, running = st.year === ty && td < days ? tm : 0;
  const inPeriod = (m) => m <= lastM && (st.period.length === 0 || st.period.includes(m));
  const target = new Map();
  file.targets.ym.forEach((ym, i) => { const k = `${ym}|${file.targets.emp[i]}`; target.set(k, (target.get(k) ?? 0) + file.targets.value[i]); });
  const chosen = (dim, key) => !(st.sel[dim]?.length) || st.sel[dim].includes(key);
  const months = Array.from({ length: 12 }, () => ({ acAll: 0, acT: 0, py: 0, pl: 0 })), rows = new Map(), grid = new Map(), total = { acAll: 0, acT: 0, py: 0, pl: 0 }, withT = new Set();
  const put = (keys, m, field, v) => {
    const failed = LIQ_DIMS.filter((dim) => keys[dim] !== undefined && !chosen(dim, keys[dim]));
    if (!failed.length) { months[m - 1][field] += v; if (inPeriod(m)) { total[field] += v; if (field === 'pl') withT.add(keys.employee); } }
    if (keys[st.by] === undefined || failed.some((dim) => dim !== st.by)) return;
    if (inPeriod(m)) { if (!rows.has(keys[st.by])) rows.set(keys[st.by], { acAll: 0, acT: 0, py: 0, pl: 0 }); rows.get(keys[st.by])[field] += v; }
    if (!grid.has(keys[st.by])) grid.set(keys[st.by], Array.from({ length: 12 }, () => ({ acAll: 0, acT: 0, py: 0, pl: 0 })));
    grid.get(keys[st.by])[m - 1][field] += v;
  };
  const hasLast = file.orders.ym.some((ym) => Math.floor(ym / 100) === st.year - 1) && st.year - 1 >= 2026;
  file.orders.ym.forEach((ym, i) => {
    const y = Math.floor(ym / 100), m = ym % 100, O = file.orders;
    const keys = { line: nameOf(file.lines[O.line[i]]), employee: String(O.emp[i]), geo: geo(file.provinces[O.prov[i]]), province: String(O.prov[i]), product: String(O.prod[i]), source: file.sources[O.src[i]] };
    if (y === st.year && m <= lastM) {
      put(keys, m, 'acAll', O.value[i]);
      if ((target.get(`${ym}|${O.emp[i]}`) ?? 0) > HAS) put(keys, m, 'acT', O.value[i]);
    } else if (y === st.year - 1 && hasLast) put(keys, m, 'py', m === running ? O.value_td[i] : O.value[i]);
  });
  for (const [k, value] of target) {
    const [ym, e] = k.split('|').map(Number);
    if (Math.floor(ym / 100) === st.year && value > HAS) put({ line: nameOf(file.lines[file.employees[e][2]]), employee: String(e) }, ym % 100, 'pl', value);
  }
  const blocked = st.cmp === 'PL' && ['geo', 'province', 'product', 'source'].some((dim) => st.sel[dim]?.length);
  const figure = (c, future) => {
    if (st.cmp === 'NO') return [future ? null : c.acAll, null];
    if (st.cmp === 'PY') return [future ? null : c.acAll, c.py];
    if (blocked) return [future ? null : c.acT, null];
    return c.pl > HAS ? [future ? null : c.acT, c.pl] : [null, null];
  };
  return { months, rows, grid, total, withT, lastM, running, blocked, figure, hasLast };
}

const add4 = (cells) => cells.reduce((a, c) => ({ acAll: a.acAll + c.acAll, acT: a.acT + c.acT, py: a.py + c.py, pl: a.pl + c.pl }), { acAll: 0, acT: 0, py: 0, pl: 0 });
let views = 0;
function recount(tag, file) {
  const M = buildLiqModel(file);
  const lineNames = [...M.lines], firstLine = lineNames[0], secondLine = lineNames[1];
  const SELS = [{}, { line: [firstLine] }, { line: [firstLine, secondLine] }, { employee: ['2', '-1'] }, { geo: ['KRG'] }, { province: ['0'], product: ['3', '4', '11'] }, { source: ['Capsula'] }, { line: [secondLine], source: ['Mercato', 'NMO'], employee: ['9', '10', '-1'] }];
  for (const year of M.years) {
    const lastM = computeLiqView(M, { year }).lastM;
    const PERIODS = [[], [1], [lastM], [3, 6], [7, 8, 9], [2, 7, 8, lastM], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], [5]].map((p) => [...new Set(p.filter((m) => m >= 1 && m <= lastM))].sort((a, b) => a - b));
    for (const cmp of computeLiqView(M, { year }).cmps) for (const period of PERIODS) for (const sel of SELS) {
      const dims = computeLiqView(M, { year, cmp }).dims;
      for (const by of dims) {
        views++;
        const st = { year, cmp, period, by, sel: Object.fromEntries(LIQ_DIMS.map((d) => [d, sel[d] ?? []])) };
        const name = `${tag} ${year} ${cmp} [${period}] by ${by} ${JSON.stringify(sel)}`;
        const L = longhand(file, st), view = computeLiqView(M, { ...st, matrix: true, shown: { [by]: views % 3 === 0 ? 1e9 : 0 } }), plain = computeLiqView(M, st);
        eq(`${name}: the view is the one asked for`, [view.cmp, view.by, view.picks, view.blocked], [cmp, by, period, L.blocked]);
        eq(`${name}: headline, all orders`, view.totals.acAll, L.total.acAll);
        eq(`${name}: headline, employees with a target`, view.totals.acT, L.total.acT);
        eq(`${name}: headline, target`, view.totals.pl, !view.hasPL || L.blocked ? null : L.total.pl);
        eq(`${name}: headline, last year`, view.totals.py, L.hasLast ? L.total.py : null);
        eq(`${name}: employees with a target`, view.totals.withTarget, L.withT.size);
        view.months.forEach((m, i) => {
          const [ac, ref] = L.figure(L.months[i], i + 1 > L.lastM);
          eq(`${name}: month ${i + 1}`, [m.ac, m.ref, m.all], [ac, ref, i + 1 > L.lastM ? null : L.months[i].acAll]);
        });
        view.quarters.forEach((q) => {
          const all3 = [q.q * 3 - 2, q.q * 3 - 1, q.q * 3], begun = all3.filter((m) => m <= L.lastM), [ac, ref] = L.figure(add4((begun.length ? begun : all3).map((m) => L.months[m - 1])), begun.length === 0);
          eq(`${name}: quarter ${q.q}`, [q.ac, q.ref], [ac, ref]);
        });
        eq(`${name}: the year`, [view.yearRow.ac, view.yearRow.ref], L.figure(add4(L.months.slice(0, L.lastM)), L.lastM === 0));
        // the breakdown of the period (the view without the table), and the table's rows month by month
        const listed = new Set();
        for (const r of plain.dim.rows) {
          listed.add(r.key);
          eq(`${name}: row ${r.key}`, [r.ac, r.ref], L.figure(L.rows.get(r.key) ?? { acAll: 0, acT: 0, py: 0, pl: 0 }, false));
        }
        const shows = (c, key) => { const [ac, ref] = L.figure(c, false); return Math.abs(ac ?? 0) > HAS || Math.abs(ref ?? 0) > HAS || (st.sel[by] ?? []).includes(key); };
        const all = [...L.rows.entries()].filter(([key, c]) => shows(c, key)), unlisted = all.filter(([key]) => !listed.has(key));
        eq(`${name}: number of rows`, plain.dim.total, all.length);      // something selected that has no order at all under the other selections is not a row, as on the Sales page
        eq(`${name}: rows listed and left for "other"`, [plain.dim.rows.length + plain.dim.hidden, Boolean(plain.dim.other)], [plain.dim.total, unlisted.length > 0]);
        if (plain.dim.other) {
          const figs = unlisted.map(([, c]) => L.figure(c, false));
          eq(`${name}: other`, [plain.dim.other.ac ?? 0, plain.dim.other.ref ?? 0], [figs.reduce((a, f) => a + (f[0] ?? 0), 0), figs.reduce((a, f) => a + (f[1] ?? 0), 0)]);
        }
        eq(`${name}: the largest rows come first`, plain.dim.rows.every((r, i, list) => i === 0 || (list[i - 1].ac ?? 0) >= (r.ac ?? 0) || r.selected || list[i - 1].selected || i >= PAGE_ROWS), true);
        for (const r of view.matrix.rows) {
          const cells = L.grid.get(r.key) ?? Array.from({ length: 12 }, () => ({ acAll: 0, acT: 0, py: 0, pl: 0 }));
          eq(`${name}: table row ${r.key}`, r.months.map((m) => [m.ac, m.ref]), cells.map((c, i) => L.figure(c, i + 1 > L.lastM)));
          eq(`${name}: table row ${r.key}, the year`, [r.year.ac, r.year.ref], L.figure(add4(cells.slice(0, L.lastM)), L.lastM === 0));
        }
        // the table lists a row by its year so far, whatever period is chosen: a row with nothing in the period is still there
        if (period.length) {
          const whole = computeLiqView(M, { ...st, matrix: true, shown: { [by]: 1e9 } });
          const keys = [...L.grid.entries()].filter(([key, cells]) => {
            const [ac, ref] = L.figure(add4(cells.slice(0, L.lastM)), false), later = L.figure(add4(cells), false)[1];
            return Math.abs(ac ?? 0) > HAS || Math.abs(ref ?? 0) > HAS || Math.abs(later ?? 0) > HAS || (st.sel[by] ?? []).includes(key);
          }).map(([key]) => key).sort();
          eq(`${name}: the table's rows are the rows of the year`, whole.matrix.rows.map((r) => r.key).sort(), keys);
          eq(`${name}: a table row is measured by its year so far`, whole.matrix.rows.every((r) => { const [ac, ref] = L.figure(add4((L.grid.get(r.key) ?? []).slice(0, L.lastM)), false); return (r.ac ?? null) === ac && (r.ref ?? null) === ref; }), true);
        }
        eq(`${name}: the table's last line is the months above`, view.matrix.total.months.map((m) => [m.ac, m.ref]), view.months.map((m) => [m.ac, m.ref]));
      }
    }
  }
  return M;
}
const A = makeLiq(), B = makeLiq({ through: '2027-03-10', years: [2026, 2027], targetMonths: { 2026: [7, 8, 9], 2027: [1, 2, 3] }, fullAccess: true });
const MA = recount('sample', A), MB = recount('two years', B);
eq('sample: one year, every breakdown, two Geos', [MA.years, MA.dims, MA.geos], [[2026], LIQ_DIMS, ['BGD', 'KRG']]);
eq('sample: the two spellings of a line are one', MA.lines.filter((l) => l.toUpperCase() === 'LINE TWO').length, 1);
eq('two years: both years, and last year is offered in the second only', [MB.years, computeLiqView(MB, { year: 2027 }).cmps, computeLiqView(MB, { year: 2026 }).cmps], [[2026, 2027], ['NO', 'PL', 'PY'], ['NO', 'PL']]);
v = computeLiqView(MA, { year: 2026, by: 'employee' });
eq('sample: by employee opens with the largest fifteen and the rest as one line', [v.dim.rows.length, v.dim.hidden > 0, v.dim.other.label.startsWith('Other employees')], [PAGE_ROWS, true, true]);
eq('sample: show all lists everyone', computeLiqView(MA, { year: 2026, by: 'employee', shown: { employee: 1e9 } }).dim.hidden, 0);
v = computeLiqView(MA, { year: 2026, cmp: 'PL', by: 'employee', shown: { employee: 1e9 } });
eq('sample PL: the employee with a target and no order is listed, the one whose target is nothing is not', [v.dim.rows.some((r) => r.label === 'Sample rep 04' && r.ac === 0 && r.ref > 0), v.dim.rows.some((r) => r.label === 'Sample rep 06')], [true, false]);
eq('sample PL: targets are set for July to September', v.targetMonths, [7, 8, 9]);

console.log(`${checks} checks, ${problems} problems (${views} views recounted)`);
if (problems) process.exit(1);
