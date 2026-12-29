// The liquidation model: turns a person's liquidation file into the numbers the Liquidation page shows.
// Pure functions, no page and no network, so they can be tested by themselves (dev/test-liq.mjs).
//
// The file (see DATA.md) has one fact table of orders and one of targets:
//   orders[ym, prov, prod, emp, src, line] -> value (IQD), value_td (the part of value on days 1..td_day of the month)
//   targets[ym, emp]                       -> value (the employee's liquidation target of that month, IQD)
// Which orders count, which employee and which company line an order belongs to is decided where the file is written.
// The page only adds up. A target belongs to an employee and a month, and through the employee to a company line:
// it cannot be split by province, product or source.
import { NO_GEO, NO_LINE, NO_PROVINCE, PAGE_ROWS, cannotBe, geoOfProvince, merger, monthsOfQuarter, namedOptions, offered, optionsOf, orderOptions } from './model.js?v=20261229e';

export const LIQ_FIRST_YEAR = 2026;      // the page starts here: orders of 2025 are out of its scope
export const NO_EMPLOYEE = '(no rep on the order)';
// What the figures can be broken down by, and selected in.
export const LIQ_DIMS = ['line', 'employee', 'geo', 'province', 'product', 'source'];
const OF_TARGET = ['line', 'employee'];  // what a target can be broken down by, and narrowed by
const FIELDS = ['acAll', 'acT', 'py', 'pl'];
const COLUMNS = { orders: ['ym', 'prov', 'prod', 'emp', 'src', 'line', 'value'], targets: ['ym', 'emp', 'value'] };
const HAS = 0.5;                         // a target of nothing is "no target"

export function buildLiqModel(file) {
  if (!file || file.format !== 1 || file.page !== 'liquidation') throw new Error('This is not a liquidation file the page can read.');
  for (const [table, cols] of Object.entries(COLUMNS)) {
    const t = file[table];
    if (!t) throw new Error(`The liquidation file has no "${table}" part.`);
    for (const c of cols) if (!Array.isArray(t[c]) || t[c].length !== t.ym.length) throw new Error(`The liquidation file is damaged: ${table}.${c}.`);
  }
  for (const list of ['provinces', 'sources', 'lines', 'products', 'employees']) if (!Array.isArray(file[list])) throw new Error(`The liquidation file is damaged: ${list}.`);
  const O = file.orders, T = file.targets;
  // one line can be written with different capitals: such spellings are one line, shown the way most order lines carry it
  const lineOf = merger([...O.line.map((i) => file.lines[i]), ...file.employees.map((e) => file.lines[e[2]])], NO_LINE);
  const lineNames = file.lines.map(lineOf);
  const provinces = file.provinces.map((p) => p || NO_PROVINCE), geoOf = provinces.map(geoOfProvince);
  const products = file.products.map(([code, name, company]) => ({ code: String(code), name: name || String(code) || '(no product code)', company: company || '' }));
  const employees = file.employees.map(([key, name, line, team]) => ({ key: String(key), name: name || String(key), line: lineNames[line] ?? NO_LINE, team: team || '' }));
  const [y, m, d] = String(file.through).split('-').map(Number);
  if (!y || !m || !d) throw new Error('The liquidation file does not say up to which day it runs.');
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();

  const target = new Map();                // month and employee -> target
  const targetMonths = new Map();          // year -> the months that have a target
  for (let i = 0; i < T.ym.length; i++) {
    const k = T.ym[i] * 100000 + T.emp[i];
    target.set(k, (target.get(k) ?? 0) + (T.value[i] ?? 0));
  }
  for (const [k, v] of target) {
    if (!(v > HAS)) continue;
    const ym = Math.floor(k / 100000), yy = Math.floor(ym / 100);
    if (!targetMonths.has(yy)) targetMonths.set(yy, new Set());
    targetMonths.get(yy).add(ym % 100);
  }
  const years = new Set([y]), orderYears = new Set();
  for (const ym of O.ym) { years.add(Math.floor(ym / 100)); orderYears.add(Math.floor(ym / 100)); }
  for (const ym of T.ym) years.add(Math.floor(ym / 100));

  const usedLine = new Set(O.line.map((i) => lineNames[i])), usedProv = new Uint8Array(provinces.length), usedSrc = new Set(O.src), usedEmp = new Set();
  for (const i of O.prov) usedProv[i] = 1;
  for (const e of O.emp) if (e >= 0) usedEmp.add(e);
  for (const k of target.keys()) { const e = k % 100000; usedEmp.add(e); usedLine.add(employees[e].line); }
  const geos = new Set(geoOf.filter((g, i) => usedProv[i] && g !== NO_GEO));
  return {
    provinces, geoOf, products, employees, lineNames, sources: file.sources.map(String),
    orders: O, target, targetMonths, orderYears,
    through: { y, m, d, complete: d >= lastDay },
    years: [...years].filter((v) => v >= LIQ_FIRST_YEAR && v <= y).sort(),
    lines: [...usedLine],
    // a breakdown with a single row says nothing: it is not offered
    dims: LIQ_DIMS.filter((dim) => (dim !== 'line' || usedLine.size > 1) && (dim !== 'geo' || geos.size > 1) && (dim !== 'employee' || usedEmp.size > 0) && (dim !== 'source' || usedSrc.size > 1)),
    geos: ['BGD', 'KRG'].filter((g) => geos.has(g)),
    fullAccess: Boolean(file.full_access),
    builtAt: file.built_at || null,
    empty: O.ym.length === 0 && T.ym.length === 0,
  };
}

// What the filter of this page can be searched for (see salesOptions in model.js). The size is the value ordered in the latest year.
// An employee is listed when an order or a target names them; the orders that carry no rep are one entry of their own.
export const LIQ_FILTER = ['employee', 'product', 'line', 'province', 'source'];
export const liqOptions = (M) => optionsOf(M, () => {
  const O = M.orders, year = M.years.at(-1) ?? M.through.y, n = O.ym.length;
  const size = { line: new Map(), employee: new Map(), province: new Map(), product: new Map(), source: new Map() };
  const add = (map, key, v) => map.set(key, (map.get(key) ?? 0) + v);
  // what an order holds together: its line, its employee, its province, its product and its source. A target holds an employee and
  // the employee's line together and says nothing about the rest.
  const seen = new Set(), combos = { employee: [], product: [], line: [], province: [], source: [] };
  const combo = (line, emp, prov, prod, src) => {
    const id = `${line}|${emp}|${prov}|${prod}|${src}`;
    if (seen.has(id)) return;
    seen.add(id);
    combos.line.push(line); combos.employee.push(String(emp)); combos.province.push(prov === null ? null : String(prov)); combos.product.push(prod === null ? null : String(prod)); combos.source.push(src);
  };
  for (let i = 0; i < n; i++) {
    const v = Math.floor(O.ym[i] / 100) === year ? (O.value[i] ?? 0) : 0, e = O.emp[i] >= 0 ? O.emp[i] : -1;
    add(size.line, M.lineNames[O.line[i]], v); add(size.employee, e, v);
    add(size.province, O.prov[i], v); add(size.product, O.prod[i], v); add(size.source, M.sources[O.src[i]], v);
    combo(M.lineNames[O.line[i]], e, O.prov[i], O.prod[i], M.sources[O.src[i]]);
  }
  for (const k of M.target.keys()) { const e = k % 100000; add(size.employee, e, 0); add(size.line, M.employees[e].line, 0); combo(M.employees[e].line, e, null, null, null); }
  return offered(LIQ_FILTER, {
    line: namedOptions([...size.line]),
    employee: orderOptions([...size.employee].map(([e, s]) => (e < 0 ? { key: '-1', label: NO_EMPLOYEE, sub: '', code: '', size: s }
      : { key: String(e), label: M.employees[e].name, sub: M.employees[e].line === NO_LINE ? '' : M.employees[e].line, code: M.employees[e].key, size: s }))),
    province: orderOptions([...size.province].map(([p, s]) => ({ key: String(p), label: M.provinces[p], sub: M.geoOf[p] === NO_GEO ? '' : M.geoOf[p], code: '', size: s }))),
    product: orderOptions([...size.product].map(([p, s]) => ({ key: String(p), label: M.products[p].name, sub: M.products[p].company, code: M.products[p].code, size: s }))),
    source: namedOptions([...size.source]),
  }, combos);
});

const cell = () => ({ acAll: 0, acT: 0, py: 0, pl: 0 });
const sumCells = (cells) => { const out = cell(); for (const c of cells) for (const f of FIELDS) out[f] += c[f]; return out; };

// state: {
//   year,
//   cmp: 'NO' (the liquidation by itself), 'PL' (the employees who have a target, against it) or 'PY' (against last year),
//   period: the months chosen, as a list; an empty list or 0 is the year so far. One month as a number and 'Q1'..'Q4' are short forms,
//   by: one of LIQ_DIMS, the breakdown shown,
//   sel: { line: [], employee: [], geo: [], province: [], product: [], source: [] },
//   shown: { <dim>: how many rows of that breakdown are listed },
//   matrix: true for the table view, fig: the figure the table shows: 'ac', 'ref', 'd' or 'p'
// }
// Keys: a line and a source by name, a Geo by BGD or KRG; an employee, a province and a product by their position in the file's lists,
// as text; '-1' stands for the orders that carry no employee.
export function computeLiqView(M, state = {}) {
  const year = state.year;
  const lastM = year === M.through.y ? M.through.m : (year < M.through.y ? 12 : 0);
  const partialM = year === M.through.y && !M.through.complete ? M.through.m : 0;
  const period = Array.isArray(state.period) ? state.period
    : typeof state.period === 'string' && /^Q[1-4]$/.test(state.period) ? monthsOfQuarter(Number(state.period[1]))
    : Number.isInteger(state.period) ? [state.period] : [];
  const picks = [...new Set(period.filter((m) => Number.isInteger(m) && m >= 1 && m <= lastM))].sort((a, b) => a - b);
  const inPeriod = (m) => m <= lastM && (picks.length ? picks.includes(m) : true);
  const quartersPicked = [1, 2, 3, 4].map((q) => { const begun = monthsOfQuarter(q).filter((m) => m <= lastM); return begun.length > 0 && begun.every((m) => picks.includes(m)); });
  const month = picks.length === 1 ? picks[0] : 0;
  const quarter = [1, 2, 3, 4].find((q) => quartersPicked[q - 1] && picks.length === monthsOfQuarter(q).filter((m) => m <= lastM).length) ?? 0;

  // what there is to compare with in this year: targets, and a year before that is inside the page's scope
  const anyPL = M.targetMonths.has(year), anyPY = year - 1 >= LIQ_FIRST_YEAR && M.orderYears.has(year - 1);
  const cmps = ['NO', ...(anyPL ? ['PL'] : []), ...(anyPY ? ['PY'] : [])];
  const cmp = cmps.includes(state.cmp) ? state.cmp : 'NO';
  const dims = cmp === 'PL' ? M.dims.filter((dim) => OF_TARGET.includes(dim)) : M.dims;
  const by = dims.includes(state.by) ? state.by : dims[0];

  const known = {
    line: (k) => M.lines.includes(k), employee: (k) => k === '-1' || (/^\d+$/.test(k) && Number(k) < M.employees.length), geo: (k) => M.geoOf.includes(k),
    province: (k) => /^\d+$/.test(k) && Number(k) < M.provinces.length, product: (k) => /^\d+$/.test(k) && Number(k) < M.products.length, source: (k) => M.sources.includes(k),
  };
  const sel = {};
  for (const dim of LIQ_DIMS) sel[dim] = new Set((Array.isArray(state.sel?.[dim]) ? state.sel[dim] : []).map(String).filter(known[dim]));
  // a target cannot be narrowed to a province, product or source: with such a selection the target side is not shown
  const blocked = cmp === 'PL' && LIQ_DIMS.some((dim) => !OF_TARGET.includes(dim) && sel[dim].size > 0);

  const months = Array.from({ length: 12 }, cell), total = cell();
  const rows = new Map(), grid = new Map();
  const withTarget = new Set();            // the employees who have a target in the period, within what is selected
  // keys: the six of an order row, or the two of a target row (the others are null and fail nothing)
  const add = (keys, m, field, v) => {
    let fails = 0, own = false;
    for (const dim of LIQ_DIMS) {
      if (keys[dim] !== null && sel[dim].size && !sel[dim].has(keys[dim])) { fails++; if (dim === by) own = true; }
    }
    if (fails === 0) {
      months[m - 1][field] += v;
      if (inPeriod(m)) { total[field] += v; if (field === 'pl') withTarget.add(keys.employee); }
    }
    // the breakdown keeps every other selection but not its own, so the rows that are not selected stay in view
    if (fails === 0 || (fails === 1 && own)) {
      const k = keys[by];
      if (k === null) return;
      if (inPeriod(m)) { let c = rows.get(k); if (!c) rows.set(k, c = cell()); c[field] += v; }
      if (state.matrix) { let g = grid.get(k); if (!g) grid.set(k, g = Array.from({ length: 12 }, cell)); g[m - 1][field] += v; }
    }
  };

  const O = M.orders, td = Array.isArray(O.value_td) && O.value_td.length === O.ym.length ? O.value_td : null;
  for (let i = 0; i < O.ym.length; i++) {
    const y = Math.floor(O.ym[i] / 100), m = O.ym[i] % 100;
    if (y !== year && y !== year - 1) continue;
    if (y === year && m > lastM) continue;
    if (y === year - 1 && !anyPY) continue;
    const e = O.emp[i], v = O.value[i] ?? 0;
    const keys = { line: M.lineNames[O.line[i]], employee: String(e), geo: M.geoOf[O.prov[i]], province: String(O.prov[i]), product: String(O.prod[i]), source: M.sources[O.src[i]] };
    if (y === year) {
      add(keys, m, 'acAll', v);
      if (e >= 0 && M.target.get(O.ym[i] * 100000 + e) > HAS) add(keys, m, 'acT', v);
    } else add(keys, m, 'py', m === partialM && td ? (td[i] ?? 0) : v);      // last year is counted to the same day for the month that is still running
  }
  for (const [k, v] of M.target) {
    const ym = Math.floor(k / 100000), e = k % 100000;
    if (Math.floor(ym / 100) !== year || !(v > HAS)) continue;
    add({ line: M.employees[e].line, employee: String(e), geo: null, province: null, product: null, source: null }, ym % 100, 'pl', v);
  }

  // Against the target only the employees who have one are counted, in the months they have it.
  // Where there is no target at all, nothing is compared: no bar, no variance, and the words "no target".
  const none = (c) => cmp === 'PL' && !blocked && !(c.pl > HAS);
  const pick = (c, future = false) => ({
    ac: future || none(c) ? null : (cmp === 'PL' ? c.acT : c.acAll),
    ref: cmp === 'PL' ? (blocked || none(c) ? null : c.pl) : (cmp === 'PY' ? c.py : null),
    noTarget: none(c),
    all: future ? null : c.acAll,          // every order that counts, with or without a target
  });
  const quarterOf = (cells, q) => {
    const all3 = monthsOfQuarter(q), begun = all3.filter((m) => m <= lastM), future = begun.length === 0, ms = future ? all3 : begun;
    return { q, future, from: ms[0], to: ms.at(-1), whole: begun.length === 3, partial: begun.includes(partialM), ...pick(sumCells(ms.map((m) => cells[m - 1])), future) };
  };
  const yearOf = (cells) => ({ future: lastM === 0, ...pick(sumCells(cells.slice(0, lastM)), lastM === 0) });
  const monthsOf = (cells) => cells.map((c, i) => ({ m: i + 1, future: i + 1 > lastM, partial: i + 1 === partialM, ...pick(c, i + 1 > lastM) }));

  const label = {
    line: (k) => ({ label: k, sub: '' }), geo: (k) => ({ label: k, sub: '' }), source: (k) => ({ label: k, sub: '' }),
    employee: (k) => (k === '-1' ? { label: NO_EMPLOYEE, sub: '' } : { label: M.employees[k].name, sub: M.employees[k].line === NO_LINE ? '' : M.employees[k].line }),
    province: (k) => ({ label: M.provinces[k], sub: M.geoOf[k] === NO_GEO ? '' : M.geoOf[k] }),
    product: (k) => ({ label: M.products[k].name, sub: M.products[k].company }),
  };
  const later = (key) => Math.abs(pick(sumCells(grid.get(key))).ref ?? 0) > HAS;
  const source = state.matrix ? [...grid.entries()].map(([key, cells]) => [key, sumCells(cells.slice(0, lastM))]) : [...rows.entries()];
  const every = source
    .map(([key, c]) => ({ key, ...label[by](key), ...pick(c), selected: sel[by].has(key) }))
    .filter((r) => r.selected || Math.abs(r.ac ?? 0) > HAS || Math.abs(r.ref ?? 0) > HAS || (state.matrix && later(r.key)))
    .sort((a, b) => ((b.ac ?? 0) - (a.ac ?? 0)) || ((b.ref ?? 0) - (a.ref ?? 0)) || a.label.localeCompare(b.label));
  const asked = Number(state.shown?.[by]), want = asked > PAGE_ROWS ? asked : PAGE_ROWS;
  let listed = every.filter((r, i) => i < want || r.selected);
  if (every.length - listed.length === 1) listed = every;
  const rest = every.filter((r) => !listed.includes(r));
  const nouns = { line: 'company lines', employee: 'employees', geo: 'Geo', province: 'provinces', product: 'products', source: 'sources' };
  const other = rest.length ? {
    key: null, label: `Other ${nouns[by]} (${rest.length})`, sub: '', selected: false, noTarget: rest.every((r) => r.noTarget),
    ac: rest.some((r) => r.ac !== null) ? rest.reduce((a, r) => a + (r.ac ?? 0), 0) : null,
    ref: rest.some((r) => r.ref !== null) ? rest.reduce((a, r) => a + (r.ref ?? 0), 0) : null,
    all: rest.reduce((a, r) => a + (r.all ?? 0), 0),
  } : null;

  let matrix = null;
  if (state.matrix) {
    const line = (r, cells) => ({ ...r, months: monthsOf(cells), quarters: [1, 2, 3, 4].map((q) => quarterOf(cells, q)), year: yearOf(cells) });
    const restCells = Array.from({ length: 12 }, (_, i) => sumCells(rest.map((r) => grid.get(r.key)[i])));
    matrix = {
      rows: listed.map((r) => line(r, grid.get(r.key) ?? Array.from({ length: 12 }, cell))), other: other ? line(other, restCells) : null,
      total: { months: monthsOf(months), quarters: [1, 2, 3, 4].map((q) => quarterOf(months, q)), year: yearOf(months) },
    };
  }

  const tMonths = [...(M.targetMonths.get(year) ?? [])].sort((a, b) => a - b);
  return {
    page: 'liquidation', year, cmp, cmps, measure: 'value', by, picks, quartersPicked, month, quarter, lastM, partialM, tdDay: M.through.d, through: M.through,
    years: M.years, dims, geos: M.geos, hasUnits: false, hasPL: anyPL, hasPY: anyPY, blocked, pyWholeMonth: Boolean(partialM) && cmp === 'PY' && !td,
    fullAccess: M.fullAccess, builtAt: M.builtAt, empty: M.empty,
    months: monthsOf(months), quarters: [1, 2, 3, 4].map((q) => quarterOf(months, q)), yearRow: yearOf(months),
    totals: {
      acAll: total.acAll, acT: total.acT, py: anyPY ? total.py : null, pl: anyPL && !blocked ? total.pl : null,
      noTarget: anyPL && !blocked && !(total.pl > HAS), withTarget: withTarget.size,
    },
    targetMonths: tMonths, targetInPeriod: tMonths.filter(inPeriod),
    dim: { name: by, noun: nouns[by], rows: listed, other, total: every.length, hidden: rest.length, opened: want > PAGE_ROWS && every.length > PAGE_ROWS },
    matrix, fig: ['ac', 'ref', 'd', 'p'].includes(state.fig) && (cmp !== 'NO' || state.fig === 'ac') ? state.fig : 'ac',
    picked: LIQ_DIMS.flatMap((dim) => [...sel[dim]].map((key) => ({ dim, key, label: label[dim](key).label }))),
    sel: Object.fromEntries(LIQ_DIMS.map((dim) => [dim, [...sel[dim]]])),
    finds: liqOptions(M).kinds,            // what the filter can be searched for
    conflict: cannotBe(liqOptions(M), Object.fromEntries(LIQ_DIMS.map((dim) => [dim, [...sel[dim]]]))),     // names selected that the data never holds together
    // the words the shared charts use for this page
    words: { title: 'Liquidation', all: ['all', 'orders'], allName: 'All orders' },
  };
}
