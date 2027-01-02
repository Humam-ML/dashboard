// The QBR model: the quarter's review, counted the way the old dashboard's page of that name counts it (DATA.md, "The QBR page").
// It reads two files. The sales file, the one the Sales page and the SVT page read, gives the tables, the chart and the free units.
// The QBR file gives the Activity Review; the page is drawn without it as long as it is not there. Pure functions (dev/test-qbr.mjs).
//
// What the tables count:
//   - a product in a province counts when the targets of the year shown hold a row for that product in that province. A row of
//     nothing counts. Every sale of such a pair counts, and last year's sales of the same pairs; no sale of any other pair does;
//   - only in a province of the company's list (a place that has a Geo), of a product that has a company line;
//   - the lines that the file names as shown to full access only are not in the figures. People with full access get them in a
//     block of their own under each total; everyone else does not get them on this page.
// This is not the SVT page's rule (every sale outside KRG) and not the Sales page's (a product with a target anywhere).
// A figure with nothing behind it is null, not 0, and the ratios follow the old dashboard's arithmetic, as on the SVT page.
//
// What the Activity Review counts: the rows of the visits table, one per visit and product ("products shown"), of visits to doctors,
// for the products of the lines shown. A customer is a number. The universe of a speciality is every customer of the visits table
// that has a row of that speciality, whatever its day and product.
import { NO_COMPANY, NO_GEO, NO_LINE, NO_PROVINCE, cannotBe, geoOfProvince, monthsOfQuarter, periodOf } from './model.js?v=20270102c';
import { NO_AREA, SVT_DIMS, buildSvtModel, svtOptions } from './svt.js?v=20270102c';

export const QBR_DIMS = SVT_DIMS;
export const NO_SPECIALITY = '(no speciality)';
export const TOP_SPECIALITIES = 12, TOP_PRODUCTS = 10, BAR_PARTS = 7;      // as the old page: the 12 specialities and the 10 products with the most rows
// The ten figures of a row of the three tables, in the order of the old page: the quarter, then the year to its end.
export const COLUMNS = [
  { key: 'tP', name: 'Target' }, { key: 'sP', name: 'Sales' }, { key: 'achP', name: 'Ach%', pct: true, ach: true }, { key: 'splyP', name: 'Sales SPLY' }, { key: 'grP', name: 'Gr%', pct: true },
  { key: 'tY', name: 'Target YTD' }, { key: 'sY', name: 'Sales YTD' }, { key: 'achY', name: 'Ach% YTD', pct: true, ach: true }, { key: 'splyY', name: 'SPLY YTD' }, { key: 'grY', name: 'Gr% YTD', pct: true },
];
// The four figures of a row of the free units: what was given against what was paid for, in units and in value, each beside the plan's.
export const FOC_COLUMNS = [
  { key: 'actU', name: 'Units, given', pct: true }, { key: 'bgtU', name: 'Units, plan', pct: true }, { key: 'actV', name: 'Value, given', pct: true }, { key: 'bgtV', name: 'Value, plan', pct: true },
];
// The tables: what stands down the side, level by level, and what the figures are in.
export const TABLES = {
  value: { id: 'v', levels: ['company', 'product', 'province'], measure: 'value' },
  units: { id: 'u', levels: ['line', 'company', 'product', 'province'], measure: 'units' },
  province: { id: 'p', levels: ['province', 'company', 'product'], measure: 'value' },
  foc: { id: 'f', levels: ['line', 'company', 'product'], measure: null },
};

// what is added up for a product in a province: six sums in value, the same six in units, then the free units of the quarter
const T_P = 0, S_P = 1, SPLY_P = 2, T_Y = 3, S_Y = 4, SPLY_Y = 5, PER = 6;
const FREE = 12, FREE_VALUE = 13, UNPRICED = 14, PLAN_FREE = 15, PLAN_FREE_VALUE = 16, SUMS = 17;
const HAS = [1, 2, 4, 8, 16, 32];      // a bit for each of the six sums: some row stands behind it

const minus = (a, b) => (a ?? 0) - (b ?? 0);      // nothing counts as 0 here: a difference is only ever divided, and by something that is nothing when both sides are
const divide = (a, b) => (a === null || b === null || b === 0 ? null : a / b);
const full = (t, c) => Array.isArray(t[c]) && t[c].length === t.ym.length;
const plain = (s) => String(s ?? '').replace(/[أإآ]/g, 'ا').replace(/\s+/g, ' ').trim();      // a province name as it is compared
const nameKey = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toUpperCase();              // a line or a company as it is compared

export function buildQbrModel(file) {
  const M = buildSvtModel(file);      // the same file: its checks, its products and provinces, where each product stands
  // the free units the plan itself names, and their value (dashboard cell version 11 on)
  M.planFree = { units: full(file.targets, 'foc_whole'), value: full(file.targets, 'foc_value') };
  return M;
}

// The year and the quarter the page opens on: the last quarter that is finished. A year that has no finished quarter yet opens on
// the year before, if the page has it; else on the quarter that is running.
const finished = (through, year, q) => year < through.y || (year === through.y && (q * 3 < through.m || (q * 3 === through.m && through.complete)));
const begun = (through, year, q) => year < through.y || (year === through.y && q * 3 - 2 <= through.m);
export function defaultQuarter(through, year) {
  const done = [4, 3, 2, 1].find((q) => finished(through, year, q));
  return done ?? ([1, 2, 3, 4].find((q) => begun(through, year, q)) ?? 0);
}
export function qbrOpens(M) {
  const last = M.years.at(-1) ?? M.through.y;
  return [4, 3, 2, 1].some((q) => finished(M.through, last, q)) || !M.years.includes(last - 1) ? last : last - 1;
}

export const qbrOptions = (M) => svtOptions(M);      // the names the filter finds are those of the SVT page: the same file

// ---- the Activity Review's file
export function buildActivityModel(file) {
  if (!file || file.format !== 1 || file.page !== 'qbr') throw new Error('This is not a QBR file the page can read.');
  const cu = file.customers, sh = file.shown;
  const lists = ['provinces', 'specialities', 'products'].every((k) => Array.isArray(file[k]));
  if (!lists || !cu || !sh || !['cust', 'spec', 'prov'].every((c) => Array.isArray(cu[c]) && cu[c].length === cu.cust.length)) throw new Error('The QBR file is damaged: its lists.');
  if (!['ym', 'prod', 'len'].every((c) => Array.isArray(sh[c]) && sh[c].length === sh.ym.length) || !['who', 'n'].every((c) => Array.isArray(sh[c]) && sh[c].length === sh.who.length)) throw new Error('The QBR file is damaged: its rows.');
  const [y, m, d] = String(file.through).split('-').map(Number);
  if (!y || !m || !d) throw new Error('The QBR file does not say up to which day it runs.');
  const places = file.provinces.length;
  const named = (list) => Array.isArray(list) && list.length === places;
  // the customers: a number for each entry (one customer can stand under more than one speciality or province)
  const entries = cu.cust.length, cust = new Int32Array(entries), spec = Int32Array.from(cu.spec), prov = Int32Array.from(cu.prov);
  for (let i = 1; i < entries; i++) cust[i] = cust[i - 1] + cu.cust[i];
  const none = Number.isInteger(cu.none) ? cu.none : -1;      // the customer that stands for the rows without a customer id: no customer
  // the rows counted, one by one: month, product, entry and how many rows
  let total = 0;
  for (const size of sh.len) total += size;
  if (total !== sh.who.length) throw new Error('The QBR file is damaged: its rows do not add up.');
  const ym = new Int32Array(total), prod = new Int32Array(total), entry = new Int32Array(total), n = Int32Array.from(sh.n);
  for (let g = 0, at = 0; g < sh.ym.length; g++) {
    for (let j = 0, e = 0; j < sh.len[g]; j++, at++) {
      e = j === 0 ? sh.who[at] : e + sh.who[at];
      ym[at] = sh.ym[g]; prod[at] = sh.prod[g]; entry[at] = e;
    }
  }
  const apart = new Set((Array.isArray(file.lines_full_access_only) ? file.lines_full_access_only : []).map(nameKey).filter(Boolean));
  const products = file.products.map(([code, name, company, line]) => {
    const lineName = String(line ?? '').trim(), co = String(company ?? '').trim();
    return { code: String(code), name: name || String(code), company: !co || co === '0' ? NO_COMPANY : co, companyKey: !co || co === '0' ? nameKey(NO_COMPANY) : nameKey(co),
      line: !lineName || lineName === '0' ? NO_LINE : lineName, lineKey: nameKey(lineName),
      // not in the review: a product without a company line, and the lines shown to full access only (the old page hides them from everyone)
      shown: Boolean(lineName) && lineName !== '0' && !apart.has(nameKey(lineName)) };
  });
  // the specialities that the file names as left out of the bar, whatever their capitals and blanks: a mark for each speciality of the file
  const barOut = new Set((Array.isArray(file.bar_specialities_out) ? file.bar_specialities_out : []).map(nameKey).filter(Boolean));
  const notInBar = Uint8Array.from(file.specialities, (s) => (barOut.has(nameKey(s)) ? 1 : 0));
  return {
    products, provinces: file.provinces.map((p) => p || NO_PROVINCE), placeKey: file.provinces.map(plain),
    geoOf: named(file.province_geo) ? file.province_geo.map((g) => (g === 'BGD' || g === 'KRG' ? g : NO_GEO)) : file.provinces.map(geoOfProvince),
    areaOf: file.provinces.map((_, i) => (named(file.province_area) && String(file.province_area[i] ?? '').trim()) || NO_AREA),
    specialities: file.specialities.map((s) => s || NO_SPECIALITY), notInBar,
    cust, spec, prov, none,
    ym, prod, entry, n,
    through: { y, m, d }, firstYear: Number.isInteger(file.first_year) ? file.first_year : y, builtAt: file.built_at || null,
    empty: total === 0,
  };
}

// One row of a table, or a total: the sums of the products in provinces under it.
const node = () => ({ sums: new Float64Array(SUMS), has: 0, children: null });

// The ten figures of a row, in value (at 0) or in units (at PER). counted: false for a file that has no units, which has no figure in them.
function cellsOf(n, at, counted = true) {
  const s = n.sums, of = (f) => (counted && n.has & HAS[f] ? s[at + f] : null);
  const tP = of(T_P), sP = of(S_P), splyP = of(SPLY_P), tY = of(T_Y), sY = of(S_Y), splyY = of(SPLY_Y);
  return { tP, sP, achP: divide(sP, tP), splyP, grP: divide(minus(sP, splyP), splyP), tY, sY, achY: divide(sY, tY), splyY, grY: divide(minus(sY, splyY), splyY) };
}

// The four ratios of the free units of the quarter: what was given free against what was sold, and what the plan gives free against the plan.
function freeOf(n, M) {
  const s = n.sums, sold = Boolean(n.has & HAS[S_P]), planned = Boolean(n.has & HAS[T_P]);
  const free = sold && M.hasFree.units ? s[FREE] : null, units = M.hasUnits;      // a file without units has the free units, and nothing to hold them against
  // in value: the free units that have a price; nothing where there are free units and none of them has one
  const noPrice = Math.abs(s[UNPRICED]) > 1e-9 && Math.abs(s[FREE] - s[UNPRICED]) < 1e-9;
  const freeValue = sold && M.hasFree.value && !noPrice ? s[FREE_VALUE] : null;
  const planFree = planned && M.planFree.units ? s[PLAN_FREE] : null, planFreeValue = planned && M.planFree.value ? s[PLAN_FREE_VALUE] : null;
  return {
    actU: units ? divide(free, minus(sold ? s[PER + S_P] : null, free)) : null, bgtU: units ? divide(planFree, minus(planned ? s[PER + T_P] : null, planFree)) : null,
    actV: divide(freeValue, sold ? s[S_P] : null), bgtV: divide(planFreeValue, planned ? s[T_P] : null),
  };
}

// state: {
//   year, period: the months of the quarter shown (any month of it is enough; an empty list is the quarter the year opens on),
//   sel: { line: [], company: [], geo: [], area: [], province: [], product: [] }, what the page is narrowed to,
//   open: the keys of the rows that are opened,
//   extra: { model, error }, the Activity Review's file as the tab holds it (model: from buildActivityModel, or null)
// }
// Keys as on the SVT page. A row: '<table>:<its names from the top, joined by |>'.
export function computeQbrView(M, state = {}) {
  const S = M.sales, T = M.targets, places = M.provinces.length, products = M.products.length;
  const year = state.year;
  const { lastM, partialM } = periodOf(M.through, year, []);
  // the quarter shown, as its months that have begun
  const askedM = Array.isArray(state.period) ? state.period.find((m) => Number.isInteger(m) && m >= 1 && m <= 12) : 0;
  const asked = askedM ? Math.ceil(askedM / 3) : 0;
  const quarter = asked && begun(M.through, year, asked) ? asked : defaultQuarter(M.through, year);
  const months = quarter ? monthsOfQuarter(quarter).filter((m) => m <= lastM) : [];
  const upTo = months.at(-1) ?? 0, inP = (m) => months.includes(m);

  // what is selected, reduced to keys that exist
  const known = {
    line: (k) => M.products.some((p) => p.line === k), company: (k) => M.products.some((p) => p.company === k),
    geo: (k) => k === 'BGD' || k === 'KRG', area: (k) => M.areaOf.includes(k),
    province: (k) => /^\d+$/.test(k) && Number(k) < places, product: (k) => /^\d+$/.test(k) && Number(k) < products,
  };
  const sel = {};
  for (const dim of QBR_DIMS) sel[dim] = new Set((Array.isArray(state.sel?.[dim]) ? state.sel[dim] : []).map(String).filter(known[dim]));
  const inSel = (dim, key) => !sel[dim].size || sel[dim].has(key);
  const passProd = Uint8Array.from(M.products, (p, i) => (inSel('line', p.line) && inSel('company', p.company) && inSel('product', String(i)) ? 1 : 0));
  const passPlace = Uint8Array.from(M.provinces, (_, i) => (inSel('geo', M.geoOf[i]) && inSel('area', M.areaOf[i]) && inSel('province', String(i)) ? 1 : 0));

  // ---- a product in a province: everything added up, before anything is left out
  const sums = Array.from({ length: SUMS }, () => new Float64Array(products * places));
  const has = new Uint8Array(products * places), ruled = new Uint8Array(products * places);      // ruled: the year's targets hold a row for the pair
  const TV = [M.whole ? T.value_whole : T.value, M.hasUnits ? (M.whole ? T.units_whole : T.units) : null];
  const SV = [S.value, M.hasUnits ? S.units : null], TD = [M.hasToDay.value ? S.value_td : null, M.hasUnits && M.hasToDay.units ? S.units_td : null];
  const chart = Array.from({ length: 12 }, () => ({ sales: 0, target: 0, any: 0 }));      // every sale and target of the lines shown, in value: as the old chart
  const inChart = (prod, prov) => M.standing[prod] === 0 && passProd[prod] && passPlace[prov] && M.geoOf[prov] !== NO_GEO;
  for (let i = 0; i < T.ym.length; i++) {
    if (Math.floor(T.ym[i] / 100) !== year) continue;
    const m = T.ym[i] % 100, k = T.prod[i] * places + T.prov[i];
    ruled[k] = 1;
    if (inChart(T.prod[i], T.prov[i])) { chart[m - 1].target += TV[0][i]; chart[m - 1].any |= 1; }
    if (m > upTo) continue;
    for (let z = 0; z < 2; z++) if (TV[z]) { sums[z * PER + T_Y][k] += TV[z][i]; if (inP(m)) sums[z * PER + T_P][k] += TV[z][i]; }
    has[k] |= HAS[T_Y];
    if (!inP(m)) continue;
    has[k] |= HAS[T_P];
    if (M.planFree.units) sums[PLAN_FREE][k] += T.foc_whole[i];
    if (M.planFree.value) sums[PLAN_FREE_VALUE][k] += T.foc_value[i];
  }
  for (let i = 0; i < S.ym.length; i++) {
    const y = Math.floor(S.ym[i] / 100), m = S.ym[i] % 100, k = S.prod[i] * places + S.prov[i];
    if (y === year) {
      if (m <= lastM && inChart(S.prod[i], S.prov[i])) { chart[m - 1].sales += S.value[i]; chart[m - 1].any |= 2; }
      if (m > upTo) continue;
      for (let z = 0; z < 2; z++) if (SV[z]) { sums[z * PER + S_Y][k] += SV[z][i]; if (inP(m)) sums[z * PER + S_P][k] += SV[z][i]; }
      has[k] |= HAS[S_Y];
      if (!inP(m)) continue;
      has[k] |= HAS[S_P];
      if (!M.hasFree.units) continue;
      sums[FREE][k] += S.foc[i];
      if (!M.hasFree.value) continue;
      if (S.foc_value[i] === null) sums[UNPRICED][k] += S.foc[i]; else sums[FREE_VALUE][k] += S.foc_value[i];
    } else if (y === year - 1 && m <= upTo) {
      // the same months of the year before; the month that is still running is counted to the same day, where the file can
      for (let z = 0; z < 2; z++) if (SV[z]) {
        const v = m === partialM && TD[z] ? TD[z][i] : SV[z][i];
        sums[z * PER + SPLY_Y][k] += v; if (inP(m)) sums[z * PER + SPLY_P][k] += v;
      }
      has[k] |= HAS[SPLY_Y] | (inP(m) ? HAS[SPLY_P] : 0);
    }
  }

  // ---- what counts, rolled up table by table
  const level = {
    line: (prod) => M.products[prod].line, company: (prod) => M.products[prod].company,
    product: (prod) => prod, province: (prod, prov) => prov,
  };
  const names = Object.keys(TABLES);
  const trees = Object.fromEntries(names.map((t) => [t, { total: node(), top: new Map(), apart: new Map() }]));
  const out = { rule: 0, place: 0, line: 0 };                      // sales of the quarter that the tables leave out, and why
  const unpriced = { free: 0, none: 0 };                           // free units of the quarter that count, and those of them without a price
  const into = (n, k) => { for (let f = 0; f < SUMS; f++) n.sums[f] += sums[f][k]; n.has |= has[k]; };
  for (let prod = 0; prod < products; prod++) {
    if (!passProd[prod]) continue;
    const stands = M.standing[prod];
    for (let prov = 0; prov < places; prov++) {
      const k = prod * places + prov;
      if ((!has[k] && !ruled[k]) || !passPlace[prov]) continue;
      const sold = has[k] & HAS[S_P] ? sums[S_P][k] : 0;
      if (stands === 2) { out.line += sold; continue; }
      if (stands === 1 && !M.fullAccess) continue;                 // not this person's to see here, so not named as left out either
      if (M.geoOf[prov] === NO_GEO) { if (stands === 0) out.place += sold; continue; }
      if (!ruled[k]) { if (stands === 0) out.rule += sold; continue; }
      if (!has[k]) continue;                                       // a target row in months after the ones shown, and nothing else: not a row yet
      for (const t of names) {
        const tree = trees[t];
        let map = stands === 0 ? tree.top : tree.apart;
        for (const lv of TABLES[t].levels) {
          const key = level[lv](prod, prov);
          let child = map.get(key);
          if (!child) map.set(key, child = node());
          into(child, k);
          map = child.children ??= new Map();
        }
        if (stands === 0) into(tree.total, k);
      }
      if (stands === 0) { unpriced.free += sums[FREE][k]; unpriced.none += sums[UNPRICED][k]; }
    }
  }

  // ---- the rows that are in view: the first level of each table, and under an opened row its own rows
  const open = new Set(Array.isArray(state.open) ? state.open.map(String) : []);
  const label = {
    line: (k) => [k, ''], company: (k) => [k, ''], product: (k) => [M.products[k].name, M.products[k].code],
    province: (k) => [M.provinces[k], M.geoOf[k] === NO_GEO ? '' : M.geoOf[k]],
  };
  const listed = (t, map, apartRows) => {
    const def = TABLES[t], rows = [];
    const cells = (n) => (def.measure ? cellsOf(n, def.measure === 'units' ? PER : 0, def.measure !== 'units' || M.hasUnits) : freeOf(n, M));
    const walk = (nodes, depth, path) => {
      const lv = def.levels[depth];
      const sorted = [...nodes].map(([key, n]) => ({ key, n, text: label[lv](key) })).sort((a, b) => a.text[0].localeCompare(b.text[0]) || String(a.key).localeCompare(String(b.key)));
      for (const { key, n, text } of sorted) {
        const rowKey = `${path}${path.endsWith(':') ? '' : '|'}${key}`, opens = depth < def.levels.length - 1;
        rows.push({ key: rowKey, level: depth, kind: lv, label: text[0], sub: text[1], open: opens ? open.has(rowKey) : null, cells: cells(n) });
        if (opens && open.has(rowKey)) walk(n.children, depth + 1, rowKey);
      }
    };
    walk(map, 0, `${def.id}${apartRows ? 'x' : ''}:`);
    return rows;
  };
  const tables = Object.fromEntries(names.map((t) => {
    const def = TABLES[t], tree = trees[t];
    const total = def.measure ? cellsOf(tree.total, def.measure === 'units' ? PER : 0, def.measure !== 'units' || M.hasUnits) : freeOf(tree.total, M);
    return [t, { levels: def.levels, measure: def.measure, rows: listed(t, tree.top, false), total, apartRows: listed(t, tree.apart, true) }];
  }));

  const pick = { line: (k) => k, company: (k) => k, geo: (k) => k, area: (k) => k, province: (k) => M.provinces[k], product: (k) => M.products[k].name };
  const options = qbrOptions(M), chosen = Object.fromEntries(QBR_DIMS.map((dim) => [dim, [...sel[dim]]]));
  const listedGeos = ['BGD', 'KRG'].filter((g) => M.geoOf.some((x, i) => x === g && (options.lists.province ?? []).some((o) => o.key === String(i))));
  const areas = [...new Set((options.lists.province ?? []).map((o) => M.areaOf[Number(o.key)]).filter((a) => a !== NO_AREA))].sort((a, b) => a.localeCompare(b));
  const view = {
    page: 'qbr', year, years: M.years, quarter, months, lastM, partialM, upTo, tdDay: M.through.d, through: M.through,
    running: months.includes(partialM) || (quarter > 0 && months.length < 3),      // the quarter is not finished: it stands for its months that have begun
    hasUnits: M.hasUnits,
    quarters: [1, 2, 3, 4].map((q) => {
      const all3 = monthsOfQuarter(q), on = all3.filter((m) => m <= lastM);
      return { q, future: on.length === 0, from: (on.length ? on : all3)[0], to: (on.length ? on : all3).at(-1), whole: on.length === 3 && !on.includes(partialM) };
    }),
    tables, apartLines: M.fullAccess ? M.apartLines : [],
    chart: chart.map((c, i) => ({ m: i + 1, future: i + 1 > lastM, partial: i + 1 === partialM, sales: i + 1 > lastM || !(c.any & 2) ? null : c.sales, target: c.any & 1 ? c.target : null })),
    out, unpriced, free: M.hasFree, planFree: M.planFree, toDay: !partialM || Boolean(TD[0]), whole: M.whole, billsOut: M.billsOut,
    targetVersion: M.targetVersionOf(year), leftOut: M.leftOutOf(year), fullAccess: M.fullAccess, builtAt: M.builtAt, empty: M.empty,
    geos: listedGeos, areas,
    picked: QBR_DIMS.flatMap((dim) => chosen[dim].map((key) => ({ dim, key, label: pick[dim](key) }))),
    sel: chosen, finds: options.kinds, conflict: cannotBe(options, chosen),
  };
  view.activity = activityOf(state.extra, M, { year, months, sel });
  return view;
}

// ---- the Activity Review: the products shown to doctors in the months of the quarter, by speciality and by product
// x: { model, error } as the tab holds the QBR file. M: the sales model, for what the names that are selected mean.
export function activityOf(x, M, { year, months, sel }) {
  const A = x?.model ?? null;
  if (!A) return { state: x?.error ? (['not_found', 'no_file'].includes(x.error) ? 'none' : ['bad_request', 'unknown_page'].includes(x.error) ? 'off' : 'failed') : 'loading' };
  // what is selected, in the words of this file: a product by its code, a line and a company by their names, a place by its name
  const codes = new Set([...sel.product].map((k) => M.products[Number(k)].code));
  const lines = new Set([...sel.line].map(nameKey)), companies = new Set([...sel.company].map(nameKey));
  const provs = new Set([...sel.province].map((k) => plain(M.provinces[Number(k)] === NO_PROVINCE ? '' : M.provinces[Number(k)])));
  const passProd = Uint8Array.from(A.products, (p) => (p.shown && (!codes.size || codes.has(p.code)) && (!lines.size || lines.has(p.lineKey)) && (!companies.size || companies.has(p.companyKey)) ? 1 : 0));
  const passPlace = Uint8Array.from(A.provinces, (_, i) => ((!sel.geo.size || sel.geo.has(A.geoOf[i])) && (!sel.area.size || sel.area.has(A.areaOf[i])) && (!provs.size || provs.has(A.placeKey[i])) ? 1 : 0));

  const nSpec = A.specialities.length, nProd = A.products.length;
  const specRows = new Float64Array(nSpec), prodRows = new Float64Array(nProd), barRows = new Float64Array(nProd);
  const specSeen = Array.from({ length: nSpec }, () => new Set()), prodSeen = Array.from({ length: nProd }, () => new Set());
  const cross = new Map();      // product * specialities + speciality -> rows
  const lo = year * 100 + (months[0] ?? 13), hi = year * 100 + (months.at(-1) ?? 0);
  let all = 0;
  for (let i = 0; i < A.ym.length; i++) {
    if (A.ym[i] < lo || A.ym[i] > hi) continue;
    const e = A.entry[i], p = A.prod[i];
    if (!passProd[p] || !passPlace[A.prov[e]]) continue;
    const s = A.spec[e], c = A.cust[e], rows = A.n[i];
    all += rows; specRows[s] += rows; prodRows[p] += rows;
    if (!A.notInBar[s]) barRows[p] += rows;
    if (c !== A.none) { specSeen[s].add(c); prodSeen[p].add(c); }
    cross.set(p * nSpec + s, (cross.get(p * nSpec + s) ?? 0) + rows);
  }
  // the first so many of a list by its rows, and whatever has as many rows as the last of them, as the old page's filter takes them
  const top = (rows, names, most) => {
    const order = [...rows.keys()].filter((i) => rows[i] > 0).sort((a, b) => rows[b] - rows[a] || names(a).localeCompare(names(b)) || a - b);
    return order.filter((i, at) => at < most || rows[i] === rows[order[most - 1]]);
  };
  const union = (sets) => { const seen = new Set(); for (const s of sets) for (const c of s) seen.add(c); return seen.size; };

  // the universe of a speciality: every customer that has a row of it, in the places in view, whatever the day and the product
  const topSpec = top(specRows, (i) => A.specialities[i], TOP_SPECIALITIES), inTop = new Uint8Array(nSpec);
  for (const s of topSpec) inTop[s] = 1;
  const known = Array.from({ length: nSpec }, () => new Set()), knownTop = new Set();
  for (let e = 0; e < A.cust.length; e++) {
    const s = A.spec[e];
    if (!inTop[s] || !passPlace[A.prov[e]] || A.cust[e] === A.none) continue;
    known[s].add(A.cust[e]); knownTop.add(A.cust[e]);
  }
  const specialities = topSpec.map((s) => ({
    key: s, label: A.specialities[s], rows: specRows[s], share: divide(specRows[s], all), clients: specSeen[s].size, universe: known[s].size, frequency: divide(specRows[s], specSeen[s].size),
  }));
  const specTotal = specialities.reduce((a, r) => a + r.rows, 0), specClients = union(topSpec.map((s) => specSeen[s]));
  const topProd = top(prodRows, (i) => A.products[i].name, TOP_PRODUCTS), shownRows = topProd.reduce((a, p) => a + prodRows[p], 0);
  const productRows = topProd.map((p) => ({
    key: p, label: A.products[p].name, sub: A.products[p].code, rows: prodRows[p], share: divide(prodRows[p], shownRows), clients: prodSeen[p].size, frequency: divide(prodRows[p], prodSeen[p].size),
  }));
  const prodClients = union(topProd.map((p) => prodSeen[p]));
  // the bar: the ten products with the most rows (without the specialities the file names as left out), each split by speciality. The specialities with
  // the most rows among them are named; the others stand together
  const barProd = top(barRows, (i) => A.products[i].name, TOP_PRODUCTS), partRows = new Float64Array(nSpec);
  for (const p of barProd) for (let s = 0; s < nSpec; s++) if (!A.notInBar[s]) partRows[s] += cross.get(p * nSpec + s) ?? 0;
  const parts = [...partRows.keys()].filter((s) => partRows[s] > 0).sort((a, b) => partRows[b] - partRows[a] || A.specialities[a].localeCompare(A.specialities[b])).slice(0, BAR_PARTS);
  const others = parts.length < [...partRows].filter((r) => r > 0).length;
  const bar = barProd.map((p) => {
    const named = parts.map((s) => cross.get(p * nSpec + s) ?? 0), rest = barRows[p] - named.reduce((a, b) => a + b, 0);
    return { key: p, label: A.products[p].name, rows: barRows[p], parts: [...named, ...(others ? [rest] : [])].map((r) => ({ rows: r, share: divide(r, barRows[p]) })) };
  });
  return {
    state: 'ok', through: A.through, firstYear: A.firstYear, before: year < A.firstYear, builtAt: A.builtAt,
    all, specialities, specTotal: { rows: specTotal, share: divide(specTotal, all), clients: specClients, universe: knownTop.size, frequency: divide(specTotal, specClients) },
    products: productRows, prodTotal: { rows: shownRows, share: divide(shownRows, shownRows), clients: prodClients, frequency: divide(shownRows, prodClients) },
    bar, barParts: [...parts.map((s) => A.specialities[s]), ...(others ? ['Other specialities'] : [])], barRest: others, barLeftOut: A.specialities.filter((_, s) => A.notInBar[s]),
  };
}
