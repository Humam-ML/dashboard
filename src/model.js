// The sales model: turns a person's sales file into the numbers the page shows.
// Pure functions, no page and no network, so they can be tested by themselves (dev/test-model.mjs).
//
// The file has two fact tables at the grain month x province x product, and one product list:
//   sales[ym, prov, prod]   -> value (net sales, IQD), units, value_td (the part of value on days 1..td_day of the month)
//   targets[ym, prov, prod] -> value (plan, IQD), units          (latest target version only)
//   products[prod]          -> code, name, company, line
// These are the relationships of the old Power BI model: both facts meet in the product list
// (MaterialCode / Product Code = Product Code Phenix) and in the province (ClientCity / Province).
// Company and company line are read from the product list only. Geo follows from the province.

export const FIRST_YEAR = 2026;   // the page starts here; the year before is only used as "last year"
export const PAGE_ROWS = 15;       // a breakdown opens with its largest rows; "show more" adds this many
export const NO_COMPANY = '(no company)';
export const NO_LINE = '(no company line)';
export const NO_PROVINCE = '(no province)';
export const NO_GEO = '(no Geo)';
// What the figures can be broken down by, and selected in. Line, company and product hang on the product; Geo and province on the place.
export const DIMS = ['line', 'company', 'geo', 'province', 'product'];
const OF_PRODUCT = ['line', 'company', 'product'];
const FIELDS = ['acAll', 'acT', 'py', 'pl'];
const COLUMNS = { sales: ['ym', 'prov', 'prod', 'value'], targets: ['ym', 'prov', 'prod', 'value'] };

// Geo as the company's cities list has it: KRG is three provinces, BGD the other fifteen. A place that is neither has no Geo.
const KRG = ['اربيل', 'السليمانية', 'دهوك'];
const BGD = ['بغداد', 'نينوى', 'كركوك', 'البصرة', 'النجف', 'كربلاء', 'بابل', 'الانبار', 'ديالى', 'ذي قار', 'ميسان', 'المثنى', 'القادسية', 'صلاح الدين', 'واسط'];
const plain = (s) => String(s ?? '').replace(/[أإآ]/g, 'ا').replace(/\s+/g, ' ').trim();
export const geoOfProvince = (name) => (KRG.includes(plain(name)) ? 'KRG' : BGD.includes(plain(name)) ? 'BGD' : NO_GEO);

// One name can be written with different capitals in the product list: such spellings are one name here,
// shown in the spelling most products carry (the first one met, if two are as common). Empty or '0' means it was not filled in.
export function merger(values, none) {
  const count = new Map();
  for (const raw of values) {
    const name = String(raw ?? '').trim(), k = name.toUpperCase();
    if (!name || name === '0') continue;
    if (!count.has(k)) count.set(k, new Map());
    count.get(k).set(name, (count.get(k).get(name) ?? 0) + 1);
  }
  const best = new Map();
  for (const [k, spellings] of count) best.set(k, [...spellings.entries()].reduce((a, b) => (b[1] > a[1] ? b : a))[0]);
  return (raw) => { const name = String(raw ?? '').trim(); return !name || name === '0' ? none : best.get(name.toUpperCase()); };
}

// What the plan of a year leaves out, where the file says so (dashboard cell version 9 on): the categories whose target rows are not
// part of the plan, and the products that have a target but no product code yet, with the value of those targets.
// -> { categories: [names], noCode: { products, value } | null }, or null when the file names nothing for that year.
function leftOutOf(all, year) {
  const e = all && !Array.isArray(all) ? all[year] : null;      // anything that holds no entry for the year gives nothing below
  if (!e) return null;
  const categories = Array.isArray(e.categories) ? e.categories.filter((c) => typeof c === 'string' && c.trim()).map((c) => c.trim()) : [];
  const n = e.no_code;
  const noCode = n && Number.isInteger(n.products) && n.products >= 0 && Number.isFinite(n.value) ? { products: n.products, value: n.value } : null;
  return categories.length || noCode ? { categories, noCode } : null;
}

export function buildModel(file) {
  if (!file || file.format !== 1 || file.page !== 'sales') throw new Error('This is not a sales file the page can read.');
  for (const [table, cols] of Object.entries(COLUMNS)) {
    const t = file[table];
    if (!t) throw new Error(`The sales file has no "${table}" part.`);
    for (const c of cols) if (!Array.isArray(t[c]) || t[c].length !== t.ym.length) throw new Error(`The sales file is damaged: ${table}.${c}.`);
  }
  const companyOf = merger(file.products.map((p) => p[2]), NO_COMPANY), lineOf = merger(file.products.map((p) => p[3]), NO_LINE);
  const products = file.products.map(([code, name, company, line]) => ({ code: String(code), name: name || String(code), company: companyOf(company), line: lineOf(line) }));
  const provinces = file.provinces.map((p) => p || NO_PROVINCE);
  const [y, m, d] = String(file.sales_through).split('-').map(Number);
  if (!y || !m || !d) throw new Error('The sales file does not say up to which day it runs.');
  // A product "has a target" in a year when the targets of that year name it. The file can hold the targets of several years
  // (each year under its own latest version): a product whose first target is next year's has none this year.
  const targetedIn = new Map(), noTargets = new Uint8Array(products.length);
  const used = new Uint8Array(products.length);            // products that appear in a sale or a target: the list itself can hold many more
  const usedProv = new Uint8Array(provinces.length);
  for (const i of file.sales.prod) used[i] = 1;
  for (const i of file.sales.prov) usedProv[i] = 1;
  for (let i = 0; i < file.targets.ym.length; i++) {
    const year = Math.floor(file.targets.ym[i] / 100), prod = file.targets.prod[i];
    let flags = targetedIn.get(year);
    if (!flags) targetedIn.set(year, flags = new Uint8Array(products.length));
    flags[prod] = 1;
    if (year > y) continue;                                // the targets of a year that has not begun change nothing on the page yet
    used[prod] = 1; usedProv[file.targets.prov[i]] = 1;
  }
  const geoOf = provinces.map(geoOfProvince);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const years = new Set([y]);
  for (const ym of file.sales.ym) years.add(Math.floor(ym / 100));
  for (const ym of file.targets.ym) years.add(Math.floor(ym / 100));
  const full = (t, c) => Array.isArray(t[c]) && t[c].length === t.ym.length;
  const lines = new Set(products.filter((_, i) => used[i]).map((p) => p.line));
  const geos = new Set(geoOf.filter((g, i) => usedProv[i] && g !== NO_GEO));
  return {
    products, provinces, geoOf,
    targeted: (year) => targetedIn.get(year) ?? noTargets,      // product -> 1 when the targets of that year name it
    sales: file.sales, targets: file.targets,
    through: { y, m, d, complete: d >= lastDay },
    years: [...years].filter((v) => v >= FIRST_YEAR && v <= y).sort(),
    hasUnits: full(file.sales, 'units') && full(file.targets, 'units'),
    // a file that holds the free units is of dashboard cell version 10 on, which also leaves the free goods bills and the samples out of the
    // sales: the pages say so under their figures
    billsOut: full(file.sales, 'foc'),
    // a breakdown with a single row says nothing: someone with one company line starts on its companies, someone in one Geo gets no Geo choice
    dims: DIMS.filter((dim) => (dim !== 'line' || lines.size > 1) && (dim !== 'geo' || geos.size > 1)),
    geos: ['BGD', 'KRG'].filter((g) => geos.has(g)),
    // the name of the target version: of each year where the file says so (dashboard cell version 8 on), else the one name of the file
    targetVersionOf: (year) => (file.target_versions && typeof file.target_versions === 'object' ? file.target_versions[year] ?? null : file.target_version || null),
    leftOutOf: (year) => leftOutOf(file.targets_left_out, year),
    fullAccess: Boolean(file.full_access),
    builtAt: file.built_at || null,
  };
}

export const monthsOfQuarter = (q) => [q * 3 - 2, q * 3 - 1, q * 3];
// The months a page shows of a year: the year so far, or the months chosen among those that have begun.
// period: a list of months ([3, 6] is March and June; an empty list is the year so far); one month as a number and a quarter as
// 'Q1'..'Q4' are accepted as short forms. through: { y, m, complete }, the last day the figures run to.
export function periodOf(through, year, period) {
  const lastM = year === through.y ? through.m : (year < through.y ? 12 : 0);    // last month that has begun
  const partialM = year === through.y && !through.complete ? through.m : 0;       // the month that is still running
  const asked = Array.isArray(period) ? period
    : typeof period === 'string' && /^Q[1-4]$/.test(period) ? monthsOfQuarter(Number(period[1]))
    : Number.isInteger(period) ? [period] : [];
  const picks = [...new Set(asked.filter((m) => Number.isInteger(m) && m >= 1 && m <= lastM))].sort((a, b) => a - b);    // only months that have begun
  // for the wording: the choice is "a month" when it is one month, "a quarter" when it is exactly the months of one quarter that have begun
  const quartersPicked = [1, 2, 3, 4].map((q) => { const begun = monthsOfQuarter(q).filter((m) => m <= lastM); return begun.length > 0 && begun.every((m) => picks.includes(m)); });
  return {
    lastM, partialM, picks, quartersPicked,
    inPeriod: (m) => m <= lastM && (picks.length ? picks.includes(m) : true),
    month: picks.length === 1 ? picks[0] : 0,
    quarter: [1, 2, 3, 4].find((q) => quartersPicked[q - 1] && picks.length === monthsOfQuarter(q).filter((m) => m <= lastM).length) ?? 0,
  };
}
// Choosing the period, one click at a time. Both give back a new list and leave the old one alone; lastM is the last month that has begun.
// A month joins the chosen months, or leaves them if it is already in.
export function toggleMonth(picks, m, lastM) {
  if (!Number.isInteger(m) || m < 1 || m > lastM) return [...picks];
  return (picks.includes(m) ? picks.filter((x) => x !== m) : [...picks, m]).sort((a, b) => a - b);
}
// A quarter stands for its months that have begun: they all join, or all leave if every one of them is already in.
export function toggleQuarter(picks, q, lastM) {
  const begun = monthsOfQuarter(q).filter((m) => m <= lastM);
  if (!begun.length) return [...picks];
  return (begun.every((m) => picks.includes(m)) ? picks.filter((m) => !begun.includes(m)) : [...new Set([...picks, ...begun])]).sort((a, b) => a - b);
}

// ---- the filter: everything a page can be narrowed to by name
// For each kind a list of { key, label, sub, code, size }: the key is the one the page's view takes in sel, the label and the second
// line are the words the page shows for it, the code is searched but not shown. The largest come first (size: the latest year's net
// sales here, the orders or the stock on the other pages), then the names in order. A kind with fewer than two names is not
// offered: there is nothing to choose. Geo has its own choice on every page and is not listed. The kinds stand in the order people
// look for them: a product or an employee first.
// combos: what the data holds together, one entry per combination that occurs (a product in a province, an employee's order of a
// product ...), as one list of keys per kind, all of the same length; null where a row says nothing about a kind. From these the
// filter tells which names go together with what is already selected, and the page tells when a selection can hold nothing.
export const SALES_FILTER = ['product', 'company', 'line', 'province'];
export const orderOptions = (list) => list.sort((a, b) => (b.size - a.size) || a.label.localeCompare(b.label) || String(a.key).localeCompare(String(b.key)));
// names that several rows share (a company line, a company): one entry each, with the sizes added up
export function namedOptions(pairs) {
  const sizes = new Map();
  for (const [name, size] of pairs) sizes.set(name, (sizes.get(name) ?? 0) + size);
  return orderOptions([...sizes].map(([key, size]) => ({ key, label: key, sub: '', code: '', size })));
}
export const offered = (order, lists, combos) => ({ kinds: order.filter((kind) => lists[kind].length > 1), lists, combos });
// The lists are an extra: a file they cannot be made from still gives its page, without a filter. Worked out once, kept with the model.
export const NO_OPTIONS = { kinds: [], lists: {}, combos: {} };
export function optionsOf(M, make) {
  if (!M.options) { try { M.options = make(); } catch { M.options = NO_OPTIONS; } }
  return M.options;
}

// What goes together with a selection. sel: { <kind>: keys }, as a page's view gives it (kinds the combos do not know are left out).
//   inside[kind]: the keys of that kind that the data holds together with what is selected of the other kinds,
//   any: whether anything in the data is inside the whole selection. A selection of one kind alone always holds something.
export function together(options, sel = {}) {
  const C = options.combos, kinds = Object.keys(C), n = kinds.length ? C[kinds[0]].length : 0;
  const wanted = kinds.map((k) => new Set((sel[k] ?? []).map(String))), inside = kinds.map(() => new Set());
  let any = false;
  for (let i = 0; i < n; i++) {
    let fails = 0, which = -1;
    for (let k = 0; k < kinds.length; k++) if (wanted[k].size && !wanted[k].has(C[kinds[k]][i])) { fails++; which = k; }
    if (fails === 0) { any = true; for (let k = 0; k < kinds.length; k++) if (C[kinds[k]][i] !== null) inside[k].add(C[kinds[k]][i]); }
    else if (fails === 1 && C[kinds[which]][i] !== null) inside[which].add(C[kinds[which]][i]);      // outside only by its own kind: it goes with the rest
  }
  return { inside: Object.fromEntries(kinds.map((k, j) => [k, inside[j]])), any: any || wanted.every((w) => !w.size) };
}
// A selection that cannot hold anything: names of two kinds or more that the data never holds together.
export const cannotBe = (options, sel) => Object.keys(options.combos).filter((k) => (sel[k] ?? []).length).length > 1 && !together(options, sel).any;

export const salesOptions = (M) => optionsOf(M, () => {
  const S = M.sales, T = M.targets, year = M.years.at(-1) ?? M.through.y, begun = (ym) => Math.floor(ym / 100) <= M.through.y;      // a year that has not begun is not searched yet
  const prodSize = new Float64Array(M.products.length), provSize = new Float64Array(M.provinces.length);
  const usedProd = new Uint8Array(M.products.length), usedProv = new Uint8Array(M.provinces.length);
  for (let i = 0; i < S.ym.length; i++) {
    usedProd[S.prod[i]] = 1; usedProv[S.prov[i]] = 1;
    if (Math.floor(S.ym[i] / 100) === year) { prodSize[S.prod[i]] += S.value[i] ?? 0; provSize[S.prov[i]] += S.value[i] ?? 0; }
  }
  for (let i = 0; i < T.ym.length; i++) if (begun(T.ym[i])) { usedProd[T.prod[i]] = 1; usedProv[T.prov[i]] = 1; }
  const prods = [...usedProd.keys()].filter((i) => usedProd[i]), provs = [...usedProv.keys()].filter((i) => usedProv[i]);
  // a product in a province: every pair that a sale or a target names
  const pairs = new Set(), combos = { product: [], company: [], line: [], province: [] };
  for (const t of [S, T]) for (let i = 0; i < t.ym.length; i++) {
    const pair = t.prod[i] * M.provinces.length + t.prov[i];
    if (pairs.has(pair) || !begun(t.ym[i])) continue;
    pairs.add(pair);
    combos.product.push(String(t.prod[i])); combos.company.push(M.products[t.prod[i]].company); combos.line.push(M.products[t.prod[i]].line); combos.province.push(String(t.prov[i]));
  }
  return offered(SALES_FILTER, {
    line: namedOptions(prods.map((i) => [M.products[i].line, prodSize[i]])),
    company: namedOptions(prods.map((i) => [M.products[i].company, prodSize[i]])),
    province: orderOptions(provs.map((i) => ({ key: String(i), label: M.provinces[i], sub: M.geoOf[i] === NO_GEO ? '' : M.geoOf[i], code: '', size: provSize[i] }))),
    product: orderOptions(prods.map((i) => ({ key: String(i), label: M.products[i].name, sub: M.products[i].company === NO_COMPANY ? '' : M.products[i].company, code: M.products[i].code, size: prodSize[i] }))),
  }, combos);
});

const cell = () => ({ acAll: 0, acT: 0, py: 0, pl: 0 });
const sumCells = (cells) => { const out = cell(); for (const c of cells) for (const f of FIELDS) out[f] += c[f]; return out; };

// state: {
//   year, cmp: 'PL' | 'PY',
//   period: the months chosen, as a list ([3, 6] is March and June); an empty list or 0 is the year so far.
//           One month as a number and a quarter as 'Q1'..'Q4' are accepted as short forms,
//   measure: 'value' | 'units',
//   by: one of DIMS, the breakdown shown,
//   sel: { line: [], company: [], geo: [], province: [], product: [] }, what is selected; several of each can be,
//   shown: { <dim>: how many rows of that breakdown are listed },
//   matrix: true for the table view: every row month by month, with its quarters and the year,
//   fig: which figure the table shows: 'ac', 'ref' (plan or last year), 'd' (the variance) or 'p' (the variance in percent)
// }
// Keys: a line or company by its name, a Geo by BGD or KRG, a province and a product by their position in the file's lists, as text.
export function computeView(M, state = {}) {
  const year = state.year;
  const { lastM, partialM, picks, inPeriod, quartersPicked, month, quarter } = periodOf(M.through, year, state.period);
  const measure = state.measure === 'units' && M.hasUnits ? 'units' : 'value';
  const cmp = state.cmp === 'PY' ? 'PY' : 'PL';
  const by = M.dims.includes(state.by) ? state.by : M.dims[0];

  // what is selected, reduced to keys that exist
  const known = {
    line: (k) => M.products.some((p) => p.line === k), company: (k) => M.products.some((p) => p.company === k),
    geo: (k) => M.geoOf.includes(k), province: (k) => /^\d+$/.test(k) && Number(k) < M.provinces.length, product: (k) => /^\d+$/.test(k) && Number(k) < M.products.length,
  };
  const sel = {};
  for (const dim of DIMS) sel[dim] = new Set((Array.isArray(state.sel?.[dim]) ? state.sel[dim] : []).map(String).filter(known[dim]));
  const keyOfProduct = { line: (i) => M.products[i].line, company: (i) => M.products[i].company, product: (i) => String(i) };
  const keyOfPlace = { geo: (i) => M.geoOf[i], province: (i) => String(i) };
  // per product and per place: how many of the selections it fails, and whether it fails the one of the breakdown shown
  const failsProd = new Uint8Array(M.products.length), ownProd = new Uint8Array(M.products.length);
  for (let i = 0; i < M.products.length; i++) for (const dim of OF_PRODUCT) {
    if (sel[dim].size && !sel[dim].has(keyOfProduct[dim](i))) { failsProd[i]++; if (dim === by) ownProd[i] = 1; }
  }
  const failsPlace = new Uint8Array(M.provinces.length), ownPlace = new Uint8Array(M.provinces.length);
  for (let i = 0; i < M.provinces.length; i++) for (const dim of ['geo', 'province']) {
    if (sel[dim].size && !sel[dim].has(keyOfPlace[dim](i))) { failsPlace[i]++; if (dim === by) ownPlace[i] = 1; }
  }
  const rowKey = OF_PRODUCT.includes(by) ? (prov, prod) => keyOfProduct[by](prod) : (prov) => keyOfPlace[by](prov);

  const months = Array.from({ length: 12 }, cell);
  const total = cell();
  const rows = new Map(), grid = new Map();
  let anyPL = false, anyPY = false;

  const add = (prov, prod, m, field, v) => {
    const fails = failsProd[prod] + failsPlace[prov];
    if (fails === 0) {
      months[m - 1][field] += v;
      if (inPeriod(m)) total[field] += v;
    }
    // the breakdown keeps every other selection but not its own, so the rows that are not selected stay in view
    if (fails === 0 || (fails === 1 && (ownProd[prod] || ownPlace[prov]))) {
      const k = rowKey(prov, prod);
      if (inPeriod(m)) { let c = rows.get(k); if (!c) rows.set(k, c = cell()); c[field] += v; }
      if (state.matrix) { let g = grid.get(k); if (!g) grid.set(k, g = Array.from({ length: 12 }, cell)); g[m - 1][field] += v; }
    }
  };

  const S = M.sales, SV = measure === 'units' ? S.units : S.value, hasTarget = M.targeted(year);
  const tdAll = measure === 'units' ? S.units_td : S.value_td, td = Array.isArray(tdAll) && tdAll.length === S.ym.length ? tdAll : null;
  for (let i = 0; i < S.ym.length; i++) {
    const y = Math.floor(S.ym[i] / 100), m = S.ym[i] % 100, prod = S.prod[i], v = SV[i] ?? 0;
    if (y === year) {
      if (m > lastM) continue;
      add(S.prov[i], prod, m, 'acAll', v);
      if (hasTarget[prod]) add(S.prov[i], prod, m, 'acT', v);
    } else if (y === year - 1) {
      anyPY = true;
      // last year is counted to the same day for the month that is still running
      add(S.prov[i], prod, m, 'py', m === partialM && td ? (td[i] ?? 0) : v);
    }
  }
  const T = M.targets, TV = measure === 'units' ? T.units : T.value;
  for (let i = 0; i < T.ym.length; i++) {
    if (Math.floor(T.ym[i] / 100) !== year) continue;
    anyPL = true;
    add(T.prov[i], T.prod[i], T.ym[i] % 100, 'pl', TV[i] ?? 0);
  }

  // A plan of nothing is "no target", not a plan that was beaten: such a row gets no plan and no variance.
  // Its sales still count in the totals against the plan, as they do in the connector.
  const none = (c) => cmp === 'PL' && anyPL && Math.abs(c.pl) < 0.5;
  const pick = (c, future = false) => ({
    ac: future ? null : (cmp === 'PL' ? c.acT : c.acAll),
    ref: cmp === 'PL' ? (anyPL && !none(c) ? c.pl : null) : (anyPY ? c.py : null),
    noTarget: none(c),
    all: future ? null : c.acAll,          // sales of all products, with or without a target
  });

  // A quarter is added up over its months that have begun; one that has not begun at all shows its plan (or last year) only.
  const quarterOf = (cells, q) => {
    const all3 = [q * 3 - 2, q * 3 - 1, q * 3], begun = all3.filter((m) => m <= lastM), future = begun.length === 0, ms = future ? all3 : begun;
    return { q, future, from: ms[0], to: ms.at(-1), whole: begun.length === 3, partial: begun.includes(partialM), ...pick(sumCells(ms.map((m) => cells[m - 1])), future) };
  };
  const yearOf = (cells) => ({ future: lastM === 0, ...pick(sumCells(cells.slice(0, lastM)), lastM === 0) });
  const monthsOf = (cells) => cells.map((c, i) => ({ m: i + 1, future: i + 1 > lastM, partial: i + 1 === partialM, ...pick(c, i + 1 > lastM) }));

  const label = {
    line: (k) => ({ label: k, sub: '' }), company: (k) => ({ label: k, sub: '' }), geo: (k) => ({ label: k, sub: '' }),
    province: (k) => ({ label: M.provinces[k], sub: M.geoOf[k] === NO_GEO ? '' : M.geoOf[k] }),
    product: (k) => ({ label: M.products[k].name, sub: M.products[k].company }),
  };
  // The table shows the whole year whatever period is chosen, so there a row is measured by the year so far,
  // and a row whose only figures are a plan for months to come is listed too.
  const later = (key) => Math.abs(pick(sumCells(grid.get(key))).ref ?? 0) > 0.5;
  const source = state.matrix ? [...grid.entries()].map(([key, cells]) => [key, sumCells(cells.slice(0, lastM))]) : [...rows.entries()];
  const every = source
    .map(([key, c]) => ({ key, ...label[by](key), ...pick(c), selected: sel[by].has(key) }))
    .filter((r) => r.selected || Math.abs(r.ac) > 0.5 || Math.abs(r.ref ?? 0) > 0.5 || (state.matrix && later(r.key)))
    .sort((a, b) => (b.ac - a.ac) || ((b.ref ?? 0) - (a.ref ?? 0)) || a.label.localeCompare(b.label));
  // The largest rows by name, the rest together as one line. A selected row always stays on the list.
  const asked = Number(state.shown?.[by]), want = asked > PAGE_ROWS ? asked : PAGE_ROWS;
  let listed = every.filter((r, i) => i < want || r.selected);
  if (every.length - listed.length === 1) listed = every;              // "other (1)" would only hide a name
  const rest = every.filter((r) => !listed.includes(r));
  const nouns = { line: 'company lines', company: 'companies', geo: 'Geo', province: 'provinces', product: 'products' };
  const other = rest.length ? {
    key: null, label: `Other ${nouns[by]} (${rest.length})`, sub: '', selected: false, noTarget: rest.every((r) => r.noTarget),
    ac: rest.reduce((a, r) => a + r.ac, 0), ref: rest.some((r) => r.ref !== null) ? rest.reduce((a, r) => a + (r.ref ?? 0), 0) : null,
    all: rest.reduce((a, r) => a + r.all, 0),
  } : null;

  let matrix = null;
  if (state.matrix) {
    const line = (r, cells) => ({ ...r, months: monthsOf(cells), quarters: [1, 2, 3, 4].map((q) => quarterOf(cells, q)), year: yearOf(cells) });
    const restCells = Array.from({ length: 12 }, (_, i) => sumCells(rest.map((r) => grid.get(r.key)[i])));
    matrix = {
      rows: listed.map((r) => line(r, grid.get(r.key) ?? Array.from({ length: 12 }, cell))), other: other ? line(other, restCells) : null,
      // the last line: everything that is selected, which is everything when nothing is
      total: { months: monthsOf(months), quarters: [1, 2, 3, 4].map((q) => quarterOf(months, q)), year: yearOf(months) },
    };
  }

  return {
    year, cmp, measure, by, picks, quartersPicked, month, quarter, lastM, partialM, tdDay: M.through.d, through: M.through,
    years: M.years, dims: M.dims, geos: M.geos, hasUnits: M.hasUnits, hasPL: anyPL, hasPY: anyPY,
    pyWholeMonth: Boolean(partialM) && anyPY && !td,      // the file cannot count last year to the same day in this measure
    targetVersion: M.targetVersionOf(year), nTargeted: hasTarget.reduce((a, b) => a + b, 0), leftOut: M.leftOutOf(year), fullAccess: M.fullAccess, builtAt: M.builtAt, billsOut: M.billsOut,
    months: monthsOf(months), quarters: [1, 2, 3, 4].map((q) => quarterOf(months, q)), yearRow: yearOf(months),
    totals: { acAll: total.acAll, acT: total.acT, py: anyPY ? total.py : null, pl: anyPL ? total.pl : null, untargeted: total.acAll - total.acT, noTarget: anyPL && Math.abs(total.pl) < 0.5 },
    empty: M.sales.ym.length === 0 && M.targets.ym.length === 0,
    dim: { name: by, noun: nouns[by], rows: listed, other, total: every.length, hidden: rest.length, opened: want > PAGE_ROWS && every.length > PAGE_ROWS },
    matrix, fig: ['ac', 'ref', 'd', 'p'].includes(state.fig) ? state.fig : 'ac',
    picked: DIMS.flatMap((dim) => [...sel[dim]].map((key) => ({ dim, key, label: label[dim](key).label }))),
    sel: Object.fromEntries(DIMS.map((dim) => [dim, [...sel[dim]]])),
    finds: salesOptions(M).kinds,          // what the filter can be searched for
    conflict: cannotBe(salesOptions(M), Object.fromEntries(DIMS.map((dim) => [dim, [...sel[dim]]]))),      // names selected that the data never holds together
  };
}
