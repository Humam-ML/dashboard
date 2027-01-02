// The QBR model (src/qbr.js) against a recount written longhand from the two files: the tables one product in one province at a
// time from the sales file, the activity review one row at a time from the rows the made-up QBR file was written from.
// Made-up files only. Run: node dev/test-qbr.mjs
import { readFileSync } from 'node:fs';
import { COLUMNS, FOC_COLUMNS, TABLES, TOP_PRODUCTS, TOP_SPECIALITIES, activityOf, buildActivityModel, buildQbrModel, computeQbrView, defaultQuarter, qbrOpens } from '../src/qbr.js';
import { PART_FILLS, REST_FILL, monthsText, partsChart, quarterName } from '../src/render-qbr.js';
import { makeQbr } from './make-sample-qbr.mjs';

let n = 0; const bad = [];
const FAIL_FAST = process.env.DEV_FAILFAST === '1';      // when the page is broken on purpose, one failed check is enough
const check = (label, ok, extra = '') => {
  n += 1;
  if (ok) return;
  bad.push(label);
  if (bad.length <= 14) console.log('  FAILED', label, typeof extra === 'string' ? extra : JSON.stringify(extra).slice(0, 500));
  if (FAIL_FAST) { console.log(`stopped at the first problem: ${n} checks, ${bad.length} problems`); process.exit(1); }
};
const near = (a, b) => (a === null || b === null || a === undefined || b === undefined ? a === b : Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)));
const sameCells = (a, b, cols) => Boolean(a && b) && cols.every((c) => near(a[c.key], b[c.key]));
const copy = (x) => JSON.parse(JSON.stringify(x));

// ---------------------------------------------------------------- the recount of the tables
const KRG = ['اربيل', 'السليمانية', 'دهوك'];
const sum = (list) => list.reduce((a, b) => a + b, 0);
const less = (a, b) => (a === null && b === null ? null : (a ?? 0) - (b ?? 0));
const over = (a, b) => (a === null || b === null || b === 0 ? null : a / b);
const words = (text) => String(text ?? '').split(/\s+/).filter(Boolean).join(' ').toUpperCase();      // capitals and stray blanks do not matter
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
// the quarter a year is shown with when none is asked for: its last finished one, else the one that is running
function quarterOf(through, year, asked) {
  const [ty, tm, td] = through.split('-').map(Number), whole = td >= lastDay(ty, tm);
  const done = (q) => year < ty || (year === ty && (q * 3 < tm || (q * 3 === tm && whole))), begun = (q) => year < ty || (year === ty && q * 3 - 2 <= tm);
  if (asked && begun(asked)) return asked;
  for (const q of [4, 3, 2, 1]) if (done(q)) return q;
  return [1, 2, 3, 4].find(begun) ?? 0;
}
// Every product in every province, with what the file holds of it for the quarter and for the year to its end, and whether it counts.
function recount(file, state) {
  const S = file.sales, T = file.targets, [ty, tm, td] = file.sales_through.split('-').map(Number);
  const year = state.year, lastM = year === ty ? tm : year < ty ? 12 : 0, running = year === ty && td < lastDay(ty, tm) ? tm : 0;
  const quarter = quarterOf(file.sales_through, year, state.period?.length ? Math.ceil(state.period[0] / 3) : 0);
  const months = quarter ? [quarter * 3 - 2, quarter * 3 - 1, quarter * 3].filter((m) => m <= lastM) : [], upTo = months.length ? Math.max(...months) : 0;
  const hasUnits = Array.isArray(S.units) && Array.isArray(T.units);
  const tCol = { value: T.value_whole && T.units_whole ? T.value_whole : T.value, units: T.value_whole && T.units_whole ? T.units_whole : T.units };
  const apartLines = (file.lines_full_access_only ?? []).map(words);
  const geo = (j) => (file.province_geo ? (['BGD', 'KRG'].includes(file.province_geo[j]) ? file.province_geo[j] : '') : KRG.includes(file.provinces[j]) ? 'KRG' : file.provinces[j] ? 'BGD' : '');
  const area = (j) => (file.province_area?.[j] || '').trim() || '(no area)';
  const sel = state.sel ?? {}, wanted = (dim) => (sel[dim] ?? []).map(String);
  const company = (p) => { const c = String(p[2] ?? '').trim(); return !c || c === '0' ? '(NO COMPANY)' : c.toUpperCase(); };
  const pairs = [], out = { rule: 0, place: 0, line: 0 }, unpriced = { free: 0, none: 0 };
  const chart = Array.from({ length: 12 }, () => ({ sales: null, target: null }));
  file.products.forEach((p, i) => {
    const line = words(p[3]), noLine = !line || line === '0', isApart = apartLines.includes(line);
    const prodOk = (!wanted('line').length || wanted('line').some((k) => words(k) === line)) && (!wanted('company').length || wanted('company').some((k) => k.toUpperCase() === company(p)))
      && (!wanted('product').length || wanted('product').includes(String(i)));
    file.provinces.forEach((place, j) => {
      const placeOk = (!wanted('geo').length || wanted('geo').includes(geo(j))) && (!wanted('area').length || wanted('area').includes(area(j))) && (!wanted('province').length || wanted('province').includes(String(j)));
      const t = [], s = [], before = [];
      T.ym.forEach((ym, r) => { if (T.prod[r] === i && T.prov[r] === j && Math.floor(ym / 100) === year) t.push(r); });
      S.ym.forEach((ym, r) => { if (S.prod[r] === i && S.prov[r] === j) { if (Math.floor(ym / 100) === year) s.push(r); else if (Math.floor(ym / 100) === year - 1) before.push(r); } });
      if (!t.length && !s.length && !before.length) return;
      if (prodOk && placeOk && !noLine && !isApart && geo(j)) {      // the chart: every sale and target of the lines shown, in a province of the list
        for (const r of t) { const c = chart[T.ym[r] % 100 - 1]; c.target = (c.target ?? 0) + tCol.value[r]; }
        for (const r of s) if (S.ym[r] % 100 <= lastM) { const c = chart[S.ym[r] % 100 - 1]; c.sales = (c.sales ?? 0) + S.value[r]; }
      }
      const inQ = (rows, t_) => rows.filter((r) => months.includes(t_.ym[r] % 100)), toEnd = (rows, t_) => rows.filter((r) => t_.ym[r] % 100 <= upTo);
      const f = { prod: i, prov: j, line, company: company(p) };
      for (const z of ['value', 'units']) {
        if (z === 'units' && !hasUnits) { f[z] = { tP: null, sP: null, splyP: null, tY: null, sY: null, splyY: null }; continue; }
        const sCol = S[z], toDay = S[`${z}_td`], last = (r) => (S.ym[r] % 100 === running && toDay ? toDay[r] : sCol[r]);
        const add = (rows, of) => (rows.length ? sum(rows.map(of)) : null);
        f[z] = { tP: add(inQ(t, T), (r) => tCol[z][r]), sP: add(inQ(s, S), (r) => sCol[r]), splyP: add(inQ(before, S), last),
          tY: add(toEnd(t, T), (r) => tCol[z][r]), sY: add(toEnd(s, S), (r) => sCol[r]), splyY: add(toEnd(before, S), last) };
      }
      const sQ = inQ(s, S), tQ = inQ(t, T);
      f.sold = sQ.length > 0; f.planned = tQ.length > 0;
      f.free = S.foc ? sum(sQ.map((r) => S.foc[r])) : null;
      f.freeValue = S.foc && S.foc_value ? sum(sQ.filter((r) => S.foc_value[r] !== null).map((r) => S.foc_value[r])) : null;
      f.unpriced = S.foc && S.foc_value ? sum(sQ.filter((r) => S.foc_value[r] === null).map((r) => S.foc[r])) : 0;
      f.planFree = T.foc_whole ? sum(tQ.map((r) => T.foc_whole[r])) : null; f.planFreeValue = T.foc_value ? sum(tQ.map((r) => T.foc_value[r])) : null;
      const soldValue = f.value.sP ?? 0, anything = ['value', 'units'].some((z) => Object.values(f[z]).some((x) => x !== null));
      if (!prodOk || !placeOk) return;
      if (noLine) { out.line += soldValue; return; }
      if (isApart && !file.full_access) return;
      if (!geo(j)) { if (!isApart) out.place += soldValue; return; }
      if (!t.length) { if (!isApart) out.rule += soldValue; return; }      // the rule: the year's targets hold no row for this product in this province
      if (!anything) return;
      f.apart = isApart;
      pairs.push(f);
      if (!isApart) { unpriced.free += f.free ?? 0; unpriced.none += f.unpriced; }
    });
  });
  return { pairs, out, unpriced, chart, quarter, months, upTo, lastM, running, hasUnits };
}
// the ten figures of some products in provinces, in value or in units
function figures(list, z) {
  const add = (k) => (list.some((f) => f[z][k] !== null) ? sum(list.map((f) => f[z][k] ?? 0)) : null);
  const tP = add('tP'), sP = add('sP'), splyP = add('splyP'), tY = add('tY'), sY = add('sY'), splyY = add('splyY');
  return { tP, sP, achP: over(sP, tP), splyP, grP: over(less(sP, splyP), splyP), tY, sY, achY: over(sY, tY), splyY, grY: over(less(sY, splyY), splyY) };
}
// the four ratios of the free units
function freeRatios(list, file) {
  const S = file.sales, T = file.targets, sold = list.filter((f) => f.sold), planned = list.filter((f) => f.planned);
  const hasUnits = Array.isArray(S.units) && Array.isArray(T.units);      // without units there is nothing to hold the free units against
  const free = sold.length && S.foc ? sum(sold.map((f) => f.free)) : null, units = sold.length ? sum(sold.map((f) => f.units.sP ?? 0)) : null;
  const none = sum(list.map((f) => f.unpriced)), all = sum(list.map((f) => f.free ?? 0));
  const noPrice = Math.abs(none) > 1e-9 && Math.abs(all - none) < 1e-9;
  const freeValue = sold.length && S.foc && S.foc_value && !noPrice ? sum(sold.map((f) => f.freeValue)) : null;
  const planFree = planned.length && T.foc_whole ? sum(planned.map((f) => f.planFree)) : null, planFreeValue = planned.length && T.foc_value ? sum(planned.map((f) => f.planFreeValue)) : null;
  return { actU: hasUnits ? over(free, less(units, free)) : null, bgtU: hasUnits ? over(planFree, less(planned.length ? sum(planned.map((f) => f.units.tP ?? 0)) : null, planFree)) : null,
    actV: over(freeValue, sold.length ? sum(sold.map((f) => f.value.sP ?? 0)) : null), bgtV: over(planFreeValue, planned.length ? sum(planned.map((f) => f.value.tP ?? 0)) : null) };
}

// Every row of a table as the page lists it with everything opened: its key with the names made plain -> its figures.
const plainKey = (key) => key.toUpperCase();
function everyRow(M, state) {
  let open = [], view;
  for (let turn = 0; turn < 6; turn++) {
    view = computeQbrView(M, { ...state, open });
    const keys = Object.values(view.tables).flatMap((t) => [...t.rows, ...t.apartRows]).filter((r) => r.open !== null).map((r) => r.key);
    if (keys.length === open.length) break;
    open = keys;
  }
  return view;
}
const LEVEL = { line: (f) => f.line, company: (f) => f.company, product: (f) => String(f.prod), province: (f) => String(f.prov) };
function wantedRows(R, file, name, apart) {
  const def = TABLES[name], rows = new Map();
  for (const f of R.pairs.filter((x) => Boolean(x.apart) === apart)) {
    let key = `${def.id}${apart ? 'x' : ''}:`;
    def.levels.forEach((lv, d) => {
      key += (d ? '|' : '') + LEVEL[lv](f);
      if (!rows.has(plainKey(key))) rows.set(plainKey(key), []);
      rows.get(plainKey(key)).push(f);
    });
  }
  return new Map([...rows].map(([key, list]) => [key, def.measure ? figures(list, def.measure) : freeRatios(list, file)]));
}
function holdTables(tag, file, state) {
  const M = buildQbrModel(file), v = everyRow(M, state), R = recount(file, state);
  check(`${tag}: the quarter and its months`, v.quarter === R.quarter && JSON.stringify(v.months) === JSON.stringify(R.months) && v.upTo === R.upTo, [v.quarter, v.months, R.quarter, R.months]);
  for (const name of Object.keys(TABLES)) {
    const def = TABLES[name], cols = def.measure ? COLUMNS : FOC_COLUMNS, t = v.tables[name];
    if (def.measure === 'units' && !R.hasUnits) { check(`${tag}, ${name}: a file without units gives no figures in units`, t.rows.length > 0 && [...t.rows, { cells: t.total }].every((r) => cols.every((c) => r.cells[c.key] === null))); continue; }
    const counted = R.pairs.filter((f) => !f.apart);
    const total = def.measure ? figures(counted, def.measure) : freeRatios(counted, file);
    check(`${tag}, ${name}: the total`, sameCells(t.total, total, cols), [t.total, total]);
    for (const apart of [false, true]) {
      const want = wantedRows(R, file, name, apart), got = new Map((apart ? t.apartRows : t.rows).map((r) => [plainKey(r.key), r.cells]));
      check(`${tag}, ${name}${apart ? ', the lines apart' : ''}: the rows are those of the recount, each once (${want.size})`, got.size === (apart ? t.apartRows : t.rows).length && got.size === want.size && [...want.keys()].every((k) => got.has(k)),
        [[...got.keys()].filter((k) => !want.has(k)).slice(0, 3), [...want.keys()].filter((k) => !got.has(k)).slice(0, 3)]);
      const wrong = [...want].filter(([k, cells]) => !sameCells(got.get(k), cells, cols));
      check(`${tag}, ${name}${apart ? ', the lines apart' : ''}: every row's figures`, wrong.length === 0, wrong.slice(0, 2).map(([k, cells]) => [k, got.get(k), cells]));
    }
    // the order: by name at every level, and a row's own rows right under it
    const order = t.rows.map((r) => [r.level, r.label]);
    check(`${tag}, ${name}: rows of one level under one row stand in the order of their names`, order.every(([lv, label], i) => { const prev = order.slice(0, i).reverse().find(([l]) => l <= lv); return !prev || prev[0] < lv || prev[1].localeCompare(label) <= 0; }));
  }
  check(`${tag}: what the tables leave out, and why`, near(v.out.rule, R.out.rule) && near(v.out.place, R.out.place) && near(v.out.line, R.out.line), [v.out, R.out]);
  check(`${tag}: the free units that count and those of them without a price`, near(v.unpriced.free, R.unpriced.free) && near(v.unpriced.none, R.unpriced.none), [v.unpriced, R.unpriced]);
  check(`${tag}: the chart, month by month`, v.chart.every((c, i) => near(c.target, R.chart[i].target) && near(c.sales, i + 1 > R.lastM ? null : R.chart[i].sales)), [v.chart.slice(0, 3), R.chart.slice(0, 3)]);
  return { v, R };
}

// ---------------------------------------------------------------- the recount of the activity review
function recountActivity(made, sales, state, months) {
  const { raw, file } = made, apartLines = (file.lines_full_access_only ?? []).map(words);
  const byCode = new Map(raw.products.map((p) => [p[0], p]));
  const sel = state.sel ?? {}, wanted = (dim) => (sel[dim] ?? []).map(String);
  const codes = wanted('product').map((k) => sales.products[Number(k)][0]);
  const company = (p) => { const c = String(p[2] ?? '').trim(); return !c || c === '0' ? '(NO COMPANY)' : c.toUpperCase(); };
  const prodOk = (code) => { const p = byCode.get(code), line = words(p[3]);
    return Boolean(line) && line !== '0' && !apartLines.includes(line) && (!codes.length || codes.includes(code)) && (!wanted('line').length || wanted('line').some((k) => words(k) === line)) && (!wanted('company').length || wanted('company').some((k) => k.toUpperCase() === company(p))); };
  const geo = (name) => (!name ? '' : KRG.includes(name) ? 'KRG' : 'BGD'), areaOf = new Map(file.provinces.map((p, i) => [p, (file.province_area?.[i] || '').trim() || '(no area)']));
  const places = wanted('province').map((k) => sales.provinces[Number(k)]);
  const placeOk = (name) => (!wanted('geo').length || wanted('geo').includes(geo(name))) && (!wanted('area').length || wanted('area').includes(areaOf.get(name))) && (!places.length || places.includes(name));
  const rows = raw.rows.filter((r) => Math.floor(r.ym / 100) === state.year && months.includes(r.ym % 100) && prodOk(r.code) && placeOk(r.prov));
  const group = (keyOf, list = rows) => { const m = new Map(); for (const r of list) { const k = keyOf(r); if (!m.has(k)) m.set(k, { rows: 0, seen: new Set() }); m.get(k).rows += r.n; if (r.cust !== null) m.get(k).seen.add(r.cust); } return m; };
  const all = sum(rows.map((r) => r.n));
  const top = (m, most, nameOf) => { const order = [...m].sort((a, b) => b[1].rows - a[1].rows || nameOf(a[0]).localeCompare(nameOf(b[0]))); return order.filter(([, x], at) => at < most || x.rows === order[most - 1][1].rows); };
  const specName = (s) => s || '(no speciality)';
  const specs = top(group((r) => r.spec), TOP_SPECIALITIES, specName);
  const universe = (names) => new Set(raw.entries.filter((e) => names.includes(e.spec) && placeOk(e.prov)).map((e) => e.cust)).size;
  const together = (list) => new Set(list.flatMap(([, x]) => [...x.seen])).size;
  const prods = top(group((r) => r.code), TOP_PRODUCTS, (c) => byCode.get(c)[1]);
  const leftOut = (made.file.bar_specialities_out ?? []).map(words).filter(Boolean);
  const barRows = rows.filter((r) => !leftOut.includes(words(r.spec))), barProds = top(group((r) => r.code, barRows), TOP_PRODUCTS, (c) => byCode.get(c)[1]);
  const inBar = barRows.filter((r) => barProds.some(([c]) => c === r.code)), parts = [...group((r) => r.spec, inBar)].sort((a, b) => b[1].rows - a[1].rows || specName(a[0]).localeCompare(specName(b[0])));
  const named = parts.slice(0, 7).map(([s]) => s);
  return {
    all,
    specialities: specs.map(([s, x]) => ({ label: specName(s), rows: x.rows, share: over(x.rows, all), clients: x.seen.size, universe: universe([s]), frequency: over(x.rows, x.seen.size) })),
    specTotal: { rows: sum(specs.map(([, x]) => x.rows)), clients: together(specs), universe: universe(specs.map(([s]) => s)) },
    products: prods.map(([c, x]) => ({ label: byCode.get(c)[1], sub: c, rows: x.rows, clients: x.seen.size, frequency: over(x.rows, x.seen.size) })),
    prodTotal: { rows: sum(prods.map(([, x]) => x.rows)), clients: together(prods) },
    bar: barProds.map(([c, x]) => ({ label: byCode.get(c)[1], rows: x.rows, parts: [...named.map((s) => sum(inBar.filter((r) => r.code === c && r.spec === s).map((r) => r.n))), ...(parts.length > 7 ? [sum(inBar.filter((r) => r.code === c && !named.includes(r.spec)).map((r) => r.n))] : [])] })),
    barParts: [...named.map(specName), ...(parts.length > 7 ? ['Other specialities'] : [])], barRest: parts.length > 7,
  };
}
function holdActivity(tag, made, sales, state) {
  const M = buildQbrModel(sales), A = buildActivityModel(made.file);
  const v = computeQbrView(M, { ...state, extra: { model: A, error: null } }), a = v.activity, want = recountActivity(made, sales, state, v.months);
  check(`${tag}: the part is there, with all its rows`, a.state === 'ok' && a.all === want.all, [a.state, a.all, want.all]);
  const same = (x, y, keys) => keys.every((k) => (typeof y[k] === 'string' ? x[k] === y[k] : near(x[k], y[k])));
  check(`${tag}: the specialities with the most rows, in their order, with rows, share, customers, universe and frequency (${want.specialities.length})`,
    a.specialities.length === want.specialities.length && a.specialities.every((r, i) => same(r, want.specialities[i], ['label', 'rows', 'share', 'clients', 'universe', 'frequency'])), [a.specialities.slice(0, 2), want.specialities.slice(0, 2)]);
  check(`${tag}: their total counts a customer once, and a customer of the universe once`, same(a.specTotal, want.specTotal, ['rows', 'clients', 'universe']) && near(a.specTotal.share, over(want.specTotal.rows, want.all)) && near(a.specTotal.frequency, over(want.specTotal.rows, want.specTotal.clients)), [a.specTotal, want.specTotal]);
  check(`${tag}: the products with the most rows, in their order, with rows, customers and frequency (${want.products.length})`,
    a.products.length === want.products.length && a.products.every((r, i) => same(r, want.products[i], ['label', 'sub', 'rows', 'clients', 'frequency']) && near(r.share, over(want.products[i].rows, want.prodTotal.rows))), [a.products.slice(0, 2), want.products.slice(0, 2)]);
  check(`${tag}: their total`, same(a.prodTotal, want.prodTotal, ['rows', 'clients']) && near(a.prodTotal.frequency, over(want.prodTotal.rows, want.prodTotal.clients)) && (want.prodTotal.rows === 0 || near(a.prodTotal.share, 1)), [a.prodTotal, want.prodTotal]);
  check(`${tag}: the bar: its products without the specialities the file names as left out, its parts by name, and every part's rows and share`,
    JSON.stringify(a.barParts) === JSON.stringify(want.barParts) && a.barRest === want.barRest && a.bar.length === want.bar.length && a.bar.every((r, i) => r.label === want.bar[i].label && near(r.rows, want.bar[i].rows)
      && r.parts.length === want.bar[i].parts.length && r.parts.every((p, k) => near(p.rows, want.bar[i].parts[k]) && near(p.share, over(want.bar[i].parts[k], want.bar[i].rows)))), [a.barParts, want.barParts, a.bar[0], want.bar[0]]);
  return { a, want };
}

// ---------------------------------------------------------------- the files of the checks
const sample = JSON.parse(readFileSync(new URL('./sample-sales.json', import.meta.url), 'utf8'));
// the sample, and what the sample does not hold: a product with target rows in some provinces only, rows of nothing, a target and no sale
function varied(base) {
  const doc = copy(base), S = doc.sales, T = doc.targets, at = (name) => doc.provinces.indexOf(name);
  const SULAY = at('السليمانية'), DUHOK = at('دهوك'), BASRA = at('البصرة'), NAJAF = at('النجف');
  const drop = (t, out) => { const keep = t.ym.map((ym, i) => !out(ym, t.prod[i], t.prov[i])); for (const c of Object.keys(t)) t[c] = t[c].filter((_, i) => keep[i]); };
  drop(T, (ym, p, v) => p === 1 && v === SULAY);                               // product A2 in Sulaymaniyah: no target row at all, and sales: not in the tables
  drop(T, (ym, p, v) => p === 2 && v === BASRA && ym % 100 < 10);              // product A3 in Basra: target rows in the last quarter only: it counts all year
  T.ym.forEach((ym, i) => { if (T.prod[i] === 2 && T.prov[i] === DUHOK) { for (const c of ['value', 'units', 'value_whole', 'units_whole', 'foc_whole', 'foc_value']) T[c][i] = 0; } });      // A3 in Duhok: rows of nothing: it counts
  drop(S, (ym, p, v) => p === 4 && v === NAJAF && Math.floor(ym / 100) === 2026);      // product A5 in Najaf: a target and no sale this year
  T.value = T.value.map((x) => (x ? x + 0.4 : x)); T.units = T.units.map((x) => x + 0.3);      // the exact targets are not whole numbers; the whole ones stay
  S.units_td = S.units.map((u, i) => (S.value[i] ? Math.round(u * S.value_td[i] / S.value[i]) : u));      // last year's running month to the day, in units
  S.foc_value = S.foc_value.map((x, i) => (S.prod[i] === UNPRICED && S.foc[i] ? null : x));      // one product's free units have no price
  // one product in one province: target rows in the last quarter only, and never sold: no row before that quarter, a row with a target alone in it
  drop(T, (ym, p, v) => p === LATE[0] && v === LATE[1] && ym % 100 < 10); drop(S, (ym, p, v) => p === LATE[0] && v === LATE[1]);
  return doc;
}
// a product of a line that is shown, with targets and with free units, that no other case of the varied file touches
const UNPRICED = sample.products.findIndex((p, i) => i > 4 && i % 4 !== 0 && sample.targets.prod.includes(i) && ['LINE ONE', 'LINE TWO'].includes(p[3].toUpperCase()));
// another such product, and a province (none of the four above) in which it has targets and sales
const LATE = (() => {
  const T = sample.targets, S = sample.sales, used = ['السليمانية', 'دهوك', 'البصرة', 'النجف'].map((n) => sample.provinces.indexOf(n));
  for (let i = 5; i < sample.products.length; i++) {
    if (i === UNPRICED || i % 4 === 0 || !['LINE ONE', 'LINE TWO'].includes(sample.products[i][3].toUpperCase())) continue;
    for (let v = 0; v < sample.provinces.length; v++) {
      if (used.includes(v) || !sample.provinces[v]) continue;
      if (T.ym.some((ym, r) => T.prod[r] === i && T.prov[r] === v && ym >= 202610 && ym <= 202612) && S.ym.some((ym, r) => S.prod[r] === i && S.prov[r] === v)) return [i, v];
    }
  }
  return [-1, -1];
})();
const doc = varied(sample);
const full = copy(doc); full.full_access = true; full.lines_full_access_only = ['  line   THREE '];      // capitals and stray blanks in the list do not matter
const old = copy(doc);                                                          // a file of before dashboard cell versions 10 and 11
for (const c of ['foc', 'foc_value', 'units_td']) delete old.sales[c];
for (const c of ['value_whole', 'units_whole', 'foc_whole', 'foc_value']) delete old.targets[c];
delete old.province_geo; delete old.province_area; delete old.lines_full_access_only;
const before11 = copy(doc); delete before11.targets.foc_whole; delete before11.targets.foc_value;      // cell version 10's file
const noPrice = copy(doc); delete noPrice.targets.foc_value;                                               // targets without a price column
const ended = copy(doc); ended.sales_through = '2026-12-31'; ended.td_day = 31;                            // the year's last day: the last quarter is finished
const newYear = copy(doc); newYear.sales_through = '2027-01-02'; newYear.td_day = 2;                       // two days into the next year
for (const [t, cols] of [[newYear.sales, Object.keys(newYear.sales)], [newYear.targets, Object.keys(newYear.targets)]]) {
  const add = t.ym.map((ym, i) => i).filter((i) => t.ym[i] === 202601 && (t === newYear.targets || i % 3 === 0));      // January 2027: last January's targets again, and a third of its sales
  for (const i of add) for (const c of cols) t[c].push(c === 'ym' ? 202701 : t[c][i]);
}
const noUnits = copy(doc); delete noUnits.sales.units; delete noUnits.sales.units_td; delete noUnits.targets.units; delete noUnits.targets.units_whole;

// ---------------------------------------------------------------- what the page opens on
{
  const through = (text) => { const [y, m, d] = text.split('-').map(Number); return { y, m, d, complete: d >= lastDay(y, m) }; };
  const cases = [['2026-12-26', 2026, 3], ['2026-12-31', 2026, 4], ['2026-12-26', 2025, 4], ['2027-01-02', 2027, 1], ['2027-01-02', 2026, 4], ['2027-03-30', 2027, 1], ['2027-03-31', 2027, 1], ['2027-04-01', 2027, 1],
    ['2027-06-30', 2027, 2], ['2027-07-15', 2027, 2], ['2027-09-30', 2027, 3], ['2027-10-01', 2027, 3], ['2027-01-02', 2028, 0], ['2026-02-28', 2026, 1], ['2026-03-31', 2026, 1]];
  for (const [text, year, q] of cases) check(`a year is shown with its last finished quarter, else the one that is running: ${text}, ${year}`, defaultQuarter(through(text), year) === q && quarterOf(text, year, 0) === q, defaultQuarter(through(text), year));
  check('the page opens on the year of the last finished quarter: the running year once a quarter of it is done', qbrOpens(buildQbrModel(doc)) === 2026 && qbrOpens(buildQbrModel(ended)) === 2026);
  check('... the year before while the running year has no finished quarter', qbrOpens(buildQbrModel(newYear)) === 2026 && buildQbrModel(newYear).years.includes(2027));
  const first = copy(doc); first.sales_through = '2026-02-10'; first.td_day = 10;
  for (const t of [first.sales, first.targets]) { const keep = t.ym.map((ym) => Math.floor(ym / 100) === 2026 && ym <= 202602); for (const c of Object.keys(t)) t[c] = t[c].filter((_, i) => keep[i]); }
  const F = buildQbrModel(first), vf = computeQbrView(F, { year: qbrOpens(F), period: [] });
  check('... and the running year where the page has no year before it: the quarter that is running, as its months that have begun', qbrOpens(F) === 2026 && vf.quarter === 1 && JSON.stringify(vf.months) === '[1,2]' && vf.running === true, [qbrOpens(F), vf.quarter, vf.months]);
  const M = buildQbrModel(doc);
  const shown = (period) => computeQbrView(M, { year: 2026, period }).quarter;
  check('a quarter is asked for by any of its months; one that has not begun is not shown, and the year opens on its own quarter instead', shown([1, 2, 3]) === 1 && shown([5]) === 2 && shown([10, 11, 12]) === 4 && shown([]) === 3
    && computeQbrView(buildQbrModel(newYear), { year: 2027, period: [4, 5, 6] }).quarter === 1 && computeQbrView(M, { year: 2026, period: ['x', 0, 14] }).quarter === 3);
  const v4 = computeQbrView(M, { year: 2026, period: [10, 11, 12] }), v3 = computeQbrView(M, { year: 2026, period: [] });
  check('a quarter that is running says so, and a finished one does not', v4.running === true && v3.running === false && v4.partialM === 12 && JSON.stringify(v4.months) === '[10,11,12]');
  check('the words of a quarter', quarterName(v3) === 'Q3 2026' && monthsText(v3) === 'July to September 2026' && monthsText(computeQbrView(buildQbrModel(newYear), { year: 2027, period: [] })) === 'January 2027');
}

// ---------------------------------------------------------------- the tables, against the recount
const LINE_TWO = buildQbrModel(sample).products.find((p) => p.line.toUpperCase() === 'LINE TWO').line;      // the line as the page names it: the spelling most products carry
const SELS = [
  ['nothing selected', {}],
  ['one line', { line: ['Line one'] }], ['the line written in two ways', { line: [LINE_TWO] }], ['one company', { company: ['Sample Co. B'] }], ['two companies', { company: ['Sample Co. A', 'Sample Co. D'] }],
  ['KRG', { geo: ['KRG'] }], ['BGD', { geo: ['BGD'] }], ['one area', { area: ['الشمال'] }], ['one province', { province: [String(sample.provinces.indexOf('السليمانية'))] }],
  ['two products', { product: ['1', '2'] }], ['a product in a province', { product: ['2'], province: [String(sample.provinces.indexOf('دهوك'))] }], ['a line in KRG', { line: ['Line one'], geo: ['KRG'] }],
  ['the line for full access only', { line: ['Line three'] }], ['names that do not go together', { company: ['Sample Co. A'], line: [LINE_TWO] }],
];
for (const [fileName, file] of [['the sample as it is', sample], ['the varied file', doc], ['full access', full], ['a file of before', old], ['a file of cell version 10', before11], ['targets without a price', noPrice], ['the year ended', ended], ['the new year', newYear], ['no units', noUnits]]) {
  const years = buildQbrModel(file).years;
  for (const year of years) for (const period of [[], [1, 2, 3], [4, 5, 6], [10, 11, 12]]) {
    for (const [selName, sel] of (file === doc || file === full ? SELS : SELS.slice(0, 2))) holdTables(`${fileName}, ${year}, ${period.length ? `Q${Math.ceil(period[0] / 3)}` : 'as it opens'}, ${selName}`, file, { year, period, sel });
  }
}
{
  // by hand, on the varied file, the last quarter: what the rule lets in and what it leaves out
  const M = buildQbrModel(doc), v = everyRow(M, { year: 2026, period: [7, 8, 9] }), P = (name) => doc.provinces.indexOf(name);
  const row = (key) => v.tables.value.rows.find((r) => r.key === key);
  const A = 'Sample Co. A';
  check('a product with no target row in a province is not there, though it has sales', row(`v:${A}|1|${P('السليمانية')}`) === undefined && row(`v:${A}|1|${P('بغداد')}`) !== undefined
    && doc.sales.ym.some((ym, i) => doc.sales.prod[i] === 1 && doc.sales.prov[i] === P('السليمانية') && ym >= 202607 && ym <= 202609));
  const basra = row(`v:${A}|2|${P('البصرة')}`);
  check('a product whose target rows begin in a later quarter counts in every quarter: it has sales and no target here', basra !== undefined && basra.cells.tP === null && basra.cells.sP > 0 && basra.cells.achP === null && basra.cells.tY === null);
  const duhok = row(`v:${A}|2|${P('دهوك')}`);
  check('rows of nothing are target rows: the product counts, its target is 0 and not nothing, and it has no achievement', duhok !== undefined && duhok.cells.tP === 0 && duhok.cells.sP > 0 && duhok.cells.achP === null && duhok.cells.tY === 0);
  const najaf = row(`v:${A}|4|${P('النجف')}`);
  check('a target and no sale: the sales are nothing, not 0; last year is there; growth is minus 100%', najaf !== undefined && najaf.cells.sP === null && najaf.cells.tP > 0 && najaf.cells.achP === null && najaf.cells.splyP > 0 && near(najaf.cells.grP, -1));
  const lateKey = `v:${sample.products[LATE[0]]?.[2]}|${LATE[0]}|${LATE[1]}`, late = row(lateKey), lateQ4 = everyRow(M, { year: 2026, period: [10, 11, 12] }).tables.value.rows.find((r) => r.key === lateKey);
  check('a product that was never sold and whose target rows begin after the quarter is no row yet; in the quarter of its first target row it is a row, with a target and no sales',
    LATE[0] > 0 && late === undefined && lateQ4 !== undefined && lateQ4.cells.tP > 0 && lateQ4.cells.tY === lateQ4.cells.tP && lateQ4.cells.sP === null && lateQ4.cells.splyP === null, [LATE, lateKey, late?.cells, lateQ4?.cells]);
  check('the targets shown are the whole numbers, not the exact ones', Number.isInteger(v.tables.value.total.tP) && Number.isInteger(v.tables.units.total.tY) && !Number.isInteger(sum(doc.targets.value)));
  const vOld = computeQbrView(buildQbrModel(old), { year: 2026, period: [7, 8, 9] });
  check('a file without the whole numbers: the exact targets', !Number.isInteger(vOld.tables.value.total.tP) && vOld.whole === false);
  check('a file of before has no free units: nothing in the four columns, and the view says what is missing', FOC_COLUMNS.every((c) => vOld.tables.foc.total[c.key] === null) && !vOld.free.units && !vOld.planFree.units);
  const v10 = computeQbrView(buildQbrModel(before11), { year: 2026, period: [7, 8, 9] });
  check("a file of cell version 10 has the free units given and not the plan's", v10.tables.foc.total.actU !== null && v10.tables.foc.total.actV !== null && v10.tables.foc.total.bgtU === null && v10.tables.foc.total.bgtV === null && v10.free.units && !v10.planFree.units);
  const vNo = computeQbrView(buildQbrModel(noPrice), { year: 2026, period: [7, 8, 9] });
  check("targets without a price: the plan's free units in units, and no value of them", vNo.tables.foc.total.bgtU !== null && vNo.tables.foc.total.bgtV === null && vNo.planFree.units && !vNo.planFree.value);
  const bare = v.tables.foc.rows.find((r) => r.kind === 'product' && r.label === sample.products[UNPRICED][1]);
  check('free units of which none has a price: a ratio in units, and nothing in value', UNPRICED > 0 && bare !== undefined && bare.cells.actU !== null && bare.cells.actV === null && v.unpriced.none > 0, [UNPRICED, bare]);
  check('the lines for full access only: in a block of their own for full access, nowhere for anyone else, and never in a total',
    everyRow(buildQbrModel(full), { year: 2026, period: [7, 8, 9] }).tables.value.apartRows.length > 0 && v.tables.value.apartRows.length === 0 && !v.tables.units.rows.some((r) => words(r.label) === 'LINE THREE')
    && sameCells(everyRow(buildQbrModel(full), { year: 2026, period: [7, 8, 9] }).tables.value.total, v.tables.value.total, COLUMNS));
  check('every table has the same total, in its own measure: by company and by province in value, by line in units', sameCells(v.tables.value.total, v.tables.province.total, COLUMNS) && !sameCells(v.tables.value.total, v.tables.units.total, COLUMNS));
  const vNew = computeQbrView(buildQbrModel(newYear), { year: 2027, period: [] });
  check('a quarter that has just begun: the month that is running is held against last year to the same day', vNew.partialM === 1 && vNew.toDay === true && vNew.tables.value.total.splyP < computeQbrView(buildQbrModel(newYear), { year: 2026, period: [1, 2, 3] }).tables.value.total.sP);
  const ghost = computeQbrView(M, { year: 2026, period: [7, 8, 9], sel: { product: ['9999', 'x'], line: ['No such line'], geo: ['XYZ'] } }), plainView = computeQbrView(M, { year: 2026, period: [7, 8, 9] });
  check('keys that do not exist select nothing: the page is the one with nothing selected', JSON.stringify(ghost.tables) === JSON.stringify(plainView.tables) && ghost.picked.length === 0);
  const closed = computeQbrView(M, { year: 2026, period: [7, 8, 9], open: [] });
  check('nothing opened: the first level of each table only', closed.tables.value.rows.every((r) => r.level === 0 && r.open === false) && closed.tables.province.rows.every((r) => r.kind === 'province'));
  const one = computeQbrView(M, { year: 2026, period: [7, 8, 9], open: [`v:${A}`] });
  check('a row that is opened shows its own rows, and no other table moves', one.tables.value.rows.some((r) => r.level === 1 && r.kind === 'product') && one.tables.value.rows.filter((r) => r.level === 0).length === closed.tables.value.rows.length
    && JSON.stringify(one.tables.units.rows) === JSON.stringify(closed.tables.units.rows) && JSON.stringify(one.tables.province.rows) === JSON.stringify(closed.tables.province.rows));
}

// ---------------------------------------------------------------- the activity review, against the recount
const made = makeQbr(), madeNone = makeQbr({ withoutId: true }), madeAll = makeQbr({ apart: [] }), madeFull = makeQbr({ fullAccess: true }), madeTwo = makeQbr({ years: [2026, 2027], through: '2027-01-20' });
check('the made-up QBR file is the one in the repository', JSON.stringify(made.file) === readFileSync(new URL('./sample-qbr.json', import.meta.url), 'utf8'));
for (const [name, m, sales] of [['the sample', made, sample], ['rows without a customer id', madeNone, sample], ['no line hidden', madeAll, sample], ['two years', madeTwo, newYear]]) {
  const years = name === 'two years' ? [2026, 2027] : [2026];
  for (const year of years) for (const period of [[], [1, 2, 3], [10, 11, 12]]) for (const [selName, sel] of SELS) {
    holdActivity(`activity, ${name}, ${year}, ${period.length ? `Q${Math.ceil(period[0] / 3)}` : 'as it opens'}, ${selName}`, m, sales, { year, period, sel });
  }
}
{
  const M = buildQbrModel(sample), A = buildActivityModel(made.file), state = { year: 2026, period: [7, 8, 9] };
  const v = computeQbrView(M, { ...state, extra: { model: A, error: null } }), a = v.activity;
  check('the 12 specialities and the 10 products with the most rows, the largest first', a.specialities.length === 12 && a.products.length === 10 && a.specialities.every((r, i) => i === 0 || a.specialities[i - 1].rows >= r.rows) && a.products.every((r, i) => i === 0 || a.products[i - 1].rows >= r.rows));
  check('the specialities do not add up to all rows: their share is of every speciality, so the total is under 100%', a.specTotal.rows < a.all && a.specTotal.share < 1 && near(sum(a.specialities.map((r) => r.share)), a.specTotal.share));
  check("the products' shares are of the products listed: they add up to 100%", near(sum(a.products.map((r) => r.share)), 1));
  check('a customer is counted once in a total: it is less than the rows added up', a.specTotal.clients <= sum(a.specialities.map((r) => r.clients)) && a.prodTotal.clients < sum(a.products.map((r) => r.clients)));
  check('the universe of a speciality holds the customers that were shown nothing this quarter too', a.specialities.every((r) => r.universe >= r.clients) && a.specialities.some((r) => r.universe > r.clients));
  const shownLines = new Set(a.products.map((r) => made.raw.products.find((p) => p[0] === r.sub)[3].trim().toUpperCase()));
  check('a product of a line for full access only or without a line is not in the review, for full access either', !shownLines.has('LINE THREE') && !shownLines.has('')
    && computeQbrView(buildQbrModel(full), { ...state, extra: { model: buildActivityModel(madeFull.file), error: null } }).activity.all === a.all);
  check('... and with no line named as hidden, its products are in', computeQbrView(M, { ...state, extra: { model: buildActivityModel(madeAll.file), error: null } }).activity.all > a.all);
  {
    // the fills of the bar: the named specialities in the fixed order; grey only for the part that holds the others together
    const fills = (x) => [...partsChart(x, 640).matchAll(/ fill="([^"]+)"\/><\/g>/g)].map((m) => m[1]);
    const few = { bar: [{ label: 'One', rows: 6, parts: [{ rows: 1, share: 1 / 6 }, { rows: 2, share: 2 / 6 }, { rows: 3, share: 3 / 6 }] }], barParts: ['A', 'B', 'Other specialities'], barRest: false };
    const rest = { ...few, barParts: ['A', 'B', 'Other specialities'], barRest: true };
    check('the bar\'s fills: three named specialities take the first three fills, also one that happens to be called as the rest is; with a rest, the last part is grey',
      JSON.stringify(fills(few)) === JSON.stringify(PART_FILLS.slice(0, 3)) && JSON.stringify(fills(rest)) === JSON.stringify([PART_FILLS[0], PART_FILLS[1], REST_FILL]) && !PART_FILLS.includes(REST_FILL), [fills(few), fills(rest)]);
    const seen = fills(a), wantFills = a.bar.flatMap((r) => r.parts.map((p, k) => [p, k]).filter(([p]) => p.rows > 0).map(([, k]) => (a.barRest && k === a.barParts.length - 1 ? REST_FILL : PART_FILLS[k])));
    check('... and on the sample: every part of every bar has the fill of its speciality, the others together grey', a.barRest && a.barParts.length === PART_FILLS.length + 1 && seen.length > 40 && JSON.stringify(seen) === JSON.stringify(wantFills) && seen.includes(REST_FILL), [seen.slice(0, 9), wantFills.slice(0, 9)]);
  }
  check('the bar leaves out the speciality the file names, whatever its capitals and blanks there, and says which', a.barLeftOut.join('|') === 'Field staff' && !a.barParts.includes('Field staff') && a.bar.every((r) => near(sum(r.parts.map((p) => p.share)), 1)) && a.barParts.length === 8 && a.barParts.at(-1) === 'Other specialities');
  {
    // the same file with no speciality named, and with one named that the file does not hold: the bar leaves nothing out, and counts more rows
    const rowsOf = (x) => sum(x.bar.map((r) => r.rows)), view = (file) => computeQbrView(M, { ...state, extra: { model: buildActivityModel(file), error: null } }).activity;
    const none = copy(made.file); delete none.bar_specialities_out;
    const other = copy(made.file); other.bar_specialities_out = ['No such speciality', '', '  '];
    const a0 = view(none), a1 = view(other);
    check('a file that names no speciality for the bar, or one it does not hold: the bar leaves nothing out, says nothing, and holds the rows of every speciality',
      a0.barLeftOut.length === 0 && a1.barLeftOut.length === 0 && rowsOf(a0) > rowsOf(a) && rowsOf(a1) === rowsOf(a0) && a0.all === a.all && JSON.stringify(a0.specialities) === JSON.stringify(a.specialities), [rowsOf(a), rowsOf(a0), rowsOf(a1)]);
  }
  const sold = computeQbrView(M, { ...state, sel: { product: [String(sample.products.findIndex((p) => p[0] === made.file.products.find((x) => x[3] === 'Line one')[0]))] }, extra: { model: A, error: null } }).activity;
  check('a product that is selected: the review is of that product alone, and the universe does not shrink with it', sold.products.length === 1 && sold.all === sold.products[0].rows && sold.specialities.every((r) => r.universe === (a.specialities.find((x) => x.label === r.label)?.universe ?? r.universe)));
  const krg = computeQbrView(M, { ...state, sel: { geo: ['KRG'] }, extra: { model: A, error: null } }).activity;
  check('a place that is selected: the rows and the universe are those of customers there', krg.all < a.all && krg.all > 0 && krg.specTotal.universe < a.specTotal.universe);
  const bare = computeQbrView(M, { ...state, extra: { model: buildActivityModel(madeNone.file), error: null } }).activity;
  check('rows without a customer id are rows, and no customer', bare.all === a.all && bare.specTotal.clients < a.specTotal.clients && buildActivityModel(madeNone.file).none >= 0 && buildActivityModel(made.file).none === -1);
  check('a year before the file begins: the part says so', computeQbrView(M, { year: 2025, period: [], extra: { model: A, error: null } }).activity.before === true);
  const states = { loading: { model: null, error: null }, off: { model: null, error: 'unknown_page' }, none: { model: null, error: 'not_found' }, failed: { model: null, error: 'error' } };
  for (const [want, extra] of Object.entries(states)) check(`without the QBR file the page still has its tables, and the part says why it waits: ${want}`, computeQbrView(M, { ...state, extra }).activity.state === want && computeQbrView(M, { ...state, extra }).tables.value.rows.length > 0);
  check('... also when the page was given nothing of it at all', computeQbrView(M, state).activity.state === 'loading' && activityOf(undefined, M, { year: 2026, months: [7], sel: {} }).state === 'loading');
  check('the file lists every customer once per speciality and province, and the model numbers them as the file steps', new Set(A.cust).size === new Set(made.raw.entries.map((e) => e.cust)).size && A.cust.at(-1) === new Set(A.cust).size - 1 && A.cust.length === made.raw.entries.length && A.n.reduce((x, y) => x + y, 0) === sum(made.raw.rows.map((r) => r.n)));
  // a file that cannot be the page's is refused, whatever is wrong with it
  const broken = [['another page', (f) => { f.page = 'visits'; }], ['another format', (f) => { f.format = 2; }], ['no rows part', (f) => { delete f.shown; }], ['no customers', (f) => { delete f.customers; }],
    ['columns of unequal length', (f) => { f.customers.spec.pop(); }], ['rows that do not add up', (f) => { f.shown.len[0] += 1; }], ['no day', (f) => { f.through = 'soon'; }], ['no product list', (f) => { f.products = null; }]];
  for (const [what, change] of broken) { const f = copy(made.file); change(f); let refused = false; try { buildActivityModel(f); } catch { refused = true; } check(`a QBR file that is damaged is refused: ${what}`, refused); }
  let refused = false; try { buildActivityModel(null); } catch { refused = true; }
  check('nothing at all is refused', refused);
  const oldStyle = copy(made.file); delete oldStyle.province_geo; delete oldStyle.province_area;
  const B = buildActivityModel(oldStyle);
  check('a file without the Geo of its provinces: by the page\'s own rule; without areas: under no area', B.geoOf.filter((g) => g === 'KRG').length === 3 && B.areaOf.every((x) => x === '(no area)'));
}

console.log(`${n} checks, ${bad.length} problems`);
process.exit(bad.length ? 1 : 0);
