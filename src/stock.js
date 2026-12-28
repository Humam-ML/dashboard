// The stock model: turns a person's stock file into the numbers the Stock page shows.
// Pure functions, no page and no network, so they can be tested by themselves (dev/test-stock.mjs).
//
// There are two stocks, and they are never added together:
//   office   the company's own warehouses, a snapshot at each month end and one of the running month (the stock table of Phenix)
//   depots   what the depots hold of the company's products, from the list that is kept by hand, one list a month
// The file (see DATA.md) has, for each of the two, the stock at each of its dates and what went out by month:
//   office.stock[date, prod, store, status, bucket] -> units      office.out[ym, prod, geo]   -> units sold (the sales table)
//   depot.stock[date, prod, depot]                  -> units      depot.out[ym, prod, depot]  -> units ordered from that depot (liquidation)
// Which rows count is decided where the file is written. The page only adds up.
//
// Three figures: the stock at a date, the units going out per month (the average of the three full months before that date),
// and the cover: the stock divided by what goes out per month, in months.
import { NO_COMPANY, NO_GEO, NO_LINE, NO_PROVINCE, PAGE_ROWS, geoOfProvince, merger } from './model.js?v=20261228a';

export const STOCK_FIRST_YEAR = 2026;
export const KINDS = ['office', 'depots'];
export const WINDOW = 3;                 // the months the "going out per month" is averaged over
export const BUCKETS = ['expired', 'under 3 months', '3 to 6 months', '6 to 12 months', 'over 12 months', 'no expiry date'];
export const NO_STATUS = '(no status)';
// Everything a figure can be narrowed by. Not all of it applies to both stocks.
export const STOCK_DIMS = ['line', 'company', 'product', 'store', 'depot', 'geo', 'province', 'expiry'];
const BY = { office: ['line', 'company', 'product', 'store', 'geo', 'expiry'], depots: ['line', 'company', 'product', 'depot', 'province'] };
const NARROWS = { office: BY.office, depots: [...BY.depots, 'geo'] };
// What went out is known by product and, for the office, by Geo; for the depots by product and depot.
// It is not known by store or by expiry date, so with such a selection the page shows the stock alone.
const OF_OUT = { office: ['line', 'company', 'product', 'geo'], depots: NARROWS.depots };
const COLUMNS = {
  office: { stock: ['date', 'prod', 'store', 'status', 'bucket', 'units'], out: ['ym', 'prod', 'geo', 'units'] },
  depot: { stock: ['date', 'prod', 'depot', 'units'], out: ['ym', 'prod', 'depot', 'units'] },
};
const HAS = 1e-9;
const SLOTS = 15;                        // October of the year before to December of the year: slot = month + 2

const dayOf = (text) => {
  const [y, m, d] = String(text).split('-').map(Number);
  if (!y || !m || !d) throw new Error('The stock file names a date the page cannot read.');
  return { y, m, d, last: d >= new Date(Date.UTC(y, m, 0)).getUTCDate() };
};

export function buildStockModel(file) {
  if (!file || file.format !== 1 || file.page !== 'stock') throw new Error('This is not a stock file the page can read.');
  for (const [part, tables] of Object.entries(COLUMNS)) {
    if (!file[part] || !Array.isArray(file[part].dates)) throw new Error(`The stock file has no "${part}" part.`);
    for (const [table, cols] of Object.entries(tables)) {
      const t = file[part][table];
      if (!t) throw new Error(`The stock file has no "${part}.${table}" part.`);
      for (const c of cols) if (!Array.isArray(t[c]) || t[c].length !== t[cols[0]].length) throw new Error(`The stock file is damaged: ${part}.${table}.${c}.`);
    }
  }
  for (const list of ['lines', 'products', 'stores', 'statuses', 'geos', 'provinces', 'depots']) if (!Array.isArray(file[list])) throw new Error(`The stock file is damaged: ${list}.`);
  // one line can be written with different capitals: such spellings are one line, shown the way most products carry it
  const lineOf = merger(file.products.map((p) => file.lines[p[3]]), NO_LINE);
  const products = file.products.map(([key, name, company, line]) => ({ key: String(key), name: name || String(key) || '(no product code)', company: company || NO_COMPANY, line: lineOf(file.lines[line]) }));
  const geoName = (g) => { const k = String(g ?? '').trim().toUpperCase(); return k === 'BGD' || k === 'KRG' ? k : NO_GEO; };
  const stores = file.stores.map(([name, geo, city]) => ({ name: name || '(no store name)', geo: geoName(geo), city: city || '' }));
  const provinces = file.provinces.map((p) => p || NO_PROVINCE), geoOfProv = provinces.map(geoOfProvince);
  const depots = file.depots.map(([key, name, prov]) => ({ key: String(key), name: name || String(key), prov }));
  const statuses = file.statuses.map((s) => String(s ?? '').trim() || NO_STATUS);
  const sellable = Math.max(0, statuses.findIndex((s) => s.toUpperCase() === 'SELLABLE'));

  const part = (name) => {
    const src = file[name], dates = src.dates.map(dayOf);
    const at = new Map();                  // year and month -> the position of that month's date
    dates.forEach((d, i) => { if (d.y >= STOCK_FIRST_YEAR) at.set(d.y * 100 + d.m, i); });
    return { dates, at, stock: src.stock, out: src.out };
  };
  const office = part('office'), depot = part('depot');
  // the pairs of product and depot on each list: what went out of a depot counts for a list only for the products that list holds
  // for that depot. A row that says the depot holds nothing is such a pair: "has none" is not "not on the list".
  const pairOf = (prod, dep) => prod * depots.length + dep;
  const onList = depot.dates.map(() => new Set());
  for (let i = 0; i < depot.stock.date.length; i++) onList[depot.stock.date[i]]?.add(pairOf(depot.stock.prod[i], depot.stock.depot[i]));
  // the lines each list holds, to say when a line is missing from a list that an earlier one had
  const linesOn = depot.dates.map(() => new Set());
  for (let i = 0; i < depot.stock.date.length; i++) linesOn[depot.stock.date[i]]?.add(products[depot.stock.prod[i]].line);

  const used = (table, col, n) => { const seen = new Uint8Array(n); for (const i of table[col]) seen[i] = 1; return seen; };
  const count = (seen, name) => new Set([...seen.keys()].filter((i) => seen[i]).map(name)).size;
  const oProd = used(office.stock, 'prod', products.length), oStore = used(office.stock, 'store', stores.length), oBucket = used(office.stock, 'bucket', BUCKETS.length);
  const dProd = used(depot.stock, 'prod', products.length), dDepot = used(depot.stock, 'depot', depots.length);
  const many = {
    office: {
      line: count(oProd, (i) => products[i].line) > 1, company: count(oProd, (i) => products[i].company) > 1, product: count(oProd, (i) => i) > 1,
      store: count(oStore, (i) => i) > 1, geo: count(oStore, (i) => stores[i].geo) > 1, expiry: count(oBucket, (i) => i) > 1,
    },
    depots: {
      line: count(dProd, (i) => products[i].line) > 1, company: count(dProd, (i) => products[i].company) > 1, product: count(dProd, (i) => i) > 1,
      depot: count(dDepot, (i) => i) > 1, province: count(dDepot, (i) => depots[i].prov) > 1,
    },
  };
  const years = new Set();
  for (const k of [...office.at.keys(), ...depot.at.keys()]) years.add(Math.floor(k / 100));
  const geos = new Set([...oStore.keys()].filter((i) => oStore[i]).map((i) => stores[i].geo).filter((g) => g !== NO_GEO));
  const usedStatus = used(office.stock, 'status', statuses.length);
  return {
    products, stores, provinces, geoOfProv, depots, statuses, sellable, office, depot, onList, linesOn, pairOf,
    outGeo: file.geos.map(geoName),
    kinds: KINDS.filter((k) => (k === 'office' ? office.at.size : depot.at.size) > 0),
    years: [...years].sort(),
    // a breakdown with a single row says nothing: it is not offered
    dims: { office: BY.office.filter((d) => many.office[d]), depots: BY.depots.filter((d) => many.depots[d]) },
    statusList: statuses.map((_, i) => i).filter((i) => usedStatus[i] || i === sellable),
    geos: ['BGD', 'KRG'].filter((g) => geos.has(g)),
    fullAccess: Boolean(file.full_access),
    builtAt: file.built_at || null,
    empty: office.stock.date.length === 0 && depot.stock.date.length === 0,
  };
}

// The cover in months: what is in stock divided by what goes out per month. Nothing going out: no cover to speak of.
export function coverOf(stock, rate) {
  if (rate === null || stock === null) return { cover: null, noOut: false };
  if (rate > HAS) return { cover: Math.max(stock, 0) / rate, noOut: false };
  return { cover: null, noOut: stock > HAS };
}

// state: {
//   kind: 'office' or 'depots',
//   year,
//   period: [month] for the stock of that month, [] for the latest one of the year,
//   status: the position of a stock status (office only); the sellable stock when it is not given,
//   by: the breakdown shown, order: 'stock' (largest first) or 'cover' (lowest first),
//   sel: { line: [], company: [], product: [], store: [], depot: [], geo: [], province: [], expiry: [] },
//   shown: { <dim>: how many rows of that breakdown are listed },
//   matrix: true for the table view, fig: the figure the table shows: 'ac' (stock), 'out' (went out in the month) or 'cover'
// }
// Keys: a line, a company and a Geo by name; a product, a store, a depot, a province and an expiry class by their position, as text.
export function computeStockView(M, state = {}) {
  const kind = M.kinds.includes(state.kind) ? state.kind : (M.kinds[0] ?? 'office');
  const year = M.years.includes(state.year) ? state.year : (M.years.at(-1) ?? STOCK_FIRST_YEAR);
  const asked = Array.isArray(state.period) ? state.period[0] : state.period;
  const status = M.statusList.includes(Number(state.status)) && state.status !== null && state.status !== '' ? Number(state.status) : M.sellable;

  const known = {
    line: (k) => M.products.some((p) => p.line === k), company: (k) => M.products.some((p) => p.company === k), geo: (k) => k === 'BGD' || k === 'KRG',
    product: (k) => /^\d+$/.test(k) && Number(k) < M.products.length, store: (k) => /^\d+$/.test(k) && Number(k) < M.stores.length,
    depot: (k) => /^\d+$/.test(k) && Number(k) < M.depots.length, province: (k) => /^\d+$/.test(k) && Number(k) < M.provinces.length,
    expiry: (k) => /^\d+$/.test(k) && Number(k) < BUCKETS.length,
  };
  const sel = {};
  for (const dim of STOCK_DIMS) sel[dim] = new Set((Array.isArray(state.sel?.[dim]) ? state.sel[dim] : []).map(String).filter(known[dim]));

  const label = {
    line: (k) => ({ label: k, sub: '' }), company: (k) => ({ label: k, sub: '' }), geo: (k) => ({ label: k, sub: '' }),
    product: (k) => ({ label: M.products[k].name, sub: M.products[k].company === NO_COMPANY ? '' : M.products[k].company }),
    store: (k) => ({ label: M.stores[k].name, sub: [M.stores[k].geo === NO_GEO ? '' : M.stores[k].geo, M.stores[k].city].filter(Boolean).join(', ') }),
    depot: (k) => ({ label: M.depots[k].name, sub: M.provinces[M.depots[k].prov] ?? '' }),
    province: (k) => ({ label: M.provinces[k], sub: '' }),
    expiry: (k) => ({ label: BUCKETS[k], sub: '' }),
  };
  const nouns = { line: 'company lines', company: 'companies', product: 'products', store: 'stores', depot: 'depots', geo: 'Geo', province: 'provinces', expiry: 'expiry classes' };

  // One of the two stocks, added up for one year: its months, and for the stock that is shown also the rows of a breakdown.
  function tally(which, want) {
    const P = which === 'office' ? M.office : M.depot, S = P.stock, O = P.out;
    const idx = Array.from({ length: 12 }, (_, i) => P.at.get(year * 100 + i + 1) ?? -1);       // the date of each month, -1 where there is none
    const monthOf = new Map(idx.map((d, i) => [d, i + 1]).filter(([d]) => d >= 0));
    const lastM = idx.reduce((a, d, i) => (d >= 0 ? i + 1 : a), 0);
    const shownM = Number.isInteger(asked) && idx[asked - 1] >= 0 ? asked : lastM;
    // the three full months before a date: the month itself is one of them only when the date is its last day
    const windowOf = (m) => { const d = P.dates[idx[m - 1]], end = d.last ? m : m - 1; return [end - 2, end - 1, end]; };
    const monthsOfSlot = Array.from({ length: SLOTS }, () => []);
    for (let m = 1; m <= 12; m++) if (idx[m - 1] >= 0) for (const w of windowOf(m)) if (w + 2 >= 0 && w + 2 < SLOTS) monthsOfSlot[w + 2].push(m);

    const dims = NARROWS[which];
    const by = want ? want.by : null;
    const sellable = which !== 'office' || status === M.sellable;                                // what goes out is held against the stock that can be sold
    const blocked = sellable && dims.some((dim) => !OF_OUT[which].includes(dim) && sel[dim].size > 0);
    const flows = sellable && !blocked;
    const months = Array.from({ length: 12 }, () => ({ stock: 0, out: 0, win: 0 }));
    const rows = new Map(), aside = new Map(), onShown = new Set();
    const row = (k) => { let r = rows.get(k); if (!r) rows.set(k, r = { stock: new Float64Array(12), out: new Float64Array(12), win: new Float64Array(12) }); return r; };
    const fits = (keys) => {             // 0: inside the selection; 1: outside only by its own breakdown; 2: outside
      let fails = 0, own = false;
      for (const dim of dims) if (keys[dim] !== null && sel[dim].size && !sel[dim].has(keys[dim])) { fails++; if (dim === by) own = true; }
      return fails === 0 ? 0 : (fails === 1 && own ? 1 : 2);
    };

    for (let i = 0; i < S.date.length; i++) {
      const m = monthOf.get(S.date[i]);
      if (!m) continue;
      const p = M.products[S.prod[i]], v = S.units[i] ?? 0;
      const keys = which === 'office'
        ? { line: p.line, company: p.company, product: String(S.prod[i]), store: String(S.store[i]), geo: M.stores[S.store[i]].geo, expiry: String(S.bucket[i]) }
        : { line: p.line, company: p.company, product: String(S.prod[i]), depot: String(S.depot[i]), province: String(M.depots[S.depot[i]].prov), geo: M.geoOfProv[M.depots[S.depot[i]].prov] };
      const fit = fits(keys);
      if (which === 'office' && S.status[i] !== status) {
        if (fit === 0 && m === shownM) aside.set(S.status[i], (aside.get(S.status[i]) ?? 0) + v);      // the stock of the other statuses, told apart
        continue;
      }
      if (fit === 0) { months[m - 1].stock += v; if (m === shownM && which === 'depots') onShown.add(S.depot[i]); }
      if (by && fit < 2 && (m === shownM || want.matrix)) row(keys[by]).stock[m - 1] += v;
    }
    if (flows) {
      for (let i = 0; i < O.ym.length; i++) {
        const y = Math.floor(O.ym[i] / 100), slot = (y === year ? O.ym[i] % 100 : y === year - 1 ? O.ym[i] % 100 - 12 : 99) + 2;
        if (slot < 0 || slot >= SLOTS) continue;
        const p = M.products[O.prod[i]], v = O.units[i] ?? 0;
        const keys = which === 'office'
          ? { line: p.line, company: p.company, product: String(O.prod[i]), store: null, geo: M.outGeo[O.geo[i]] ?? NO_GEO, expiry: null }
          : { line: p.line, company: p.company, product: String(O.prod[i]), depot: String(O.depot[i]), province: String(M.depots[O.depot[i]].prov), geo: M.geoOfProv[M.depots[O.depot[i]].prov] };
        const fit = fits(keys);
        if (fit === 2) continue;
        const pair = which === 'office' ? 0 : M.pairOf(O.prod[i], O.depot[i]);
        const listed = (m) => which === 'office' || M.onList[idx[m - 1]].has(pair);                // a depot's orders count for a list that holds the product for it
        const r = by && OF_OUT[which].includes(by) ? row(keys[by]) : null;
        const m0 = slot - 2;               // the month the units went out in, when it is a month of this year
        if (m0 >= 1 && idx[m0 - 1] >= 0 && listed(m0)) {
          if (fit === 0) months[m0 - 1].out += v;
          if (r && (m0 === shownM || want.matrix)) r.out[m0 - 1] += v;
        }
        for (const m of monthsOfSlot[slot]) {
          if (!listed(m)) continue;
          if (fit === 0) months[m - 1].win += v;
          if (r && (m === shownM || want.matrix)) r.win[m - 1] += v;
        }
      }
    }
    const figure = (c, m) => {
      const has = idx[m - 1] >= 0, rate = has && flows ? c.win / WINDOW : null;
      return { stock: has ? c.stock : null, out: has && flows ? c.out : null, rate, ...coverOf(has ? c.stock : null, rate) };
    };
    return {
      which, idx, lastM, shownM, date: shownM ? P.dates[idx[shownM - 1]] : null, flows, blocked, sellable, rows, aside, onShown,
      months: months.map((c, i) => ({ m: i + 1, has: idx[i] >= 0, date: idx[i] >= 0 ? P.dates[idx[i]] : null, ...figure(c, i + 1) })),
      window: shownM ? windowOf(shownM).map((w) => (w >= 1 ? { y: year, m: w } : { y: year - 1, m: w + 12 })) : [],
      figure,
    };
  }

  const dimsOfKind = M.dims[kind];
  const by = dimsOfKind.includes(state.by) ? state.by : (dimsOfKind[0] ?? BY[kind][0]);
  const T = tally(kind, { by, matrix: Boolean(state.matrix) });
  const other = kind === 'office' ? 'depots' : 'office';
  const U = M.kinds.includes(other) ? tally(other, null) : null;
  const rowsHaveOut = T.flows && OF_OUT[kind].includes(by);
  const order = state.order === 'cover' && rowsHaveOut ? 'cover' : 'stock';

  const m = T.shownM;
  const cell = (r, mm) => T.figure({ stock: r.stock[mm - 1], out: r.out[mm - 1], win: r.win[mm - 1] }, mm);
  // ref: the stock is held against nothing (no plan, no last year), which the shared bar chart reads as "no comparison columns"
  const pick = (c) => ({ ac: c.stock, ref: null, out: rowsHaveOut ? c.out : null, rate: rowsHaveOut ? c.rate : null, cover: rowsHaveOut ? c.cover : null, noOut: rowsHaveOut && c.noOut });
  const every = m ? [...T.rows.entries()]
    .map(([key, r]) => ({ key, ...label[by](key), ...pick(cell(r, m)), selected: sel[by].has(key), r }))
    .filter((r) => r.selected || Math.abs(r.ac ?? 0) > HAS || (r.rate ?? 0) > HAS
      || (state.matrix && T.months.some((x) => x.has && (Math.abs(r.r.stock[x.m - 1]) > HAS || (rowsHaveOut && r.r.win[x.m - 1] > HAS))))) : [];
  const byStock = (a, b) => ((b.ac ?? 0) - (a.ac ?? 0)) || ((b.rate ?? 0) - (a.rate ?? 0)) || a.label.localeCompare(b.label);
  // lowest cover first: what is running out leads; what has stock and nothing going out comes after everything that moves
  const rank = (r) => (r.cover !== null ? 0 : r.noOut ? 1 : 2);
  every.sort(order === 'cover' ? (a, b) => (rank(a) - rank(b)) || (rank(a) === 0 ? (a.cover - b.cover) || ((b.rate ?? 0) - (a.rate ?? 0)) : 0) || byStock(a, b) : byStock);
  const askedRows = Number(state.shown?.[by]), want = askedRows > PAGE_ROWS ? askedRows : PAGE_ROWS;
  let listed = every.filter((r, i) => i < want || r.selected);
  if (every.length - listed.length === 1) listed = every;
  const rest = every.filter((r) => !listed.includes(r));
  const sumOf = (list, mm) => {
    const c = { stock: 0, out: 0, win: 0 };
    for (const r of list) { c.stock += r.r.stock[mm - 1]; c.out += r.r.out[mm - 1]; c.win += r.r.win[mm - 1]; }
    return T.figure(c, mm);
  };
  const otherRow = rest.length ? { key: null, label: `Other ${nouns[by]} (${rest.length})`, sub: '', selected: false, ...pick(sumOf(rest, m)) } : null;

  let matrix = null;
  if (state.matrix) {
    const line = (r, list) => ({ ...r, months: T.months.map((x) => ({ m: x.m, has: x.has, ...(x.has ? pick(list ? sumOf(list, x.m) : cell(r.r, x.m)) : pick({ stock: null, out: null, rate: null, cover: null, noOut: false })) })) });
    matrix = {
      rows: listed.map((r) => line(r, null)), other: otherRow ? line(otherRow, rest) : null,
      total: { months: T.months.map((x) => ({ m: x.m, has: x.has, ac: x.stock, out: x.out, rate: x.rate, cover: x.cover, noOut: x.noOut })) },
    };
  }
  const strip = ({ r, ...rowOnly }) => rowOnly;

  // the lines a depot list does not hold although an earlier list of the year did
  const missing = [];
  if (kind === 'depots' && m) {
    const here = M.linesOn[T.idx[m - 1]] ?? new Set(), last = new Map();
    for (let mm = 1; mm < m; mm++) if (T.idx[mm - 1] >= 0) for (const l of M.linesOn[T.idx[mm - 1]]) last.set(l, M.depot.dates[T.idx[mm - 1]]);
    for (const [l, d] of last) if (!here.has(l)) missing.push({ line: l, last: d });
    missing.sort((a, b) => a.line.localeCompare(b.line));
  }

  const head = (t) => (!t ? null : {
    has: Boolean(t.shownM), date: t.date, pinned: Number.isInteger(asked) && t.shownM === asked,
    ...(t.shownM ? (({ stock, rate, cover, noOut }) => ({ stock, rate, cover, noOut }))(t.months[t.shownM - 1]) : { stock: null, rate: null, cover: null, noOut: false }),
    flows: t.flows, blocked: t.blocked, window: t.window,
    aside: t.which === 'office' ? M.statusList.filter((s) => s !== status).map((s) => ({ key: s, label: M.statuses[s], units: t.aside.get(s) ?? 0 })).filter((a) => Math.abs(a.units) > HAS) : [],
    depots: t.which === 'depots' ? t.onShown.size : null,
  });
  const applies = NARROWS[kind];
  return {
    page: 'stock', kind, kinds: M.kinds, year, years: M.years, measure: 'units', cmp: 'NO', by, dims: dimsOfKind, order, canOrder: rowsHaveOut,
    status, statuses: kind === 'office' ? M.statusList.map((s) => ({ key: s, label: M.statuses[s], on: s === status })) : [], sellable: T.sellable,
    shownM: m, lastM: T.lastM, picks: m ? [m] : [], pinned: Number.isInteger(asked) && m === asked, date: T.date,
    partialM: T.date && !T.date.last && kind === 'office' ? m : 0, tdDay: T.date ? T.date.d : 0,
    // in the shape the months chart draws: AC is the stock, "all" the units that went out in the month
    months: T.months.map((x) => ({ m: x.m, ac: x.stock, ref: null, noTarget: false, future: !x.has, partial: x.has && !x.date.last && kind === 'office', all: x.out, rate: x.rate, cover: x.cover, noOut: x.noOut, date: x.date })),
    quarters: [], quartersPicked: [false, false, false, false], noQuarters: true, hasPL: false, hasPY: false, showAll: T.flows,
    flows: T.flows, blocked: T.blocked, rowsHaveOut, window: T.window,
    totals: { [kind]: head(T), [other]: head(U) },
    dim: { name: by, noun: nouns[by], rows: listed.map(strip), other: otherRow, total: every.length, hidden: rest.length, opened: want > PAGE_ROWS && every.length > PAGE_ROWS },
    matrix: matrix ? { rows: matrix.rows.map(strip), other: matrix.other, total: matrix.total } : null,
    fig: ['ac', 'out', 'cover'].includes(state.fig) && (state.fig === 'ac' || rowsHaveOut) ? state.fig : 'ac',
    geos: M.geos, missing, latest: { office: M.office.dates.at(-1) ?? null, depots: M.depot.dates.at(-1) ?? null },
    picked: applies.flatMap((dim) => [...sel[dim]].map((key) => ({ dim, key, label: label[dim](key).label }))),
    sel: Object.fromEntries(STOCK_DIMS.map((dim) => [dim, [...sel[dim]]])),
    fullAccess: M.fullAccess, builtAt: M.builtAt, empty: M.empty,
    words: kind === 'office'
      ? { title: 'Office stock', all: ['went', 'out'], allName: 'Went out in the month', to: 'on', notYet: 'no snapshot', outName: 'sales', noOut: 'no sales' }
      : { title: 'Depot stock', all: ['went', 'out'], allName: 'Went out in the month', to: 'on', notYet: 'no list', outName: 'liquidation', noOut: 'no orders' },
  };
}
