// Checks of the filter. Run: node dev/test-filter.mjs
// The filter works nothing out: it lists the names a page can be narrowed to, finds a name that is typed, and tells which names go
// together with what is selected. So the checks are: every name on a list is one the page takes, under the words the page shows;
// every row a breakdown can show is on a list; and "goes together" is recounted longhand, row by row, from the made-up files.
import fs from 'node:fs';
import { PAGE_ROWS, buildModel, cannotBe, computeView, optionsOf, salesOptions, together, DIMS, NO_OPTIONS, SALES_FILTER, NO_COMPANY, NO_GEO, NO_LINE } from '../src/model.js';
import { LIQ_DIMS, LIQ_FILTER, NO_EMPLOYEE, buildLiqModel, computeLiqView, liqOptions } from '../src/liquidation.js';
import { STOCK_DIMS, STOCK_FILTER, buildStockModel, computeStockView, stockOptions } from '../src/stock.js';
import { NO_POSITION, NO_REP, VISIT_DIMS, VISIT_FILTER, buildVisitsModel, computeVisitsView, visitOptions } from '../src/visits.js';
import { KIND, SHOWN, TASTE, findWords, fold, search } from '../src/filter.js';

let checks = 0, problems = 0;
const ok = (name, cond, detail = '') => { checks++; if (!cond) { problems++; if (problems <= 40) console.log(`PROBLEM ${name}${detail === '' ? '' : `: ${JSON.stringify(detail).slice(0, 300)}`}`); } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const read = (name) => JSON.parse(fs.readFileSync(new URL(`./sample-${name}.json`, import.meta.url), 'utf8'));
let seed = 20261229;
const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };      // the high bits: the low ones repeat too soon

// ---- the words and the search
ok('the button names the first three kinds', findWords(['product', 'company', 'line', 'province']) === 'Find a product, a company or a company line\u2026');
ok('two kinds', findWords(['employee', 'product']) === 'Find an employee or a product\u2026');
ok('a phone: the first two kinds', findWords(['product', 'company', 'line', 'province'], 2) === 'Find a product or a company\u2026' && findWords(['depot'], 2) === 'Find a depot\u2026');
ok('one kind', findWords(['depot']) === 'Find a depot\u2026');
ok('nothing to search for: no words', findWords([]) === '');
ok('every kind has its name', [...SALES_FILTER, ...LIQ_FILTER, ...STOCK_FILTER.office, ...STOCK_FILTER.depots].every((k) => KIND[k]));
ok('capitals and spaces do not matter', fold('  PARACETAMOL   500mg ') === 'paracetamol 500mg');
ok('an alef is an alef however it is written', fold('\u0623\u0631\u0628\u064a\u0644') === fold('\u0627\u0631\u0628\u064a\u0644') && fold('\u0625\u0631\u0628\u064a\u0644') === fold('\u0627\u0631\u0628\u064a\u0644') && fold('\u0622\u0631\u0628\u064a\u0644') === fold('\u0627\u0631\u0628\u064a\u0644'));
ok('the alef that joins (wasla) is an alef too', fold('\u0671\u0644\u0628\u0635\u0631\u0629') === fold('\u0627\u0644\u0628\u0635\u0631\u0629'));
ok('teh marbuta and heh, final yeh and alef maqsura are one', fold('\u0627\u0644\u0642\u0627\u062f\u0633\u064a\u0629') === fold('\u0627\u0644\u0642\u0627\u062f\u0633\u064a\u0647') && fold('\u0645\u0633\u062a\u0634\u0641\u0649') === fold('\u0645\u0633\u062a\u0634\u0641\u064a'));
ok('vowel marks and the stretching line are not letters', fold('\u0627\u0644\u0633\u0651\u0644\u064a\u0645\u0627\u0646\u064a\u0651\u0629') === fold('\u0627\u0644\u0633\u0644\u064a\u0645\u0627\u0646\u064a\u0629') && fold('\u0628\u063a\u0640\u0640\u062f\u0627\u062f') === fold('\u0628\u063a\u062f\u0627\u062f'));
ok('accents are not letters', fold('\u00c9lan') === 'elan');
ok('nothing is nothing', fold(null) === '' && fold(undefined) === '' && fold(0) === '0');
{
  const list = [{ key: '1', label: 'Alpha Extra', sub: 'Maker One', code: 'P100' }, { key: '2', label: 'Extra Alpha night', sub: 'Maker One', code: 'P200' },
    { key: '3', label: 'Beta', sub: 'Alpha Co', code: 'A1' }, { key: '4', label: 'Dealpha', sub: '', code: '' }, { key: '5', label: '\u0645\u0630\u062e\u0631 \u0623\u0631\u0628\u064a\u0644', sub: '\u0627\u0631\u0628\u064a\u0644', code: 'D-7' }];
  const keys = (typed) => search(list, typed).map((o) => o.key).join('');
  ok('nothing typed: the whole list, in its order', keys('') === '12345' && keys('   ') === '12345' && search(list, '') === list);
  ok('begins with it, then a word begins with it, then the rest', keys('alph') === '1234', keys('alph'));
  ok('capitals do not matter', keys('ALPH') === '1234');
  ok('every word typed must be found', keys('extra alp') === '21' && keys('extra zzz') === '');
  ok('the second line is searched', keys('maker') === '12' && keys('alpha co') === '3');
  ok('the code is searched', keys('p200') === '2' && keys('d-7') === '5');
  ok('an Arabic name is found however its alef is typed', keys('\u0627\u0631\u0628\u064a\u0644') === '5' && keys('\u0623\u0631\u0628\u064a\u0644') === '5' && keys('\u0645\u0630\u062e\u0631 \u0627\u0631\u0628') === '5');
  ok('part of a word is found last', keys('lpha') === '1234' && keys('deal') === '4');
  ok('no name fits: nothing', keys('qqq') === '');
  ok('the list itself is left as it was', list.map((o) => o.key).join('') === '12345');
}
ok('how many names are listed at a time', SHOWN === 60 && TASTE === 5);

// ---- the lists of a page
// page: { name, M, options, kinds: every kind of this page, view(state), dims: the kinds a breakdown can be by, rows: the file's rows as
//         one object of keys per row (null where a row says nothing about a kind), size(row): what the row adds to the size of its names,
//         order (optional): the kinds that are searched for, in the page's order, where a kind has a list and choices of its own on the page }
function page(p) {
  const { name, M, options: O } = p;
  ok(`${name}: the kinds are the page's, offered in its order, each with two names or more`, same(Object.keys(O.lists).sort(), [...p.kinds].sort()) && same(O.kinds, (p.order ?? p.kinds).filter((k) => O.lists[k].length > 1)) && same(Object.keys(O.combos).sort(), [...p.kinds].sort()), O.kinds);
  ok(`${name}: asked twice, the same lists (worked out once)`, p.again() === O);
  for (const k of p.kinds) {
    const list = O.lists[k];
    ok(`${name}, ${k}: no name twice`, new Set(list.map((o) => o.key)).size === list.length);
    ok(`${name}, ${k}: every entry has a key, its words and a size`, list.every((o) => typeof o.key === 'string' && typeof o.label === 'string' && o.label !== '' && typeof o.sub === 'string' && typeof o.code === 'string' && Number.isFinite(o.size)));
    ok(`${name}, ${k}: the largest first, then by name`, list.every((o, i) => i === 0 || list[i - 1].size > o.size || (list[i - 1].size === o.size && list[i - 1].label.localeCompare(o.label) <= 0)), list.slice(0, 4).map((o) => [o.label, o.size]));
    // the names and their sizes, recounted from the rows
    const want = new Map();
    for (const r of p.rows) if (r[k] !== null) want.set(r[k], (want.get(r[k]) ?? 0) + p.size(r));
    ok(`${name}, ${k}: the names are those the rows name, no more and no fewer`, same([...want.keys()].sort(), list.map((o) => o.key).sort()), [want.size, list.length]);
    ok(`${name}, ${k}: the sizes are those of the rows`, list.every((o) => Math.abs(o.size - want.get(o.key)) < 1e-6 * Math.max(1, Math.abs(o.size))), list.find((o) => Math.abs(o.size - want.get(o.key)) >= 1e-6 * Math.max(1, Math.abs(o.size))));
    // every name on the list is one the page takes, and shows under the same words
    for (const o of list) {
      const v = p.view({ sel: { [k]: [o.key] } });
      ok(`${name}, ${k} ${o.key}: the page takes it and names it as the list does`, v.picked.length === 1 && v.picked[0].dim === k && v.picked[0].key === o.key && v.picked[0].label === o.label, [v.picked, o.label]);
      ok(`${name}, ${k} ${o.key}: one name alone is never "nothing together"`, v.conflict === false);
    }
  }
  // every row a breakdown can show is on the list of its kind
  let rowsSeen = 0;
  for (const state of p.states) for (const by of p.dims) for (const matrix of [false, true]) {
    if (!p.kinds.includes(by)) continue;
    const v = p.view({ ...state, by, matrix, shown: { [by]: 1e9 } });
    if (v.dim.name !== by) continue;
    const keys = new Set(O.lists[by].map((o) => o.key));
    for (const r of [...v.dim.rows, ...(v.dim.older ?? [])]) { rowsSeen++; if (r.key !== null && !keys.has(r.key)) ok(`${name}: the row ${r.label} of the breakdown by ${by} is on the list`, false, state); }
  }
  ok(`${name}: rows of breakdowns were looked at`, rowsSeen > 20, rowsSeen);
  ok(`${name}: the view says what the filter can be searched for`, same(p.view({}).finds, O.kinds));

  // what goes together, recounted longhand: a name of a kind goes with a selection when some row carries it and fits every other kind
  const fitsRow = (r, sel, but) => p.kinds.every((k) => k === but || !(sel[k] ?? []).length || sel[k].includes(r[k]));
  const longhand = (sel) => ({
    inside: Object.fromEntries(p.kinds.map((k) => [k, new Set(p.rows.filter((r) => r[k] !== null && fitsRow(r, sel, k)).map((r) => r[k]))])),
    any: p.rows.some((r) => fitsRow(r, sel, null)),
  });
  const compare = (what, sel) => {
    const got = together(O, sel), want = longhand(sel);
    ok(`${name}: ${what}: whether anything is inside the whole selection`, got.any === want.any, sel);
    for (const k of p.kinds) ok(`${name}: ${what}: the ${k} names that go with the rest`, same([...got.inside[k]].sort(), [...want.inside[k]].sort()), [sel, got.inside[k].size, want.inside[k].size]);
    const kindsSelected = p.kinds.filter((k) => (sel[k] ?? []).length).length;
    ok(`${name}: ${what}: "can hold nothing" is said for names of two kinds or more that no row holds together`, cannotBe(O, sel) === (kindsSelected > 1 && !want.any), sel);
    const v = p.view({ sel });
    ok(`${name}: ${what}: the view says the same`, v.conflict === (kindsSelected > 1 && !want.any), sel);
    if (v.conflict) ok(`${name}: ${what}: and then the page has nothing to show`, p.nothing(sel), sel);
    return want;
  };
  const none = compare('nothing selected', {});
  ok(`${name}: nothing selected: every name goes with it`, p.kinds.every((k) => none.inside[k].size === O.lists[k].length) && none.any);
  compare('a selection of a kind the filter does not know', { geo: ['BGD'], expiry: ['0'] });
  let conflicts = 0, narrowed = 0;
  for (let n = 0; n < 260; n++) {
    const sel = {}, count = 1 + rnd(3);
    for (let j = 0; j < count; j++) { const k = p.kinds[rnd(p.kinds.length)], list = O.lists[k]; sel[k] = [...new Set([...(sel[k] ?? []), list[rnd(list.length)].key, ...(rnd(4) === 0 ? [list[rnd(list.length)].key] : [])])]; }
    const want = compare(`selection ${n}`, sel);
    if (!want.any) conflicts++;
    if (p.kinds.some((k) => want.inside[k].size < O.lists[k].length)) narrowed++;
  }
  ok(`${name}: the selections tried include some that hold nothing and some that hold something`, conflicts > 5 && conflicts < 250, conflicts);
  ok(`${name}: and most of them narrow a list`, narrowed > 100, narrowed);
  // a name that is not in the data at all
  ok(`${name}: a name the data does not have is no selection`, p.view({ sel: { [p.kinds[0]]: ['no such key'] } }).picked.length === 0 && together(O, { [p.kinds[0]]: ['no such key'] }).any === false);
}

// ---- Sales
{
  const file = read('sales'), M = buildModel(file), O = salesOptions(M), year = M.years.at(-1);
  const rows = [];
  for (const [t, isSale] of [[file.sales, true], [file.targets, false]]) for (let i = 0; i < t.ym.length; i++) {
    const p = M.products[t.prod[i]];
    rows.push({ product: String(t.prod[i]), company: p.company, line: p.line, province: String(t.prov[i]), v: isSale && Math.floor(t.ym[i] / 100) === year ? t.value[i] : 0 });
  }
  const view = (state) => computeView(M, { year, ...state });
  page({
    name: 'Sales', M, options: O, again: () => salesOptions(M), kinds: ['product', 'company', 'line', 'province'], dims: DIMS, rows, size: (r) => r.v, view,
    states: M.years.flatMap((y) => [{ year: y }, { year: y, cmp: 'PY' }, { year: y, period: [1] }, { year: y, measure: 'units' }]),
    nothing: (sel) => [...M.years, M.years[0] - 1].every((y) => { const t = computeView(M, { year: y, sel }).totals; return t.acAll === 0 && t.acT === 0 && !(t.pl) && !(t.py); }),
  });
  ok('Sales: a product is found by its code', search(O.lists.product, file.products[4][0]).some((o) => o.key === '4'));
  ok('Sales: a product carries its company as second line, a province its Geo', O.lists.product.every((o) => o.sub === (M.products[o.key].company === NO_COMPANY ? '' : M.products[o.key].company)) && O.lists.province.every((o) => o.sub === (M.geoOf[o.key] === NO_GEO ? '' : M.geoOf[o.key])));
  ok('Sales: Geo is not on the lists: it has its own row of choices', !('geo' in O.lists));
  // the example of the documentation: a company, then a product of another company
  const first = O.lists.product[0], other = O.lists.company.find((c) => c.key !== M.products[first.key].company);
  ok('Sales: a product and a company that is not its own cannot be together', computeView(M, { year, sel: { product: [first.key], company: [other.key] } }).conflict === true
    && computeView(M, { year, sel: { product: [first.key], company: [M.products[first.key].company] } }).conflict === false);
  ok('Sales: with a company selected, only its products go with it', same([...together(O, { company: [other.key] }).inside.product].sort(), O.lists.product.filter((o) => M.products[o.key].company === other.key).map((o) => o.key).sort()));
  ok('Sales: a kind keeps all its names whatever is selected of that kind itself', together(O, { company: [other.key] }).inside.company.size === O.lists.company.length);

  // a product that has a target and no sale at all, in a province that has no sale either: it is still a name of the page
  const lone = JSON.parse(JSON.stringify(file)), target = lone.targets.prod[0], place = lone.provinces.length;
  lone.provinces.push('\u0645\u064a\u0633\u0627\u0646');
  const keep = lone.sales.ym.map((_, i) => lone.sales.prod[i] !== target);
  for (const c of Object.keys(lone.sales)) lone.sales[c] = lone.sales[c].filter((_, i) => keep[i]);
  lone.targets.prov = lone.targets.prov.map((p, i) => (lone.targets.prod[i] === target ? place : p));
  const ML = buildModel(lone), OL = salesOptions(ML), rowsL = [];
  for (const [t, isSale] of [[lone.sales, true], [lone.targets, false]]) for (let i = 0; i < t.ym.length; i++) {
    const p = ML.products[t.prod[i]];
    rowsL.push({ product: String(t.prod[i]), company: p.company, line: p.line, province: String(t.prov[i]), v: isSale && Math.floor(t.ym[i] / 100) === year ? t.value[i] : 0 });
  }
  ok('Sales, a product with a target and no sale: it is on the list, last of all, and so is its province', OL.lists.product.some((o) => o.key === String(target) && o.size === 0) && OL.lists.province.some((o) => o.key === String(place) && o.size === 0));
  ok('Sales, a product with a target and no sale: it goes together with its province and with nothing else', same([...together(OL, { province: [String(place)] }).inside.product], [String(target)]) && same([...together(OL, { product: [String(target)] }).inside.province], [String(place)]));
  page({
    name: 'Sales, a target without a sale', M: ML, options: OL, again: () => salesOptions(ML), kinds: ['product', 'company', 'line', 'province'], dims: DIMS, rows: rowsL, size: (r) => r.v, view: (state) => computeView(ML, { year, ...state }),
    states: [{ year }, { year, cmp: 'PY' }],
    nothing: (sel) => [...ML.years, ML.years[0] - 1].every((y) => { const t = computeView(ML, { year: y, sel }).totals; return t.acAll === 0 && t.acT === 0 && !(t.pl) && !(t.py); }),
  });

  // a person whose products are all of one company line: a kind with a single name is not offered
  const single = JSON.parse(JSON.stringify(file));
  for (const p of single.products) p[3] = 'Line one';
  const M1 = buildModel(single), O1 = salesOptions(M1);
  ok('Sales, one company line: the line is on its list, alone, and is not offered; the view offers the other three kinds', O1.lists.line.length === 1 && same(O1.kinds, ['product', 'company', 'province']) && same(computeView(M1, { year }).finds, ['product', 'company', 'province']), O1.kinds);
  ok('Sales, one company line: the button names what is left', findWords(O1.kinds) === 'Find a product, a company or a province\u2026');
}

// ---- Liquidation
{
  const file = read('liquidation'), M = buildLiqModel(file), O = liqOptions(M), year = M.years.at(-1), Or = file.orders;
  const rows = [];
  for (let i = 0; i < Or.ym.length; i++) rows.push({ employee: String(Or.emp[i] >= 0 ? Or.emp[i] : -1), product: String(Or.prod[i]), line: M.lineNames[Or.line[i]], province: String(Or.prov[i]), source: M.sources[Or.src[i]], v: Math.floor(Or.ym[i] / 100) === year ? Or.value[i] : 0 });
  for (let i = 0; i < file.targets.ym.length; i++) rows.push({ employee: String(file.targets.emp[i]), product: null, line: M.employees[file.targets.emp[i]].line, province: null, source: null, v: 0 });
  const view = (state) => computeLiqView(M, { year, ...state });
  page({
    name: 'Liquidation', M, options: O, again: () => liqOptions(M), kinds: ['employee', 'product', 'line', 'province', 'source'], dims: LIQ_DIMS, rows, size: (r) => r.v, view,
    states: M.years.flatMap((y) => [{ year: y }, { year: y, cmp: 'PL' }, { year: y, period: [7, 8] }]),
    // no order is inside it; the target side is either not shown (a target cannot be narrowed to a province, product or source) or empty
    nothing: (sel) => M.years.every((y) => { const no = computeLiqView(M, { year: y, cmp: 'NO', sel }), pl = computeLiqView(M, { year: y, cmp: 'PL', sel }); return no.totals.acAll === 0 && no.months.every((m) => !m.ac) && pl.totals.acT === 0 && !(pl.totals.pl); }),
  });
  ok('Liquidation: the orders with no rep are one name of their own', O.lists.employee.some((o) => o.key === '-1' && o.label === NO_EMPLOYEE));
  ok('Liquidation: an employee carries the company line as second line and is found by the id', O.lists.employee.filter((o) => o.key !== '-1').every((o) => o.code === M.employees[o.key].key && o.sub === (M.employees[o.key].line === NO_LINE ? '' : M.employees[o.key].line)) && search(O.lists.employee, file.employees[3][0]).some((o) => o.key === '3'));
  ok('Liquidation: a product carries its company as second line, a province its Geo', O.lists.product.every((o) => o.sub === M.products[o.key].company && o.code === M.products[o.key].code) && O.lists.province.every((o) => o.sub === (M.geoOf[o.key] === NO_GEO ? '' : M.geoOf[o.key])));
  const rep = O.lists.employee.find((o) => o.key !== '-1'), otherLine = O.lists.line.find((l) => l.key !== M.employees[rep.key].line);
  ok('Liquidation: an employee and a company line that is not theirs cannot be together', computeLiqView(M, { year, sel: { employee: [rep.key], line: [otherLine.key] } }).conflict === true);
}

// ---- Visits
{
  const file = read('visits'), M = buildVisitsModel(file), O = visitOptions(M), year = M.years.at(-1);
  const rows = [];
  for (let i = 0; i < M.N; i++) {
    const e = M.pemp[i], c = M.pcust[i];
    rows.push({ employee: String(e), line: e < 0 ? NO_LINE : M.employees[e].line, position: e < 0 ? NO_POSITION : M.employees[e].position, province: String(file.customers.prov[c]), type: String(file.customers.ch[c]),
      speciality: String(file.customers.spec[c]), v: Math.floor(M.pym[i] / 100) === year ? M.pn[i] : 0 });
  }
  file.targets.emp.forEach((e) => rows.push({ employee: String(e), line: M.employees[e].line, position: M.employees[e].position, province: null, type: null, speciality: null, v: 0 }));
  const view = (state) => computeVisitsView(M, { year, ...state });
  page({
    name: 'Visits', M, options: O, again: () => visitOptions(M), kinds: [...VISIT_FILTER, 'type'], order: VISIT_FILTER, dims: VISIT_DIMS, rows, size: (r) => r.v, view,
    states: M.years.flatMap((y) => [{ year: y }, { year: y, measure: 'customers' }, { year: y, cmp: 'PL' }, { year: y, period: [7, 8] }]),
    // no visit is inside it; the target side is either not shown (a call target cannot be narrowed to a province, type or speciality) or empty
    nothing: (sel) => M.years.every((y) => { const no = computeVisitsView(M, { year: y, sel }), pl = computeVisitsView(M, { year: y, cmp: 'PL', sel }); return no.totals.visits === 0 && no.totals.customers === 0 && no.months.every((m) => !m.ac) && pl.totals.vt === 0 && !(pl.totals.pl); }),
  });
  ok('Visits: the customer type has choices of its own on the page: it is not searched for, and still says what goes together', same(VISIT_FILTER, ['employee', 'province', 'line', 'speciality', 'position']) && !O.kinds.includes('type') && O.combos.type.length === O.combos.employee.length);
  ok('Visits: the visits with no rep are one name of their own', O.lists.employee.some((o) => o.key === '-1' && o.label === NO_REP));
  ok('Visits: an employee carries the company line and the position as second line and is found by the id', O.lists.employee.filter((o) => o.key !== '-1').every((o) => o.code === M.employees[o.key].key && (M.employees[o.key].line === NO_LINE || o.sub.includes(M.employees[o.key].line)))
    && search(O.lists.employee, file.employees[3][0]).some((o) => o.key === '3'));
  const rep = O.lists.employee.find((o) => o.key !== '-1'), otherLine = O.lists.line.find((l) => l.key !== M.employees[rep.key].line);
  ok('Visits: an employee and a company line that is not theirs cannot be together', view({ sel: { employee: [rep.key], line: [otherLine.key] } }).conflict === true);
  const pharmacy = String(file.channels.indexOf('Pharmacy')), dentist = String(file.specialities.indexOf('Dentist'));
  ok('Visits: a pharmacy and the speciality of a doctor cannot be together, though the type is chosen on the page and not in the filter', view({ sel: { type: [pharmacy], speciality: [dentist] } }).conflict === true);
}

// ---- Stock, both stocks
{
  const file = read('stock'), M = buildStockModel(file), O = stockOptions(M), year = M.years.at(-1);
  ok('Stock: one set of lists for each of the two stocks', same(Object.keys(O), ['office', 'depots']) && stockOptions(M) === O);
  for (const kind of ['office', 'depots']) {
    const office = kind === 'office', P = office ? file.office : file.depot, S = P.stock, Out = P.out, last = Math.max(...S.date);
    const rows = [];
    for (let i = 0; i < S.date.length; i++) {
      const p = M.products[S.prod[i]], v = S.date[i] === last && (!office || S.status[i] === M.sellable) ? S.units[i] : 0;
      rows.push(office ? { product: String(S.prod[i]), company: p.company, line: p.line, store: String(S.store[i]), v }
        : { product: String(S.prod[i]), company: p.company, line: p.line, depot: String(S.depot[i]), province: String(M.depots[S.depot[i]].prov), v });
    }
    for (let i = 0; i < Out.ym.length; i++) {
      const p = M.products[Out.prod[i]];
      rows.push(office ? { product: String(Out.prod[i]), company: p.company, line: p.line, store: null, v: 0 }
        : { product: String(Out.prod[i]), company: p.company, line: p.line, depot: String(Out.depot[i]), province: String(M.depots[Out.depot[i]].prov), v: 0 });
    }
    const view = (state) => computeStockView(M, { kind, year, ...state });
    page({
      name: `Stock, ${kind}`, M, options: O[kind], again: () => stockOptions(M)[kind], kinds: STOCK_FILTER[kind], dims: STOCK_DIMS, rows, size: (r) => r.v, view,
      states: M.years.flatMap((y) => [{ year: y }, { year: y, period: [6] }, ...(office ? M.statusList.map((status) => ({ year: y, status })) : [])]),
      nothing: (sel) => M.years.every((y) => computeStockView(M, { kind, year: y, sel }).months.every((m) => !m.ac)),
    });
  }
  ok('Stock: a store is on the office list only, a depot and a province on the depots list only', 'store' in O.office.lists && !('depot' in O.office.lists) && 'depot' in O.depots.lists && 'province' in O.depots.lists && !('store' in O.depots.lists));
  // A depot's deliveries of a product that no list holds for it: the file is not written so, but if it were, the names are still listed
  const stray = JSON.parse(JSON.stringify(file)), onLists = new Set(stray.depot.stock.prod.map((p, i) => `${p}|${stray.depot.stock.depot[i]}`));
  const strayProd = stray.products.findIndex((_, p) => !stray.depot.stock.prod.includes(p) && !stray.depot.out.prod.includes(p));
  ok('Stock: the sample has a product that the depots neither hold nor delivered', strayProd >= 0 && !onLists.has(`${strayProd}|0`), strayProd);
  stray.depot.out.ym.push(stray.depot.out.ym[0]); stray.depot.out.prod.push(strayProd); stray.depot.out.depot.push(0); stray.depot.out.units.push(5);
  const MS = buildStockModel(stray), OS = stockOptions(MS).depots;
  ok('Stock, depots: a product that a depot only delivered is on the list and goes together with that depot', OS.lists.product.some((o) => o.key === String(strayProd) && o.size === 0) && together(OS, { depot: ['0'] }).inside.product.has(String(strayProd)) && same([...together(OS, { product: [String(strayProd)] }).inside.depot], ['0']));
  ok('Stock: Geo and the expiry are not on the lists: they have their own choices', !('geo' in O.office.lists) && !('expiry' in O.office.lists) && !('geo' in O.depots.lists));
  ok('Stock: a store selected for the office stock says nothing against the depot stock', computeStockView(M, { kind: 'depots', year, sel: { store: [O.office.lists.store[0].key], depot: [O.depots.lists.depot[0].key] } }).conflict === false);
  ok('Stock: a product known by name only has no code to search', O.depots.lists.product.concat(O.office.lists.product).every((o) => !o.code.startsWith('name:')));
  ok('Stock: a store carries its Geo and city as second line, a depot its province, a product its company', O.office.lists.store.every((o) => o.sub === [M.stores[o.key].geo === NO_GEO ? '' : M.stores[o.key].geo, M.stores[o.key].city].filter(Boolean).join(', '))
    && O.depots.lists.depot.every((o) => o.sub === M.provinces[M.depots[o.key].prov]) && O.office.lists.product.every((o) => o.sub === (M.products[o.key].company === NO_COMPANY ? '' : M.products[o.key].company)));
}

// ---- the lists are an extra: when they cannot be made, the page is there all the same, without a filter
{
  let tries = 0;
  const M = {}, bad = () => { tries++; throw new Error('a file the lists cannot be made from'); };
  ok('lists that cannot be made: nothing to search for, and no error', optionsOf(M, bad) === NO_OPTIONS && same(NO_OPTIONS, { kinds: [], lists: {}, combos: {} }));
  ok('and they are not tried again at every look', optionsOf(M, bad) === NO_OPTIONS && tries === 1);
  ok('nothing to search for: nothing goes together or apart, nothing "cannot be"', together(NO_OPTIONS, { product: ['1'], company: ['x'] }).any === true && cannotBe(NO_OPTIONS, { product: ['1'], company: ['x'] }) === false);
  const S = buildModel(read('sales')); S.options = NO_OPTIONS;
  const vs = computeView(S, { year: S.years.at(-1), sel: { product: ['3'], company: ['no such'] } });
  ok('Sales without lists: the page works, selections and all; it offers no filter and warns of nothing', same(vs.finds, []) && vs.conflict === false && vs.picked.length === 1 && vs.totals.acAll > 0);
  const L = buildLiqModel(read('liquidation')); L.options = NO_OPTIONS;
  const vl = computeLiqView(L, { year: L.years.at(-1) });
  ok('Liquidation without lists: the same', same(vl.finds, []) && vl.conflict === false && vl.totals.acAll > 0);
  const K = buildStockModel(read('stock')); K.options = { office: NO_OPTIONS, depots: NO_OPTIONS };
  ok('Stock without lists: the same, for both stocks', ['office', 'depots'].every((kind) => { const v = computeStockView(K, { kind, year: K.years.at(-1) }); return same(v.finds, []) && v.conflict === false && v.totals[kind].stock > 0; }));
  const broken = buildStockModel(read('stock')); broken.products[0].key = null;      // something only the lists read (a product's code): making them fails
  ok('Stock: lists that fail while they are made leave both stocks without a filter, and the page is shown all the same', same(stockOptions(broken), { office: NO_OPTIONS, depots: NO_OPTIONS })
    && ['office', 'depots'].every((kind) => { const v = computeStockView(broken, { kind, year: broken.years.at(-1) }); return same(v.finds, []) && v.totals[kind].stock > 0; }));
  const brokenS = buildModel(read('sales')); brokenS.geoOf = null;                   // the same for Sales: only the list of provinces reads this without a selection
  ok('Sales: lists that fail while they are made: no filter, and the headline is there', salesOptions(brokenS) === NO_OPTIONS && computeView(brokenS, { year: brokenS.years.at(-1), by: 'product' }).totals.acAll > 0);
}

ok('a breakdown opens with this many rows, the lists do not depend on it', PAGE_ROWS === 15);
console.log(`${checks} checks, ${problems} problems`);
if (problems) process.exit(1);
