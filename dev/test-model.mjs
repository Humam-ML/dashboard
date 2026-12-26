// Checks of the sales model. Run: node dev/test-model.mjs
// Part 1: a tiny file whose answers are worked out by hand. Part 2: the sample file, recounted in a second, longhand way.
import { readFileSync } from 'node:fs';
import { buildModel, computeView } from '../src/model.js';

let checks = 0, problems = 0;
const eq = (name, got, want) => {
  checks++;
  const same = typeof want === 'number' && typeof got === 'number' ? Math.abs(got - want) < 1e-6 : JSON.stringify(got) === JSON.stringify(want);
  if (!same) { problems++; console.log(`PROBLEM ${name}: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`); }
};

// ---- part 1: by hand. Two provinces, three products (P3 has no target), sales to 10 Feb 2026.
const tiny = {
  format: 1, page: 'sales', built_at: '2026-02-10T04:00:00Z', full_access: false, sales_through: '2026-02-10', td_day: 10, target_version: 'Version 2',
  provinces: ['A', 'B'],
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
eq('tiny: years', T.years, [2026]);
eq('tiny: targeted products', T.nTargeted, 2);
eq('tiny: month not complete', T.through.complete, false);
let v = computeView(T, { year: 2026, cmp: 'PL', month: 0, company: null, province: null, product: null });
eq('tiny PL: last month', v.lastM, 2);
eq('tiny PL: running month', v.partialM, 2);
eq('tiny PL: Jan AC counts only products with a target', v.months[0].ac, 210);
eq('tiny PL: Jan plan', v.months[0].ref, 200);
eq('tiny PL: Feb AC', v.months[1].ac, 20);
eq('tiny PL: Feb plan is the whole month', v.months[1].ref, 50);
eq('tiny PL: March has no AC yet, a row dated after the last day is ignored', v.months[2].ac, null);
eq('tiny PL: Dec plan shows', v.months[11].ref, 500);
eq('tiny: all sales in the period', v.totals.acAll, 295);
eq('tiny: sales with a target', v.totals.acT, 230);
eq('tiny: without a target', v.totals.untargeted, 65);
eq('tiny: plan of the period', v.totals.pl, 250);
eq('tiny: last year to the same day', v.totals.py, 140 + 110 + 45);
eq('tiny PL: companies', v.dims.company.rows.map((r) => [r.label, r.ac, r.ref]), [['Co X', 230, 250]]);
eq('tiny PL: provinces', v.dims.province.rows.map((r) => [r.label, r.ac, r.ref]), [['A', 170, 170], ['B', 60, 80]]);
v = computeView(T, { year: 2026, cmp: 'PY', month: 0, company: null, province: null, product: null });
eq('tiny PY: Jan AC is all products', v.months[0].ac, 280);
eq('tiny PY: Jan last year, whole month', v.months[0].ref, 140);
eq('tiny PY: Feb last year, to day 10 only', v.months[1].ref, 155);
eq('tiny PY: Feb AC with a return', v.months[1].ac, 15);
eq('tiny PY: companies', v.dims.company.rows.map((r) => [r.label, r.ac, r.ref]), [['Co X', 230, 255], ['Co Y', 65, 40]]);
v = computeView(T, { year: 2026, cmp: 'PY', month: 1, company: 'Co X', province: null, product: null });
eq('tiny filter: January, Co X', [v.totals.acAll, v.totals.py], [210, 100]);
eq('tiny filter: the company list keeps its other rows', v.dims.company.rows.map((r) => [r.label, r.ac, r.selected]), [['Co X', 210, true], ['Co Y', 70, false]]);
eq('tiny filter: products of Co X only', v.dims.product.rows.map((r) => r.label), ['P1']);
v = computeView(T, { year: 2026, cmp: 'PL', month: 0, company: null, province: '1', product: null });
eq('tiny filter: province B', [v.totals.acAll, v.totals.acT, v.totals.pl, v.filters.province], [55, 60, 80, 'B']);
eq('tiny: a month after the last one is not taken', computeView(T, { year: 2026, cmp: 'PL', month: 7 }).month, 0);
const noPlan = buildModel({ ...tiny, targets: { ym: [], prov: [], prod: [], value: [], units: [] } });
v = computeView(noPlan, { year: 2026, cmp: 'PL', month: 0 });
eq('tiny: no targets gives an empty plan side, not zero', [v.hasPL, v.months[0].ref, v.totals.pl], [false, null, null]);
// a plan of zero is "no target": province C sells a product that has a target elsewhere, and its own plan rows say 0
const zero = buildModel({ ...tiny, provinces: ['A', 'B', 'C'],
  sales: { ym: [...tiny.sales.ym, 202601], prov: [...tiny.sales.prov, 2], prod: [...tiny.sales.prod, 0], value: [...tiny.sales.value, 33], units: [...tiny.sales.units, 1], value_td: [...tiny.sales.value_td, 33] },
  targets: { ym: [...tiny.targets.ym, 202601], prov: [...tiny.targets.prov, 2], prod: [...tiny.targets.prod, 0], value: [...tiny.targets.value, 0], units: [...tiny.targets.units, 0] } });
v = computeView(zero, { year: 2026, cmp: 'PL', month: 0 });
eq('zero plan: the province has no plan, no variance, and is marked', v.dims.province.rows.map((r) => [r.label, r.ac, r.ref, r.noTarget]), [['A', 170, 170, false], ['B', 60, 80, false], ['C', 33, null, true]]);
eq('zero plan: its sales still count in the total against the plan', [v.totals.acT, v.totals.pl, v.totals.noTarget], [263, 250, false]);
v = computeView(zero, { year: 2026, cmp: 'PL', month: 0, province: '2' });
eq('zero plan: filtered to that province the total says no target', [v.totals.acT, v.totals.pl, v.totals.noTarget, v.months[0].ref, v.months[0].noTarget], [33, 0, true, null, true]);
v = computeView(zero, { year: 2026, cmp: 'PY', month: 0 });
eq('zero plan: against last year nothing is marked', v.dims.province.rows.map((r) => [r.label, r.noTarget]), [['A', false], ['B', false], ['C', false]]);
eq('an empty file is known as empty', [computeView(buildModel({ ...tiny, sales: { ym: [], prov: [], prod: [], value: [], units: [], value_td: [] }, targets: { ym: [], prov: [], prod: [], value: [], units: [] } }), { year: 2026, cmp: 'PL', month: 0 }).empty, v.empty], [true, false]);
const spelled = buildModel({ ...tiny, products: [['1', 'P1', 'Co X', ''], ['2', 'P2', 'CO x', ''], ['3', 'P3', '0', '']] });
v = computeView(spelled, { year: 2026, cmp: 'PY', month: 0 });
eq('tiny: two spellings are one company, 0 is no company', v.dims.company.rows.map((r) => [r.label, r.ac]), [['Co X', 230], ['(no company)', 65]]);
const many = { ...tiny, products: Array.from({ length: 40 }, (_, i) => [String(i), `P${i}`, `Co ${i}`, '']),
  sales: { ym: Array(40).fill(202601), prov: Array(40).fill(0), prod: Array.from({ length: 40 }, (_, i) => i), value: Array.from({ length: 40 }, (_, i) => 1000 - i), units: Array(40).fill(1), value_td: Array(40).fill(0) },
  targets: { ym: [], prov: [], prod: [], value: [], units: [] } };
v = computeView(buildModel(many), { year: 2026, cmp: 'PY', month: 0 });
eq('many: 15 companies by name and the rest as one line', [v.dims.company.rows.length, v.dims.company.other.label, v.dims.company.other.ac], [15, 'Other companies (25)', 25 * 985 - (24 * 25) / 2]);
v = computeView(buildModel(many), { year: 2026, cmp: 'PY', month: 0, company: 'Co 39' });
eq('many: a picked company stays on the list', [v.dims.company.rows.length, v.dims.company.rows.some((r) => r.label === 'Co 39' && r.selected), v.dims.company.other.label], [15, true, 'Other companies (25)']);
for (const bad of [{}, { ...tiny, format: 2 }, { ...tiny, sales: { ...tiny.sales, value: [1] } }, { ...tiny, sales_through: 'x' }]) {
  let refused = false; try { buildModel(bad); } catch { refused = true; }
  eq('a wrong file is refused', refused, true);
}

// ---- part 2: the sample file, every breakdown recounted longhand for a set of choices.
const file = JSON.parse(readFileSync(new URL('./sample-sales.json', import.meta.url)));
const M = buildModel(file);
const [ty, tm, tdd] = file.sales_through.split('-').map(Number);
const withTarget = new Set(file.targets.prod);
const rowsOf = (t) => t.ym.map((ym, i) => ({ y: Math.floor(ym / 100), m: ym % 100, prov: t.prov[i], prod: t.prod[i], value: t.value[i], td: t.value_td?.[i] }));
const SR = rowsOf(file.sales), TR = rowsOf(file.targets);
const sum = (rows) => rows.reduce((a, r) => a + r.value, 0);
function longhand(st, skip) {     // the rows that count, leaving out the filter named in skip
  const keep = (r) => (skip === 'company' || st.company == null || file.products[r.prod][2] === st.company)
    && (skip === 'province' || st.province == null || r.prov === Number(st.province))
    && (skip === 'product' || st.product == null || r.prod === Number(st.product));
  const period = (r) => (st.month ? r.m === st.month : r.m <= tm);
  const ac = SR.filter((r) => r.y === st.year && r.m <= tm && keep(r));
  const py = SR.filter((r) => r.y === st.year - 1 && keep(r)).map((r) => ({ ...r, value: r.m === tm ? r.td : r.value }));
  const pl = TR.filter((r) => r.y === st.year && keep(r));
  return { ac, py, pl, period };
}
const choices = [];
for (const cmp of ['PL', 'PY']) for (const month of [0, 3, 12]) for (const company of [null, 'Sample Co. B']) for (const province of [null, '1']) for (const product of [null, '9']) {
  choices.push({ year: ty, cmp, month, company, province, product });
}
for (const st of choices) {
  const view = computeView(M, st), tag = JSON.stringify(st);
  const all = longhand(st, null);
  eq(`${tag} all sales`, view.totals.acAll, sum(all.ac.filter(all.period)));
  eq(`${tag} with target`, view.totals.acT, sum(all.ac.filter(all.period).filter((r) => withTarget.has(r.prod))));
  eq(`${tag} plan`, view.totals.pl, sum(all.pl.filter(all.period)));
  eq(`${tag} last year`, view.totals.py, sum(all.py.filter(all.period)));
  for (let m = 1; m <= 12; m++) {
    const acRows = all.ac.filter((r) => r.m === m && (st.cmp === 'PY' || withTarget.has(r.prod)));
    eq(`${tag} month ${m} AC`, view.months[m - 1].ac, m > tm ? null : sum(acRows));
    const refM = sum((st.cmp === 'PL' ? all.pl : all.py).filter((r) => r.m === m));
    eq(`${tag} month ${m} ${st.cmp}`, view.months[m - 1].ref, st.cmp === 'PL' && Math.abs(refM) < 0.5 ? null : refM);
  }
  for (const [dim, keyOf] of [['company', (r) => file.products[r.prod][2]], ['province', (r) => String(r.prov)], ['product', (r) => String(r.prod)]]) {
    const part = longhand(st, dim), want = new Map();
    const put = (r, f) => { const k = keyOf(r); if (!want.has(k)) want.set(k, { ac: 0, ref: 0 }); want.get(k)[f] += r.value; };
    part.ac.filter(part.period).filter((r) => st.cmp === 'PY' || withTarget.has(r.prod)).forEach((r) => put(r, 'ac'));
    (st.cmp === 'PL' ? part.pl : part.py).filter(part.period).forEach((r) => put(r, 'ref'));
    const got = view.dims[dim].rows;
    for (const r of got) { const w = want.get(r.key) ?? { ac: 0, ref: 0 }; const zeroPlan = st.cmp === 'PL' && Math.abs(w.ref) < 0.5; eq(`${tag} ${dim} ${r.key} AC`, r.ac, w.ac); eq(`${tag} ${dim} ${r.key} ref`, r.ref, zeroPlan ? null : w.ref); eq(`${tag} ${dim} ${r.key} no target`, r.noTarget, zeroPlan); }
    const shownAc = got.reduce((a, r) => a + r.ac, 0) + (view.dims[dim].other?.ac ?? 0);
    eq(`${tag} ${dim} adds up to the longhand total`, shownAc, [...want.values()].reduce((a, w) => a + w.ac, 0));
    eq(`${tag} ${dim} is sorted`, got.every((r, i) => i === 0 || got[i - 1].ac >= r.ac || r.selected || got[i - 1].selected), true);
  }
  eq(`${tag} at most 15 products and the rest`, view.dims.product.rows.length <= 15, true);
}
console.log(`${checks} checks, ${problems} problems`);
process.exit(problems ? 1 : 0);
