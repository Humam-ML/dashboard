// The SVT model (src/svt.js) against a recount written longhand from the file, one product in one province at a time.
// Made-up files only. Run: node dev/test-svt.mjs
import { readFileSync } from 'node:fs';
import { COLUMNS, NO_AREA, SVT_DIMS, buildSvtModel, computeSvtView, svtOptions } from '../src/svt.js';
import { met, percent, roundTop, whole } from '../src/render-svt.js';

let n = 0; const bad = [];
const check = (label, ok, extra = '') => { n += 1; if (!ok) { bad.push(label); if (bad.length <= 12) console.log('  FAILED', label, typeof extra === 'string' ? extra : JSON.stringify(extra).slice(0, 400)); } };
const near = (a, b) => (a === null || b === null ? a === b : Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)));
const sameCells = (a, b) => COLUMNS.every((c) => near(a[c.key], b[c.key]));

// ---------------------------------------------------------------- the recount
const KRG = ['اربيل', 'السليمانية', 'دهوك'];
const sum = (list) => list.reduce((a, b) => a + b, 0);
const less = (a, b) => (a === null && b === null ? null : (a ?? 0) - (b ?? 0));
const over = (a, b) => (a === null || b === null || b === 0 ? null : a / b);
// Every product in every province, with what the file holds of it, and whether it counts. state: as the page gives it.
function recount(file, state) {
  const S = file.sales, T = file.targets, [ty, tm, td] = file.sales_through.split('-').map(Number);
  const year = state.year, units = state.measure === 'units' && Array.isArray(S.units) && Array.isArray(T.units);
  const lastM = year === ty ? tm : year < ty ? 12 : 0, running = year === ty && td < new Date(Date.UTC(ty, tm, 0)).getUTCDate() ? tm : 0;
  const months = (state.period ?? []).filter((m) => m >= 1 && m <= lastM), shown = (m) => m <= lastM && (months.length ? months.includes(m) : true);
  const upTo = months.length ? Math.max(...months) : lastM;
  const sCol = units ? S.units : S.value, sToDay = units ? S.units_td : S.value_td;
  const tCol = units ? (T.units_whole ?? T.units) : (T.value_whole ?? T.value), tRule = T.value_whole ?? T.value;
  const words = (text) => String(text ?? '').split(/\s+/).filter(Boolean).join(' ').toUpperCase();      // capitals and stray blanks do not matter
  const lineKey = (p) => words(p[3]), companyKey = (p) => String(p[2] ?? '').trim().toUpperCase();
  const apartLines = (file.lines_full_access_only ?? []).map(words);
  const geo = (j) => (file.province_geo ? (['BGD', 'KRG'].includes(file.province_geo[j]) ? file.province_geo[j] : '') : KRG.includes(file.provinces[j]) ? 'KRG' : file.provinces[j] ? 'BGD' : '');
  const area = (j) => (file.province_area?.[j] || '').trim();
  const sel = state.sel ?? {}, wanted = (dim) => (sel[dim] ?? []).map(String);
  const rows = { t: T.ym.map((ym, i) => i), s: S.ym.map((ym, i) => i) };
  const pairs = [], chart = Array.from({ length: 12 }, () => ({ sales: null, target: null }));
  const out = { place: 0, line: 0, rule: 0 }, unpriced = { free: 0, none: 0 };
  file.products.forEach((p, i) => {
    const line = lineKey(p), noLine = !line || line === '0', isApart = apartLines.includes(line);
    const prodOk = (!wanted('line').length || wanted('line').some((k) => k.toUpperCase() === line)) && (!wanted('company').length || wanted('company').some((k) => k.toUpperCase() === (companyKey(p) === '0' ? '' : companyKey(p)) || (k === '(no company)' && (!companyKey(p) || companyKey(p) === '0'))))
      && (!wanted('product').length || wanted('product').includes(String(i)));
    file.provinces.forEach((place, j) => {
      const placeOk = (!wanted('geo').length || wanted('geo').includes(geo(j))) && (!wanted('area').length || wanted('area').includes(area(j) || NO_AREA)) && (!wanted('province').length || wanted('province').includes(String(j)));
      const t = rows.t.filter((r) => T.prod[r] === i && T.prov[r] === j && Math.floor(T.ym[r] / 100) === year);
      const s = rows.s.filter((r) => S.prod[r] === i && S.prov[r] === j && Math.floor(S.ym[r] / 100) === year);
      const before = rows.s.filter((r) => S.prod[r] === i && S.prov[r] === j && Math.floor(S.ym[r] / 100) === year - 1);
      if (!t.length && !s.length && !before.length) return;
      const tShown = t.filter((r) => shown(T.ym[r] % 100)), sShown = s.filter((r) => shown(S.ym[r] % 100)), same = before.filter((r) => shown(S.ym[r] % 100));
      const priced = S.foc_value ? sShown.filter((r) => S.foc_value[r] !== null) : [];
      const f = {
        prod: i, prov: j, line: p[3], company: p[2],
        tFYR: t.length ? sum(t.map((r) => tCol[r])) : null, tYTD: tShown.length ? sum(tShown.map((r) => tCol[r])) : null,
        sPYR: before.length ? sum(before.map((r) => sCol[r])) : null, sYTD: sShown.length ? sum(sShown.map((r) => sCol[r])) : null,
        sSPLY: same.length ? sum(same.map((r) => (S.ym[r] % 100 === running && sToDay ? sToDay[r] : sCol[r]))) : null,
        free: S.foc ? sum(sShown.map((r) => S.foc[r])) : 0, focValue: sum(priced.map((r) => S.foc_value[r])),
        unpriced: S.foc_value ? sum(sShown.filter((r) => S.foc_value[r] === null).map((r) => S.foc[r])) : 0, sRows: sShown.length,
      };
      const ruleTarget = sum(t.filter((r) => T.ym[r] % 100 <= upTo).map((r) => tRule[r]));
      // the chart: every sale and target of the lines shown, in a province of the list
      if (prodOk && placeOk && !noLine && !isApart && geo(j)) {
        for (const r of t) { const c = chart[T.ym[r] % 100 - 1]; c.target = (c.target ?? 0) + tRule[r]; }
        for (const r of s) if (S.ym[r] % 100 <= lastM) { const c = chart[S.ym[r] % 100 - 1]; c.sales = (c.sales ?? 0) + S.value[r]; }
      }
      if (!prodOk || !placeOk) return;
      const soldNow = f.sYTD ?? 0;
      if (noLine) { out.line += soldNow; return; }
      if (isApart && !file.full_access) return;
      if (!geo(j)) { if (!isApart) out.place += soldNow; return; }
      if (geo(j) === 'KRG' && !(ruleTarget > 0)) { if (!isApart) out.rule += soldNow; return; }
      f.apart = isApart;
      if (!isApart) { unpriced.free += f.free; unpriced.none += f.unpriced; }
      pairs.push(f);
    });
  });
  const canFree = units ? Boolean(S.foc) : Boolean(S.foc && S.foc_value);
  const cells = (list) => {
    const add = (field) => (list.some((f) => f[field] !== null) ? sum(list.map((f) => f[field] ?? 0)) : null);
    const tFYR = add('tFYR'), sPYR = add('sPYR'), tYTD = add('tYTD'), sYTD = add('sYTD'), sSPLY = add('sSPLY');
    const free = sum(list.map((f) => f.free)), bare = sum(list.map((f) => f.unpriced)), nothingPriced = Math.abs(bare) > 1e-9 && Math.abs(free - bare) < 1e-9;      // free units, and not one of them has a price
    const foc = !canFree || sYTD === null ? null : units ? free : nothingPriced ? null : sum(list.map((f) => f.focValue));
    return { tFYR, sPYR, tGr: over(less(tFYR, sPYR), sPYR), tYTD, sYTD, gap: less(sYTD, tYTD), ach: over(sYTD, tYTD), sSPLY, sGr: over(less(sYTD, sSPLY), sSPLY), foc, focPct: units ? over(foc, less(sYTD, foc)) : over(foc, sYTD) };
  };
  return { pairs, cells, chart, out, unpriced, lastM, running };
}

// ---------------------------------------------------------------- made-up files
function lcg(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; }
function makeFile(seed, opt = {}) {
  const rnd = lcg(seed), pick = (list) => list[Math.floor(rnd() * list.length)];
  // Elsewhere: a place the file gives a Geo that is neither of the two, which is no Geo. Newtown and Hilltown: places the file gives a Geo, which the
  // page's own list of provinces does not know.
  const provinces = ['بغداد', 'اربيل', 'السليمانية', 'دهوك', 'نينوى', 'البصرة', 'النجف', 'Elsewhere', 'Newtown', 'Hilltown', ''];
  const geo = provinces.map((p) => (KRG.includes(p) || p === 'Hilltown' ? 'KRG' : p === 'Elsewhere' ? 'Abroad' : p ? 'BGD' : ''));
  const area = ['Centre', 'North', 'North', 'North', 'Upper', 'South', '', '', 'Upper', 'North', ''];
  // the lines and the companies are not met in the order of their names
  const lines = ['Gamma', 'Gamma', 'Beta', 'beta', 'Alpha', 'Old line', ''], companies = ['Co two', 'Co one', 'Co three', 'co three', 'Co four', 'Co five', '0'];
  const products = Array.from({ length: opt.products ?? 22 }, (_, i) => { const c = i % lines.length; return [`P${i}`, `Product ${String.fromCharCode(65 + i % 26)}${i}`, companies[c], lines[c]]; });
  const through = opt.through ?? '2026-09-17', [ty, tm] = through.split('-').map(Number), td = Number(through.slice(8));
  const sales = { ym: [], prov: [], prod: [], value: [], units: [], value_td: [], units_td: [], foc: [], foc_value: [] };
  const targets = { ym: [], prov: [], prod: [], value: [], units: [], value_whole: [], units_whole: [] };
  const price = products.map((_, i) => (i % 5 === 0 ? null : 1000 + 37 * i));      // some products have no price
  for (const year of [ty - 2, ty - 1, ty]) for (let m = 1; m <= 12; m++) {
    if (year === ty && m > tm) continue;
    products.forEach((p, i) => provinces.forEach((_, j) => {
      if (rnd() < 0.55) return;
      const value = Math.round((rnd() - 0.08) * 90000 * 100) / 100, units = Math.round((rnd() - 0.08) * 400), free = rnd() < 0.5 ? 0 : Math.round((rnd() - 0.1) * 40);
      const part = year === ty && m === tm ? 1 : rnd();
      sales.ym.push(year * 100 + m); sales.prov.push(j); sales.prod.push(i); sales.value.push(value); sales.units.push(units);
      sales.value_td.push(Math.round(value * part * 100) / 100); sales.units_td.push(Math.round(units * part));
      sales.foc.push(free); sales.foc_value.push(free === 0 ? 0 : price[i] === null ? null : free * price[i]);
    }));
  }
  for (const year of [ty - 1, ty, ty + 1]) for (let m = 1; m <= 12; m++) products.forEach((p, i) => provinces.forEach((_, j) => {
    if (i % 3 === 1 || rnd() < 0.5) return;                         // a third of the products have no target at all
    const late = (i + j) % 7 === 0 && m < 7;                         // some targets begin in July
    const value = late || rnd() < 0.15 ? 0 : Math.round(rnd() * 80000 * 4) / 4, units = late ? 0 : Math.round(rnd() * 300 * 4) / 4;
    targets.ym.push(year * 100 + m); targets.prov.push(j); targets.prod.push(i); targets.value.push(value); targets.units.push(units);
    targets.value_whole.push(Math.round(value)); targets.units_whole.push(Math.round(units));
  }));
  const file = { format: 1, page: 'sales', built_at: '2026-09-17T10:00:00Z', full_access: Boolean(opt.full), sales_through: through, td_day: td, target_versions: { [ty]: 'Version 4' },
    lines_full_access_only: ['  old   LINE ', ''], provinces, province_geo: geo, province_area: area, products, sales, targets };
  for (const drop of opt.without ?? []) { const [table, col] = drop.split('.'); if (col) delete file[table][col]; else delete file[table]; }
  return file;
}

// ---------------------------------------------------------------- a case worked by hand
{
  const file = { format: 1, page: 'sales', built_at: '2026-03-10T08:00:00Z', full_access: false, sales_through: '2026-03-10', td_day: 10,
    lines_full_access_only: ['Old'], provinces: ['بغداد', 'اربيل', 'دهوك', ''], province_geo: ['BGD', 'KRG', 'KRG', ''], province_area: ['Centre', 'North', 'North', ''],
    products: [['A', 'Alpha one', 'Co', 'Line'], ['B', 'Beta two', 'Co', 'Line'], ['C', 'No line', 'Co', ''], ['D', 'Old one', 'Co', 'Old']],
    // the last row: product A in Erbil in February, a sale without free units
    sales: { ym: [202601, 202602, 202603, 202601, 202601, 202601, 202502, 202503, 202512, 202601, 202601, 202602, 202601, 202602],
      prov: [0, 0, 0, 1, 2, 1, 0, 0, 0, 3, 0, 2, 0, 1], prod: [0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 2, 1, 3, 0],
      value: [100, 200, 50, 40, 30, 70, 80, 90, 500, 9, 11, 13, 17, 5], units: [10, 20, 5, 4, 3, 7, 8, 9, 50, 1, 1, 1, 2, 1],
      value_td: [100, 200, 50, 40, 30, 70, 80, 30, 500, 9, 11, 13, 17, 5], units_td: [10, 20, 5, 4, 3, 7, 8, 3, 50, 1, 1, 1, 2, 1],
      foc: [1, 0, 2, 1, 0, 3, 0, 0, 0, 0, 0, 0, 0, 0], foc_value: [10, 0, 20, null, 0, null, 0, 0, 0, 0, 0, 0, 0, 0] },
    // product A: Baghdad 120 a month all year; Erbil a target of 0 in January and 60 from February; Duhok none. Product B: no target.
    // the last row: product A in Duhok, a target of 0.4 in value, which is 0 as a whole number, with 2 units
    targets: { ym: [202601, 202602, 202603, 202604, 202601, 202602, 202603, 202601], prov: [0, 0, 0, 0, 1, 1, 1, 2], prod: [0, 0, 0, 0, 0, 0, 0, 0],
      value: [120.4, 120.4, 120.4, 120.4, 0, 60, 60, 0.4], units: [12.5, 12.5, 12.5, 12.5, 0, 6, 6, 1.5], value_whole: [120, 120, 120, 120, 0, 60, 60, 0], units_whole: [12, 12, 12, 12, 0, 6, 6, 2] } };
  const M = buildSvtModel(file);
  const all = ['l:Line', 'c:Line|Co', 'p:0', 'p:1'];
  const v = computeSvtView(M, { year: 2026, measure: 'value', open: all });
  const row = (key) => v.rows.find((r) => r.key === key)?.cells;
  check('by hand: the year so far is January to March, and March is still running', v.lastM === 3 && v.partialM === 3 && v.years.join() === '2026');
  // the provinces by name: اربيل stands before بغداد
  check('by hand: the rows in view are the line, its company, its product and that product\'s provinces by name', v.rows.map((r) => r.key).join(' ') === 'l:Line c:Line|Co p:0 p:0|1 p:0|0' && v.rows.map((r) => r.level).join('') === '01233', v.rows.map((r) => r.key));
  // Baghdad: target 120 x 3 months = 360 of 480 in the year, sales 350; last year 80 + 30 (March to day 10) against the whole year 670
  check('by hand: Baghdad of product A', sameCells(row('p:0|0'), { tFYR: 480, sPYR: 670, tGr: (480 - 670) / 670, tYTD: 360, sYTD: 350, gap: -10, ach: 350 / 360, sSPLY: 110, sGr: (350 - 110) / 110, foc: 30, focPct: 30 / 350 }), row('p:0|0'));
  // Erbil is KRG: its target from January to March is 120, above zero, so it counts; the free unit there has no price
  // Erbil's one free unit has no price: nothing is shown as its value, though another of its rows has no free units (whose value is 0)
  check('by hand: Erbil of product A counts, its target being above zero by March, and its free units have no value', sameCells(row('p:0|1'), { tFYR: 120, sPYR: null, tGr: null, tYTD: 120, sYTD: 45, gap: -75, ach: 45 / 120, sSPLY: null, sGr: null, foc: null, focPct: null }), row('p:0|1'));
  check('by hand: Duhok of product A has a target of nothing once it is a whole number, so it is not on the page; nor is product B, sold in KRG without a target', !row('p:0|2') && !row('p:1'), v.rows.map((r) => r.key));
  check('by hand: the total is Baghdad and Erbil of product A', sameCells(v.total, { tFYR: 600, sPYR: 670, tGr: (600 - 670) / 670, tYTD: 480, sYTD: 395, gap: -85, ach: 395 / 480, sSPLY: 110, sGr: (395 - 110) / 110, foc: 30, focPct: 30 / 395 }), v.total);
  check('by hand: what is left out is named: KRG without a target 30 + 70 + 13, no province 9, no line 11; the old line is not this person\'s to see', v.out.rule === 113 && v.out.place === 9 && v.out.line === 11 && v.apartRows.length === 0 && v.apartLines.length === 0, v.out);
  check('by hand: free units that count: 4, one of them without a price', v.unpriced.free === 4 && v.unpriced.none === 1, v.unpriced);
  const jan = computeSvtView(M, { year: 2026, measure: 'value', period: [1], open: all });
  check('by hand: with January alone Erbil\'s target to date is 0, so Erbil is out and its sales are named as left out', !jan.rows.some((r) => r.key === 'p:0|1') && jan.out.rule === 40 + 30 + 70 && sameCells(jan.total, { tFYR: 480, sPYR: 670, tGr: (480 - 670) / 670, tYTD: 120, sYTD: 100, gap: -20, ach: 100 / 120, sSPLY: null, sGr: null, foc: 10, focPct: 0.1 }), jan.total);
  const u = computeSvtView(M, { year: 2026, measure: 'units', open: all });
  check('by hand: in units the targets are the whole numbers, the free units are all of them, and FOC% is against the units paid for', sameCells(u.total, { tFYR: 48 + 12, sPYR: 67, tGr: (60 - 67) / 67, tYTD: 36 + 12, sYTD: 40, gap: 40 - 48, ach: 40 / 48, sSPLY: 8 + 3, sGr: (40 - 11) / 11, foc: 4, focPct: 4 / 36 }), u.total);
  check('by hand: the chart holds every sale of the line in a province of the list, with or without a target, in value', v.chart[0].sales === 100 + 40 + 30 + 70 && v.chart[0].target === 120 && v.chart[1].sales === 218 && v.chart[1].target === 180 && v.chart[3].sales === null && v.chart[3].target === 120 && v.chart[3].future && v.chart[4].target === null && v.chart[2].partial, v.chart.slice(0, 5));
  const fullV = computeSvtView(buildSvtModel({ ...file, full_access: true }), { year: 2026, measure: 'value', open: ['l:Old'] });
  check('by hand: with full access the old line stands under the total, in a block of its own, and is not part of the total or the chart', fullV.apartRows.map((r) => r.key).join(' ') === 'l:Old c:Old|Co' && fullV.apartRows[0].cells.sYTD === 17 && sameCells(fullV.total, v.total) && fullV.chart[0].sales === v.chart[0].sales && fullV.apartLines.join() === 'Old');
  const old = { ...file, sales: { ...file.sales }, targets: { ...file.targets } };
  for (const c of ['foc', 'foc_value', 'units_td']) delete old.sales[c];
  for (const c of ['value_whole', 'units_whole']) delete old.targets[c];
  delete old.province_geo; delete old.province_area; delete old.lines_full_access_only;
  const o = computeSvtView(buildSvtModel(old), { year: 2026, measure: 'value', open: all });
  // ... where Duhok's exact target of 0.4 is above zero, so Duhok counts: its target, and its sale of 30
  check('by hand: a file of before version 10: the exact targets, no free units, the Geo by the page\'s own rule, no areas, and the old line shown like any other', near(o.total.tFYR, 120.4 * 4 + 120 + 0.4) && o.total.sYTD === 395 + 30 + 17 && o.total.foc === null && o.total.focPct === null && !o.free && o.areas.length === 0 && o.geos.join() === 'BGD,KRG' && o.rows.some((r) => r.key === 'l:Old'), o.total);
  const ou = computeSvtView(buildSvtModel(old), { year: 2026, measure: 'units', open: all });
  check('by hand: ... and in units last year\'s running month is the whole month, which the view says', ou.total.sSPLY === 8 + 9 && ou.toDay === false && u.toDay === true);
  check('by hand: a file that holds the free units is one that leaves the free goods bills out, which the view says; an older file is not', v.billsOut === true && o.billsOut === false && ou.billsOut === false);
}

// ---------------------------------------------------------------- every figure against the recount
const STATES = [];
for (const measure of ['value', 'units']) for (const period of [[], [1], [2, 3], [7, 8, 9], [4, 9], [12]]) {
  STATES.push({ measure, period });
  STATES.push({ measure, period, sel: { geo: ['KRG'] } });
  STATES.push({ measure, period, sel: { line: ['Alpha'], area: ['North', NO_AREA] } });
  STATES.push({ measure, period, sel: { product: ['0', '2', '5', '9'], province: ['1', '4', '7'] } });
  STATES.push({ measure, period, sel: { company: ['Co three'], geo: ['BGD'] } });
}
let views = 0, rowsSeen = 0;
for (const [seed, opt] of [[11, {}], [12, { full: true }], [13, { through: '2026-12-31' }], [14, { through: '2027-01-09', full: true }], [15, { without: ['sales.foc_value'] }], [16, { without: ['sales.units_td', 'targets.value_whole', 'targets.units_whole'] }]]) {
  const file = makeFile(seed, opt), M = buildSvtModel(file), ty = Number(file.sales_through.slice(0, 4));
  check(`file ${seed}: the years offered are those from 2026 on that have begun`, M.years.every((y) => y >= 2026 && y <= ty) && M.years.includes(ty));
  for (const year of M.years) for (const base of STATES) {
    const state = { ...base, year };
    const first = computeSvtView(M, state);
    const open = [...first.depth[1], ...file.products.map((_, i) => `p:${i}`)];
    const v = computeSvtView(M, { ...state, open }), R = recount(file, state);
    views += 1;
    const tag = `file ${seed}, ${year}, ${state.measure}, months ${state.period.join('+') || 'so far'}, ${JSON.stringify(state.sel ?? {})}`;
    check(`${tag}: the total`, sameCells(v.total, R.cells(R.pairs.filter((f) => !f.apart))), [v.total, R.cells(R.pairs.filter((f) => !f.apart))]);
    check(`${tag}: what is left out, and the free units without a price`, near(v.out.place, R.out.place) && near(v.out.line, R.out.line) && near(v.out.rule, R.out.rule) && near(v.unpriced.free, R.unpriced.free) && near(v.unpriced.none, R.unpriced.none), [v.out, R.out, v.unpriced, R.unpriced]);
    check(`${tag}: the chart`, v.chart.every((c, i) => near(c.sales, i + 1 > R.lastM ? null : R.chart[i].sales) && near(c.target, R.chart[i].target) && c.future === (i + 1 > R.lastM) && c.partial === (i + 1 === R.running)), [v.chart[0], R.chart[0]]);
    // every row, by its key: a province, a product, a company, a line
    const want = new Map();
    const lineOf = (f) => M.products[f.prod].line, companyOf = (f) => M.products[f.prod].company;
    for (const f of R.pairs) {
      for (const key of [`l:${lineOf(f)}`, `c:${lineOf(f)}|${companyOf(f)}`, `p:${f.prod}`, `p:${f.prod}|${f.prov}`]) { if (!want.has(key)) want.set(key, []); want.get(key).push(f); }
    }
    const got = new Map([...v.rows, ...v.apartRows].map((r) => [r.key, r]));
    rowsSeen += got.size;
    check(`${tag}: the rows are the lines, companies, products and provinces that count, once each`, got.size === v.rows.length + v.apartRows.length && got.size === want.size && [...want.keys()].every((k) => got.has(k)), [got.size, want.size, [...want.keys()].filter((k) => !got.has(k)).slice(0, 3), [...got.keys()].filter((k) => !want.has(k)).slice(0, 3)]);
    check(`${tag}: every row's figures`, [...want].every(([k, list]) => got.has(k) && sameCells(got.get(k).cells, R.cells(list))), [...want].filter(([k, list]) => got.has(k) && !sameCells(got.get(k).cells, R.cells(list))).slice(0, 1).map(([k, list]) => [k, got.get(k).cells, R.cells(list)]));
    check(`${tag}: a line shown to full access only is under the total for full access, and nowhere for anyone else`, v.apartRows.every((r) => r.key.startsWith('l:Old line') || r.key.startsWith('c:Old line|') || R.pairs.some((f) => f.apart && r.key.startsWith(`p:${f.prod}`)))
      && v.rows.every((r) => !r.key.startsWith('l:Old line')) && (file.full_access || v.apartRows.length === 0) && (!file.full_access || R.pairs.some((f) => f.apart) === v.apartRows.length > 0));
    check(`${tag}: closed, only the lines are listed; the first line opened adds its companies and nothing else`, first.rows.every((r) => r.level === 0 && r.open === false) && first.rows.length === new Set(R.pairs.filter((f) => !f.apart).map(lineOf)).size
      && (!first.rows.length || (() => { const one = computeSvtView(M, { ...state, open: [first.rows[0].key] }); return one.rows.length === first.rows.length + new Set(R.pairs.filter((f) => !f.apart && `l:${lineOf(f)}` === first.rows[0].key).map(companyOf)).size && one.rows[0].open === true && one.rows[1].level === 1; })()));
    const inOrder = (list) => { const last = []; return list.every((r, i) => { const step = i === 0 ? r.level === 0 : r.level <= list[i - 1].level + 1, before = last[r.level]; last.length = r.level; last[r.level] = r.label; return step && (before === undefined || before.localeCompare(r.label) <= 0); }); };
    check(`${tag}: the rows stand in order: lines by name, under each its companies, under those their products, under those their provinces, all by name`, inOrder(v.rows) && inOrder(v.apartRows) && v.rows.some((r) => r.level === 3));
  }
}
check('the recount was held against many views and rows', views >= 400 && rowsSeen > 15000, [views, rowsSeen]);

// ---------------------------------------------------------------- choices, names and the filter's lists
{
  const file = makeFile(21, { full: false }), M = buildSvtModel(file), O = svtOptions(M);
  const v = computeSvtView(M, { year: 2026, sel: { line: ['Alpha', 'No such line'], geo: ['KRG', 'XYZ'], product: ['3', '999', 'x'], area: ['North'], province: ['1', '77'], company: [] }, open: 'nonsense' });
  check('a name that is not in the data is not selected', v.sel.line.join() === 'Alpha' && v.sel.geo.join() === 'KRG' && v.sel.product.join() === '3' && v.sel.province.join() === '1' && v.picked.length === 5);
  check('what is selected is named for the page: a product and a province by their names', v.picked.find((x) => x.dim === 'product').label === M.products[3].name && v.picked.find((x) => x.dim === 'province').label === 'اربيل');
  check('the filter finds products, companies, lines and provinces; Geo and area have rows of their own', O.kinds.join() === 'product,company,line,province' && v.geos.join() === 'BGD,KRG' && v.areas.join() === 'Centre,North,South,Upper');
  check('the lists name nothing that is not on the page: no line for full access only, no product without a line, no place outside the list', !O.lists.line.some((o) => /old line/i.test(o.key)) && !O.lists.line.some((o) => o.key === '(no company line)')
    && !O.lists.product.some((o) => [5, 6].includes(Number(o.key) % 7)) && !O.lists.province.some((o) => ['Elsewhere', '(no province)'].includes(o.label)) && O.lists.product.length > 5);
  const full = svtOptions(buildSvtModel(makeFile(21, { full: true })));
  check('... and for full access the line shown to them alone can be found', full.lists.line.some((o) => /old line/i.test(o.key)) && full.lists.product.length > O.lists.product.length);
  check('names that the data never holds together are said to be so', computeSvtView(M, { year: 2026, sel: { geo: ['KRG'], province: ['0'] } }).conflict === true && computeSvtView(M, { year: 2026, sel: { geo: ['KRG'], province: ['1'] } }).conflict === false);
  const closed = computeSvtView(M, { year: 2026 });
  check('the keys that open every line, and every line and company', closed.depth[0].length === closed.rows.length && closed.depth[0].every((k) => k.startsWith('l:')) && closed.depth[1].length > closed.depth[0].length
    && computeSvtView(M, { year: 2026, open: closed.depth[0] }).rows.every((r) => r.level <= 1) && computeSvtView(M, { year: 2026, open: closed.depth[1] }).rows.some((r) => r.level === 2)
    && computeSvtView(M, { year: 2026, open: closed.depth[1] }).rows.every((r) => r.level <= 2));
  check('a file without units shows value whatever is asked', computeSvtView(buildSvtModel(makeFile(22, { without: ['sales.units', 'targets.units'] })), { year: 2026, measure: 'units' }).measure === 'value');
  check('the dimensions of the page', SVT_DIMS.join() === 'line,company,geo,area,province,product' && COLUMNS.length === 11 && COLUMNS.filter((c) => c.pct).map((c) => c.key).join() === 'tGr,ach,sGr,focPct');
  check('the eleven columns, in the order of the report, each under its own name', COLUMNS.map((c) => `${c.key}=${c.name}`).join('|')
    === 'tFYR=Target FYR|sPYR=Sales PYR|tGr=Target Gr%|tYTD=Target YTD|sYTD=Sales YTD|gap=Gap vs Target|ach=Achievement%|sSPLY=Sales SPLY|sGr=Sales Gr%|foc=Sales FOC|focPct=FOC%');
  let refused = 0;
  for (const broken of [null, {}, { ...file, page: 'stock' }, { ...file, sales: { ...file.sales, value: [1] } }]) { try { buildSvtModel(broken); } catch { refused += 1; } }
  check('a file that is not a sales file is refused', refused === 4);
  const empty = buildSvtModel({ ...file, sales: Object.fromEntries(Object.keys(file.sales).map((c) => [c, []])), targets: Object.fromEntries(Object.keys(file.targets).map((c) => [c, []])) });
  check('a file with no sales and no targets is told apart', empty.empty === true && computeSvtView(empty, { year: 2026 }).empty === true && M.empty === false);
}

// ---------------------------------------------------------------- how the figures are written
check('whole numbers with separators, a half going away from zero, nothing for nothing', whole(14378854) === '14,378,854' && whole(2.5) === '3' && whole(-2.5) === '\u22123' && whole(-0.4) === '0' && whole(null) === '' && whole(0) === '0');
check('percentages with one decimal', percent(0.653) === '65.3%' && percent(-1) === '\u2212100.0%' && percent(9.38) === '938.0%' && percent(null) === '' && percent(0) === '0.0%' && percent(-0.0004) === '0.0%' && percent(12.3456) === '1,234.6%');
check('the top of the chart is a round number at or above the largest figure', [[1, 1], [1.01, 1.2], [13, 16], [160, 160], [161, 200], [2.41e9, 3e9], [7.9, 8], [8.1, 10], [0.5, 0.5], [99999, 100000]].every(([x, top]) => near(roundTop(x), top)), [13, 161, 2.41e9, 0.5].map(roundTop));
check('how a target was met', met(1) === 'met' && met(1.268) === 'met' && met(0.9) === 'near' && met(0.9999) === 'near' && met(0.8999) === 'short' && met(0) === 'short' && met(-0.2) === 'short' && met(null) === '');

// ---------------------------------------------------------------- the sample of the repository
{
  const file = JSON.parse(readFileSync(new URL('./sample-sales.json', import.meta.url))), M = buildSvtModel(file);
  const v = computeSvtView(M, { year: 2026, measure: 'value' }), R = recount(file, { year: 2026, measure: 'value' });
  check('the sample: the total equals the recount, and it holds lines, free units without a price and sales that are left out', sameCells(v.total, R.cells(R.pairs.filter((f) => !f.apart))) && v.rows.length >= 2 && v.unpriced.none > 0 && v.out.rule > 0 && v.out.line > 0 && v.areas.length >= 4);
}

console.log(`${n} checks, ${bad.length} problems (${views} views recounted, ${rowsSeen.toLocaleString('en-US')} rows)`);
process.exit(bad.length ? 1 : 0);
