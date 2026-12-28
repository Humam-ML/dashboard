// Checks of the stock model. Run: node dev/test-stock.mjs
// Part 1: a tiny file whose answers are worked out by hand. Part 2: made-up files, recounted in a second, longhand way.
import { BUCKETS, KINDS, NO_STATUS, STOCK_DIMS, WINDOW, buildStockModel, computeStockView, coverOf } from '../src/stock.js';
import { NO_COMPANY, NO_GEO, NO_LINE, NO_PROVINCE, PAGE_ROWS } from '../src/model.js';
import { makeStock } from './make-sample-stock.mjs';

let checks = 0, problems = 0;
const near = (a, b) => (a === null || b === null ? a === b : Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(a), Math.abs(b)));
const eq = (name, got, want) => {
  checks++;
  const flat = (x) => (Array.isArray(x) ? x.flat(Infinity) : [x]);
  const g = flat(got), w = flat(want);
  const same = g.length === w.length && g.every((x, i) => (typeof x === 'number' && typeof w[i] === 'number' ? near(x, w[i]) : JSON.stringify(x) === JSON.stringify(w[i])));
  if (!same) { problems++; if (problems <= 40) console.log(`PROBLEM ${name}: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`); }
};
const fails = (name, fn, word) => { checks++; try { fn(); problems++; console.log(`PROBLEM ${name}: no error`); } catch (e) { if (!String(e.message).includes(word)) { problems++; console.log(`PROBLEM ${name}: ${e.message}`); } } };

// ---- part 1: by hand. Three products (two written under one line in two spellings), one known by name only; office stock at
// the end of June and July and on 10 August; depot lists of 1 July and 1 August.
const tiny = {
  format: 1, page: 'stock', built_at: '2026-08-10T04:00:00Z', full_access: false, first_year: 2026,
  lines: ['L1', 'l1', 'L2', ''],
  products: [['p1', 'P1', 'Co X', 0], ['p2', 'P2', 'Co Y', 2], ['p3', 'P3', 'Co X', 1], ['name:P4', 'P4', '', 3]],
  stores: [['S1', 'BGD', 'بغداد'], ['S2', 'KRG', 'اربيل'], ['S3', '', '']], statuses: ['Sellable', 'Under QC'], geos: ['BGD', 'KRG', ''],
  provinces: ['بغداد', 'نينوى'], depots: [['D1', 'Depot 1', 0], ['D2', 'Depot 2', 1], ['D3', 'Depot 3', 0]],
  office: {
    dates: ['2026-06-30', '2026-07-31', '2026-08-10'],
    stock: {
      date:   [0,   0,  1,   1,  1,  1,  1,  2,  2,  2,  2,  2],
      prod:   [0,   1,  0,   0,  1,  0,  2,  0,  0,  1,  0,  2],
      store:  [0,   1,  0,   0,  1,  2,  0,  0,  1,  1,  2,  1],
      status: [0,   0,  0,   0,  0,  1,  0,  0,  0,  0,  1,  1],
      bucket: [4,   4,  4,   1,  5,  4,  0,  4,  2,  5,  4,  4],
      units:  [100, 50, 120, 30, 40, 70, -5, 90, 10, 60, 70, 15],
    },
    out: {
      ym:    [202603, 202604, 202605, 202606, 202606, 202607, 202607, 202607, 202607, 202608, 202512],
      prod:  [0,      0,      0,      0,      1,      0,      0,      1,      2,      0,      1],
      geo:   [0,      0,      0,      0,      1,      0,      1,      1,      0,      0,      1],
      units: [300,    30,     60,     90,     12,     60,     30,     24,     9,      20,     999],
    },
  },
  depot: {
    dates: ['2026-07-01', '2026-08-01'],
    // the list of August holds a row that says Depot 2 has none of P1: that pair is on the list; P2 at Depot 1 is on the list of July only
    stock: { date: [0, 0, 0, 0, 1, 1, 1, 1], prod: [0, 1, 0, 3, 0, 0, 3, 0], depot: [0, 0, 1, 0, 0, 2, 2, 1], units: [40, 10, 20, 7, 30, 25, 5, 0] },
    out: {
      ym:    [202604, 202605, 202606, 202606, 202606, 202607, 202607, 202607, 202608, 202608],
      prod:  [0,      0,      0,      0,      1,      0,      0,      0,      0,      0],
      depot: [0,      0,      0,      1,      0,      0,      2,      1,      0,      2],
      units: [6,      9,      12,     30,     3,      15,     21,     99,     4,      2],
    },
  },
};
const T = buildStockModel(tiny);
const none = Object.fromEntries(STOCK_DIMS.map((d) => [d, []]));
const view = (st) => computeStockView(T, { year: 2026, ...st, sel: { ...none, ...(st.sel ?? {}) } });
const rowsOf = (v) => v.dim.rows.map((r) => [r.label, r.ac, r.rate, r.cover, r.noOut]);
eq('tiny: both stocks, one year', [T.kinds, T.years], [KINDS, [2026]]);
eq('tiny: two spellings of a line are one line', [...new Set(T.products.map((p) => p.line))], ['L1', 'L2', NO_LINE]);
eq('tiny: a product without a company', T.products[3].company, NO_COMPANY);
eq('tiny: the breakdowns offered', T.dims, { office: ['line', 'company', 'product', 'store', 'geo', 'expiry'], depots: ['line', 'company', 'product', 'depot', 'province'] });
let v = view({});
eq('tiny: opens with the office stock, the latest date, the sellable stock, by line', [v.kind, v.shownM, v.pinned, v.date, v.status, v.by, v.order], ['office', 8, false, { y: 2026, m: 8, d: 10, last: false }, 0, 'line', 'stock']);
eq('tiny office: stock on 10 Aug, going out per month (May to July), cover', [v.totals.office.stock, v.totals.office.rate, v.totals.office.cover], [160, 95, 160 / 95]);
eq('tiny office: the three months before a date that is not a month end', v.totals.office.window, [{ y: 2026, m: 5 }, { y: 2026, m: 6 }, { y: 2026, m: 7 }]);
eq('tiny office: the stock that is not sellable is told apart', v.totals.office.aside, [{ key: 1, label: 'Under QC', units: 85 }]);
eq('tiny office: the months', v.months.map((m) => [m.m, m.ac, m.all, m.rate, m.future, m.partial]),
  [[1, null, null, null, true, false], [2, null, null, null, true, false], [3, null, null, null, true, false], [4, null, null, null, true, false], [5, null, null, null, true, false],
    [6, 150, 102, 64, false, false], [7, 185, 123, 95, false, false], [8, 160, 20, 95, false, true], [9, null, null, null, true, false], [10, null, null, null, true, false], [11, null, null, null, true, false], [12, null, null, null, true, false]]);
eq('tiny office: a month end counts its own month among the three', [v.months[5].cover, v.months[6].cover], [150 / 64, 185 / 95]);
eq('tiny office: by line', rowsOf(v), [['L1', 100, 83, 100 / 83, false], ['L2', 60, 12, 5, false]]);
eq('tiny office: the depot stock stands beside it, at its own latest list', [v.totals.depots.stock, v.totals.depots.rate, v.totals.depots.cover, v.totals.depots.date.d, v.totals.depots.depots], [60, 62, 60 / 62, 1, 3]);
v = view({ by: 'product' });
eq('tiny office: by product, with the product that is sold and not in stock', rowsOf(v), [['P1', 100, 80, 1.25, false], ['P2', 60, 12, 5, false], ['P3', 0, 3, 0, false]]);
v = view({ by: 'product', order: 'cover' });
eq('tiny office: lowest cover first', rowsOf(v).map((r) => r[0]), ['P3', 'P1', 'P2']);
v = view({ by: 'geo' });
eq('tiny office: by Geo', rowsOf(v), [['BGD', 90, 73, 90 / 73, false], ['KRG', 70, 22, 70 / 22, false]]);
v = view({ sel: { geo: ['KRG'] } });
eq('tiny office: one Geo selected', [v.totals.office.stock, v.totals.office.rate, v.picked.map((x) => x.label)], [70, 22, ['KRG']]);
v = view({ by: 'store' });
eq('tiny office: by store there is the stock alone', [rowsOf(v), v.rowsHaveOut, v.canOrder, v.flows], [[['S1', 90, null, null, false], ['S2', 70, null, null, false]], false, false, true]);
v = view({ by: 'expiry' });
eq('tiny office: by expiry', rowsOf(v).map((r) => r.slice(0, 2)), [[BUCKETS[4], 90], [BUCKETS[5], 60], [BUCKETS[2], 10]]);
v = view({ sel: { store: ['0'] } });
eq('tiny office: a store selected: the stock alone, and the page says why', [v.totals.office.stock, v.totals.office.rate, v.totals.office.cover, v.blocked, v.flows, v.months[7].all], [90, null, null, true, false, null]);
v = view({ sel: { expiry: ['2'] }, by: 'product' });
eq('tiny office: an expiry class selected: the same', [v.totals.office.stock, v.blocked, rowsOf(v)], [10, true, [['P1', 10, null, null, false]]]);
v = view({ status: 1 });
eq('tiny office: the stock under QC', [v.totals.office.stock, v.totals.office.rate, v.flows, v.sellable, v.totals.office.aside, rowsOf(v)], [85, null, false, false, [{ key: 0, label: 'Sellable', units: 160 }], [['L1', 85, null, null, false]]]);
v = view({ period: [7] });
eq('tiny office: the stock of July', [v.shownM, v.pinned, v.totals.office.stock, v.totals.office.rate, v.picks, v.partialM], [7, true, 185, 95, [7], 0]);
eq('tiny office: ... and the depot list of July beside it', [v.totals.depots.date.m, v.totals.depots.stock, v.totals.depots.pinned], [7, 77, true]);
eq('tiny office: ... by line, with the batch booked below nothing', rowsOf(v), [['L1', 145, 83, 145 / 83, false], ['L2', 40, 12, 40 / 12, false]]);
v = view({ period: [5] });
eq('tiny office: a month without a snapshot falls back to the latest', [v.shownM, v.pinned], [8, false]);
v = view({ matrix: true, by: 'product', fig: 'cover' });
eq('tiny office: the table', [v.fig, v.matrix.rows.map((r) => [r.label, r.months.slice(5, 8).map((m) => [m.ac, m.out, m.rate])])],
  ['cover', [['P1', [[100, 90, 60], [150, 90, 80], [100, 20, 80]]], ['P2', [[50, 12, 4], [40, 24, 12], [60, 0, 12]]], ['P3', [[0, 0, 0], [-5, 9, 3], [0, 0, 3]]]]]);
eq('tiny office: the table\'s last line is the months above', v.matrix.total.months.map((m) => [m.ac, m.out, m.rate]), v.months.map((m) => [m.ac, m.all, m.rate]));

v = view({ kind: 'depots' });
eq('tiny depots: the latest list, by line', [v.kind, v.shownM, v.date, v.by, v.partialM], ['depots', 8, { y: 2026, m: 8, d: 1, last: false }, 'line', 0]);
eq('tiny depots: stock, going out per month (May to July, of the pairs of product and depot on the list), cover, depots', [v.totals.depots.stock, v.totals.depots.rate, v.totals.depots.cover, v.totals.depots.depots], [60, 62, 60 / 62, 3]);
eq('tiny depots: the months', v.months.filter((m) => !m.future).map((m) => [m.m, m.ac, m.all, m.rate, m.cover, m.partial]), [[7, 77, 114, 20, 3.85, false], [8, 60, 6, 62, 60 / 62, false]]);
eq('tiny depots: a line that an earlier list had and this one has not', v.missing, [{ line: 'L2', last: { y: 2026, m: 7, d: 1, last: false } }]);
eq('tiny depots: by line; what a depot delivered of a product that is not on the list for it does not count', rowsOf(v), [['L1', 55, 62, 55 / 62, false], [NO_LINE, 5, 0, null, true]]);
v = view({ kind: 'depots', by: 'depot' });
eq('tiny depots: by depot, with the depot that says it holds nothing', rowsOf(v), [['Depot 1', 30, 12, 2.5, false], ['Depot 3', 30, 7, 30 / 7, false], ['Depot 2', 0, 43, 0, false]]);
v = view({ kind: 'depots', by: 'depot', order: 'cover' });
eq('tiny depots: lowest cover first: the depot that ran out', rowsOf(v).map((r) => r[0]), ['Depot 2', 'Depot 1', 'Depot 3']);
v = view({ kind: 'depots', by: 'product', order: 'cover' });
eq('tiny depots: lowest cover first, what has stock and no orders after everything that moves', rowsOf(v), [['P1', 55, 62, 55 / 62, false], ['P4', 5, 0, null, true]]);
v = view({ kind: 'depots', period: [7], by: 'depot' });
eq('tiny depots: the list of July', [v.totals.depots.stock, v.totals.depots.rate, v.missing, rowsOf(v)], [77, 20, [], [['Depot 1', 57, 10, 5.7, false], ['Depot 2', 20, 10, 2, false]]]);
v = view({ kind: 'depots', sel: { geo: ['KRG'] } });
eq('tiny depots: no depot of the list is in KRG', [v.totals.depots.stock, v.totals.depots.depots, v.dim.rows.length, v.picked.map((x) => x.dim)], [0, 0, 0, ['geo']]);
v = view({ kind: 'depots', sel: { store: ['0'], expiry: ['2'] } });
eq('tiny depots: a store or an expiry selection does not apply to the depots', [v.totals.depots.stock, v.picked, v.totals.office.stock, v.totals.office.blocked], [60, [], 0, true]);
// a list that holds a line only as "nothing in stock" still holds it; and a line that only a later list has is not missing from an earlier one
const zeroLine = JSON.parse(JSON.stringify(tiny));
for (const [c, x] of [['date', 1], ['prod', 1], ['depot', 0], ['units', 0]]) zeroLine.depot.stock[c].push(x);      // August: Depot 1 says it has none of P2
v = computeStockView(buildStockModel(zeroLine), { year: 2026, kind: 'depots', sel: none });
eq('a line that is on the list with nothing in stock is not called missing, and is a row when it is ordered', [v.missing, rowsOf(v)], [[], [['L1', 55, 62, 55 / 62, false], [NO_LINE, 5, 0, null, true], ['L2', 0, 1, 0, false]]]);
const laterLine = JSON.parse(JSON.stringify(tiny));
for (const c of ['date', 'prod', 'depot', 'units']) laterLine.depot.stock[c].splice(3, 1);                           // July: without the product that has no line
v = computeStockView(buildStockModel(laterLine), { year: 2026, kind: 'depots', period: [7], sel: none });
eq('a line that only a later list holds is not missing from an earlier one', [v.totals.depots.stock, v.missing], [70, []]);
v = computeStockView(buildStockModel(laterLine), { year: 2026, kind: 'depots', sel: none });
eq('... and a line of the earlier list that the later one lacks still is', v.missing, [{ line: 'L2', last: { y: 2026, m: 7, d: 1, last: false } }]);
const oddGeo = JSON.parse(JSON.stringify(tiny)); oddGeo.stores = [['S1', ' bgd ', 'x'], ['S2', 'North', 'y'], ['S3', null, '']];
eq('the Geo of a store is BGD or KRG however it is written, and nothing else', buildStockModel(oddGeo).stores.map((x) => x.geo), ['BGD', NO_GEO, NO_GEO]);
v = view({ sel: { product: ['999', 'x'], line: ['No such line'], store: ['77'], expiry: ['9'], geo: ['North'] } });
eq('a selection of something the file does not hold is dropped, and narrows nothing', [v.picked, v.totals.office.stock, v.totals.office.rate, v.blocked], [[], 160, 95, false]);
v = view({ kind: 'depots', sel: { depot: ['44'], province: ['9'] } });
eq('... for the depots too', [v.picked, v.totals.depots.stock], [[], 60]);
const oneStore = JSON.parse(JSON.stringify(tiny)); oneStore.office.stock.store = oneStore.office.stock.store.map(() => 0);
eq('a breakdown that would have a single row is not offered', buildStockModel(oneStore).dims.office, ['line', 'company', 'product', 'expiry']);
const blank = (part) => ({ dates: [], stock: Object.fromEntries(Object.keys(part.stock).map((c) => [c, []])), out: Object.fromEntries(Object.keys(part.out).map((c) => [c, []])) });
const noDepots = buildStockModel({ ...tiny, depot: blank(tiny.depot) }), noOffice = buildStockModel({ ...tiny, office: blank(tiny.office) });
eq('a file with one of the two stocks is not empty: the stock that is there is the one shown', [noDepots.empty, noDepots.kinds, noOffice.empty, noOffice.kinds, computeStockView(noOffice, {}).kind, computeStockView(noDepots, { kind: 'depots' }).kind],
  [false, ['office'], false, ['depots'], 'depots', 'office']);
eq('cover: nothing going out', [coverOf(5, 0), coverOf(0, 0), coverOf(-3, 2), coverOf(5, null), coverOf(null, 3)],
  [{ cover: null, noOut: true }, { cover: null, noOut: false }, { cover: 0, noOut: false }, { cover: null, noOut: false }, { cover: null, noOut: false }]);
fails('another page\'s file is refused', () => buildStockModel({ ...tiny, page: 'sales' }), 'not a stock file');
fails('a file with a column cut short is refused', () => buildStockModel({ ...tiny, office: { ...tiny.office, stock: { ...tiny.office.stock, units: [1] } } }), 'damaged');
fails('a file without the depot part is refused', () => buildStockModel({ ...tiny, depot: undefined }), 'no "depot" part');
const bare = buildStockModel({ ...tiny, office: { dates: [], stock: { date: [], prod: [], store: [], status: [], bucket: [], units: [] }, out: { ym: [], prod: [], geo: [], units: [] } }, depot: { dates: [], stock: { date: [], prod: [], depot: [], units: [] }, out: { ym: [], prod: [], depot: [], units: [] } } });
v = computeStockView(bare, {});
eq('a file with no stock at all: the page can say so', [bare.empty, bare.kinds, v.shownM, v.dim.rows, v.totals.office.has], [true, [], 0, [], false]);

// ---- part 2: made-up files, recounted the long way: every row as an object, filtered and added up one question at a time
const lastOf = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
function longhand(file, st) {
  // the spelling of a line: the one most products carry, capitals aside
  const tallies = {};
  for (const p of file.products) { const name = String(file.lines[p[3]] ?? '').trim(); if (name && name !== '0') { (tallies[name.toUpperCase()] ??= {})[name] = (tallies[name.toUpperCase()][name] ?? 0) + 1; } }
  const lineName = (i) => { const name = String(file.lines[i] ?? '').trim(); if (!name || name === '0') return NO_LINE; let best = null; for (const [s, c] of Object.entries(tallies[name.toUpperCase()])) if (best === null || c > best[1]) best = [s, c]; return best[0]; };
  const geoWord = (g) => (['BGD', 'KRG'].includes(String(g ?? '').trim().toUpperCase()) ? String(g).trim().toUpperCase() : NO_GEO);
  const geoOfProvince = (name) => (['اربيل', 'السليمانية', 'دهوك'].includes(name) ? 'KRG' : name ? 'BGD' : NO_GEO);
  const prod = (i) => ({ line: lineName(file.products[i][3]), company: file.products[i][2] || NO_COMPANY, product: String(i) });
  const office = st.kind === 'office', P = office ? file.office : file.depot;
  const dates = P.dates.map((t) => { const [y, m, d] = t.split('-').map(Number); return { y, m, d, last: d === lastOf(y, m) }; });
  const dateOfMonth = (m) => { let at = -1; dates.forEach((d, i) => { if (d.y === st.year && d.m === m) at = i; }); return at; };
  const stock = P.stock.date.map((d, i) => (office
    ? { d, units: P.stock.units[i], status: P.stock.status[i], ...prod(P.stock.prod[i]), store: String(P.stock.store[i]), geo: geoWord(file.stores[P.stock.store[i]][1]), expiry: String(P.stock.bucket[i]) }
    : { d, units: P.stock.units[i], ...prod(P.stock.prod[i]), depot: String(P.stock.depot[i]), province: String(file.depots[P.stock.depot[i]][2]), geo: geoOfProvince(file.provinces[file.depots[P.stock.depot[i]][2]]) }));
  const out = P.out.ym.map((ym, i) => (office
    ? { ym, units: P.out.units[i], ...prod(P.out.prod[i]), geo: geoWord(file.geos[P.out.geo[i]]) }
    : { ym, units: P.out.units[i], ...prod(P.out.prod[i]), depot: String(P.out.depot[i]), province: String(file.depots[P.out.depot[i]][2]), geo: geoOfProvince(file.provinces[file.depots[P.out.depot[i]][2]]) }));
  const dims = office ? ['line', 'company', 'product', 'store', 'geo', 'expiry'] : ['line', 'company', 'product', 'depot', 'province', 'geo'];
  const outDims = office ? ['line', 'company', 'product', 'geo'] : dims;
  const sellableAt = Math.max(0, file.statuses.findIndex((s) => String(s).trim().toUpperCase() === 'SELLABLE'));
  const status = st.status ?? sellableAt;
  const inside = (row, skip) => dims.every((dim) => dim === skip || !(dim in row) || !(st.sel[dim] ?? []).length || st.sel[dim].includes(row[dim]));
  const sellable = !office || status === sellableAt;
  const blocked = sellable && dims.some((dim) => !outDims.includes(dim) && (st.sel[dim] ?? []).length > 0);
  const flows = sellable && !blocked;
  const months = [...Array(12)].map((_, i) => i + 1).filter((m) => dateOfMonth(m) >= 0);
  const lastM = months.at(-1) ?? 0, shownM = months.includes(st.month) ? st.month : lastM;
  const sum = (list) => list.reduce((a, r) => a + r.units, 0);
  const stockOf = (m, skip, more = () => true) => sum(stock.filter((r) => r.d === dateOfMonth(m) && (!office || r.status === status) && inside(r, skip) && more(r)));
  const windowOf = (m) => { const d = dates[dateOfMonth(m)], end = d.last ? m : m - 1; return [end - 2, end - 1, end].map((w) => (w >= 1 ? st.year * 100 + w : (st.year - 1) * 100 + w + 12)); };
  const onList = (m) => new Set(stock.filter((r) => r.d === dateOfMonth(m)).map((r) => `${r.product} at ${r.depot}`));      // the pairs of product and depot on the list, also where the depot holds nothing
  const outOf = (m, yms, skip, more = () => true) => { const list = office ? null : onList(m); return sum(out.filter((r) => yms.includes(r.ym) && (office || list.has(`${r.product} at ${r.depot}`)) && inside(r, skip) && more(r))); };
  const figure = (m, skip, more) => {
    if (dateOfMonth(m) < 0) return { stock: null, out: null, rate: null, cover: null, noOut: false };
    const s = stockOf(m, skip, more), rate = flows ? outOf(m, windowOf(m), skip, more) / WINDOW : null;
    return { stock: s, out: flows ? outOf(m, [st.year * 100 + m], skip, more) : null, rate, cover: rate !== null && rate > 1e-9 ? Math.max(s, 0) / rate : null, noOut: rate !== null && !(rate > 1e-9) && s > 1e-9 };
  };
  const keys = new Set([...stock, ...(flows && outDims.includes(st.by) ? out : [])].map((r) => r[st.by]).filter((k) => k !== undefined));
  const rowOf = (key, m) => { const f = figure(m, st.by, (r) => r[st.by] === key); return flows && outDims.includes(st.by) ? f : { ...f, out: null, rate: null, cover: null, noOut: false }; };
  // something selected is a row only when it is there at all under the other selections: in the stock of the date (of any date, for the table),
  // or, where what goes out is shown, among what went out
  const inYear = (ym) => ym >= (st.year - 1) * 100 + 10 && ym <= st.year * 100 + 12;
  const present = (key, table) => stock.some((r) => (table ? months.some((m) => dateOfMonth(m) === r.d) : r.d === dateOfMonth(shownM)) && (!office || r.status === status) && inside(r, st.by) && r[st.by] === key)
    || (flows && outDims.includes(st.by) && out.some((r) => inYear(r.ym) && inside(r, st.by) && r[st.by] === key));
  const aside = office && shownM ? file.statuses.map((_, s) => [s, sum(stock.filter((r) => r.d === dateOfMonth(shownM) && r.status === s && inside(r)))]).filter(([s, u]) => s !== status && Math.abs(u) > 1e-9) : [];
  return { present, months, lastM, shownM, flows, blocked, sellable, figure, keys, rowOf, aside, dates, dateOfMonth, onList, windowOf, rowsHaveOut: flows && outDims.includes(st.by), inside, stock, status };
}

let views = 0;
function recount(tag, file) {
  const M = buildStockModel(file);
  const lineNames = [...new Set(M.products.map((p) => p.line))], companies = [...new Set(M.products.map((p) => p.company))];
  const SELS = {
    office: [{}, { line: [lineNames[0]] }, { line: [lineNames[0], lineNames[1]], geo: ['KRG'] }, { company: [companies[1], companies[2]] }, { product: ['0', '3', '4', '9'] }, { geo: ['BGD'] },
      { store: ['0', '2'] }, { expiry: ['1', '2'] }, { product: ['7', '12'], geo: ['KRG'], store: ['3'] }],
    depots: [{}, { line: [lineNames[1]] }, { line: [lineNames[0], lineNames[2]], depot: ['1', '2', '5'] }, { company: [companies[0]] }, { product: ['0', '2', '3', '56'] }, { province: ['0', '2'] },
      { geo: ['KRG'] }, { depot: ['3'], province: ['1'], store: ['1'], expiry: ['0'] }],
  };
  for (const year of M.years) for (const kind of KINDS) {
    const first = computeStockView(M, { kind, year });
    const MONTHS_ = [0, first.lastM, 1, 5, 8, first.lastM - 1].filter((m, i, a) => a.indexOf(m) === i && m >= 0);
    const STATUS = kind === 'office' ? [null, 1, 3] : [null];
    for (const month of MONTHS_) for (const status of STATUS) for (const sel of SELS[kind]) for (const by of M.dims[kind]) {
      if (status !== null && views % 2) continue;      // the other statuses: every second view
      views++;
      const st = { kind, year, month, status, by, sel: Object.fromEntries(STOCK_DIMS.map((d) => [d, sel[d] ?? []])) };
      const name = `${tag} ${kind} ${year} m${month} s${status} by ${by} ${JSON.stringify(sel)}`;
      const L = longhand(file, st);
      const state = { kind, year, period: month ? [month] : [], status, by, sel: st.sel };
      const plain = computeStockView(M, { ...state, shown: { [by]: views % 3 === 0 ? 1e9 : 0 } }), table = computeStockView(M, { ...state, matrix: true, shown: { [by]: 1e9 } });
      eq(`${name}: the view is the one asked for`, [plain.kind, plain.year, plain.by, plain.shownM, plain.lastM, plain.pinned, plain.flows, plain.blocked, plain.sellable, plain.rowsHaveOut],
        [kind, year, by, L.shownM, L.lastM, Boolean(month) && L.shownM === month, L.flows, L.blocked, L.sellable, L.rowsHaveOut]);
      const t = plain.totals[kind], F = L.shownM ? L.figure(L.shownM) : { stock: null, rate: null, cover: null, noOut: false };
      eq(`${name}: headline`, [t.stock, t.rate, t.cover, t.noOut], [F.stock, F.rate, F.cover, F.noOut]);
      eq(`${name}: the date shown`, plain.date, L.shownM ? L.dates[L.dateOfMonth(L.shownM)] : null);
      if (L.shownM && L.flows) eq(`${name}: the three months`, t.window.map((w) => w.y * 100 + w.m), L.windowOf(L.shownM));
      if (kind === 'office') eq(`${name}: the other statuses`, t.aside.map((a) => [a.key, a.units]), L.aside);
      else eq(`${name}: depots on the list`, t.depots, L.shownM ? new Set(L.stock.filter((r) => r.d === L.dateOfMonth(L.shownM) && L.inside(r)).map((r) => r.depot)).size : 0);
      plain.months.forEach((m) => {
        const f = L.figure(m.m);
        eq(`${name}: month ${m.m}`, [m.ac, m.all, m.rate, m.cover, m.noOut, m.future], [f.stock, f.out, f.rate, f.cover, f.noOut, !L.months.includes(m.m)]);
      });
      // the breakdown at the date shown
      const want = [...L.keys].map((key) => [key, L.shownM ? L.rowOf(key, L.shownM) : null]).filter(([key, f]) => f && (((st.sel[by] ?? []).includes(key) && L.present(key, false)) || Math.abs(f.stock ?? 0) > 1e-9 || (f.rate ?? 0) > 1e-9));
      const listed = new Set(plain.dim.rows.map((r) => r.key));
      for (const r of plain.dim.rows) { const f = L.rowOf(r.key, L.shownM); eq(`${name}: row ${r.key}`, [r.ac, r.out, r.rate, r.cover, r.noOut, r.selected], [f.stock, f.out, f.rate, f.cover, f.noOut, (st.sel[by] ?? []).includes(r.key)]); }
      eq(`${name}: number of rows`, plain.dim.total, want.length);
      const unlisted = want.filter(([key]) => !listed.has(key));
      eq(`${name}: rows listed and left for "other"`, [plain.dim.rows.length + plain.dim.hidden, Boolean(plain.dim.other)], [plain.dim.total, unlisted.length > 0]);
      if (plain.dim.other) {
        const s = unlisted.reduce((a, [, f]) => a + f.stock, 0), rate = L.rowsHaveOut ? unlisted.reduce((a, [, f]) => a + f.rate, 0) : null;
        eq(`${name}: other`, [plain.dim.other.ac, plain.dim.other.rate, plain.dim.other.cover], [s, rate, rate !== null && rate > 1e-9 ? Math.max(s, 0) / rate : null]);
      }
      eq(`${name}: the largest stock comes first`, plain.dim.rows.every((r, i, list) => i === 0 || list[i - 1].ac >= r.ac || r.selected || list[i - 1].selected || i >= PAGE_ROWS), true);
      if (L.rowsHaveOut) {
        const byCover = computeStockView(M, { ...state, order: 'cover', shown: { [by]: 1e9 } }).dim.rows;
        const rank = (r) => (r.cover !== null ? 0 : r.noOut ? 1 : 2);
        eq(`${name}: by cover, the same rows`, byCover.map((r) => r.key).sort(), want.map(([key]) => key).sort());
        eq(`${name}: by cover, lowest first, then what has stock and nothing going out`, byCover.every((r, i, list) => i === 0 || rank(list[i - 1]) < rank(r) || (rank(list[i - 1]) === rank(r) && (rank(r) !== 0 || list[i - 1].cover <= r.cover + 1e-12))), true);
      } else eq(`${name}: no order by cover where nothing is known to go out`, computeStockView(M, { ...state, order: 'cover' }).order, 'stock');
      // the table: every row, month by month
      for (const r of table.matrix.rows) {
        eq(`${name}: table row ${r.key}`, r.months.map((m) => [m.ac, m.out, m.rate, m.cover, m.noOut]), [...Array(12)].map((_, i) => { const f = L.rowOf(r.key, i + 1); return [f.stock, f.out, f.rate, f.cover, f.noOut]; }));
      }
      // a row with nothing on the date shown and something in another month is still a row of the table
      const tableKeys = [...L.keys].filter((key) => ((st.sel[by] ?? []).includes(key) && L.present(key, true)) || L.months.some((m) => { const f = L.rowOf(key, m); return Math.abs(f.stock ?? 0) > 1e-9 || (f.rate ?? 0) > 1e-9; }));
      eq(`${name}: the table's rows`, table.matrix.rows.map((r) => r.key).sort(), tableKeys.sort());
      eq(`${name}: the table's last line is the months above`, table.matrix.total.months.map((m) => [m.ac, m.out, m.rate, m.cover]), plain.months.map((m) => [m.ac, m.all, m.rate, m.cover]));
      // the other stock stands beside it, untouched by what only applies to this one
      const O = longhand(file, { ...st, kind: kind === 'office' ? 'depots' : 'office', status: null, by: 'line' }), o = plain.totals[kind === 'office' ? 'depots' : 'office'];
      const OF = O.shownM ? O.figure(O.shownM) : { stock: null, rate: null, cover: null };
      eq(`${name}: the other stock`, [o.has, o.stock, o.rate, o.cover], [Boolean(O.shownM), OF.stock, OF.rate, OF.cover]);
    }
  }
  return M;
}
const A = makeStock(), B = makeStock({ through: '2027-03-31', years: [2026, 2027], fullAccess: true });
const MA = recount('sample', A), MB = recount('two years', B);
eq('sample: one year, both stocks, two Geos, four statuses', [MA.years, MA.kinds, MA.geos, MA.statusList.map((s) => MA.statuses[s])], [[2026], KINDS, ['BGD', 'KRG'], ['Sellable', 'Under QC', 'Non-Sellable', NO_STATUS]]);
eq('sample: the two spellings of a line are one', new Set(MA.products.map((p) => p.line.toUpperCase())).size, new Set(MA.products.map((p) => p.line)).size);
eq('sample: a depot province without a name', MA.provinces.at(-1), NO_PROVINCE);
v = computeStockView(MA, { kind: 'office', year: 2026, by: 'product' });
eq('sample: by product opens with the largest fifteen and the rest as one line', [v.dim.rows.length, v.dim.hidden > 0, v.dim.other.label.startsWith('Other products')], [PAGE_ROWS, true, true]);
eq('sample: the running month is the latest snapshot, not a month end', [v.partialM, v.tdDay, v.months[11].partial, v.months[10].partial], [12, 26, true, false]);
v = computeStockView(MA, { kind: 'depots', year: 2026 });
eq('sample: a month without a depot list is no column, and December has none yet', [v.months[4].future, v.months[11].future, v.lastM, v.shownM], [true, true, 11, 11]);
eq('sample: the line that only two lists held is named as missing', v.missing.map((x) => [x.line, x.last.m]), [['Line three', 9]]);
v = computeStockView(MB, { kind: 'office', year: 2027 });
eq('two years: the second year, a month end, its three months run over the turn of the year for January', [MB.years, v.shownM, v.date.last, computeStockView(MB, { kind: 'office', year: 2027, period: [1] }).totals.office.window.map((w) => w.y * 100 + w.m)],
  [[2026, 2027], 3, true, [202611, 202612, 202701]]);
eq('two years: the first depot list of the year looks back into the year before', computeStockView(MB, { kind: 'depots', year: 2027, period: [1] }).totals.depots.window.map((w) => w.y * 100 + w.m), [202610, 202611, 202612]);

console.log(`${checks} checks, ${problems} problems (${views} views recounted)`);
if (problems) process.exit(1);
