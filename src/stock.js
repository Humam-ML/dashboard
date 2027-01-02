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
//
// The office stock also carries its expiry: every row has a flag (expired, under 3 months, not at risk, no expiry date), counted
// from the date of the stock, and office.batches lists the batches that are expired or under 3 months one by one, with their batch number.
// The depot lists are kept by hand and do not all hold every company line. So a list that holds nothing of a person's data is no
// list for them, and a line that the latest list does not hold is shown at its own latest list, dated, outside the totals.
// "The latest" does not stop at the turn of a year: a year begins without a list, and a line's own latest list can be last year's.
import { NO_COMPANY, NO_GEO, NO_LINE, NO_OPTIONS, NO_PROVINCE, PAGE_ROWS, cannotBe, geoOfProvince, merger, namedOptions, offered, orderOptions } from './model.js?v=20270102c';

export const STOCK_FIRST_YEAR = 2026;
export const KINDS = ['office', 'depots'];
export const WINDOW = 3;                 // the months the "going out per month" is averaged over
export const BUCKETS = ['expired', 'under 3 months', '3 to 6 months', '6 to 12 months', 'over 12 months', 'no expiry date'];
export const NO_STATUS = '(no status)';
export const PAGE_ROWS_OF_BATCHES = PAGE_ROWS;      // the batches at risk are listed this many at a time, as the rows of a breakdown are
// The expiry flag: the six expiry classes in four. A row's flag is that of its worst batch.
export const FLAGS = ['expired', 'near', 'ok', 'none'];
export const FLAG_BUCKETS = { expired: ['0'], near: ['1'], ok: ['2', '3', '4'], none: ['5'] };
const FLAG_OF_BUCKET = [0, 1, 2, 2, 2, 3];
const BATCH_COLS = ['date', 'prod', 'store', 'status', 'expiry', 'batch', 'units'];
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
const dayNumber = (d) => Date.UTC(d.y, d.m - 1, d.d) / 864e5;       // days, for the time between two dates
const KEPT = 6;                          // how many tallies are kept with a model (see computeStockView)
const LEAD = 2;                          // what went out is known from October of the year before the first: two months before position 0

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
  // the batches at risk, one by one: written from version 6 of the dashboard cell on. A file without them is read without the list.
  const listed = file.office.batches ?? null;
  if (listed) for (const c of BATCH_COLS) if (!Array.isArray(listed[c]) || listed[c].length !== listed.date.length) throw new Error(`The stock file is damaged: office.batches.${c}.`);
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
    // The dates in the file are everyone's. A depot list that holds nothing of this person's data is no list for them: the lists are
    // kept by hand and do not all hold every line. The office stock is a full snapshot: as long as the file holds office stock at all,
    // a date without a row is a date with nothing in stock.
    const held = new Uint8Array(dates.length);
    for (const d of src.stock.date) held[d] = 1;
    const any = src.stock.date.length > 0;
    const at = new Map();                  // year and month -> the position of that month's date
    dates.forEach((d, i) => { if (d.y >= STOCK_FIRST_YEAR && (name === 'depot' ? held[i] : any)) at.set(d.y * 100 + d.m, i); });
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
    batches: listed ? { ...listed, day: listed.expiry.map(dayOf) } : null,
    newestList: depot.dates.at(-1) ?? null,          // the newest depot list there is, whether it holds this person's data or not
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

// What the filter of this page can be searched for, for each of the two stocks (see salesOptions in model.js). A product is listed
// when the stock holds it at some date or units of it went out; the size is the sellable stock at the latest date, for the depots
// the stock on the latest list. Geo and the expiry have their own choices on the page and are not listed.
export const STOCK_FILTER = { office: ['product', 'company', 'line', 'store'], depots: ['product', 'company', 'line', 'depot', 'province'] };
export function stockOptions(M) {
  if (!M.options) { try { M.options = stockLists(M); } catch { M.options = { office: NO_OPTIONS, depots: NO_OPTIONS }; } }      // a file they cannot be made from: the page without a filter
  return M.options;
}
function stockLists(M) {
  const sub = (list) => list.filter(Boolean).join(', ');
  const product = (i, s) => ({ key: String(i), label: M.products[i].name, sub: M.products[i].company === NO_COMPANY ? '' : M.products[i].company, code: M.products[i].key.startsWith('name:') ? '' : M.products[i].key, size: s });
  const part = (office) => {
    const P = office ? M.office : M.depot, S = P.stock, O = P.out, place = office ? S.store : S.depot;
    let last = -1;
    for (const d of S.date) if (d > last) last = d;
    const prodSize = new Map(), placeSize = new Map();
    const add = (map, key, v) => map.set(key, (map.get(key) ?? 0) + v);
    // what a row holds together: a product in a store, or a product at a depot (and through the depot in its province). What went out
    // of the office is known by product alone: such a row says nothing about a store.
    const where = office ? 'store' : 'depot', seen = new Set();
    const combos = office ? { product: [], company: [], line: [], store: [] } : { product: [], company: [], line: [], depot: [], province: [] };
    const combo = (prod, at) => {
      const id = `${prod}|${at}`;
      if (seen.has(id)) return;
      seen.add(id);
      combos.product.push(String(prod)); combos.company.push(M.products[prod].company); combos.line.push(M.products[prod].line); combos[where].push(at === null ? null : String(at));
      if (!office) combos.province.push(String(M.depots[at].prov));
    };
    for (let i = 0; i < S.date.length; i++) {
      const v = S.date[i] === last && (!office || S.status[i] === M.sellable) ? (S.units[i] ?? 0) : 0;
      add(prodSize, S.prod[i], v); add(placeSize, place[i], v); combo(S.prod[i], place[i]);
    }
    for (let i = 0; i < O.ym.length; i++) { add(prodSize, O.prod[i], 0); if (office) combo(O.prod[i], null); else { add(placeSize, O.depot[i], 0); combo(O.prod[i], O.depot[i]); } }
    const lists = {
      line: namedOptions([...prodSize].map(([i, s]) => [M.products[i].line, s])),
      company: namedOptions([...prodSize].map(([i, s]) => [M.products[i].company, s])),
      product: orderOptions([...prodSize].map(([i, s]) => product(i, s))),
    };
    if (office) lists.store = orderOptions([...placeSize].map(([i, s]) => ({ key: String(i), label: M.stores[i].name, sub: sub([M.stores[i].geo === NO_GEO ? '' : M.stores[i].geo, M.stores[i].city]), code: '', size: s })));
    else {
      lists.depot = orderOptions([...placeSize].map(([i, s]) => ({ key: String(i), label: M.depots[i].name, sub: M.provinces[M.depots[i].prov] ?? '', code: M.depots[i].key.startsWith('name:') ? '' : M.depots[i].key, size: s })));
      const provSize = new Map();
      for (const [i, s] of placeSize) add(provSize, M.depots[i].prov, s);
      lists.province = orderOptions([...provSize].map(([p, s]) => ({ key: String(p), label: M.provinces[p], sub: '', code: '', size: s })));
    }
    return offered(STOCK_FILTER[office ? 'office' : 'depots'], lists, combos);
  };
  return { office: part(true), depots: part(false) };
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
//   by: the breakdown shown, order: 'stock' (largest first), 'cover' (lowest first) or 'risk' (most expired, then most under 3 months),
//   sel: { line: [], company: [], product: [], store: [], depot: [], geo: [], province: [], expiry: [] },
//   shown: { <dim>: how many rows of that breakdown are listed, batches: how many batches at risk are listed },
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

  // One of the two stocks, added up month by month: its months, and for the stock that is shown also the rows of a breakdown.
  // The office stock is added up for the twelve months of the year shown. The depot stock is added up from the page's first year to
  // the end of the year shown, because its latest list can be one of an earlier year. A month is known by its position in that run,
  // 1 for the first; `base` is the position before January of the year shown, so month m of that year stands at base + m.
  function tally(which, want) {
    const office = which === 'office', P = office ? M.office : M.depot, S = P.stock, O = P.out;
    const from = office ? year : STOCK_FIRST_YEAR, N = (year - from + 1) * 12, base = N - 12;
    const monthAt = (a) => ({ y: from + Math.floor((a - 1) / 12), m: ((a - 1) % 12 + 12) % 12 + 1 });       // also for the months before the first
    const idx = Array.from({ length: N }, (_, i) => { const t = monthAt(i + 1); return P.at.get(t.y * 100 + t.m) ?? -1; });       // the date of each month, -1 where there is none
    const monthOf = new Map(idx.map((d, i) => [d, i + 1]).filter(([d]) => d >= 0));
    const lastM = idx.slice(base).reduce((a, d, i) => (d >= 0 ? i + 1 : a), 0);      // the last month of the year shown that has a date
    const pinned = Number.isInteger(asked) && asked >= 1 && asked <= 12 && idx[base + asked - 1] >= 0;
    // the three full months before a date: the month itself is one of them only when the date is its last day
    const windowOf = (a) => { const d = P.dates[idx[a - 1]], end = d.last ? a : a - 1; return [end - 2, end - 1, end]; };
    const slots = N + LEAD + 1;            // a month that units went out in stands at slot = position + LEAD
    const monthsOfSlot = Array.from({ length: slots }, () => []);
    for (let a = 1; a <= N; a++) if (idx[a - 1] >= 0) for (const w of windowOf(a)) if (w + LEAD >= 0 && w + LEAD < slots) monthsOfSlot[w + LEAD].push(a);

    const dims = NARROWS[which];
    const by = want ? want.by : null;
    const sellable = !office || status === M.sellable;                                           // what goes out is held against the stock that can be sold
    const blocked = sellable && dims.some((dim) => !OF_OUT[which].includes(dim) && sel[dim].size > 0);
    const flows = sellable && !blocked;
    const run = () => new Float64Array(N);
    const months = Array.from({ length: N }, () => ({ stock: 0, out: 0, win: 0 }));
    // the office stock in the four expiry flags, whatever expiry classes are selected: the page offers the flags as choices, so each keeps its figure
    const flags = Array.from({ length: N }, () => [0, 0, 0, 0]);
    const besidesExpiry = (keys) => dims.every((dim) => dim === 'expiry' || keys[dim] === null || !sel[dim].size || sel[dim].has(keys[dim]));
    const rows = new Map(), aside = new Map();
    const row = (k) => { let r = rows.get(k); if (!r) rows.set(k, r = { stock: run(), out: run(), win: run(), risk: office ? [run(), run(), run(), run()] : null }); return r; };
    // the depots: what each list holds of the selection, as a whole and company line by company line
    const holds = new Uint8Array(N), depotsAt = Array.from({ length: N }, () => new Set()), lines = new Map();
    const lineOf = (k) => { let r = lines.get(k); if (!r) lines.set(k, r = { stock: run(), out: run(), win: run(), holds: new Uint8Array(N), depots: Array.from({ length: N }, () => new Set()) }); return r; };
    const fits = (keys) => {             // 0: inside the selection; 1: outside only by its own breakdown; 2: outside
      let fails = 0, own = false;
      for (const dim of dims) if (keys[dim] !== null && sel[dim].size && !sel[dim].has(keys[dim])) { fails++; if (dim === by) own = true; }
      return fails === 0 ? 0 : (fails === 1 && own ? 1 : 2);
    };

    // The date that is shown, as its position. Office: the month asked for, else the latest of the year. Depots: the month asked
    // for, else the latest list that holds anything of what is selected, which is known only once the rows are read.
    const lastOfYear = lastM ? base + lastM : 0;
    let shown = pinned ? base + asked : (office ? lastOfYear : 0);
    for (let i = 0; i < S.date.length; i++) {
      const m = monthOf.get(S.date[i]);
      if (!m) continue;
      const p = M.products[S.prod[i]], v = S.units[i] ?? 0;
      const keys = office
        ? { line: p.line, company: p.company, product: String(S.prod[i]), store: String(S.store[i]), geo: M.stores[S.store[i]].geo, expiry: String(S.bucket[i]) }
        : { line: p.line, company: p.company, product: String(S.prod[i]), depot: String(S.depot[i]), province: String(M.depots[S.depot[i]].prov), geo: M.geoOfProv[M.depots[S.depot[i]].prov] };
      const fit = fits(keys);
      if (office && S.status[i] !== status) {
        if (fit === 0 && m === shown) aside.set(S.status[i], (aside.get(S.status[i]) ?? 0) + v);      // the stock of the other statuses, told apart
        continue;
      }
      const flag = office ? (FLAG_OF_BUCKET[S.bucket[i]] ?? 3) : -1;
      if (office && besidesExpiry(keys)) flags[m - 1][flag] += v;
      if (fit === 0) {
        months[m - 1].stock += v;
        if (!office) {
          holds[m - 1] = 1; depotsAt[m - 1].add(S.depot[i]);
          const l = lineOf(p.line); l.stock[m - 1] += v; l.holds[m - 1] = 1; l.depots[m - 1].add(S.depot[i]);
        }
      }
      if (by && fit < 2) { const r = row(keys[by]); r.stock[m - 1] += v; if (office) r.risk[flag][m - 1] += v; }
    }
    // the latest list that holds something, last year's if this year has none; where no list holds anything, the year's last list
    if (!office && !pinned) { shown = lastOfYear; for (let a = N; a >= 1; a--) if (holds[a - 1]) { shown = a; break; } }
    if (flows) {
      for (let i = 0; i < O.ym.length; i++) {
        const slot = (Math.floor(O.ym[i] / 100) - from) * 12 + O.ym[i] % 100 + LEAD;
        if (slot < 0 || slot >= slots) continue;
        const p = M.products[O.prod[i]], v = O.units[i] ?? 0;
        const keys = office
          ? { line: p.line, company: p.company, product: String(O.prod[i]), store: null, geo: M.outGeo[O.geo[i]] ?? NO_GEO, expiry: null }
          : { line: p.line, company: p.company, product: String(O.prod[i]), depot: String(O.depot[i]), province: String(M.depots[O.depot[i]].prov), geo: M.geoOfProv[M.depots[O.depot[i]].prov] };
        const fit = fits(keys);
        if (fit === 2) continue;
        const pair = office ? 0 : M.pairOf(O.prod[i], O.depot[i]);
        const listed = (m) => office || M.onList[idx[m - 1]].has(pair);                            // a depot's orders count for a list that holds the product for it
        const r = by && OF_OUT[which].includes(by) ? row(keys[by]) : null;
        const l = !office && fit === 0 ? lineOf(p.line) : null;
        const m0 = slot - LEAD;            // the month the units went out in, when it is one of the months added up
        if (m0 >= 1 && idx[m0 - 1] >= 0 && listed(m0)) {
          if (fit === 0) months[m0 - 1].out += v;
          if (r) r.out[m0 - 1] += v;
          if (l) l.out[m0 - 1] += v;
        }
        for (const m of monthsOfSlot[slot]) {
          if (!listed(m)) continue;
          if (fit === 0) months[m - 1].win += v;
          if (r) r.win[m - 1] += v;
          if (l) l.win[m - 1] += v;
        }
      }
    }
    const figure = (c, m) => {
      const has = idx[m - 1] >= 0, rate = has && flows ? c.win / WINDOW : null;
      return { stock: has ? c.stock : null, out: has && flows ? c.out : null, rate, ...coverOf(has ? c.stock : null, rate) };
    };
    const span = (a) => windowOf(a).map(monthAt);
    // A company line that the shown list does not hold, though an earlier list does: shown at its own latest list, with that
    // list's date, and kept out of the figures of the shown list. Only for "the latest": a month asked for is that month's list.
    const older = [];
    if (!office && !pinned && shown) {
      for (const [line, l] of lines) {
        let own = 0;
        for (let a = N; a >= 1; a--) if (l.holds[a - 1]) { own = a; break; }
        if (own && own < shown) older.push({ line, date: P.dates[idx[own - 1]], ...figure({ stock: l.stock[own - 1], out: l.out[own - 1], win: l.win[own - 1] }, own), depots: l.depots[own - 1].size, window: span(own) });
      }
      older.sort((a, b) => (b.stock - a.stock) || a.line.localeCompare(b.line));
    }
    return {
      // shown: the position of the date shown, 0 where there is none; shownM: its month, when it is a date of the year shown
      which, idx, base, lastM, shown, shownM: shown > base ? shown - base : 0, pinned, date: shown ? P.dates[idx[shown - 1]] : null, flows, blocked, sellable, rows, aside, older,
      depots: shown ? depotsAt[shown - 1].size : 0,
      now: shown ? figure(months[shown - 1], shown) : null,
      months: months.slice(base).map((c, i) => ({ m: i + 1, has: idx[base + i] >= 0, date: idx[base + i] >= 0 ? P.dates[idx[base + i]] : null, ...figure(c, base + i + 1) })), flags,
      window: shown ? span(shown) : [],
      figure,
    };
  }

  // A tally depends on the stock, the year, the month asked for, the status, the breakdown and the selection, and on nothing else: the
  // order of the rows, how many are listed, the table and its figure do not change it. So the last few are kept with the model, and
  // a click that only changes how the same figures are shown, or the other stock in the headline, is not added up again.
  const kept = (which, want) => {
    const memo = M.kept ?? (M.kept = new Map());
    const key = JSON.stringify([which, year, asked ?? null, status, want ? want.by : null, STOCK_DIMS.map((dim) => [...sel[dim]].sort())]);
    let t = memo.get(key);
    if (t) { memo.delete(key); memo.set(key, t); return t; }           // the one just used is the last to go
    t = tally(which, want);
    memo.set(key, t);
    if (memo.size > KEPT) memo.delete(memo.keys().next().value);
    return t;
  };

  const dimsOfKind = M.dims[kind];
  const by = dimsOfKind.includes(state.by) ? state.by : (dimsOfKind[0] ?? BY[kind][0]);
  const T = kept(kind, { by });
  const other = kind === 'office' ? 'depots' : 'office';
  const U = M.kinds.includes(other) ? kept(other, null) : null;
  const rowsHaveOut = T.flows && OF_OUT[kind].includes(by);
  // the expiry flag belongs to the office stock; ordering by it says nothing where every row is one expiry class
  const flagged = kind === 'office', canRisk = flagged && by !== 'expiry';
  const order = state.order === 'cover' && rowsHaveOut ? 'cover' : state.order === 'risk' && canRisk ? 'risk' : 'stock';

  // the date shown: its position among the months added up, and its month when it is a date of the year shown
  const at = T.shown, m = T.shownM;
  const ofYear = (mm) => T.base + mm;      // the position of a month of the year shown
  const cell = (r, a) => T.figure({ stock: r.stock[a - 1], out: r.out[a - 1], win: r.win[a - 1] }, a);
  // The flag of a row: that of its worst batch. What is expired or near expiry is said with its units, so that one small batch
  // among many good ones does not read as the whole stock.
  const flagOf = (four) => {
    const [expired, near, ok, none] = four;
    return { flag: expired > HAS ? 'expired' : near > HAS ? 'near' : ok > HAS ? 'ok' : none > HAS ? 'none' : null, risk: { expired, near, ok, none } };
  };
  const noFlag = { flag: null, risk: null };
  const riskAt = (r, a) => (flagged && r.risk ? flagOf(r.risk.map((x) => x[a - 1])) : noFlag);
  // ref: the stock is held against nothing (no plan, no last year), which the shared bar chart reads as "no comparison columns"
  const pick = (c) => ({ ac: c.stock, ref: null, out: rowsHaveOut ? c.out : null, rate: rowsHaveOut ? c.rate : null, cover: rowsHaveOut ? c.cover : null, noOut: rowsHaveOut && c.noOut });
  // A row is listed when it has something at the date shown; in the table, when it has something in a month of the year shown
  // (the date shown is one of them, unless it is a depot list of an earlier year). What is selected is always listed.
  const inTable = (r) => T.months.some((x) => x.has && (Math.abs(r.stock[ofYear(x.m) - 1]) > HAS || (rowsHaveOut && r.win[ofYear(x.m) - 1] > HAS)));
  const every = at ? [...T.rows.entries()]
    .map(([key, r]) => ({ key, ...label[by](key), ...pick(cell(r, at)), ...riskAt(r, at), selected: sel[by].has(key), r }))
    .filter((r) => r.selected || (state.matrix ? inTable(r.r) : Math.abs(r.ac ?? 0) > HAS || (r.rate ?? 0) > HAS)) : [];
  const byStock = (a, b) => ((b.ac ?? 0) - (a.ac ?? 0)) || ((b.rate ?? 0) - (a.rate ?? 0)) || a.label.localeCompare(b.label);
  // lowest cover first: what is running out leads; what has stock and nothing going out comes after everything that moves
  const rank = (r) => (r.cover !== null ? 0 : r.noOut ? 1 : 2);
  const byCover = (a, b) => (rank(a) - rank(b)) || (rank(a) === 0 ? (a.cover - b.cover) || ((b.rate ?? 0) - (a.rate ?? 0)) : 0) || byStock(a, b);
  // expiry risk: the most expired units first, then the most units under 3 months
  const byRisk = (a, b) => ((b.risk?.expired ?? 0) - (a.risk?.expired ?? 0)) || ((b.risk?.near ?? 0) - (a.risk?.near ?? 0)) || byStock(a, b);
  every.sort(order === 'cover' ? byCover : order === 'risk' ? byRisk : byStock);
  const askedRows = Number(state.shown?.[by]), want = askedRows > PAGE_ROWS ? askedRows : PAGE_ROWS;
  let listed = every.filter((r, i) => i < want || r.selected);
  if (every.length - listed.length === 1) listed = every;
  const rest = every.filter((r) => !listed.includes(r));
  const sumOf = (list, a) => {
    const c = { stock: 0, out: 0, win: 0 };
    for (const r of list) { c.stock += r.r.stock[a - 1]; c.out += r.r.out[a - 1]; c.win += r.r.win[a - 1]; }
    return T.figure(c, a);
  };
  const riskOf = (list, a) => (flagged ? flagOf([0, 1, 2, 3].map((f) => list.reduce((sum, r) => sum + r.r.risk[f][a - 1], 0))) : noFlag);
  const otherRow = rest.length ? { key: null, label: `Other ${nouns[by]} (${rest.length})`, sub: '', selected: false, ...pick(sumOf(rest, at)), ...riskOf(rest, at) } : null;

  let matrix = null;
  if (state.matrix) {
    const line = (r, list) => ({ ...r, months: T.months.map((x) => ({ m: x.m, has: x.has, ...(x.has ? pick(list ? sumOf(list, ofYear(x.m)) : cell(r.r, ofYear(x.m))) : pick({ stock: null, out: null, rate: null, cover: null, noOut: false })) })) });
    matrix = {
      rows: listed.map((r) => line(r, null)), other: otherRow ? line(otherRow, rest) : null,
      total: { months: T.months.map((x) => ({ m: x.m, has: x.has, ac: x.stock, out: x.out, rate: x.rate, cover: x.cover, noOut: x.noOut })) },
    };
  }
  const strip = ({ r, ...rowOnly }) => rowOnly;

  // a month asked for: the lines that month's list does not hold although an earlier list did, of this year or of one before
  const missing = [];
  if (kind === 'depots' && at && T.pinned) {
    const here = M.linesOn[T.idx[at - 1]] ?? new Set(), last = new Map();
    for (let a = 1; a < at; a++) if (T.idx[a - 1] >= 0) for (const l of M.linesOn[T.idx[a - 1]]) last.set(l, M.depot.dates[T.idx[a - 1]]);
    for (const [l, d] of last) if (!here.has(l)) missing.push({ line: l, last: d });
    missing.sort((a, b) => a.line.localeCompare(b.line));
  }
  // the latest: such a line is shown at its own latest list. In the breakdown by company line it is a row of its own kind.
  const olderRow = (o) => ({ key: o.line, label: o.line, sub: '', selected: sel.line.has(o.line), date: o.date, depots: o.depots, window: o.window,
    ac: o.stock, ref: null, out: T.flows ? o.out : null, rate: T.flows ? o.rate : null, cover: T.flows ? o.cover : null, noOut: T.flows && o.noOut, flag: null, risk: null });

  // the batches at risk on the date shown, one by one, soonest first: of the status shown and inside the selection
  let batches = null;
  if (kind === 'office' && M.batches && at) {
    const B = M.batches, dateAt = T.idx[at - 1], today = dayNumber(M.office.dates[dateAt]);
    const wanted = sel.expiry.size ? { expired: sel.expiry.has('0'), near: sel.expiry.has('1') } : { expired: true, near: true };
    const inside = (dim, key) => !sel[dim].size || sel[dim].has(key);
    const all = [];
    for (let i = 0; i < B.date.length; i++) {
      if (B.date[i] !== dateAt || B.status[i] !== status) continue;
      const p = M.products[B.prod[i]], st = M.stores[B.store[i]], e = B.day[i], days = dayNumber(e) - today, flag = days < 0 ? 'expired' : 'near';
      if (!wanted[flag] || !inside('line', p.line) || !inside('company', p.company) || !inside('product', String(B.prod[i])) || !inside('store', String(B.store[i])) || !inside('geo', st.geo)) continue;
      all.push({ product: p.name, company: p.company === NO_COMPANY ? '' : p.company, store: st.name, place: [st.geo === NO_GEO ? '' : st.geo, st.city].filter(Boolean).join(', '),
        expiry: e, days, flag, batch: String(B.batch[i] ?? ''), units: B.units[i] ?? 0 });
    }
    all.sort((a, b) => (a.days - b.days) || (b.units - a.units) || a.product.localeCompare(b.product) || a.store.localeCompare(b.store) || a.batch.localeCompare(b.batch));
    const askedBatches = Number(state.shown?.batches), wantBatches = askedBatches > PAGE_ROWS ? askedBatches : PAGE_ROWS;
    const shownBatches = all.length - wantBatches === 1 ? all : all.slice(0, wantBatches);
    batches = {
      rows: shownBatches, total: all.length, hidden: all.length - shownBatches.length, opened: wantBatches > PAGE_ROWS && all.length > PAGE_ROWS,
      expired: all.reduce((a, r) => a + (r.flag === 'expired' ? r.units : 0), 0), near: all.reduce((a, r) => a + (r.flag === 'near' ? r.units : 0), 0),
      counts: { expired: all.filter((r) => r.flag === 'expired').length, near: all.filter((r) => r.flag === 'near').length },
    };
  }

  // the newest depot list there is up to the end of the year shown, whether it holds this person's data or not
  const newest = M.depot.dates.filter((d) => d.y <= year).at(-1) ?? null;
  const head = (t) => (!t ? null : {
    has: Boolean(t.shown), date: t.date, pinned: t.pinned,
    ...(t.now ? (({ stock, rate, cover, noOut }) => ({ stock, rate, cover, noOut }))(t.now) : { stock: null, rate: null, cover: null, noOut: false }),
    flows: t.flows, blocked: t.blocked, window: t.window,
    aside: t.which === 'office' ? M.statusList.filter((s) => s !== status).map((s) => ({ key: s, label: M.statuses[s], units: t.aside.get(s) ?? 0 })).filter((a) => Math.abs(a.units) > HAS) : [],
    // the expiry of the office stock shown, in the four flags (inside the selection, whichever expiry classes are selected)
    split: t.which === 'office' && t.shown ? flagOf(t.flags[t.shown - 1]).risk : null,
    depots: t.which === 'depots' ? t.depots : null,
    // depots: the company lines shown at an older list of their own; whether the list shown is of a year before the year shown;
    // and whether it is older than the newest list there is up to the end of that year
    older: t.which === 'depots' ? t.older.map((o) => ({ line: o.line, date: o.date, stock: o.stock, rate: o.rate, cover: o.cover, noOut: o.noOut, depots: o.depots, window: o.window })) : [],
    past: t.which === 'depots' && t.shown > 0 && !t.shownM,
    newest: t.which === 'depots' ? newest : null,
    behind: t.which === 'depots' && Boolean(t.date) && Boolean(newest) && !t.pinned && dayNumber(t.date) < dayNumber(newest),
  });
  const applies = NARROWS[kind];
  return {
    page: 'stock', kind, kinds: M.kinds, year, years: M.years, measure: 'units', cmp: 'NO', by, dims: dimsOfKind, order, canOrder: rowsHaveOut, canRisk, flagged,
    status, statuses: kind === 'office' ? M.statusList.map((s) => ({ key: s, label: M.statuses[s], on: s === status })) : [], sellable: T.sellable,
    shownM: m, lastM: T.lastM, picks: m ? [m] : [], pinned: T.pinned, date: T.date,
    partialM: T.date && !T.date.last && kind === 'office' ? m : 0, tdDay: T.date ? T.date.d : 0,
    // in the shape the months chart draws: AC is the stock, "all" the units that went out in the month
    months: T.months.map((x) => ({ m: x.m, ac: x.stock, ref: null, noTarget: false, future: !x.has, partial: x.has && !x.date.last && kind === 'office', all: x.out, rate: x.rate, cover: x.cover, noOut: x.noOut, date: x.date })),
    quarters: [], quartersPicked: [false, false, false, false], noQuarters: true, hasPL: false, hasPY: false, showAll: T.flows,
    flows: T.flows, blocked: T.blocked, rowsHaveOut, window: T.window,
    totals: { [kind]: head(T), [other]: head(U) },
    dim: { name: by, noun: nouns[by], rows: listed.map(strip), other: otherRow, total: every.length, hidden: rest.length, opened: want > PAGE_ROWS && every.length > PAGE_ROWS,
      older: kind === 'depots' && by === 'line' ? T.older.map(olderRow) : [] },
    matrix: matrix ? { rows: matrix.rows.map(strip), other: matrix.other, total: matrix.total } : null,
    fig: ['ac', 'out', 'cover'].includes(state.fig) && (state.fig === 'ac' || rowsHaveOut) ? state.fig : 'ac',
    // which of the four flags the expiry selection stands for: a flag is on when all its expiry classes are selected
    flagsOn: Object.fromEntries(FLAGS.map((f) => [f, FLAG_BUCKETS[f].every((b) => sel.expiry.has(b))])),
    batches, hasBatches: Boolean(M.batches),
    geos: M.geos, missing, latest: { office: M.office.dates.at(-1) ?? null, depots: M.newestList },
    picked: applies.flatMap((dim) => [...sel[dim]].map((key) => ({ dim, key, label: label[dim](key).label }))),
    sel: Object.fromEntries(STOCK_DIMS.map((dim) => [dim, [...sel[dim]]])),
    finds: stockOptions(M)[kind].kinds,    // what the filter can be searched for
    conflict: cannotBe(stockOptions(M)[kind], Object.fromEntries(STOCK_DIMS.map((dim) => [dim, [...sel[dim]]]))),      // names selected that this stock never holds together
    fullAccess: M.fullAccess, builtAt: M.builtAt, empty: M.empty,
    words: kind === 'office'
      ? { title: 'Office stock', all: ['went', 'out'], allName: 'Went out in the month', to: 'on', notYet: 'no snapshot', outName: 'sales', noOut: 'no sales' }
      : { title: 'Depot stock', all: ['went', 'out'], allName: 'Went out in the month', to: 'on', notYet: 'no list', outName: 'liquidation', noOut: 'no orders' },
  };
}
