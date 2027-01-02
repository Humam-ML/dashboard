// The SVT model: sales against targets, counted the way the old dashboard's page of that name counts them (DATA.md, "The SVT page").
// It reads the sales file, the one the Sales page reads. Pure functions, no page and no network (dev/test-svt.mjs).
//
// What counts:
//   - a sale or a target only in a province of the company's list (a place that has a Geo), of a product that has a company line;
//   - in the KRG provinces a product counts only where its target value, from January to the last month shown, is above zero in that
//     province. In every other province every sale and every target counts, with or without the other;
//   - the lines that the file names as shown to full access only are not in the figures. People with full access get them in a
//     block of their own under the total; everyone else does not get them on this page.
// A figure with nothing behind it (no target row, no sale) is null, not 0, and the ratios follow the old dashboard's arithmetic:
// nothing counts as 0 beside a number, nothing less nothing is nothing, and a division by nothing or by 0 gives nothing.
import { NO_COMPANY, NO_GEO, NO_LINE, buildModel, cannotBe, monthsOfQuarter, namedOptions, offered, optionsOf, orderOptions, periodOf } from './model.js?v=20270102c';

export const NO_AREA = '(no area)';
// What the page can be narrowed to. Line, company and product hang on the product; Geo, area and province on the place.
export const SVT_DIMS = ['line', 'company', 'geo', 'area', 'province', 'product'];
export const SVT_FILTER = ['product', 'company', 'line', 'province'];      // what the filter finds by name; Geo and area have rows of their own
// The columns of the matrix, in the order of the old dashboard's page. pct: a ratio, shown in percent.
export const COLUMNS = [
  { key: 'tFYR', name: 'Target FYR' }, { key: 'sPYR', name: 'Sales PYR' }, { key: 'tGr', name: 'Target Gr%', pct: true },
  { key: 'tYTD', name: 'Target YTD' }, { key: 'sYTD', name: 'Sales YTD' }, { key: 'gap', name: 'Gap vs Target' }, { key: 'ach', name: 'Achievement%', pct: true },
  { key: 'sSPLY', name: 'Sales SPLY' }, { key: 'sGr', name: 'Sales Gr%', pct: true }, { key: 'foc', name: 'Sales FOC' }, { key: 'focPct', name: 'FOC%', pct: true },
];

// what is added up for a product in a province, and which of it has anything behind it
const T_FYR = 0, S_PYR = 1, T_YTD = 2, S_YTD = 3, S_SPLY = 4, FOC_VALUE = 5, FREE = 6, UNPRICED = 7, SUMS = 8;
const HAS = [1, 2, 4, 8, 16];      // a bit for each of the first five sums: some row stands behind it

const minus = (a, b) => (a === null && b === null ? null : (a ?? 0) - (b ?? 0));
const divide = (a, b) => (a === null || b === null || b === 0 ? null : a / b);
const full = (t, c) => Array.isArray(t[c]) && t[c].length === t.ym.length;

export function buildSvtModel(file) {
  const base = buildModel(file);      // the same file: its checks, its products and provinces, its years
  const S = file.sales, T = file.targets, places = base.provinces.length;
  // the Geo and the area of a province as the file names them (dashboard cell version 10 on); an older file: the Geo by the page's own rule, no areas
  const named = (list) => Array.isArray(list) && list.length === places;
  const geoOf = named(file.province_geo) ? file.province_geo.map((g) => (g === 'BGD' || g === 'KRG' ? g : NO_GEO)) : base.geoOf;
  const hasAreas = named(file.province_area);
  const areaOf = base.provinces.map((_, i) => (hasAreas && String(file.province_area[i] ?? '').trim()) || NO_AREA);
  // a line's name as it is compared with the file's list: capitals and stray blanks do not matter
  const lineKey = (name) => String(name ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
  const apart = new Set((Array.isArray(file.lines_full_access_only) ? file.lines_full_access_only : []).map(lineKey).filter(Boolean));
  // where a product stands: 0 in the figures, 1 in a line that only full access is shown, 2 without a company line (not on the page)
  const standing = Uint8Array.from(base.products, (p) => (p.line === NO_LINE ? 2 : apart.has(lineKey(p.line)) ? 1 : 0));
  return {
    products: base.products, provinces: base.provinces, geoOf, areaOf, standing, billsOut: base.billsOut,
    sales: S, targets: T, through: base.through, years: base.years,
    hasUnits: base.hasUnits,
    hasToDay: { value: full(S, 'value_td'), units: full(S, 'units_td') },        // last year can be counted to the same day of the running month
    // the file holds the free units, and their value
    hasFree: { value: full(S, 'foc') && full(S, 'foc_value'), units: full(S, 'foc') },
    whole: full(T, 'value_whole') && full(T, 'units_whole'),                       // the targets as the old dashboard adds them up
    apartLines: [...new Set(base.products.filter((_, i) => standing[i] === 1).map((p) => p.line))].sort((a, b) => a.localeCompare(b)),
    targetVersionOf: base.targetVersionOf, leftOutOf: base.leftOutOf, fullAccess: base.fullAccess, builtAt: base.builtAt,
    empty: S.ym.length === 0 && T.ym.length === 0,
  };
}

// On the page at all: a product that has a line, and for a line shown to full access only, a person who has full access.
const onPage = (M, prod) => M.standing[prod] === 0 || (M.standing[prod] === 1 && M.fullAccess);

// The names the page's filter can be searched for (see salesOptions): products, companies, lines and provinces that are on the page,
// the largest first by the latest year's net sales. combos: every product in a province that a sale or a target names.
export const svtOptions = (M) => optionsOf(M, () => {
  const S = M.sales, T = M.targets, places = M.provinces.length, year = M.years.at(-1) ?? M.through.y, begun = (ym) => Math.floor(ym / 100) <= M.through.y;
  const prodSize = new Float64Array(M.products.length), provSize = new Float64Array(places);
  const usedProd = new Uint8Array(M.products.length), usedProv = new Uint8Array(places);
  const pairs = new Set(), combos = { product: [], company: [], line: [], province: [], geo: [], area: [] };
  for (const t of [S, T]) for (let i = 0; i < t.ym.length; i++) {
    const prod = t.prod[i], prov = t.prov[i];
    if (!begun(t.ym[i]) || !onPage(M, prod) || M.geoOf[prov] === NO_GEO) continue;
    usedProd[prod] = 1; usedProv[prov] = 1;
    if (t === S && Math.floor(t.ym[i] / 100) === year) { prodSize[prod] += t.value[i] ?? 0; provSize[prov] += t.value[i] ?? 0; }
    const pair = prod * places + prov;
    if (pairs.has(pair)) continue;
    pairs.add(pair);
    combos.product.push(String(prod)); combos.company.push(M.products[prod].company); combos.line.push(M.products[prod].line);
    combos.province.push(String(prov)); combos.geo.push(M.geoOf[prov]); combos.area.push(M.areaOf[prov]);
  }
  const prods = [...usedProd.keys()].filter((i) => usedProd[i]), provs = [...usedProv.keys()].filter((i) => usedProv[i]);
  return offered(SVT_FILTER, {
    line: namedOptions(prods.map((i) => [M.products[i].line, prodSize[i]])),
    company: namedOptions(prods.map((i) => [M.products[i].company, prodSize[i]])),
    province: orderOptions(provs.map((i) => ({ key: String(i), label: M.provinces[i], sub: M.areaOf[i] === NO_AREA ? M.geoOf[i] : M.areaOf[i], code: '', size: provSize[i] }))),
    product: orderOptions(prods.map((i) => ({ key: String(i), label: M.products[i].name, sub: M.products[i].company === NO_COMPANY ? '' : M.products[i].company, code: M.products[i].code, size: prodSize[i] }))),
  }, combos);
});

// One row of the matrix, or the total: the sums of the products in provinces under it.
const node = () => ({ sums: new Float64Array(SUMS), has: 0 });

// The eleven figures of a row. free: whether the file holds the free units (and, in value, their value).
function cellsOf(n, measure, free) {
  const s = n.sums, at = (i) => (n.has & HAS[i] ? s[i] : null);
  const tFYR = at(T_FYR), sPYR = at(S_PYR), tYTD = at(T_YTD), sYTD = at(S_YTD), sSPLY = at(S_SPLY);
  // free units: all of them in units; in value the ones that have a price, and nothing where there are free units and none of them has one
  const noPrice = Math.abs(s[UNPRICED]) > 1e-9 && Math.abs(s[FREE] - s[UNPRICED]) < 1e-9;
  const foc = !free || sYTD === null ? null : measure === 'units' ? s[FREE] : noPrice ? null : s[FOC_VALUE];
  return {
    tFYR, sPYR, tGr: divide(minus(tFYR, sPYR), sPYR), tYTD, sYTD, gap: minus(sYTD, tYTD), ach: divide(sYTD, tYTD),
    sSPLY, sGr: divide(minus(sYTD, sSPLY), sSPLY), foc, focPct: measure === 'units' ? divide(foc, minus(sYTD, foc)) : divide(foc, sYTD),
  };
}

// state: {
//   year, period (see periodOf), measure: 'value' | 'units',
//   sel: { line: [], company: [], geo: [], area: [], province: [], product: [] }, what the page is narrowed to; several of each can be,
//   open: the keys of the rows that are opened (a line, a company, a product)
// }
// Keys: a line, a company and an area by their names, a Geo by BGD or KRG, a province and a product by their position in the file's
// lists, as text. A row: 'l:<line>', 'c:<line>|<company>', 'p:<product>'.
export function computeSvtView(M, state = {}) {
  const S = M.sales, T = M.targets, places = M.provinces.length, products = M.products.length;
  const year = state.year;
  const { lastM, partialM, picks, inPeriod, quartersPicked, month, quarter } = periodOf(M.through, year, state.period);
  const measure = state.measure === 'units' && M.hasUnits ? 'units' : 'value';
  const free = M.hasFree[measure];
  const SV = S[measure], TD = M.hasToDay[measure] ? S[`${measure}_td`] : null;
  const TV = M.whole ? T[`${measure}_whole`] : T[measure];      // the targets shown: as the old dashboard adds them up, where the file has them so
  const TK = M.whole ? T.value_whole : T.value;                 // what the KRG rule looks at: the target in value, whatever is shown
  const upTo = picks.length ? picks.at(-1) : lastM;             // the last month shown: the rule takes the target from January to it

  // what is selected, reduced to keys that exist
  const known = {
    line: (k) => M.products.some((p) => p.line === k), company: (k) => M.products.some((p) => p.company === k),
    geo: (k) => k === 'BGD' || k === 'KRG', area: (k) => M.areaOf.includes(k),
    province: (k) => /^\d+$/.test(k) && Number(k) < places, product: (k) => /^\d+$/.test(k) && Number(k) < products,
  };
  const sel = {};
  for (const dim of SVT_DIMS) sel[dim] = new Set((Array.isArray(state.sel?.[dim]) ? state.sel[dim] : []).map(String).filter(known[dim]));
  const inSel = (dim, key) => !sel[dim].size || sel[dim].has(key);
  const passProd = Uint8Array.from(M.products, (p, i) => (inSel('line', p.line) && inSel('company', p.company) && inSel('product', String(i)) ? 1 : 0));
  const passPlace = Uint8Array.from(M.provinces, (_, i) => (inSel('geo', M.geoOf[i]) && inSel('area', M.areaOf[i]) && inSel('province', String(i)) ? 1 : 0));

  // ---- a product in a province: everything added up, before anything is left out
  const sums = Array.from({ length: SUMS }, () => new Float64Array(products * places));
  const has = new Uint8Array(products * places), ruleTarget = new Float64Array(products * places);
  const chart = Array.from({ length: 12 }, () => ({ sales: 0, target: 0, any: 0 }));      // every sale and target of the lines shown, in value: as the old chart
  const inChart = (prod, prov) => M.standing[prod] === 0 && passProd[prod] && passPlace[prov] && M.geoOf[prov] !== NO_GEO;
  for (let i = 0; i < T.ym.length; i++) {
    if (Math.floor(T.ym[i] / 100) !== year) continue;
    const m = T.ym[i] % 100, k = T.prod[i] * places + T.prov[i];
    sums[T_FYR][k] += TV[i]; has[k] |= HAS[T_FYR];
    if (inPeriod(m)) { sums[T_YTD][k] += TV[i]; has[k] |= HAS[T_YTD]; }
    if (m <= upTo) ruleTarget[k] += TK[i];
    if (inChart(T.prod[i], T.prov[i])) { chart[m - 1].target += TK[i]; chart[m - 1].any |= 1; }
  }
  for (let i = 0; i < S.ym.length; i++) {
    const y = Math.floor(S.ym[i] / 100), m = S.ym[i] % 100, k = S.prod[i] * places + S.prov[i];
    if (y === year) {
      if (m <= lastM && inChart(S.prod[i], S.prov[i])) { chart[m - 1].sales += S.value[i]; chart[m - 1].any |= 2; }
      if (!inPeriod(m)) continue;
      sums[S_YTD][k] += SV[i]; has[k] |= HAS[S_YTD];
      if (!M.hasFree.units) continue;
      sums[FREE][k] += S.foc[i];
      if (!M.hasFree.value) continue;
      if (S.foc_value[i] === null) sums[UNPRICED][k] += S.foc[i]; else sums[FOC_VALUE][k] += S.foc_value[i];
    } else if (y === year - 1) {
      sums[S_PYR][k] += SV[i]; has[k] |= HAS[S_PYR];
      // the same months of the year before; the month that is still running is counted to the same day, where the file can
      if (inPeriod(m)) { sums[S_SPLY][k] += m === partialM && TD ? TD[i] : SV[i]; has[k] |= HAS[S_SPLY]; }
    }
  }

  // ---- what counts, rolled up: the total, and line > company > product > province
  const total = node(), tree = new Map(), apart = new Map();      // apart: the lines that only full access is shown, under the total
  const out = { place: 0, line: 0, rule: 0 };                      // sales of the period that the page leaves out, and why
  const unpriced = { free: 0, none: 0 };                           // free units of the period that count, and those of them without a price
  const into = (n, k) => { for (let f = 0; f < SUMS; f++) n.sums[f] += sums[f][k]; n.has |= has[k]; };
  const child = (map, key, make) => { let c = map.get(key); if (!c) map.set(key, c = make()); return c; };
  for (let prod = 0; prod < products; prod++) {
    if (!passProd[prod]) continue;
    const p = M.products[prod], stands = M.standing[prod];
    for (let prov = 0; prov < places; prov++) {
      const k = prod * places + prov;
      if (!has[k] || !passPlace[prov]) continue;
      const sold = has[k] & HAS[S_YTD] ? sums[S_YTD][k] : 0;
      if (stands === 2) { out.line += sold; continue; }
      if (stands === 1 && !M.fullAccess) continue;                 // not this person's to see here, so not named as left out either
      if (M.geoOf[prov] === NO_GEO) { if (stands === 0) out.place += sold; continue; }      // what is named as left out is what the total would hold, so not the lines under it
      if (M.geoOf[prov] === 'KRG' && !(ruleTarget[k] > 0)) { if (stands === 0) out.rule += sold; continue; }
      const line = child(stands === 0 ? tree : apart, p.line, () => ({ node: node(), companies: new Map() }));
      const company = child(line.companies, p.company, () => ({ node: node(), products: new Map() }));
      const product = child(company.products, prod, () => ({ node: node(), provinces: [] }));
      const here = node();
      into(here, k); into(product.node, k); into(company.node, k); into(line.node, k);
      product.provinces.push({ prov, node: here });
      if (stands === 0) { into(total, k); unpriced.free += sums[FREE][k]; unpriced.none += sums[UNPRICED][k]; }
    }
  }

  // ---- the rows that are in view: every line, and under an opened row its own rows
  const open = new Set(Array.isArray(state.open) ? state.open.map(String) : []);
  const byName = (a, b) => a[0].localeCompare(b[0]);
  const depth = [[], []];      // the keys that open every line, and every line and company
  const listed = (lines) => {
    const rows = [];
    const row = (key, level, kind, label, sub, n, opens) => rows.push({ key, level, kind, label, sub, open: opens ? open.has(key) : null, cells: cellsOf(n, measure, free) });
    for (const [lineName, line] of [...lines].sort(byName)) {
      const lk = `l:${lineName}`;
      depth[0].push(lk); depth[1].push(lk);
      row(lk, 0, 'line', lineName, '', line.node, true);
      for (const [companyName, company] of [...line.companies].sort(byName)) {
        const ck = `c:${lineName}|${companyName}`;
        depth[1].push(ck);
        if (!open.has(lk)) continue;
        row(ck, 1, 'company', companyName, '', company.node, true);
        if (!open.has(ck)) continue;
        for (const [prod, product] of [...company.products].sort((a, b) => M.products[a[0]].name.localeCompare(M.products[b[0]].name) || a[0] - b[0])) {
          const pk = `p:${prod}`;
          row(pk, 2, 'product', M.products[prod].name, M.products[prod].code, product.node, true);
          if (!open.has(pk)) continue;
          for (const place of product.provinces.sort((a, b) => M.provinces[a.prov].localeCompare(M.provinces[b.prov]))) {
            row(`${pk}|${place.prov}`, 3, 'province', M.provinces[place.prov], M.geoOf[place.prov], place.node, false);
          }
        }
      }
    }
    return rows;
  };
  const rows = listed(tree), apartRows = listed(apart);

  const label = {
    line: (k) => k, company: (k) => k, geo: (k) => k, area: (k) => k, province: (k) => M.provinces[k], product: (k) => M.products[k].name,
  };
  const options = svtOptions(M), chosen = Object.fromEntries(SVT_DIMS.map((dim) => [dim, [...sel[dim]]]));
  const listedGeos = ['BGD', 'KRG'].filter((g) => M.geoOf.some((x, i) => x === g && (options.lists.province ?? []).some((o) => o.key === String(i))));
  const areas = [...new Set((options.lists.province ?? []).map((o) => M.areaOf[Number(o.key)]).filter((a) => a !== NO_AREA))].sort((a, b) => a.localeCompare(b));
  return {
    page: 'svt', year, years: M.years, measure, hasUnits: M.hasUnits, picks, quartersPicked, month, quarter, lastM, partialM, tdDay: M.through.d, through: M.through,
    // a quarter stands for its months that have begun (for the period's buttons and its wording)
    quarters: [1, 2, 3, 4].map((q) => {
      const all3 = monthsOfQuarter(q), begun = all3.filter((m) => m <= lastM), future = begun.length === 0, ms = future ? all3 : begun;
      return { q, future, from: ms[0], to: ms.at(-1), whole: begun.length === 3, partial: begun.includes(partialM) };
    }),
    rows, total: cellsOf(total, measure, free), apartRows, apartLines: M.fullAccess ? M.apartLines : [], depth,
    // the chart: each month's sales and target in value; a month that has not begun has a target only, a month with neither has nothing
    chart: chart.map((c, i) => ({ m: i + 1, future: i + 1 > lastM, partial: i + 1 === partialM, sales: i + 1 > lastM || !(c.any & 2) ? null : c.sales, target: c.any & 1 ? c.target : null })),
    out, free, unpriced, toDay: !partialM || Boolean(TD), whole: M.whole, billsOut: M.billsOut,
    targetVersion: M.targetVersionOf(year), leftOut: M.leftOutOf(year), fullAccess: M.fullAccess, builtAt: M.builtAt, empty: M.empty,
    geos: listedGeos, areas,
    picked: SVT_DIMS.flatMap((dim) => chosen[dim].map((key) => ({ dim, key, label: label[dim](key) }))),
    sel: chosen, finds: options.kinds, conflict: cannotBe(options, chosen),
  };
}
