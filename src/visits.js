// The visits model: turns a person's visits file into the numbers the Visits page shows.
// Pure functions, no page and no network, so they can be tested by themselves (dev/test-visits.mjs).
//
// The file (see DATA.md) holds:
//   visits[month, rep, customer] -> n      how often the rep visited the customer in the month (one rep at one customer on one day is one visit)
//   customers[customer]          -> province, type (Doctor, Pharmacy ...), speciality. A customer is a number: no name, no id.
//   days[month, rep, province, type, speciality] -> the days of the month on which the rep visited such a customer, as a pattern of bits
//   targets[month, rep, kind]    -> the rep's call target of the month: main calls, pharmacy calls, or calls to doctors and pharmacies
// What is a visit, which rep and which customer it belongs to is decided where the file is written. The page counts three things:
//   visits                 they add up over everything;
//   customers visited      a customer counts once, however many reps came and however often: never added up over reps or months;
//   visits per rep and day visits over the days in the field. A day in the field is one rep on one day with at least one visit.
// A call target belongs to a rep, a month and a kind of call; a kind of call is held against the visits to its type of customer.
import { NO_GEO, NO_LINE, NO_PROVINCE, PAGE_ROWS, cannotBe, geoOfProvince, merger, monthsOfQuarter, namedOptions, offered, optionsOf, orderOptions } from './model.js?v=20270102a';

export const VISITS_FIRST_YEAR = 2026;   // the page starts here: the visits of 2025 are from the months in which the reps were still being brought in
export const NO_REP = '(no rep on the visit)';
export const NO_POSITION = '(no position)';
export const NO_TYPE = '(no customer type)';
export const NO_SPECIALITY = '(no speciality)';
// What the figures can be broken down by, and selected in. "call" is the kind of call of a target: it exists against the target only.
export const VISIT_DIMS = ['line', 'employee', 'position', 'call', 'geo', 'province', 'type', 'speciality'];
export const MEASURES = ['visits', 'customers', 'perday'];
export const CALLS = ['Main calls', 'Pharmacy calls', 'Calls to doctors and pharmacies'];      // the kinds of call, in the file's order
export const TIMES = ['once', 'twice', '3 times', '4 times or more'];
const REP_DIMS = ['line', 'employee', 'position'], CUST_DIMS = ['geo', 'province', 'type', 'speciality'];
const OF_TARGET = ['line', 'employee', 'position', 'call'];  // what a call target can be broken down by, and narrowed by
const GEOS = ['BGD', 'KRG', NO_GEO];
const HAS = 0.5;                         // a target of nothing is "no target"
const bits = (x) => { x -= (x >>> 1) & 0x55555555; x = (x & 0x33333333) + ((x >>> 2) & 0x33333333); return Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24; };
const targetKey = (ym, emp, kind) => (ym * 100000 + emp) * 4 + kind;

export function buildVisitsModel(file) {
  if (!file || file.format !== 1 || file.page !== 'visits') throw new Error('This is not a visits file the page can read.');
  const need = { visits: ['ym', 'emp', 'len', 'cust', 'n'], days: ['ym', 'emp', 'prov', 'ch', 'spec', 'mask'], targets: ['ym', 'emp', 'kind', 'value'], customers: ['prov', 'ch', 'spec'] };
  for (const [table, cols] of Object.entries(need)) {
    const t = file[table];
    if (!t) throw new Error(`The visits file has no "${table}" part.`);
    for (const c of cols) if (!Array.isArray(t[c])) throw new Error(`The visits file is damaged: ${table}.${c}.`);
  }
  for (const list of ['provinces', 'channels', 'specialities', 'lines', 'employees']) if (!Array.isArray(file[list])) throw new Error(`The visits file is damaged: ${list}.`);
  const V = file.visits, D = file.days, T = file.targets, C = file.customers;
  const even = (t, cols) => cols.every((c) => t[c].length === t[cols[0]].length);
  if (!even(V, ['ym', 'emp', 'len']) || !even(V, ['cust', 'n']) || !even(D, need.days) || !even(T, need.targets) || !even(C, need.customers)) throw new Error('The visits file is damaged: its columns have different lengths.');
  const K = C.prov.length, E = file.employees.length, N = V.cust.length;
  const inside = (list, size, from = 0) => list.every((i) => Number.isInteger(i) && i >= from && i < size);
  if (!inside(C.prov, file.provinces.length) || !inside(C.ch, file.channels.length) || !inside(C.spec, file.specialities.length)) throw new Error('The visits file is damaged: a customer names a province, type or speciality that is not listed.');
  if (!inside(V.emp, E, -1) || !inside(D.emp, E, -1) || !inside(T.emp, E) || !inside(D.prov, file.provinces.length) || !inside(D.ch, file.channels.length) || !inside(D.spec, file.specialities.length) || !inside(T.kind, CALLS.length)) throw new Error('The visits file is damaged: a row names a rep, a place or a kind of call that is not listed.');

  // the visits, one entry for a month, a rep and a customer. In the file a month and rep stand once, followed by their customers:
  // the first customer's number, then the step from the one before
  const pym = new Int32Array(N), pemp = new Int32Array(N), pcust = new Int32Array(N), pn = new Int32Array(N), pyear = new Int16Array(N), pmonth = new Int8Array(N);
  let at = 0;
  for (let g = 0; g < V.ym.length; g++) {
    let c = 0;
    for (let j = 0; j < V.len[g]; j++, at++) {
      if (at >= N) throw new Error('The visits file is damaged: it names more customers than it lists.');
      c = j === 0 ? V.cust[at] : c + V.cust[at];
      if (!Number.isInteger(c) || c < 0 || c >= K) throw new Error('The visits file is damaged: a visit names a customer that is not listed.');
      pym[at] = V.ym[g]; pemp[at] = V.emp[g]; pcust[at] = c; pn[at] = V.n[at]; pyear[at] = Math.floor(V.ym[g] / 100); pmonth[at] = V.ym[g] % 100;
    }
  }
  if (at !== N) throw new Error('The visits file is damaged: it lists more customers than its months and reps name.');

  // one line can be written with different capitals: such spellings are one line, shown the way most employees carry it
  const lineOf = merger(file.employees.map((e) => file.lines[e[2]]), NO_LINE);
  const employees = file.employees.map(([key, name, line, team, position]) => ({ key: String(key), name: name || String(key), line: lineOf(file.lines[line]), team: team || '', position: String(position ?? '').trim() || NO_POSITION }));
  const noRep = V.emp.includes(-1) || D.emp.includes(-1);
  const lineList = [...new Set([...employees.map((e) => e.line), ...(noRep ? [NO_LINE] : [])])];
  const positions = [...new Set([...employees.map((e) => e.position), ...(noRep ? [NO_POSITION] : [])])];
  // per rep (the last place stands for the visits with no rep) and per customer: where each stands in every breakdown
  const repAt = { line: new Int32Array(E + 1), employee: new Int32Array(E + 1), position: new Int32Array(E + 1) };
  for (let e = 0; e <= E; e++) { repAt.line[e] = Math.max(0, lineList.indexOf(e < E ? employees[e].line : NO_LINE)); repAt.employee[e] = e; repAt.position[e] = Math.max(0, positions.indexOf(e < E ? employees[e].position : NO_POSITION)); }
  const provinces = file.provinces.map((p) => p || NO_PROVINCE), geoOf = provinces.map(geoOfProvince);
  const types = file.channels.map((c) => String(c ?? '').trim() || NO_TYPE), specialities = file.specialities.map((s) => String(s ?? '').trim() || NO_SPECIALITY);
  const custAt = { geo: Int32Array.from(C.prov, (p) => GEOS.indexOf(geoOf[p])), province: Int32Array.from(C.prov), type: Int32Array.from(C.ch), speciality: Int32Array.from(C.spec) };
  const none = Number.isInteger(C.none) && C.none >= 0 && C.none < K ? C.none : -1;      // the visits whose rows carry no customer id: visits, and no customer

  const [y, m, d] = String(file.through).split('-').map(Number);
  if (!y || !m || !d) throw new Error('The visits file does not say up to which day it runs.');
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();

  const target = new Map();                // month, rep and kind of call -> target
  const targetMonths = new Map();          // year -> the months that have a target
  for (let i = 0; i < T.ym.length; i++) { const k = targetKey(T.ym[i], T.emp[i], T.kind[i]); target.set(k, (target.get(k) ?? 0) + (T.value[i] ?? 0)); }
  const usedEmp = new Set(), usedKind = new Set();
  for (const [k, v] of target) {
    if (!(v > HAS)) continue;
    const ym = Math.floor(k / 400000), yy = Math.floor(ym / 100);
    if (!targetMonths.has(yy)) targetMonths.set(yy, new Set());
    targetMonths.get(yy).add(ym % 100);
    usedEmp.add(Math.floor(k / 4) % 100000); usedKind.add(k % 4);
  }
  // the types of customer a kind of call is held against: every spelling of the type the file found; nothing named means every type
  const callTypes = CALLS.map((_, k) => (Array.isArray(file.call_types?.[k]) ? new Set(file.call_types[k]) : null));

  const years = new Set([y]), visitYears = new Set();
  for (const ym of V.ym) { years.add(Math.floor(ym / 100)); visitYears.add(Math.floor(ym / 100)); }
  for (const ym of T.ym) years.add(Math.floor(ym / 100));
  const used = { line: new Set(), position: new Set(), geo: new Set(), province: new Set(), type: new Set(), speciality: new Set() };
  for (let i = 0; i < N; i++) {
    const e = pemp[i] < 0 ? E : pemp[i], c = pcust[i];
    usedEmp.add(pemp[i]); used.line.add(repAt.line[e]); used.position.add(repAt.position[e]);
    used.geo.add(custAt.geo[c]); used.province.add(custAt.province[c]); used.type.add(custAt.type[c]); used.speciality.add(custAt.speciality[c]);
  }
  for (const e of usedEmp) if (e >= 0) { used.line.add(repAt.line[e]); used.position.add(repAt.position[e]); }
  const geos = ['BGD', 'KRG'].filter((g) => used.geo.has(GEOS.indexOf(g)));
  const more = (dim) => used[dim].size > 1;
  return {
    employees, lineList, positions, provinces, geoOf, geoAt: Int32Array.from(geoOf, (g) => GEOS.indexOf(g)), types, specialities, repAt, custAt, none, K, E, N,
    pym, pyear, pmonth, pemp, pcust, pn, days: { ym: Int32Array.from(D.ym), year: Int16Array.from(D.ym, (ym) => Math.floor(ym / 100)), month: Int8Array.from(D.ym, (ym) => ym % 100), emp: Int32Array.from(D.emp), prov: Int32Array.from(D.prov), ch: Int32Array.from(D.ch), spec: Int32Array.from(D.spec), mask: Int32Array.from(D.mask) },
    target, targetMonths, callTypes, kinds: [...usedKind].sort(), visitYears,
    through: { y, m, d, complete: d >= lastDay },
    years: [...years].filter((v) => v >= VISITS_FIRST_YEAR && v <= y).sort(),
    // a breakdown with a single row says nothing: it is not offered
    dims: VISIT_DIMS.filter((dim) => (dim === 'employee' ? usedEmp.size > 0 : dim === 'call' ? usedKind.size > 1 : dim === 'geo' ? geos.length > 1 : more(dim))),
    geos, typeChips: [...used.type].sort((a, b) => (types[a] === NO_TYPE) - (types[b] === NO_TYPE) || a - b),      // in the order of the names, the customers without a type last
    fullAccess: Boolean(file.full_access),
    builtAt: file.built_at || null,
    empty: N === 0 && T.ym.length === 0,
    orders: {},
  };
}

// The visits in the order of a breakdown's rows, and inside a row in the order of the customers: so that a customer of a row is met
// in one run, and can be counted once. Worked out once for each breakdown and kept with the model.
function orderOf(M, dim) {
  if (M.orders[dim]) return M.orders[dim];
  const { N, K, E, pemp, pcust } = M, rep = REP_DIMS.includes(dim), at = rep ? M.repAt[dim] : M.custAt[dim];
  const keyOf = new Int32Array(N);
  let top = 0;
  for (let i = 0; i < N; i++) { const k = at ? (rep ? at[pemp[i] < 0 ? E : pemp[i]] : at[pcust[i]]) : 0; keyOf[i] = k; if (k > top) top = k; }
  const sortBy = (list, value, size) => {      // a counting sort: it keeps the order the list already has among equal values
    const start = new Int32Array(size + 1), out = new Int32Array(list.length);
    for (let j = 0; j < list.length; j++) start[value[list[j]] + 1]++;
    for (let v = 0; v < size; v++) start[v + 1] += start[v];
    for (let j = 0; j < list.length; j++) out[start[value[list[j]]]++] = list[j];
    return out;
  };
  const all = new Int32Array(N);
  for (let i = 0; i < N; i++) all[i] = i;
  return (M.orders[dim] = { list: sortBy(sortBy(all, pcust, K), keyOf, top + 1), keyOf });
}

const keyText = (M, dim, i) => (dim === 'line' ? M.lineList[i] : dim === 'position' ? M.positions[i] : dim === 'geo' ? GEOS[i] : dim === 'employee' ? (i >= M.E ? '-1' : String(i)) : String(i));
const keyIndex = (M, dim, k) => (dim === 'line' ? M.lineList.indexOf(k) : dim === 'position' ? M.positions.indexOf(k) : dim === 'geo' ? GEOS.indexOf(k) : dim === 'employee' ? (k === '-1' ? M.E : Number(k)) : Number(k));
const sizeOf = (M, dim) => ({ line: M.lineList.length, employee: M.E + 1, position: M.positions.length, call: CALLS.length, geo: GEOS.length, province: M.provinces.length, type: M.types.length, speciality: M.specialities.length }[dim]);
const labelOf = (M, dim, k) => {
  if (dim === 'employee') return k === '-1' ? { label: NO_REP, sub: '' } : { label: M.employees[k].name, sub: [M.employees[k].line === NO_LINE ? '' : M.employees[k].line, M.employees[k].position === NO_POSITION ? '' : M.employees[k].position].filter(Boolean).join(' \u00b7 ') };
  if (dim === 'province') return { label: M.provinces[k], sub: M.geoOf[k] === NO_GEO ? '' : M.geoOf[k] };
  if (dim === 'type') return { label: M.types[k], sub: '' };
  if (dim === 'speciality') return { label: M.specialities[k], sub: '' };
  if (dim === 'call') return { label: CALLS[k], sub: '' };
  return { label: k, sub: '' };
};

// What the filter of this page can be searched for (see salesOptions in model.js). The size is the number of visits in the latest year.
// A rep is listed when a visit or a call target names them; the visits that carry no rep are one entry of their own.
// The type of customer has its own choices on the page and is not searched for; it still says what goes together.
export const VISIT_FILTER = ['employee', 'province', 'line', 'speciality', 'position'];
const HELD = [...VISIT_FILTER, 'type'];
export const visitOptions = (M) => optionsOf(M, () => {
  const year = M.years.at(-1) ?? M.through.y, E = M.E, P = M.provinces.length, T = M.types.length, S = M.specialities.length;
  const at = { employee: M.repAt.employee, line: M.repAt.line, position: M.repAt.position, province: M.custAt.province, type: M.custAt.type, speciality: M.custAt.speciality };
  const count = { employee: E + 1, line: M.lineList.length, position: M.positions.length, province: P, type: T, speciality: S };
  const size = Object.fromEntries(HELD.map((k) => [k, new Float64Array(count[k])])), named = Object.fromEntries(HELD.map((k) => [k, new Uint8Array(count[k])]));
  for (let i = 0; i < M.N; i++) {
    const v = M.pyear[i] === year ? M.pn[i] : 0, e = M.pemp[i] < 0 ? E : M.pemp[i], c = M.pcust[i];
    for (const k of HELD) { const j = at[k][k === 'employee' || k === 'line' || k === 'position' ? e : c]; size[k][j] += v; named[k][j] = 1; }
  }
  // what a visit holds together: its rep with the rep's line and position, and its customer's province, type and speciality.
  // A call target holds a rep with line and position together and says nothing about the customer.
  const combos = Object.fromEntries(HELD.map((k) => [k, []]));
  const combo = (e, prov, type, spec) => {
    combos.employee.push(e >= E ? '-1' : String(e)); combos.line.push(M.lineList[M.repAt.line[e]]); combos.position.push(M.positions[M.repAt.position[e]]);
    combos.province.push(prov === null ? null : String(prov)); combos.type.push(type === null ? null : String(type)); combos.speciality.push(spec === null ? null : String(spec));
  };
  const D = M.days, seen = new Uint8Array((E + 1) * P * T * S);
  for (let i = 0; i < D.ym.length; i++) {
    const e = D.emp[i] < 0 ? E : D.emp[i], id = ((e * P + D.prov[i]) * T + D.ch[i]) * S + D.spec[i];
    if (!seen[id]) { seen[id] = 1; combo(e, D.prov[i], D.ch[i], D.spec[i]); }
  }
  const aimed = new Set();
  for (const k of M.target.keys()) aimed.add(Math.floor(k / 4) % 100000);
  for (const e of aimed) { for (const k of ['employee', 'line', 'position']) named[k][at[k][e]] = 1; combo(e, null, null, null); }
  const places = (k) => [...named[k].keys()].filter((i) => named[k][i]);
  const listOf = (dim) => orderOptions(places(dim).map((i) => ({ key: String(i), ...labelOf(M, dim, i), code: '', size: size[dim][i] })));
  return offered(VISIT_FILTER, {
    employee: orderOptions(places('employee').map((e) => ({ key: e >= E ? '-1' : String(e), ...labelOf(M, 'employee', e >= E ? '-1' : e), code: e >= E ? '' : M.employees[e].key, size: size.employee[e] }))),
    line: namedOptions(places('line').map((i) => [M.lineList[i], size.line[i]])), position: namedOptions(places('position').map((i) => [M.positions[i], size.position[i]])),
    province: listOf('province'), speciality: listOf('speciality'), type: listOf('type'),
  }, combos);
});

const cell = () => ({ v: 0, vt: 0, pl: 0, days: 0, cust: 0 });

// state: {
//   year,
//   measure: 'visits', 'customers' (customers visited) or 'perday' (visits per rep and day),
//   cmp: 'NO' (the figures by themselves) or 'PL' (the reps who have a call target, against it; for visits only),
//   period: the months chosen, as a list; an empty list or 0 is the year so far. One month as a number and 'Q1'..'Q4' are short forms,
//   by: one of VISIT_DIMS, the breakdown shown,
//   sel: { line: [], employee: [], position: [], call: [], geo: [], province: [], type: [], speciality: [] },
//   shown: { <dim>: how many rows of that breakdown are listed },
//   matrix: true for the table view, fig: the figure the table shows: 'ac', 'ref', 'd' or 'p'
// }
// Keys: a line, a position and a Geo by name; an employee, a province, a type, a speciality and a kind of call by their position in
// the model's lists, as text; '-1' stands for the visits that carry no rep.
export function computeVisitsView(M, state = {}) {
  const year = state.year, E = M.E, K = M.K;
  const lastM = year === M.through.y ? M.through.m : (year < M.through.y ? 12 : 0);
  const partialM = year === M.through.y && !M.through.complete ? M.through.m : 0;
  const period = Array.isArray(state.period) ? state.period
    : typeof state.period === 'string' && /^Q[1-4]$/.test(state.period) ? monthsOfQuarter(Number(state.period[1]))
    : Number.isInteger(state.period) ? [state.period] : [];
  const picks = [...new Set(period.filter((m) => Number.isInteger(m) && m >= 1 && m <= lastM))].sort((a, b) => a - b);
  const inP = new Uint8Array(13);
  for (let m = 1; m <= lastM; m++) inP[m] = picks.length ? Number(picks.includes(m)) : 1;
  const quartersPicked = [1, 2, 3, 4].map((q) => { const begun = monthsOfQuarter(q).filter((m) => m <= lastM); return begun.length > 0 && begun.every((m) => picks.includes(m)); });
  const month = picks.length === 1 ? picks[0] : 0;
  const quarter = [1, 2, 3, 4].find((q) => quartersPicked[q - 1] && picks.length === monthsOfQuarter(q).filter((m) => m <= lastM).length) ?? 0;

  const measure = MEASURES.includes(state.measure) ? state.measure : 'visits';
  const anyPL = M.targetMonths.has(year);
  const cmps = ['NO', ...(anyPL && measure === 'visits' ? ['PL'] : [])];
  const cmp = cmps.includes(state.cmp) ? state.cmp : 'NO';
  const dims = M.dims.filter((dim) => (cmp === 'PL' ? OF_TARGET.includes(dim) : dim !== 'call'));
  const by = dims.includes(state.by) ? state.by : dims[0];

  const known = (dim, k) => (dim === 'line' ? M.lineList.includes(k) : dim === 'position' ? M.positions.includes(k) : dim === 'geo' ? GEOS.includes(k)
    : dim === 'employee' ? k === '-1' || (/^\d+$/.test(k) && Number(k) < E) : /^\d+$/.test(k) && Number(k) < sizeOf(M, dim));
  const sel = {};
  for (const dim of VISIT_DIMS) sel[dim] = new Set((Array.isArray(state.sel?.[dim]) ? state.sel[dim] : []).map(String).filter((k) => known(dim, k)));
  if (cmp !== 'PL') sel.call = new Set();          // a kind of call belongs to a target: by themselves the visits have none
  // a call target cannot be narrowed to a Geo, a province, a type of customer or a speciality: with such a selection the target side is not shown
  const blocked = cmp === 'PL' && CUST_DIMS.some((dim) => sel[dim].size > 0);
  const pass = {};                                 // per kind of selection: which places of its list are selected (nothing selected: no list)
  for (const dim of VISIT_DIMS) {
    if (!sel[dim].size) { pass[dim] = null; continue; }
    pass[dim] = new Uint8Array(sizeOf(M, dim));
    for (const k of sel[dim]) pass[dim][keyIndex(M, dim, k)] = 1;
  }
  // per rep and per customer: how many of the selected kinds it is outside of, and whether the breakdown's own kind is one of them
  const repFail = new Uint8Array(E + 1), repOwn = new Uint8Array(E + 1), custFail = new Uint8Array(K), custOwn = new Uint8Array(K);
  for (const dim of REP_DIMS) if (pass[dim]) { const ok = pass[dim], at = M.repAt[dim], mine = dim === by; for (let e = 0; e <= E; e++) if (!ok[at[e]]) { repFail[e]++; if (mine) repOwn[e] = 1; } }
  for (const dim of CUST_DIMS) if (pass[dim]) { const ok = pass[dim], at = M.custAt[dim], mine = dim === by; for (let c = 0; c < K; c++) if (!ok[at[c]]) { custFail[c]++; if (mine) custOwn[c] = 1; } }
  const callOwn = by === 'call', isPL = cmp === 'PL', wide = Boolean(state.matrix);

  const months = Array.from({ length: 12 }, cell), total = cell();
  // the rows of the breakdown, by the place of a row's key in its list: visits, calls against a target, target, days, customers
  const nKeys = Math.max(sizeOf(M, by) + 1, CALLS.length + 1);
  const rV = new Float64Array(nKeys), rVt = new Float64Array(nKeys), rPl = new Float64Array(nKeys), rDays = new Float64Array(nKeys), rCust = new Float64Array(nKeys), rIn = new Uint8Array(nKeys);
  const gIn = new Uint8Array(nKeys), G = wide ? nKeys * 12 : 0;      // and the same month by month, for the table
  const gV = new Float64Array(G), gVt = new Float64Array(G), gPl = new Float64Array(G), gDays = new Float64Array(G), gCust = new Float64Array(G), gQ = new Float64Array(wide ? nKeys * 4 : 0), gY = new Float64Array(wide ? nKeys : 0);
  const monthBit = new Uint16Array(13), qBits = [0, 0, 0, 0];
  let yearBits = 0, periodBits = 0;
  for (let m = 1; m <= lastM; m++) { monthBit[m] = 1 << (m - 1); yearBits |= monthBit[m]; qBits[Math.floor((m - 1) / 3)] |= monthBit[m]; if (inP[m]) periodBits |= monthBit[m]; }

  // ---- the targets: a rep, a month and a kind of call; nothing of the customer
  const hasGoal = isPL ? new Uint8Array(13 * (E + 1) * CALLS.length) : null;      // month, rep and kind of call -> there is a target
  const withTarget = new Set();
  if (isPL) {
    for (const [k, v] of M.target) {
      const kind = k % 4, e = Math.floor(k / 4) % 100000, ym = Math.floor(k / 400000), m = ym % 100;
      if (Math.floor(ym / 100) !== year || !(v > HAS)) continue;
      hasGoal[(m * (E + 1) + e) * CALLS.length + kind] = 1;
      const off = pass.call && !pass.call[kind] ? 1 : 0, fails = repFail[e] + off, own = callOwn ? off === 1 : repOwn[e] === 1 && off === 0;
      if (fails === 0) { months[m - 1].pl += v; if (inP[m]) { total.pl += v; withTarget.add(e); } }
      if (fails === 0 || (fails === 1 && own)) {
        const key = callOwn ? kind : M.repAt[by][e];
        if (inP[m]) { rPl[key] += v; rIn[key] = 1; }
        if (wide) { gPl[key * 12 + m - 1] += v; gIn[key] = 1; }
      }
    }
  }

  // ---- the visits. One pass in the order of the breakdown's rows, a customer of a row in one run
  const { list, keyOf } = orderOf(M, callOwn ? 'line' : by), { pyear, pmonth, pemp, pcust, pn } = M, typeAt = M.custAt.type, kinds = M.kinds, callTypes = M.callTypes;
  const seenAll = new Uint16Array(K);              // per customer: the months with a visit inside everything selected
  const timesAll = new Int32Array(K);              // per customer: the visits in the period, inside everything selected
  const typeVisits = new Float64Array(M.types.length), repIn = new Uint8Array(E + 1);
  const custRun = (key, bitsRow) => {              // a customer of a row, counted once for the row
    if (!bitsRow) return;
    if (bitsRow & periodBits) { rCust[key]++; rIn[key] = 1; }
    if (wide) {
      gIn[key] = 1;
      for (let m = 1; m <= lastM; m++) if (bitsRow & monthBit[m]) gCust[key * 12 + m - 1]++;
      for (let q = 0; q < 4; q++) if (bitsRow & qBits[q]) gQ[key * 4 + q]++;
      if (bitsRow & yearBits) gY[key]++;
    }
  };
  let runKey = -1, runCust = -1, runBits = 0;
  for (let j = 0; j < list.length; j++) {
    const i = list[j];
    if (pyear[i] !== year) continue;
    const m = pmonth[i];
    if (m > lastM) continue;
    const e = pemp[i], es = e < 0 ? E : e, c = pcust[i], n = pn[i], key = keyOf[i], fails = repFail[es] + custFail[c], own = repOwn[es] + custOwn[c] > 0, inside = inP[m] === 1;
    const inRow = !callOwn && (fails === 0 || (fails === 1 && own));      // a breakdown keeps every other selection but not its own
    if (fails === 0) {
      months[m - 1].v += n;
      if (c !== M.none) { seenAll[c] |= monthBit[m]; if (inside) timesAll[c] += n; }
      if (inside) { total.v += n; typeVisits[typeAt[c]] += n; repIn[es] = 1; }
    }
    if (inRow) {
      if (inside) { rV[key] += n; rIn[key] = 1; }
      if (wide) { gV[key * 12 + m - 1] += n; gIn[key] = 1; }
      if (c !== M.none) {
        if (key !== runKey || c !== runCust) { custRun(runKey, runBits); runKey = key; runCust = c; runBits = 0; }
        runBits |= monthBit[m];
      }
    }
    // against the target: the visits of a rep who has a call target in that month, to the type of customer the kind of call is for
    if (isPL && e >= 0) {
      const base = (m * (E + 1) + e) * CALLS.length;
      for (let x = 0; x < kinds.length; x++) {
        const kind = kinds[x];
        if (!hasGoal[base + kind]) continue;
        if (callTypes[kind] && !callTypes[kind].has(typeAt[c])) continue;
        const off = pass.call && !pass.call[kind] ? 1 : 0, f = fails + off;
        if (f === 0) { months[m - 1].vt += n; if (inside) total.vt += n; }
        if (f === 0 || (f === 1 && (callOwn ? off === 1 : own))) {
          const k = callOwn ? kind : key;
          if (inside) { rVt[k] += n; rIn[k] = 1; }
          if (wide) { gVt[k * 12 + m - 1] += n; gIn[k] = 1; }
        }
      }
    }
  }
  custRun(runKey, runBits);
  const qCust = [0, 0, 0, 0], times = [0, 0, 0, 0];
  let yCust = 0, custVisits = 0, reps = 0;         // custVisits: the visits of the period that went to a customer who is known
  for (let e = 0; e < E; e++) reps += repIn[e];
  for (let c = 0; c < K; c++) {
    const b = seenAll[c];
    if (!b) continue;
    for (let m = 1; m <= lastM; m++) if (b & monthBit[m]) months[m - 1].cust++;
    for (let q = 0; q < 4; q++) if (b & qBits[q]) qCust[q]++;
    if (b & yearBits) yCust++;
    if (b & periodBits) { total.cust++; times[Math.min(timesAll[c], 4) - 1]++; custVisits += timesAll[c]; }
  }

  // ---- the days in the field: one rep on one day with at least one visit inside what is selected
  {
    const D = M.days, SL = 13 * (E + 1), byRep = REP_DIMS.includes(by), rowAt = byRep ? M.repAt[by] : null, rowDays = !callOwn;
    const all = new Int32Array(SL), perRow = new Int32Array(rowDays ? (byRep ? 1 : sizeOf(M, by)) * SL : 0);      // month and rep -> the days, as bits; and the same for each row
    const geoAt = M.geoAt, okGeo = pass.geo, okProv = pass.province, okType = pass.type, okSpec = pass.speciality;
    const rowPlace = by === 'geo' ? 0 : by === 'province' ? 1 : by === 'type' ? 2 : by === 'speciality' ? 3 : -1;
    for (let i = 0; i < D.ym.length; i++) {
      if (D.year[i] !== year) continue;
      const m = D.month[i];
      if (m > lastM) continue;
      const e = D.emp[i], es = e < 0 ? E : e, prov = D.prov[i];
      let fails = repFail[es], own = repOwn[es] === 1;
      if (okGeo && !okGeo[geoAt[prov]]) { fails++; if (rowPlace === 0) own = true; }
      if (okProv && !okProv[prov]) { fails++; if (rowPlace === 1) own = true; }
      if (okType && !okType[D.ch[i]]) { fails++; if (rowPlace === 2) own = true; }
      if (okSpec && !okSpec[D.spec[i]]) { fails++; if (rowPlace === 3) own = true; }
      const slot = m * (E + 1) + es;
      if (fails === 0) all[slot] |= D.mask[i];
      if (rowDays && (fails === 0 || (fails === 1 && own))) {
        const key = byRep ? 0 : rowPlace === 0 ? geoAt[prov] : rowPlace === 1 ? prov : rowPlace === 2 ? D.ch[i] : D.spec[i];
        perRow[key * SL + slot] |= D.mask[i];
      }
    }
    for (let slot = 0; slot < SL; slot++) { const b = all[slot]; if (!b) continue; const m = Math.floor(slot / (E + 1)), n = bits(b); months[m - 1].days += n; if (inP[m]) total.days += n; }
    for (let at = 0; at < perRow.length; at++) {
      const b = perRow[at];
      if (!b) continue;
      const slot = at % SL, m = Math.floor(slot / (E + 1)), n = bits(b), key = byRep ? rowAt[slot % (E + 1)] : Math.floor(at / SL);
      if (inP[m]) { rDays[key] += n; rIn[key] = 1; }
      if (wide) { gDays[key * 12 + m - 1] += n; gIn[key] = 1; }
    }
  }
  // the rows and the table's lines, as cells
  const rows = new Map(), grid = new Map();
  for (let k = 0; k < nKeys; k++) {
    if (rIn[k]) rows.set(k, { v: rV[k], vt: rVt[k], pl: rPl[k], days: rDays[k], cust: rCust[k] });
    if (wide && gIn[k]) grid.set(k, { m: Array.from({ length: 12 }, (_, i) => ({ v: gV[k * 12 + i], vt: gVt[k * 12 + i], pl: gPl[k * 12 + i], days: gDays[k * 12 + i], cust: gCust[k * 12 + i] })), q: [0, 1, 2, 3].map((q) => gQ[k * 4 + q]), y: gY[k] });
  }

  // ---- what is shown of a cell. Against the target only the reps who have one are counted, in the months they have it;
  // where there is no target at all nothing is compared. Customers of several months are counted once (cust is given for those).
  const none = (c) => cmp === 'PL' && !blocked && !(c.pl > HAS);
  const pick = (c, future = false, cust = c.cust) => {
    if (measure === 'customers') return { ac: future ? null : cust, ref: null, noTarget: false, all: null };
    if (measure === 'perday') return { ac: future || !(c.days > 0) ? null : c.v / c.days, ref: null, noTarget: false, all: null, tips: future ? [] : [`${c.v.toLocaleString('en-US')} visits on ${c.days.toLocaleString('en-US')} days in the field`] };
    return { ac: future || none(c) ? null : (cmp === 'PL' ? c.vt : c.v), ref: cmp === 'PL' ? (blocked || none(c) ? null : c.pl) : null, noTarget: none(c), all: future ? null : c.v };
  };
  const sum = (cells) => { const out = cell(); for (const c of cells) { out.v += c.v; out.vt += c.vt; out.pl += c.pl; out.days += c.days; } return out; };
  const quarterOf = (cells, q, cust) => {
    const all3 = monthsOfQuarter(q), begun = all3.filter((m) => m <= lastM), future = begun.length === 0, ms = future ? all3 : begun;
    return { q, future, from: ms[0], to: ms.at(-1), whole: begun.length === 3, partial: begun.includes(partialM), ...pick(sum(ms.map((m) => cells[m - 1])), future, cust) };
  };
  const yearOf = (cells, cust) => ({ future: lastM === 0, ...pick(sum(cells.slice(0, lastM)), lastM === 0, cust) });
  const monthsOf = (cells) => cells.map((c, i) => ({ m: i + 1, future: i + 1 > lastM, partial: i + 1 === partialM, ...pick(c, i + 1 > lastM) }));

  // ---- the rows of the breakdown
  const label = (k) => labelOf(M, by, by === 'line' || by === 'position' || by === 'geo' ? keyText(M, by, k) : (by === 'employee' && k >= E ? '-1' : k));
  const empty = { m: Array.from({ length: 12 }, cell), q: [0, 0, 0, 0], y: 0 };
  const whole = (k) => { const g = grid.get(k) ?? empty; return { ...sum(g.m.slice(0, lastM)), cust: g.y }; };      // the year so far, for the table
  const later = (k) => Math.abs(pick(whole(k)).ref ?? 0) > HAS;
  const keys = state.matrix ? [...grid.keys()] : [...rows.keys()];
  const every = keys.map((k) => { const c = state.matrix ? whole(k) : rows.get(k); return { key: keyText(M, by, k), at: k, ...label(k), ...pick(c), selected: sel[by].has(keyText(M, by, k)) }; })
    .filter((r) => r.selected || Math.abs(r.ac ?? 0) > 1e-9 || Math.abs(r.ref ?? 0) > HAS || (state.matrix && later(r.at)))
    .sort((a, b) => ((b.ac ?? 0) - (a.ac ?? 0)) || ((b.ref ?? 0) - (a.ref ?? 0)) || a.label.localeCompare(b.label));
  const asked = Number(state.shown?.[by]), want = asked > PAGE_ROWS ? asked : PAGE_ROWS;
  let listed = every.filter((r, i) => i < want || r.selected);
  if (every.length - listed.length === 1) listed = every;
  const rest = every.filter((r) => !listed.includes(r));
  const nouns = { line: 'company lines', employee: 'employees', position: 'positions', call: 'kinds of call', geo: 'Geo', province: 'provinces', type: 'customer types', speciality: 'specialities' };

  // the rows that are not listed, taken together. Their customers cannot be added up when a row is a rep, a line or a position:
  // one customer can be in several of them, so they are counted again, once each
  let restCust = null;
  if (rest.length && measure === 'customers') {
    const isRest = new Uint8Array(sizeOf(M, by) + 1), seen = new Uint16Array(K);
    for (const r of rest) isRest[r.at] = 1;
    for (let j = 0; j < list.length; j++) {
      const i = list[j], m = pmonth[i], c = pcust[i];
      if (pyear[i] !== year || m > lastM || c === M.none || !isRest[keyOf[i]]) continue;
      const es = pemp[i] < 0 ? E : pemp[i], fails = repFail[es] + custFail[c];
      if (fails === 0 || (fails === 1 && repOwn[es] + custOwn[c] > 0)) seen[c] |= monthBit[m];
    }
    restCust = { m: new Array(12).fill(0), q: [0, 0, 0, 0], y: 0, p: 0 };
    for (let c = 0; c < K; c++) {
      const b = seen[c];
      if (!b) continue;
      for (let m = 1; m <= lastM; m++) if (b & monthBit[m]) restCust.m[m - 1]++;
      for (let q = 0; q < 4; q++) if (b & qBits[q]) restCust.q[q]++;
      if (b & yearBits) restCust.y++;
      if (b & periodBits) restCust.p++;
    }
  }
  const restCell = (cells, cust) => ({ ...sum(cells), cust });
  const otherPick = rest.length ? pick(restCell(rest.map((r) => (state.matrix ? whole(r.at) : rows.get(r.at))), restCust ? (state.matrix ? restCust.y : restCust.p) : 0)) : null;
  const other = rest.length ? { key: null, label: `Other ${nouns[by]} (${rest.length})`, sub: '', selected: false, ...otherPick, noTarget: rest.every((r) => r.noTarget) } : null;

  let matrix = null;
  if (state.matrix) {
    const line = (r, g) => ({ ...r, months: monthsOf(g.m), quarters: [1, 2, 3, 4].map((q) => quarterOf(g.m, q, g.q[q - 1])), year: yearOf(g.m, g.y) });
    const restGrid = { m: Array.from({ length: 12 }, (_, i) => restCell(rest.map((r) => (grid.get(r.at) ?? empty).m[i]), restCust ? restCust.m[i] : 0)), q: restCust ? restCust.q : [0, 0, 0, 0], y: restCust ? restCust.y : 0 };
    matrix = {
      rows: listed.map((r) => line(r, grid.get(r.at) ?? empty)), other: other ? line(other, restGrid) : null,
      total: { months: monthsOf(months), quarters: [1, 2, 3, 4].map((q) => quarterOf(months, q, qCust[q - 1])), year: yearOf(months, yCust) },
    };
  }

  const tMonths = [...(M.targetMonths.get(year) ?? [])].sort((a, b) => a - b);
  const typeRows = [...typeVisits].map((v, i) => ({ label: M.types[i], visits: v })).filter((t) => t.visits > 0).sort((a, b) => b.visits - a.visits);
  const options = visitOptions(M);
  return {
    page: 'visits', year, cmp, cmps, measure, measures: MEASURES, by, picks, quartersPicked, month, quarter, lastM, partialM, tdDay: M.through.d, through: M.through,
    years: M.years, dims, geos: M.geos, typeChoices: M.typeChips.length > 1 ? M.typeChips.map((i) => ({ key: String(i), label: M.types[i] })) : [], hasUnits: false, hasPL: anyPL, hasPY: false, blocked, showAll: cmp === 'PL',
    fullAccess: M.fullAccess, builtAt: M.builtAt, empty: M.empty,
    months: monthsOf(months), quarters: [1, 2, 3, 4].map((q) => quarterOf(months, q, qCust[q - 1])), yearRow: yearOf(months, yCust),
    totals: {
      visits: total.v, vt: total.vt, pl: anyPL && cmp === 'PL' && !blocked ? total.pl : null, noTarget: cmp === 'PL' && !blocked && !(total.pl > HAS), withTarget: withTarget.size,
      customers: total.cust, perCustomer: total.cust > 0 ? custVisits / total.cust : null, times,
      days: total.days, reps, perDay: total.days > 0 ? total.v / total.days : null, types: typeRows,
    },
    targetMonths: tMonths, targetInPeriod: tMonths.filter((m) => inP[m]), callKinds: M.kinds,
    dim: { name: by, noun: nouns[by], rows: listed.map(({ at: _, ...r }) => r), other, total: every.length, hidden: rest.length, opened: want > PAGE_ROWS && every.length > PAGE_ROWS },
    matrix: matrix && { ...matrix, rows: matrix.rows.map(({ at: _, ...r }) => r) },
    fig: ['ac', 'ref', 'd', 'p'].includes(state.fig) && (cmp !== 'NO' || state.fig === 'ac') ? state.fig : 'ac',
    picked: VISIT_DIMS.flatMap((dim) => [...sel[dim]].map((key) => ({ dim, key, label: labelOf(M, dim, key).label }))),
    sel: Object.fromEntries(VISIT_DIMS.map((dim) => [dim, [...sel[dim]]])),
    finds: options.kinds,                  // what the filter can be searched for
    conflict: cannotBe(options, Object.fromEntries(VISIT_DIMS.map((dim) => [dim, [...sel[dim]]]))),     // names selected that the data never holds together
    // the words the shared charts and tables use for this page
    words: { title: measure === 'customers' ? 'Customers visited' : measure === 'perday' ? 'Visits per rep and day' : 'Visits', all: ['all', 'visits'], allName: 'All visits',
      unit: measure === 'customers' ? 'customers' : measure === 'perday' ? 'visits per rep and day' : 'visits' },
  };
}
