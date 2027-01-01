// Checks of the sales model. Run: node dev/test-model.mjs
// Part 1: a tiny file whose answers are worked out by hand. Part 2: the sample file, recounted in a second, longhand way.
import { readFileSync, readdirSync } from 'node:fs';
import { DIMS, NO_GEO, NO_LINE, PAGE_ROWS, buildModel, computeView, geoOfProvince, salesOptions, toggleMonth, toggleQuarter } from '../src/model.js';

let checks = 0, problems = 0;
const eq = (name, got, want) => {
  checks++;
  const same = typeof want === 'number' && typeof got === 'number' ? Math.abs(got - want) < 1e-6 : JSON.stringify(got) === JSON.stringify(want);
  if (!same) { problems++; if (problems <= 40) console.log(`PROBLEM ${name}: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`); }
};

// ---- part 1: by hand. Two provinces (one in BGD, one in KRG), three products (P3 has no target), sales to 10 Feb 2026.
const BAGHDAD = 'بغداد', ERBIL = 'اربيل';
const tiny = {
  format: 1, page: 'sales', built_at: '2026-02-10T04:00:00Z', full_access: false, sales_through: '2026-02-10', td_day: 10, target_version: 'Version 2',
  provinces: [BAGHDAD, ERBIL],
  products: [['1', 'P1', 'Co X', ''], ['2', 'P2', 'Co X', ''], ['3', 'P3', 'Co Y', '']],
  sales: {
    ym:       [202501, 202501, 202502, 202502, 202601, 202601, 202601, 202602, 202602, 202603],
    prov:     [0,      1,      0,      0,      0,      1,      0,      0,      1,      0],
    prod:     [0,      2,      0,      1,      0,      0,      2,      1,      2,      0],
    value:    [100,    40,     300,    90,     150,    60,     70,     20,     -5,     999],
    units:    [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    value_td: [30,     10,     110,    45,     50,     20,     70,     20,     -5,     999],
  },
  targets: { ym: [202601, 202601, 202602, 202612], prov: [0, 1, 0, 0], prod: [0, 0, 1, 0], value: [120, 80, 50, 500], units: [1, 1, 1, 1] },
};
const T = buildModel(tiny);
const rowsOfView = (view) => view.dim.rows.map((r) => [r.label, r.ac, r.ref]);
eq('tiny: years', T.years, [2026]);
eq('tiny: targeted products, and the version the file names', [computeView(T, { year: 2026 }).nTargeted, computeView(T, { year: 2026 }).targetVersion], [2, 'Version 2']);
eq('tiny: month not complete', T.through.complete, false);
eq('tiny: one company line only, so the breakdowns start at the company; two Geos, so Geo is offered', [T.dims, T.geos], [['company', 'geo', 'province', 'product'], ['BGD', 'KRG']]);
let v = computeView(T, { year: 2026, cmp: 'PL' });
eq('tiny PL: last month', v.lastM, 2);
eq('tiny PL: running month', v.partialM, 2);
eq('tiny PL: Jan AC counts only products with a target', v.months[0].ac, 210);
eq('tiny PL: Jan, all products', v.months[0].all, 280);
eq('tiny PL: Jan plan', v.months[0].ref, 200);
eq('tiny PL: Feb AC', v.months[1].ac, 20);
eq('tiny PL: Feb plan is the whole month', v.months[1].ref, 50);
eq('tiny PL: March has no AC yet, a row dated after the last day is ignored', [v.months[2].ac, v.months[2].all], [null, null]);
eq('tiny PL: Dec plan shows', v.months[11].ref, 500);
eq('tiny: all sales in the period', v.totals.acAll, 295);
eq('tiny: sales with a target', v.totals.acT, 230);
eq('tiny: without a target', v.totals.untargeted, 65);
eq('tiny: plan of the period', v.totals.pl, 250);
eq('tiny: last year to the same day', v.totals.py, 140 + 110 + 45);
eq('tiny PL: the breakdown opens by company', [v.by, v.dim.name, rowsOfView(v)], ['company', 'company', [['Co X', 230, 250]]]);
eq('tiny PL: provinces', rowsOfView(computeView(T, { year: 2026, cmp: 'PL', by: 'province' })), [[BAGHDAD, 170, 170], [ERBIL, 60, 80]]);
eq('tiny PL: Geo', rowsOfView(computeView(T, { year: 2026, cmp: 'PL', by: 'geo' })), [['BGD', 170, 170], ['KRG', 60, 80]]);
// quarters: Q1 has two months that have begun, the others none
eq('tiny PL: Q1 is added up over January and February', [v.quarters[0].ac, v.quarters[0].ref, v.quarters[0].all, v.quarters[0].from, v.quarters[0].to, v.quarters[0].whole, v.quarters[0].partial, v.quarters[0].future], [230, 250, 295, 1, 2, false, true, false]);
eq('tiny PL: Q4 has not begun: its plan only', [v.quarters[3].ac, v.quarters[3].ref, v.quarters[3].all, v.quarters[3].future], [null, 500, null, true]);
eq('tiny PL: Q2 has not begun and has no plan', [v.quarters[1].ac, v.quarters[1].ref, v.quarters[1].noTarget], [null, null, true]);
eq('tiny PL: the year row is the months that have begun', [v.yearRow.ac, v.yearRow.ref, v.yearRow.all], [230, 250, 295]);
v = computeView(T, { year: 2026, cmp: 'PL', period: 'Q1' });
eq('tiny: Q1 as the period', [v.quarter, v.month, v.totals.acAll, v.totals.pl, v.totals.py], [1, 0, 295, 250, 295]);
v = computeView(T, { year: 2026, cmp: 'PL', period: 'Q2' });
eq('tiny: a quarter that has not begun is not taken', [v.quarter, v.totals.acAll], [0, 295]);
// several months as the period
v = computeView(T, { year: 2026, cmp: 'PL', period: [2] });
eq('tiny months: February alone, given as a list', [v.picks, v.month, v.quarter, v.totals.acAll, v.totals.acT, v.totals.pl, v.totals.py], [[2], 2, 0, 15, 20, 50, 155]);
v = computeView(T, { year: 2026, cmp: 'PL', period: [2, 1] });
eq('tiny months: January and February are the year so far, and here also Q1', [v.picks, v.month, v.quarter, v.quartersPicked, v.totals.acAll, v.totals.pl, v.totals.py], [[1, 2], 0, 1, [true, false, false, false], 295, 250, 295]);
v = computeView(T, { year: 2026, cmp: 'PL', period: [2, 7, 2, 'x', 0, 13, 2.5, null] });
eq('tiny months: months that have not begun, repeats and nonsense are dropped', [v.picks, v.totals.acAll], [[2], 15]);
v = computeView(T, { year: 2026, cmp: 'PL', period: [7, 12] });
eq('tiny months: only months that have not begun is the year so far', [v.picks, v.totals.acAll], [[], 295]);
v = computeView(T, { year: 2026, cmp: 'PY', period: [1], by: 'product' });
eq('tiny months: the breakdown follows the months', v.dim.rows.map((r) => [r.label, r.ac]), [['P1', 210], ['P3', 70]]);
eq('tiny months: an empty list and 0 are the same', computeView(T, { year: 2026, period: [] }).totals, computeView(T, { year: 2026, period: 0 }).totals);
// clicking the period together
eq('click: a month joins', [toggleMonth([], 3, 12), toggleMonth([3], 6, 12), toggleMonth([6, 3], 1, 12)], [[3], [3, 6], [1, 3, 6]]);
eq('click: a chosen month leaves', [toggleMonth([3, 6], 3, 12), toggleMonth([6], 6, 12)], [[6], []]);
eq('click: a month that has not begun, or is no month, changes nothing', [toggleMonth([3], 8, 6), toggleMonth([3], 13, 12), toggleMonth([3], 0, 12), toggleMonth([3], NaN, 12)], [[3], [3], [3], [3]]);
eq('click: a quarter brings its three months', [toggleQuarter([], 2, 12), toggleQuarter([6], 2, 12), toggleQuarter([1, 6], 2, 12)], [[4, 5, 6], [4, 5, 6], [1, 4, 5, 6]]);
eq('click: a quarter whose months are all in takes them out', [toggleQuarter([4, 5, 6], 2, 12), toggleQuarter([1, 4, 5, 6, 12], 2, 12)], [[], [1, 12]]);
eq('click: a quarter under way is its months that have begun', [toggleQuarter([], 4, 10), toggleQuarter([10], 4, 10), toggleQuarter([], 3, 6), toggleQuarter([2], 1, 2)], [[10], [], [], [1, 2]]);
const before = [3, 6]; toggleMonth(before, 9, 12); toggleQuarter(before, 1, 12);
eq('click: the list handed in is left alone', before, [3, 6]);

v = computeView(T, { year: 2026, cmp: 'PY' });
eq('tiny PY: Jan AC is all products', v.months[0].ac, 280);
eq('tiny PY: Jan last year, whole month', v.months[0].ref, 140);
eq('tiny PY: Feb last year, to day 10 only', v.months[1].ref, 155);
eq('tiny PY: Feb AC with a return', v.months[1].ac, 15);
eq('tiny PY: companies', rowsOfView(v), [['Co X', 230, 255], ['Co Y', 65, 40]]);
eq('tiny PY: Q1 last year, February to day 10', [v.quarters[0].ac, v.quarters[0].ref], [295, 295]);
v = computeView(T, { year: 2026, cmp: 'PY', period: 1, sel: { company: ['Co X'] } });
eq('tiny selection: January, Co X', [v.totals.acAll, v.totals.py], [210, 100]);
eq('tiny selection: the company list keeps its other rows', v.dim.rows.map((r) => [r.label, r.ac, r.selected]), [['Co X', 210, true], ['Co Y', 70, false]]);
eq('tiny selection: products of Co X only', computeView(T, { year: 2026, cmp: 'PY', period: 1, by: 'product', sel: { company: ['Co X'] } }).dim.rows.map((r) => r.label), ['P1']);
eq('tiny selection: it is named', v.picked, [{ dim: 'company', key: 'Co X', label: 'Co X' }]);
v = computeView(T, { year: 2026, cmp: 'PL', sel: { province: ['1'] } });
eq('tiny selection: one province', [v.totals.acAll, v.totals.acT, v.totals.pl, v.picked[0].label], [55, 60, 80, ERBIL]);
v = computeView(T, { year: 2026, cmp: 'PL', sel: { geo: ['KRG'] } });
eq('tiny selection: KRG is that province', [v.totals.acAll, v.totals.acT, v.totals.pl], [55, 60, 80]);
v = computeView(T, { year: 2026, cmp: 'PY', sel: { company: ['Co X', 'Co Y'], province: ['0', '1'], geo: ['BGD', 'KRG'] } });
eq('tiny selection: several of each, here everything', [v.totals.acAll, v.totals.py, v.picked.length], [295, 295, 6]);
v = computeView(T, { year: 2026, cmp: 'PY', by: 'product', sel: { product: ['0', '2'] } });
eq('tiny selection: two products', [v.totals.acAll, v.dim.rows.map((r) => [r.label, r.ac, r.selected])], [150 + 60 + 70 - 5, [['P1', 210, true], ['P3', 65, true], ['P2', 20, false]]]);
v = computeView(T, { year: 2026, cmp: 'PY', sel: { geo: ['BGD'], province: ['1'] } });
eq('tiny selection: a province outside the chosen Geo leaves nothing', [v.totals.acAll, v.totals.py, v.dim.rows.length], [0, 0, 0]);
v = computeView(T, { year: 2026, cmp: 'PL', sel: { province: ['99', 'x'], company: ['Nobody'], geo: ['Mars'], product: ['-1'], line: ['none such'] } });
eq('tiny selection: names that do not exist are dropped', [v.totals.acAll, v.picked], [295, []]);
eq('tiny: a month after the last one is not taken', computeView(T, { year: 2026, cmp: 'PL', period: 7 }).month, 0);
eq('tiny: an unknown breakdown falls back to the first one', computeView(T, { year: 2026, by: 'line' }).by, 'company');
// units
v = computeView(T, { year: 2026, cmp: 'PL', measure: 'units' });
eq('tiny units: bill lines of the period, with a target, plan', [v.measure, v.totals.acAll, v.totals.acT, v.totals.pl], ['units', 5, 3, 3]);
eq('tiny units: the file has no units to a day, so last year is the whole month, and the view says so', [v.totals.py, v.pyWholeMonth], [4, true]);
eq('tiny value: last year can be counted to the day', computeView(T, { year: 2026 }).pyWholeMonth, false);
v = computeView(buildModel({ ...tiny, sales: { ...tiny.sales, units_td: [0, 0, 0.5, 0.25, 0, 0, 0, 0, 0, 0] } }), { year: 2026, cmp: 'PY', measure: 'units' });
eq('tiny units: a file that holds units to the day is counted to the day', [v.totals.py, v.pyWholeMonth, v.months[1].ref], [2.75, false, 0.75]);
const { units: dropped, ...salesNoUnits } = tiny.sales;
v = computeView(buildModel({ ...tiny, sales: salesNoUnits }), { year: 2026, measure: 'units' });
eq('tiny: a file without units stays on value', [v.measure, v.hasUnits, v.totals.acAll], ['value', false, 295]);
// company lines
const lined = buildModel({ ...tiny, products: [['1', 'P1', 'Co X', 'Line A'], ['2', 'P2', 'Co X', 'line a'], ['3', 'P3', 'Co Y', 'Line B']] });
eq('lines: with two lines the breakdowns start at the company line', lined.dims, DIMS);
v = computeView(lined, { year: 2026, cmp: 'PY' });
eq('lines: two spellings are one line', [v.by, rowsOfView(v)], ['line', [['Line A', 230, 255], ['Line B', 65, 40]]]);
v = computeView(lined, { year: 2026, cmp: 'PY', sel: { line: ['Line B'] }, by: 'company' });
eq('lines: a selected line leaves its companies', [v.totals.acAll, rowsOfView(v)], [65, [['Co Y', 65, 40]]]);
v = computeView(buildModel({ ...tiny, products: [['1', 'P1', 'Co X', 'Line A'], ['2', 'P2', 'Co X', ''], ['3', 'P3', 'Co Y', '0']] }), { year: 2026, cmp: 'PY' });
eq('lines: empty and 0 are no line', rowsOfView(v), [['Line A', 210, 210], [NO_LINE, 85, 85]]);
eq('lines: the spelling most products carry wins', buildModel({ ...tiny, products: [['1', 'P1', 'acme', 'x'], ['2', 'P2', 'ACME', 'x'], ['3', 'P3', 'ACME', 'y']] }).products.map((p) => p.company), ['ACME', 'ACME', 'ACME']);
eq('geo: spellings and places outside the list', ['أربيل', ' دهوك ', 'السليمانية', 'ذي قار', 'صلاح  الدين', 'Basra', '', null].map(geoOfProvince), ['KRG', 'KRG', 'KRG', 'BGD', 'BGD', NO_GEO, NO_GEO, NO_GEO]);
const noPlan = buildModel({ ...tiny, targets: { ym: [], prov: [], prod: [], value: [], units: [] } });
v = computeView(noPlan, { year: 2026, cmp: 'PL' });
eq('tiny: no targets gives an empty plan side, not zero', [v.hasPL, v.months[0].ref, v.totals.pl, v.quarters[0].ref, v.quarters[0].noTarget], [false, null, null, null, false]);
// a plan of zero is "no target": a third province sells a product that has a target elsewhere, and its own plan rows say 0
const zero = buildModel({ ...tiny, provinces: [BAGHDAD, ERBIL, 'C'],
  sales: { ym: [...tiny.sales.ym, 202601], prov: [...tiny.sales.prov, 2], prod: [...tiny.sales.prod, 0], value: [...tiny.sales.value, 33], units: [...tiny.sales.units, 1], value_td: [...tiny.sales.value_td, 33] },
  targets: { ym: [...tiny.targets.ym, 202601], prov: [...tiny.targets.prov, 2], prod: [...tiny.targets.prod, 0], value: [...tiny.targets.value, 0], units: [...tiny.targets.units, 0] } });
v = computeView(zero, { year: 2026, cmp: 'PL', by: 'province' });
eq('zero plan: the province has no plan, no variance, and is marked', v.dim.rows.map((r) => [r.label, r.ac, r.ref, r.noTarget]), [[BAGHDAD, 170, 170, false], [ERBIL, 60, 80, false], ['C', 33, null, true]]);
eq('zero plan: its sales still count in the total against the plan', [v.totals.acT, v.totals.pl, v.totals.noTarget], [263, 250, false]);
eq('zero plan: a place off the list has no Geo', computeView(zero, { year: 2026, cmp: 'PL', by: 'geo' }).dim.rows.map((r) => [r.label, r.ac, r.noTarget]), [['BGD', 170, false], ['KRG', 60, false], [NO_GEO, 33, true]]);
v = computeView(zero, { year: 2026, cmp: 'PL', sel: { province: ['2'] } });
eq('zero plan: with only that province selected the total says no target', [v.totals.acT, v.totals.pl, v.totals.noTarget, v.months[0].ref, v.months[0].noTarget], [33, 0, true, null, true]);
v = computeView(zero, { year: 2026, cmp: 'PY', by: 'province' });
eq('zero plan: against last year nothing is marked', v.dim.rows.map((r) => [r.label, r.noTarget]), [[BAGHDAD, false], [ERBIL, false], ['C', false]]);
eq('an empty file is known as empty', [computeView(buildModel({ ...tiny, sales: { ym: [], prov: [], prod: [], value: [], units: [], value_td: [] }, targets: { ym: [], prov: [], prod: [], value: [], units: [] } }), { year: 2026, cmp: 'PL' }).empty, v.empty], [true, false]);
const spelled = buildModel({ ...tiny, products: [['1', 'P1', 'Co X', ''], ['2', 'P2', 'CO x', ''], ['3', 'P3', '0', '']] });
eq('tiny: two spellings are one company, 0 is no company', rowsOfView(computeView(spelled, { year: 2026, cmp: 'PY' })).map((r) => r.slice(0, 2)), [['Co X', 230], ['(no company)', 65]]);
// show more
const manyOf = (n) => buildModel({ ...tiny, products: Array.from({ length: n }, (_, i) => [String(i), `P${i}`, `Co ${i}`, '']),
  sales: { ym: Array(n).fill(202601), prov: Array(n).fill(0), prod: Array.from({ length: n }, (_, i) => i), value: Array.from({ length: n }, (_, i) => 1000 - i), units: Array(n).fill(1), value_td: Array(n).fill(0) },
  targets: { ym: [], prov: [], prod: [], value: [], units: [] } });
const many = manyOf(40), listing = (view) => [view.dim.rows.length, view.dim.other?.label ?? null, view.dim.total, view.dim.hidden, view.dim.opened];
v = computeView(many, { year: 2026, cmp: 'PY' });
eq('many: the largest 15 by name and the rest as one line', [...listing(v), v.dim.other.ac], [PAGE_ROWS, 'Other companies (25)', 40, 25, false, 25 * 985 - (24 * 25) / 2]);
eq('many: show more lists 30', listing(computeView(many, { year: 2026, cmp: 'PY', shown: { company: 30 } })), [30, 'Other companies (10)', 40, 10, true]);
eq('many: show all lists every one', listing(computeView(many, { year: 2026, cmp: 'PY', shown: { company: 1e9 } })), [40, null, 40, 0, true]);
eq('many: what was opened in one breakdown does not open another', listing(computeView(many, { year: 2026, cmp: 'PY', by: 'product', shown: { company: 30 } })), [PAGE_ROWS, 'Other products (25)', 40, 25, false]);
eq('many: a selected company stays on the list', listing(computeView(many, { year: 2026, cmp: 'PY', sel: { company: ['Co 39'] } })), [16, 'Other companies (24)', 40, 24, false]);
eq('many: one row too many is listed, not hidden as "other (1)"', listing(computeView(manyOf(16), { year: 2026, cmp: 'PY' })), [16, null, 16, 0, false]);
// the table view: every row month by month, whatever period is chosen
const mrow = (line) => [line.label, line.months.map((m) => m.ac), line.months.map((m) => m.ref), line.quarters.map((q) => [q.ac, q.ref]), [line.year.ac, line.year.ref]];
const N = null, blank = Array(9).fill(N);
v = computeView(T, { year: 2026, cmp: 'PL', by: 'product', matrix: true });
eq('table: P1 month by month', mrow(v.matrix.rows[0]), ['P1', [210, 0, N, N, N, N, N, N, N, N, N, N], [200, N, N, N, N, N, N, N, N, N, N, 500], [[210, 200], [N, N], [N, N], [N, 500]], [210, 200]]);
eq('table: P2 month by month', mrow(v.matrix.rows[1]), ['P2', [0, 20, ...blank, N], [N, 50, ...blank, N], [[20, 50], [N, N], [N, N], [N, N]], [20, 50]]);
eq('table: a product without a target is not in the table against the plan', v.matrix.rows.length, 2);
eq('table: the last line is the page total', [v.matrix.total.months.slice(0, 3).map((m) => m.ac), v.matrix.total.year.ac, v.matrix.total.year.ref, v.matrix.total.quarters[3].ref], [[210, 20, N], 230, 250, 500]);
eq('table: a chosen month does not shorten the table', [computeView(T, { year: 2026, cmp: 'PL', by: 'product', matrix: true, period: 1 }).matrix.rows.map((r) => r.label), computeView(T, { year: 2026, cmp: 'PL', by: 'product', period: 1 }).dim.rows.map((r) => r.label)], [['P1', 'P2'], ['P1']]);
const ahead = buildModel({ ...tiny, products: [...tiny.products, ['4', 'P4', 'Co Z', '']], targets: { ym: [...tiny.targets.ym, 202612], prov: [...tiny.targets.prov, 0], prod: [...tiny.targets.prod, 3], value: [...tiny.targets.value, 77], units: [...tiny.targets.units, 1] } });
v = computeView(ahead, { year: 2026, cmp: 'PL', by: 'product', matrix: true });
eq('table: a product whose only figure is a plan for a month to come is listed', [v.matrix.rows.map((r) => r.label), v.matrix.rows[2].months[11].ref, v.matrix.rows[2].year.ac, v.matrix.total.months[11].ref], [['P1', 'P2', 'P4'], 77, 0, 577]);
eq('table: the charts leave that product out until its month has begun', computeView(ahead, { year: 2026, cmp: 'PL', by: 'product' }).dim.rows.map((r) => r.label), ['P1', 'P2']);
v = computeView(T, { year: 2026, cmp: 'PY', by: 'company', matrix: true, sel: { company: ['Co Y'] } });
eq('table: with a company selected the others stay listed and the last line is the selection', [v.matrix.rows.map((r) => [r.label, r.selected, r.year.ac]), v.matrix.total.year.ac], [[['Co X', false, 230], ['Co Y', true, 65]], 65]);
eq('table: the figure asked for is passed on, an unknown one is AC', [computeView(T, { year: 2026, fig: 'd' }).fig, computeView(T, { year: 2026, fig: 'x' }).fig, computeView(T, { year: 2026 }).matrix], ['d', 'ac', null]);
v = computeView(many, { year: 2026, cmp: 'PY', matrix: true });
eq('table: the largest 15 and the rest as one line, month by month', [v.matrix.rows.length, v.matrix.other.label, v.matrix.other.months[0].ac, v.matrix.other.year.ac], [PAGE_ROWS, 'Other companies (25)', 25 * 985 - (24 * 25) / 2, 25 * 985 - (24 * 25) / 2]);

for (const bad of [{}, { ...tiny, format: 2 }, { ...tiny, sales: { ...tiny.sales, value: [1] } }, { ...tiny, sales_through: 'x' }]) {
  let refused = false; try { buildModel(bad); } catch { refused = true; }
  eq('a wrong file is refused', refused, true);
}

// ---- part 2: the sample file. Every figure of a view recounted longhand, for a set of choices.
const file = JSON.parse(readFileSync(new URL('./sample-sales.json', import.meta.url)));
const M = buildModel(file);
const [ty, tm] = file.sales_through.split('-').map(Number);
const withTarget = new Set(file.targets.prod.filter((_, i) => Math.floor(file.targets.ym[i] / 100) === ty));      // the products the targets of the year name
const KRG = ['اربيل', 'السليمانية', 'دهوك'];
const up = (s) => String(s ?? '').trim().toUpperCase();
const rawKey = {       // the key of a row, read from the file itself and not from the model
  line: (r) => up(file.products[r.prod][3]) || NO_LINE, company: (r) => up(file.products[r.prod][2]),
  geo: (r) => (file.provinces[r.prov] === '' ? NO_GEO : KRG.includes(file.provinces[r.prov]) ? 'KRG' : 'BGD'),
  province: (r) => String(r.prov), product: (r) => String(r.prod),
};
const norm = (dim, key) => (dim === 'line' || dim === 'company' ? (key === NO_LINE ? key : up(key)) : key);
const rowsOf = (t, field) => t.ym.map((ym, i) => ({ y: Math.floor(ym / 100), m: ym % 100, prov: t.prov[i], prod: t.prod[i], value: t[field][i], td: field === 'value' ? t.value_td?.[i] : undefined }));
const facts = { value: { S: rowsOf(file.sales, 'value'), T: rowsOf(file.targets, 'value') }, units: { S: rowsOf(file.sales, 'units'), T: rowsOf(file.targets, 'units') } };
const sum = (rows) => rows.reduce((a, r) => a + r.value, 0);
function longhand(st, skip) {     // the rows that count, leaving out the selection of the breakdown named in skip
  const keep = (r) => DIMS.every((dim) => dim === skip || !(st.sel?.[dim]?.length) || st.sel[dim].map((k) => norm(dim, k)).includes(rawKey[dim](r)));
  const q = typeof st.period === 'string' ? Number(st.period[1]) : 0, month = typeof st.period === 'number' ? st.period : 0;
  const period = (r) => r.m <= tm && (Array.isArray(st.period) ? st.period.includes(r.m) : month ? r.m === month : q ? Math.ceil(r.m / 3) === q : true);
  const { S, T: TG } = facts[st.measure];
  const ac = S.filter((r) => r.y === st.year && r.m <= tm && keep(r));
  const py = S.filter((r) => r.y === st.year - 1 && keep(r)).map((r) => ({ ...r, value: r.m === tm && st.measure === 'value' ? r.td : r.value }));
  const pl = TG.filter((r) => r.y === st.year && keep(r));
  return { ac, py, pl, period };
}
const lineTwo = M.products.find((p) => p.company === 'Sample Co. C').line;
const selections = [
  {}, { line: ['Line one'] }, { line: ['Line one', 'Line three'], geo: ['KRG'] }, { company: ['Sample Co. B', 'Sample Co. E'], province: ['0', '1', '4'] },
  { product: ['9', '30', '70'], geo: ['BGD'] }, { province: ['12'], line: [lineTwo] }, { geo: ['BGD', 'KRG'], line: [NO_LINE, lineTwo] },
];
eq('sample: the model offers every breakdown', M.dims, DIMS);
eq('sample: the two spellings of a line are one', new Set(M.products.map((p) => p.line)).size, 4);
let views = 0;
for (const cmp of ['PL', 'PY']) for (const period of [0, 3, 12, 'Q2', 'Q4', [3, 6], [1, 2, 3, 10, 11, 12], [12, 5, 8, 2]]) for (const measure of ['value', 'units']) for (const by of DIMS) for (const sel of selections) {
  const st = { year: ty, cmp, period, measure, by, sel };
  const view = computeView(M, st), tag = JSON.stringify(st);
  views++;
  const all = longhand(st, null), ref = cmp === 'PL' ? all.pl : all.py, zeroIs = (x) => (cmp === 'PL' && Math.abs(x) < 0.5 ? null : x);
  const acOf = (rows) => sum(rows.filter((r) => cmp === 'PY' || withTarget.has(r.prod)));
  eq(`${tag} all sales`, view.totals.acAll, sum(all.ac.filter(all.period)));
  eq(`${tag} with target`, view.totals.acT, sum(all.ac.filter(all.period).filter((r) => withTarget.has(r.prod))));
  eq(`${tag} plan`, view.totals.pl, sum(all.pl.filter(all.period)));
  eq(`${tag} last year`, view.totals.py, sum(all.py.filter(all.period)));
  for (let m = 1; m <= 12; m++) {
    const got = view.months[m - 1], rows = all.ac.filter((r) => r.m === m);
    eq(`${tag} month ${m} AC`, got.ac, m > tm ? null : acOf(rows));
    eq(`${tag} month ${m} all products`, got.all, m > tm ? null : sum(rows));
    eq(`${tag} month ${m} ${cmp}`, got.ref, zeroIs(sum(ref.filter((r) => r.m === m))));
  }
  for (let q = 1; q <= 4; q++) {
    const got = view.quarters[q - 1], inQ = (r) => Math.ceil(r.m / 3) === q && r.m <= tm;
    eq(`${tag} Q${q} AC`, got.ac, acOf(all.ac.filter(inQ)));
    eq(`${tag} Q${q} all products`, got.all, sum(all.ac.filter(inQ)));
    eq(`${tag} Q${q} ${cmp}`, got.ref, zeroIs(sum(ref.filter(inQ))));
    eq(`${tag} Q${q} is whole`, [got.whole, got.future, got.partial], [true, false, q === 4]);
  }
  eq(`${tag} year row`, [view.yearRow.ac, view.yearRow.all, view.yearRow.ref].map((x) => Math.round(x)), [acOf(all.ac), sum(all.ac), sum(ref.filter((r) => r.m <= tm))].map((x) => Math.round(x)));
  eq(`${tag} the quarters add up to the year`, Math.round(view.quarters.reduce((a, q) => a + q.ac, 0)), Math.round(view.yearRow.ac));
  // the breakdown: its own selection is left out, every other one is kept
  const part = longhand(st, by), want = new Map();
  const put = (r, f) => { const k = rawKey[by](r); if (!want.has(k)) want.set(k, { ac: 0, ref: 0 }); want.get(k)[f] += r.value; };
  part.ac.filter(part.period).filter((r) => cmp === 'PY' || withTarget.has(r.prod)).forEach((r) => put(r, 'ac'));
  (cmp === 'PL' ? part.pl : part.py).filter(part.period).forEach((r) => put(r, 'ref'));
  const got = view.dim.rows, chosen = (sel[by] ?? []).map((k) => norm(by, k));
  for (const r of got) {
    const w = want.get(norm(by, r.key)) ?? { ac: 0, ref: 0 }, zeroPlan = cmp === 'PL' && Math.abs(w.ref) < 0.5;
    eq(`${tag} ${by} ${r.key} AC`, r.ac, w.ac); eq(`${tag} ${by} ${r.key} ref`, r.ref, zeroPlan ? null : w.ref);
    eq(`${tag} ${by} ${r.key} marks`, [r.noTarget, r.selected], [zeroPlan, chosen.includes(norm(by, r.key))]);
  }
  const live = [...want.entries()].filter(([k, w]) => Math.abs(w.ac) > 0.5 || Math.abs(w.ref) > 0.5 || chosen.includes(k));
  eq(`${tag} ${by} number of rows`, view.dim.total, live.length);
  eq(`${tag} ${by} listed and hidden make the total`, view.dim.rows.length + view.dim.hidden, view.dim.total);
  eq(`${tag} ${by} adds up to the longhand total`, got.reduce((a, r) => a + r.ac, 0) + (view.dim.other?.ac ?? 0), [...want.values()].reduce((a, w) => a + w.ac, 0));
  eq(`${tag} ${by} is sorted`, got.every((r, i) => i === 0 || got[i - 1].ac >= r.ac), true);
  eq(`${tag} ${by} lists the largest, and what is selected`, got.length <= PAGE_ROWS + chosen.length + 1 && chosen.every((k) => !want.has(k) || got.some((r) => norm(by, r.key) === k)), true);
  if (period === 0 || period === 3) {     // the table: the same for any period
    const mv = computeView(M, { ...st, matrix: true }), mx = mv.matrix, own = chosen.length > 0;
    const yearPart = longhand({ ...st, period: 0 }, by), cellsOf = new Map();
    const at = (r, f) => { const k = rawKey[by](r); if (!cellsOf.has(k)) cellsOf.set(k, Array.from({ length: 12 }, () => ({ ac: 0, ref: 0 }))); cellsOf.get(k)[r.m - 1][f] += r.value; };
    yearPart.ac.filter((r) => cmp === 'PY' || withTarget.has(r.prod)).forEach((r) => at(r, 'ac'));
    (cmp === 'PL' ? yearPart.pl : yearPart.py).forEach((r) => at(r, 'ref'));
    eq(`${tag} table: number of rows`, mv.dim.total, [...cellsOf.entries()].filter(([k, cells]) => chosen.includes(k) || cells.some((c) => Math.abs(c.ac) > 0.5) || Math.abs(cells.reduce((a, c) => a + c.ref, 0)) > 0.5 || Math.abs(cells.slice(0, tm).reduce((a, c) => a + c.ref, 0)) > 0.5).length);
    for (const line of mx.rows) {
      const w = cellsOf.get(norm(by, line.key)) ?? Array.from({ length: 12 }, () => ({ ac: 0, ref: 0 }));
      eq(`${tag} table ${line.key} months AC`, line.months.map((m) => m.ac), w.map((c, i) => (i + 1 > tm ? null : c.ac)));
      eq(`${tag} table ${line.key} months ${cmp}`, line.months.map((m) => m.ref), w.map((c) => zeroIs(c.ref)));
      eq(`${tag} table ${line.key} quarters`, line.quarters.map((q) => [q.ac, q.ref]), [0, 3, 6, 9].map((i) => [w.slice(i, i + 3).reduce((a, c) => a + c.ac, 0), zeroIs(w.slice(i, i + 3).reduce((a, c) => a + c.ref, 0))]));
      eq(`${tag} table ${line.key} year`, [line.year.ac, line.year.ref], [w.reduce((a, c) => a + c.ac, 0), zeroIs(w.reduce((a, c) => a + c.ref, 0))]);
    }
    const counted = [...mx.rows.filter((r) => !own || r.selected), ...(mx.other && !own ? [mx.other] : [])];
    for (let i = 0; i < 12; i++) {
      eq(`${tag} table: month ${i + 1} adds up to the last line, AC`, Math.round(counted.reduce((a, l) => a + (l.months[i].ac ?? 0), 0)), Math.round(mx.total.months[i].ac ?? 0));
      eq(`${tag} table: month ${i + 1} adds up to the last line, ${cmp}`, Math.round(counted.reduce((a, l) => a + (l.months[i].ref ?? 0), 0)), Math.round(mx.total.months[i].ref ?? 0));
    }
    eq(`${tag} table: the last line is the months of the page`, mx.total.months.map((m) => [m.ac, m.ref]), view.months.map((m) => [m.ac, m.ref]));
    eq(`${tag} table: the year column adds up`, Math.round(counted.reduce((a, l) => a + l.year.ac, 0)), Math.round(mx.total.year.ac));
  }
  if (!Object.keys(sel).length) eq(`${tag} ${by} with nothing selected the breakdown adds up to the page total`, got.reduce((a, r) => a + r.ac, 0) + (view.dim.other?.ac ?? 0), cmp === 'PL' ? view.totals.acT : view.totals.acAll);
}
// what the page says about a choice of months
const said = (period) => { const view = computeView(M, { year: ty, period }); return [view.picks, view.month, view.quarter, view.quartersPicked]; };
eq('sample: March and June', said([6, 3]), [[3, 6], 0, 0, [false, false, false, false]]);
eq('sample: the three months of Q2 are Q2', said([4, 5, 6]), [[4, 5, 6], 0, 2, [false, true, false, false]]);
eq('sample: two quarters are both marked, and the choice is neither one', said([4, 5, 6, 10, 11, 12]), [[4, 5, 6, 10, 11, 12], 0, 0, [false, true, false, true]]);
eq('sample: a quarter and one more month', said([3, 4, 5, 6]), [[3, 4, 5, 6], 0, 0, [false, true, false, false]]);
eq('sample: two months give the two months added up', computeView(M, { year: ty, period: [3, 6] }).totals.acAll, computeView(M, { year: ty, period: 3 }).totals.acAll + computeView(M, { year: ty, period: 6 }).totals.acAll);

// opening a long breakdown step by step never changes its sum
for (const shown of [PAGE_ROWS, 30, 45, 1e9]) {
  const view = computeView(M, { year: ty, cmp: 'PY', by: 'product', shown: { product: shown } });
  eq(`sample: ${shown} products listed, same sum`, view.dim.rows.reduce((a, r) => a + r.ac, 0) + (view.dim.other?.ac ?? 0), view.totals.acAll);
  eq(`sample: ${shown} products listed, count`, view.dim.rows.length, Math.min(shown, view.dim.total));
}

// ---- part 3: every file of the page is asked for under one version, so a browser never mixes an old file with a new one
const root = new URL('../', import.meta.url);
const versions = [['index.html', readFileSync(new URL('index.html', root), 'utf8')], ...readdirSync(new URL('src/', root)).map((f) => [`src/${f}`, readFileSync(new URL(`src/${f}`, root), 'utf8')])]
  .flatMap(([name, text]) => [...text.matchAll(/(styles\.css|\.js)\?v=(\w+)/g)].map((m) => [name, m[2]]));
eq('versions: all the same', new Set(versions.map((x) => x[1])).size, 1);
const srcFiles = readdirSync(new URL('src/', root)), indexHtml = readFileSync(new URL('index.html', root), 'utf8');
eq('versions: index.html names its two files and asks for every other code file ahead, and every import between the page\'s files carries one', versions.length,
  2 + (srcFiles.length - 1) + srcFiles.reduce((n, f) => n + [...readFileSync(new URL(`src/${f}`, root), 'utf8').matchAll(/from '\.\/[\w-]+\.js/g)].length, 0));
// a file asked for ahead must be asked for under exactly the address the imports use, or the browser loads it twice
eq('versions: the files asked for ahead are the code files, each once, under the address the imports use',
  [...indexHtml.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map((m) => m[1]).sort(),
  ['config.js', 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm', ...srcFiles.filter((f) => f !== 'app.js').map((f) => `src/${f}?v=${versions[0][1]}`)].sort());
eq('versions: the sign-in library is asked for ahead under the address the page imports', readFileSync(new URL('src/app.js', root), 'utf8').includes("import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm')"), true);

// ---- part 3: targets of more than one year in one file (each year under its own latest version, dashboard cell version 8 on)
// By hand. The tiny file, with P3's first target in 2027: 2026 is what it was, to the letter.
const plain = (x) => JSON.parse(JSON.stringify(x, (k, val) => (val instanceof Map ? [...val] : val instanceof Set ? [...val] : val)));
const tinyNext = JSON.parse(JSON.stringify(tiny));
tinyNext.target_versions = { 2026: 'Version 2', 2027: 'Version 5' };
for (const [ym, prov, prod, value] of [[202701, 0, 2, 900], [202702, 1, 2, 800], [202701, 0, 0, 130]]) { tinyNext.targets.ym.push(ym); tinyNext.targets.prov.push(prov); tinyNext.targets.prod.push(prod); tinyNext.targets.value.push(value); tinyNext.targets.units.push(1); }
// ... and a product of another company line whose only row is a target of 2027: it must not bring the breakdown by line with it yet
tinyNext.products.push(['4', 'P4', 'Co Z', 'Another line']);
tinyNext.targets.ym.push(202703); tinyNext.targets.prov.push(1); tinyNext.targets.prod.push(3); tinyNext.targets.value.push(70); tinyNext.targets.units.push(1);
const TN = buildModel(tinyNext);
eq('next year in the file, by hand: the breakdowns and the Geos offered are those of the file without it', [TN.dims, TN.geos], [T.dims, T.geos]);
v = computeView(TN, { year: 2026, cmp: 'PL' });
eq('next year in the file, by hand: 2026 has the two products with a target it had, the sales of the third stay without one, and the note names the version of 2026',
  [TN.years, v.nTargeted, v.totals.acT, v.totals.untargeted, v.totals.pl, v.targetVersion], [[2026], 2, 230, 65, 250, 'Version 2']);      // 150 + 60 + 20; P3's 70 - 5 stay without
for (const st of [{ cmp: 'PL' }, { cmp: 'PY' }, { cmp: 'PL', by: 'product' }, { cmp: 'PL', matrix: true, by: 'product' }, { cmp: 'PL', period: [1] }, { cmp: 'PL', measure: 'units' }, { cmp: 'PL', sel: { product: ['2'] } }])
  eq(`next year in the file, by hand: ${JSON.stringify(st)} is the view of the file without it`, plain(computeView(TN, { year: 2026, ...st })), plain(computeView(T, { year: 2026, ...st })));
eq('next year in the file, by hand: nothing more can be searched for', plain(salesOptions(TN)), plain(salesOptions(T)));
// The same file a year on: sales run to 10 Feb 2027, 2026 is whole. Each year counts the products its own targets name.
const tinyOn = JSON.parse(JSON.stringify(tinyNext));
tinyOn.sales_through = '2027-02-10';
for (const [ym, prov, prod, value, td] of [[202701, 0, 2, 400, 150], [202701, 0, 0, 90, 30], [202701, 1, 1, 35, 35], [202702, 1, 2, 60, 60]]) {
  tinyOn.sales.ym.push(ym); tinyOn.sales.prov.push(prov); tinyOn.sales.prod.push(prod); tinyOn.sales.value.push(value); tinyOn.sales.units.push(1); tinyOn.sales.value_td.push(td);
}
const TO = buildModel(tinyOn);
v = computeView(TO, { year: 2027, cmp: 'PL' });
eq('a year on, by hand: 2027 counts P1 and P3, which its targets name, and not P2 (P4 has a target for March and no sale yet); the plan and the version are 2027\'s',
  [TO.years, v.nTargeted, v.totals.acAll, v.totals.acT, v.totals.untargeted, v.totals.pl, v.targetVersion], [[2026, 2027], 3, 585, 550, 35, 1830, 'Version 5']);
eq('a year on, by hand: 2027 by product against the plan', rowsOfView(computeView(TO, { year: 2027, cmp: 'PL', by: 'product' })), [['P3', 460, 1700], ['P1', 90, 130]]);
v = computeView(TO, { year: 2027, cmp: 'PY' });
eq('a year on, by hand: against last year every product counts, the running month to the same day', [v.totals.acAll, v.totals.py], [585, 295]);      // January 2026 whole (280), February to day 10 (20 - 5)
v = computeView(TO, { year: 2026, cmp: 'PL' });
eq('a year on, by hand: 2026, now a whole year, still counts P1 and P2 against its own plan and names its own version',
  [v.nTargeted, v.totals.acAll, v.totals.acT, v.totals.untargeted, v.totals.pl, v.targetVersion], [2, 1294, 1229, 65, 750, 'Version 2']);
eq('a year on, by hand: a file of before cell version 8 names its one version for every year', computeView(buildModel({ ...tinyOn, target_versions: undefined }), { year: 2027 }).targetVersion, 'Version 2');

// What the plan of a year leaves out, as the file names it (dashboard cell version 9 on): the categories whose rows are not part of the
// plan, and the products that have a target and no product code yet. It is words for the page's notes: it changes no figure.
const tinyOut = JSON.parse(JSON.stringify(tinyOn));
tinyOut.targets_left_out = { 2027: { categories: ['Cancel', ' Old plan '], no_code: { products: 3, value: 4200 } } };
const TOut = buildModel(tinyOut);
eq('left out, by hand: the year the file names something for has it, the names without blanks around them; another year has nothing',
  [computeView(TOut, { year: 2027 }).leftOut, computeView(TOut, { year: 2026 }).leftOut], [{ categories: ['Cancel', 'Old plan'], noCode: { products: 3, value: 4200 } }, null]);
for (const st of [{ year: 2027, cmp: 'PL' }, { year: 2027, cmp: 'PY', measure: 'units' }, { year: 2026, cmp: 'PL', by: 'product', matrix: true }])
  eq(`left out, by hand: ${JSON.stringify(st)} is the view of the file without the entry but for the entry itself`, plain({ ...computeView(TOut, st), leftOut: null }), plain(computeView(TO, st)));
eq('left out, by hand: nothing more can be searched for', plain(salesOptions(TOut)), plain(salesOptions(TO)));
for (const [name, entry, want] of [
  ['a file of before cell version 9', undefined, null],
  ['categories alone', { 2027: { categories: ['Cancel'] } }, { categories: ['Cancel'], noCode: null }],
  ['products without a code alone', { 2027: { no_code: { products: 1, value: 10 } } }, { categories: [], noCode: { products: 1, value: 10 } }],
  ['rows without a code that name no product', { 2027: { no_code: { products: 0, value: 10 } } }, { categories: [], noCode: { products: 0, value: 10 } }],
  ['an entry that holds nothing', { 2027: {} }, null],
  ['categories that are not text are passed over', { 2027: { categories: [null, 3, '', '  ', {}, 'Cancel'] } }, { categories: ['Cancel'], noCode: null }],
  ['nothing but categories that are not text', { 2027: { categories: [null, 3, '', '  ', {}] } }, null],
  ['categories that are not a list', { 2027: { categories: 'Cancel' } }, null],
  ['a value that is not a number', { 2027: { no_code: { products: 2, value: 'many' } } }, null],
  ['a value that is not finite', { 2027: { no_code: { products: 2, value: Infinity } } }, null],
  ['a count that is not a whole number', { 2027: { no_code: { products: 2.5, value: 10 } } }, null],
  ['a count below nothing', { 2027: { no_code: { products: -1, value: 10 } } }, null],
  ['the whole entry a list', Object.assign([], { 2027: { categories: ['Cancel'] } }), null],
  ['the whole entry text', 'Cancel', null],
  ['a year\'s entry that is text', { 2027: 'Cancel' }, null],
  ['another year only', { 2026: { categories: ['Cancel'] } }, null],
]) eq(`left out: ${name}`, computeView(buildModel({ ...tinyOn, targets_left_out: entry }), { year: 2027 }).leftOut, want);
eq('left out: the other year of the last case has it', computeView(buildModel({ ...tinyOn, targets_left_out: { 2026: { categories: ['Cancel'] } } }), { year: 2026 }).leftOut, { categories: ['Cancel'], noCode: null });

// The sample with next year's targets in three ways: for the same products, for a product that is new next year, and for
// products that sell this year without a target. Every view of this year and every list of the filter must be those of the sample itself.
const variants = { 'the same products': [], 'a product that is new next year': [], 'products that sell this year without a target': [] };
const soldBare = new Map();
file.sales.ym.forEach((ym, i) => { if (Math.floor(ym / 100) === ty && !withTarget.has(file.sales.prod[i])) soldBare.set(file.sales.prod[i], (soldBare.get(file.sales.prod[i]) ?? 0) + file.sales.value[i]); });
const firstNext = [...soldBare].sort((a, b) => b[1] - a[1]).slice(0, 5).map((x) => x[0]);
eq('next year in the sample: some products sell this year without a target', firstNext.length, 5);
for (const name of Object.keys(variants)) {
  const f = JSON.parse(JSON.stringify(file)), push = (ym, prov, prod, value, units) => { f.targets.ym.push(ym); f.targets.prov.push(prov); f.targets.prod.push(prod); f.targets.value.push(value); f.targets.units.push(units); };
  file.targets.ym.forEach((ym, i) => push(ym + 100, file.targets.prov[i], file.targets.prod[i], file.targets.value[i] * 1.2, file.targets.units[i] * 1.2));
  if (name === 'a product that is new next year') { f.products.push(['NEXT-YEAR-ONLY', 'Product of next year', 'Company of next year', 'Line of next year']); push(ty * 100 + 103, 0, f.products.length - 1, 5e6, 100); }
  if (name === 'products that sell this year without a target') for (const p of firstNext) for (let m = 1; m <= 12; m++) push((ty + 1) * 100 + m, file.sales.prov[0], p, 9e6, 900);
  f.target_versions = { [ty]: 'Version 4', [ty + 1]: 'Version 5' };
  const N = buildModel(f);
  eq(`next year in the sample, ${name}: the years, the breakdowns and the Geos offered`, [N.years, N.dims, N.geos], [M.years, M.dims, M.geos]);
  eq(`next year in the sample, ${name}: what can be searched for`, plain(salesOptions(N)), plain(salesOptions(M)));
  let same = 0, differ = [];
  for (const cmp of ['PL', 'PY']) for (const measure of ['value', 'units']) for (const period of [0, [3], [7, 8, 9], [12]]) for (const by of DIMS) for (const matrix of [false, true]) for (const sel of [{}, { geo: ['KRG'] }, { line: ['Line one'] }]) {
    const st = { year: ty, cmp, measure, period, by, sel, ...(matrix ? { matrix: true } : {}) };
    if (JSON.stringify(plain(computeView(N, st))) === JSON.stringify(plain(computeView(M, st)))) same++; else if (differ.length < 3) differ.push(JSON.stringify(st));
  }
  eq(`next year in the sample, ${name}: every view of this year is the view of the sample itself`, [same, differ], [480, []]);
  views += 480;
}

// A file that holds the free units is of dashboard cell version 10 on, which leaves the free goods bills and the samples out of the sales:
// the view says so, for the line under the figures.
{
  const older = JSON.parse(JSON.stringify(file)); delete older.sales.foc; delete older.sales.foc_value;
  const short = { ...file, sales: { ...file.sales, foc: file.sales.foc.slice(1) } };
  eq('the view says whether the file leaves the free goods bills out: the sample does; a file without the free units does not, nor one whose column is cut short',
    [computeView(M, { year: ty }).billsOut, computeView(buildModel(older), { year: ty }).billsOut, computeView(buildModel(short), { year: ty }).billsOut], [true, false, false]);
}

console.log(`${checks} checks, ${problems} problems (${views} views of the sample recounted)`);
process.exit(problems ? 1 : 0);
