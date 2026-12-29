// Checks of the visits model. Run: node dev/test-visits.mjs
// Part 1: a tiny file whose answers are worked out by hand. Part 2: made-up files, counted again visit by visit in a second, longhand way.
import { CALLS, MEASURES, NO_POSITION, NO_REP, VISIT_DIMS, buildVisitsModel, computeVisitsView } from '../src/visits.js';
import { NO_GEO, NO_LINE, NO_PROVINCE, PAGE_ROWS } from '../src/model.js';
import { makeVisits } from './make-sample-visits.mjs';

let checks = 0, problems = 0;
const eq = (name, got, want) => {
  checks++;
  const same = typeof want === 'number' && typeof got === 'number' ? Math.abs(got - want) < 1e-6 : JSON.stringify(got) === JSON.stringify(want);
  if (!same) { problems++; if (problems <= 40) console.log(`PROBLEM ${name}: got ${JSON.stringify(got)?.slice(0, 300)}, expected ${JSON.stringify(want)?.slice(0, 300)}`); }
};
const fails = (name, fn, word) => { checks++; try { fn(); problems++; console.log(`PROBLEM ${name}: no error`); } catch (e) { if (!String(e.message).includes(word)) { problems++; console.log(`PROBLEM ${name}: ${e.message}`); } } };

// ---- part 1: by hand. Baghdad (BGD) and Erbil (KRG); three reps; three customers and the visits with no customer id; visits to 10 Aug 2026.
const BAGHDAD = 'بغداد', ERBIL = 'اربيل';
const tiny = {
  format: 1, page: 'visits', built_at: '2026-08-10T04:00:00Z', full_access: false, through: '2026-08-10', td_day: 10, first_year: 2026,
  provinces: [BAGHDAD, ERBIL], channels: ['Doctor', 'Pharmacy'], specialities: ['Dentist', 'Pharmacy', 'Ent', ''], lines: ['L1', 'l1', 'L2'],
  employees: [['E1', 'Rep A', 0, 'T', 'MR'], ['E2', 'Rep B', 1, 'T', 'MR'], ['E3', 'Rep C', 2, 'T', 'TL']],
  // c0 a dentist in Baghdad, c1 a pharmacy in Baghdad, c2 an Ent doctor in Erbil, c3 the visits whose rows carry no customer id
  customers: { prov: [0, 0, 1, 0], ch: [0, 1, 0, 1], spec: [0, 1, 2, 3], none: 3 },
  visits: {
    ym:  [202606, 202607, 202607, 202607, 202608, 202608, 202609],
    emp: [0,      -1,     0,      1,      0,      2,      0],
    len: [1,      1,      2,      2,      2,      1,      1],
    cust: [1,  1,  0, 1,  0, 2,  0, 3,  2,  0],      // within a month and rep: the first customer's number, then the step from the one before
    n:    [1,  1,  2, 1,  1, 3,  1, 1,  2,  5],
  },
  days: {      // the days of the month as bits: day 1 is 1, day 2 is 2, day 3 is 4 ...
    ym:   [202606,  202607, 202607, 202607, 202607, 202607, 202608, 202608, 202608, 202609],
    emp:  [0,       -1,     0,      0,      1,      1,      0,      0,      2,      0],
    prov: [0,       0,      0,      0,      0,      1,      0,      0,      1,      0],
    ch:   [1,       1,      0,      1,      0,      0,      0,      1,      0,      0],
    spec: [1,       1,      0,      1,      0,      2,      0,      3,      2,      0],
    mask: [1 << 29, 256,    3,      1,      16,     112,    4,      4,      136,    31],
  },
  call_kinds: ['main', 'pharmacy', 'both'], call_types: [[0], [1], null], target_codes: { main: ['M'], pharmacy: ['P'], both: ['T'] },
  // July: Rep A 3 main calls and 2 pharmacy calls, Rep B 2 main calls written in two rows. August: Rep C 4 calls to doctors and
  // pharmacies, Rep B a target of nothing. September, which has not begun: Rep A 9 main calls.
  targets: { ym: [202607, 202607, 202607, 202607, 202608, 202608, 202609], emp: [0, 0, 1, 1, 2, 1, 0], kind: [0, 1, 0, 0, 2, 0, 0], value: [3, 2, 1, 1, 4, 0, 9] },
};
const T = buildVisitsModel(tiny);
const rowsOf = (view) => view.dim.rows.map((r) => [r.label, r.ac, r.ref]);
const all = (extra = {}) => computeVisitsView(T, { year: 2026, shown: { line: 99, employee: 99 }, ...extra });
eq('tiny: years', T.years, [2026]);
eq('tiny: two spellings of a line are one line; the visits with no rep have none', T.lineList, ['L1', 'L2', NO_LINE]);
eq('tiny: every breakdown is offered', T.dims, VISIT_DIMS);
let v = all();
eq('tiny: by themselves the visits open by company line, and a kind of call is not offered', [v.cmp, v.by, v.dims.includes('call'), v.cmps], ['NO', 'line', false, ['NO', 'PL']]);
eq('tiny: September has not begun and is not counted', [v.lastM, v.partialM, v.months[8].ac, v.months[8].future], [8, 8, null, true]);
eq('tiny: visits by month', v.months.slice(0, 8).map((m) => m.ac), [0, 0, 0, 0, 0, 1, 8, 4]);
eq('tiny: visits by quarter and in the year', [v.quarters.map((q) => q.ac), v.yearRow.ac, v.totals.visits], [[0, 1, 12, null], 13, 13]);
eq('tiny: a customer counts once: three customers in the year, and the visits with no customer id are no customer', [v.totals.customers, v.totals.times, v.totals.perCustomer], [3, [0, 0, 1, 2], 4]);
eq('tiny: days in the field and visits per rep and day', [v.totals.days, v.totals.reps, v.totals.perDay], [10, 3, 1.3]);
eq('tiny: visits by type of customer', v.totals.types.map((t) => [t.label, t.visits]), [['Doctor', 9], ['Pharmacy', 4]]);
eq('tiny: visits by company line', rowsOf(v), [['L1', 10, null], ['L2', 2, null], [NO_LINE, 1, null]]);
v = all({ measure: 'customers' });
eq('tiny: customers by month, by quarter and in the year: never added up', [v.months.slice(5, 8).map((m) => m.ac), v.quarters.map((q) => q.ac), v.yearRow.ac], [[1, 3, 2], [0, 1, 3, null], 3]);
eq('tiny: customers by company line: a customer of two lines is in both', rowsOf(v), [['L1', 3, null], [NO_LINE, 1, null], ['L2', 1, null]]);
eq('tiny: no target side for customers', [v.cmp, v.cmps], ['NO', ['NO']]);
v = all({ measure: 'customers', by: 'employee', period: [7] });
eq('tiny: customers by rep in July', rowsOf(v), [['Rep A', 2, null], ['Rep B', 2, null], [NO_REP, 1, null]]);
eq('tiny: July: three customers, one visited twice and two three times', [v.totals.customers, v.totals.times], [3, [0, 1, 2, 0]]);
v = all({ measure: 'perday' });
eq('tiny: visits per rep and day by month', v.months.slice(5, 8).map((m) => m.ac), [1, 8 / 6, 4 / 3]);
eq('tiny: ... a quarter is its visits over its days', v.quarters.map((q) => q.ac), [null, 1, 12 / 9, null]);
eq('tiny: ... by company line: ten visits on the seven days of the two reps of L1', rowsOf(v), [['L1', 10 / 7, null], [NO_LINE, 1, null], ['L2', 1, null]]);
v = all({ sel: { type: ['0'] } });
eq('tiny: doctors only: visits, customers, and the days on which a doctor was visited', [v.totals.visits, v.totals.customers, v.totals.days], [9, 2, 2 + 3 + 1 + 2]);
v = all({ sel: { geo: ['KRG'] }, by: 'employee' });
eq('tiny: KRG only', [v.totals.visits, v.totals.customers, v.totals.days, rowsOf(v)], [5, 1, 5, [['Rep B', 3, null], ['Rep C', 2, null]]]);
v = all({ by: 'geo', measure: 'customers' });
eq('tiny: customers by Geo', rowsOf(v), [['BGD', 2, null], ['KRG', 1, null]]);
// against the target
v = all({ cmp: 'PL' });
eq('tiny: against the target: the kind of call is offered, the customer is not', [v.cmp, v.dims, v.by], ['PL', ['line', 'employee', 'position', 'call'], 'line']);
eq('tiny: July: main calls against doctors, pharmacy calls against pharmacies', [v.months[6].ac, v.months[6].ref, v.months[6].all], [7, 7, 8]);
eq('tiny: August: the team leader against every visit; Rep A has no target there', [v.months[7].ac, v.months[7].ref, v.months[7].all], [2, 4, 4]);
eq('tiny: June has no target', [v.months[5].ac, v.months[5].ref, v.months[5].noTarget, v.months[5].all], [null, null, true, 1]);
eq('tiny: the year against the target', [v.totals.vt, v.totals.pl, v.totals.withTarget, v.targetMonths], [9, 11, 3, [7, 8, 9]]);
eq('tiny: by company line against the target', rowsOf(v), [['L1', 7, 7], ['L2', 2, 4]]);
v = all({ cmp: 'PL', by: 'call' });
eq('tiny: by kind of call', rowsOf(v), [[CALLS[0], 6, 5], [CALLS[2], 2, 4], [CALLS[1], 1, 2]]);
v = all({ cmp: 'PL', by: 'employee', sel: { call: ['0'] } });
eq('tiny: main calls only, by rep', [v.totals.vt, v.totals.pl, rowsOf(v)], [6, 5, [['Rep B', 4, 2], ['Rep A', 2, 3]]]);
v = all({ cmp: 'PL', by: 'call', sel: { call: ['0'] } });
eq('tiny: a selected kind of call keeps the other kinds in view', rowsOf(v).length, 3);
v = all({ cmp: 'PL', by: 'employee', sel: { province: ['1'] } });
eq('tiny: a call target cannot be narrowed to a province: the visits of the reps with a target are shown without it', [v.blocked, v.totals.vt, v.totals.pl, rowsOf(v)], [true, 5, null, [['Rep B', 3, null], ['Rep C', 2, null]]]);
v = all({ cmp: 'PL', period: [8] });
eq('tiny: August: a target of nothing is no target', [v.totals.vt, v.totals.pl, v.totals.withTarget], [2, 4, 1]);
v = all({ sel: { call: ['0'] } });
eq('tiny: by themselves the visits know no kind of call: such a selection is set aside', [v.sel.call, v.totals.visits], [[], 13]);
// the table
v = all({ matrix: true, measure: 'customers', by: 'employee' });
eq('tiny: the table of customers: a rep by month, quarter and year', v.matrix.rows.map((r) => [r.label, r.months.slice(5, 8).map((m) => m.ac), r.quarters[2].ac, r.year.ac]),
  [['Rep A', [1, 2, 1], 2, 2], ['Rep B', [0, 2, 0], 2, 2], ['Rep C', [0, 0, 1], 1, 1], [NO_REP, [0, 1, 0], 1, 1]].sort((a, b) => b[3] - a[3] || a[0].localeCompare(b[0])));
eq('tiny: ... and its total line counts a customer once', [v.matrix.total.months.slice(5, 8).map((m) => m.ac), v.matrix.total.quarters[2].ac, v.matrix.total.year.ac], [[1, 3, 2], 3, 3]);
// what the page cannot read
fails('not a visits file', () => buildVisitsModel({ ...tiny, page: 'stock' }), 'not a visits file');
fails('a part is missing', () => buildVisitsModel({ ...tiny, days: undefined }), 'no "days" part');
fails('columns of different lengths', () => buildVisitsModel({ ...tiny, targets: { ...tiny.targets, kind: [0] } }), 'different lengths');
fails('a customer that is not listed', () => buildVisitsModel({ ...tiny, visits: { ...tiny.visits, cust: [1, 1, 0, 1, 0, 2, 0, 9, 2, 0] } }), 'not listed');
fails('more customers named than listed', () => buildVisitsModel({ ...tiny, visits: { ...tiny.visits, len: [1, 1, 2, 2, 2, 1, 2] } }), 'more customers');
fails('fewer customers named than listed', () => buildVisitsModel({ ...tiny, visits: { ...tiny.visits, len: [1, 1, 2, 2, 2, 1, 0] } }), 'lists more customers');
fails('a rep that is not listed', () => buildVisitsModel({ ...tiny, visits: { ...tiny.visits, emp: [0, -1, 0, 1, 0, 7, 0] } }), 'not listed');
fails('no day it runs to', () => buildVisitsModel({ ...tiny, through: '' }), 'up to which day');
eq('an empty file is empty', buildVisitsModel({ ...tiny, customers: { prov: [], ch: [], spec: [], none: null }, visits: { ym: [], emp: [], len: [], cust: [], n: [] }, days: { ym: [], emp: [], prov: [], ch: [], spec: [], mask: [] }, targets: { ym: [], emp: [], kind: [], value: [] } }).empty, true);

// ---- part 2: made-up files, every view counted again from the visits one by one
const KRG = ['اربيل', 'السليمانية', 'دهوك'], BGD = ['بغداد', 'نينوى', 'البصرة', 'النجف'];
function world(made) {
  const { file, raw, cust } = made;
  const spell = new Map();      // a line written in two ways is one line: the way most employees carry it
  for (const e of file.employees) { const name = file.lines[e[2]], k = name.toUpperCase(); if (!name) continue; if (!spell.has(k)) spell.set(k, new Map()); spell.get(k).set(name, (spell.get(k).get(name) ?? 0) + 1); }
  const lineName = (name) => (name ? [...spell.get(name.toUpperCase())].sort((a, b) => b[1] - a[1])[0][0] : NO_LINE);
  const rep = (e) => (e < 0 ? { line: NO_LINE, employee: '-1', position: NO_POSITION } : { line: lineName(file.lines[file.employees[e][2]]), employee: String(e), position: file.employees[e][4] || NO_POSITION });
  const place = (c) => { const p = file.provinces[cust[c].prov]; return { geo: KRG.includes(p) ? 'KRG' : BGD.includes(p) ? 'BGD' : NO_GEO, province: String(cust[c].prov), type: String(cust[c].ch), speciality: String(cust[c].spec) }; };
  const goal = new Map();
  file.targets.ym.forEach((ym, i) => { const k = `${ym}|${file.targets.emp[i]}|${file.targets.kind[i]}`; goal.set(k, (goal.get(k) ?? 0) + file.targets.value[i]); });
  const goals = [...goal].filter(([, v]) => v > 0.5).map(([k, v]) => { const [ym, e, kind] = k.split('|').map(Number); return { ym, e, kind, v }; });
  const [ty, tm, td] = file.through.split('-').map(Number);
  return { raw: raw.map((r) => ({ ...r, y: Math.floor(r.ym / 100), m: r.ym % 100, keys: { ...rep(r.emp), ...place(r.cust) } })), rep, goals, goal, through: { y: ty, m: tm, d: td, whole: td >= new Date(Date.UTC(ty, tm, 0)).getUTCDate() }, none: made.NONE, file };
}
const REPS = ['line', 'employee', 'position'], PLACES = ['geo', 'province', 'type', 'speciality'];
function longhand(W, st) {
  const year = st.year, lastM = year === W.through.y ? W.through.m : year < W.through.y ? 12 : 0;
  const picks = (st.period ?? []).filter((m) => m <= lastM), inP = (m) => m <= lastM && (picks.length ? picks.includes(m) : true);
  const measure = st.measure ?? 'visits', hasGoal = W.goals.some((g) => Math.floor(g.ym / 100) === year);
  const pl = st.cmp === 'PL' && measure === 'visits' && hasGoal;
  const sel = Object.fromEntries(VISIT_DIMS.map((d) => [d, (st.sel?.[d] ?? []).map(String)]));
  if (!pl) sel.call = [];
  const blocked = pl && PLACES.some((d) => sel[d].length);
  const ok = (keys, but = null) => VISIT_DIMS.every((d) => d === but || !sel[d].length || keys[d] === undefined || keys[d] === null || sel[d].includes(keys[d]));
  const by = st.by;
  const box = () => ({ v: 0, vt: 0, pl: 0, cust: new Set(), days: new Set() });
  const months = Array.from({ length: 12 }, box), rows = new Map(), grid = new Map(), per = new Map(), reps = new Set(), types = new Map(), withGoal = new Set();
  const rowOf = (k) => { if (!rows.has(k)) rows.set(k, box()); return rows.get(k); };
  const gridOf = (k) => { if (!grid.has(k)) grid.set(k, Array.from({ length: 12 }, box)); return grid.get(k); };
  for (const r of W.raw) {
    if (r.y !== year || r.m > lastM) continue;
    const known = r.cust !== W.none, dayOf = `${r.emp}|${r.m}|${r.day}`;
    if (ok(r.keys)) {
      const c = months[r.m - 1]; c.v++; c.days.add(dayOf); if (known) c.cust.add(r.cust);
      if (inP(r.m)) { if (known) per.set(r.cust, (per.get(r.cust) ?? 0) + 1); if (r.emp >= 0) reps.add(r.emp); types.set(r.keys.type, (types.get(r.keys.type) ?? 0) + 1); }
    }
    if (by !== 'call' && ok(r.keys, by)) {
      for (const c of [inP(r.m) ? rowOf(r.keys[by]) : null, gridOf(r.keys[by])[r.m - 1]]) { if (!c) continue; c.v++; c.days.add(dayOf); if (known) c.cust.add(r.cust); }
    }
    if (pl && r.emp >= 0) for (let kind = 0; kind < 3; kind++) {
      if (!(W.goal.get(`${r.ym}|${r.emp}|${kind}`) > 0.5)) continue;
      const for_ = W.file.call_types[kind];
      if (for_ && !for_.includes(Number(r.keys.type))) continue;
      const keys = { ...r.keys, call: String(kind) };
      if (ok(keys)) months[r.m - 1].vt++;
      if (ok(keys, by)) { if (inP(r.m)) rowOf(keys[by]).vt++; gridOf(keys[by])[r.m - 1].vt++; }
    }
  }
  if (pl) for (const g of W.goals) {
    const m = g.ym % 100;
    if (Math.floor(g.ym / 100) !== year) continue;
    const keys = { ...W.rep(g.e), call: String(g.kind), geo: null, province: null, type: null, speciality: null };
    if (ok(keys)) { months[m - 1].pl += g.v; if (inP(m)) withGoal.add(g.e); }
    if (ok(keys, by)) { if (inP(m)) rowOf(keys[by]).pl += g.v; gridOf(keys[by])[m - 1].pl += g.v; }
  }
  const join = (cells) => { const out = box(); for (const c of cells) { out.v += c.v; out.vt += c.vt; out.pl += c.pl; for (const x of c.cust) out.cust.add(x); for (const x of c.days) out.days.add(x); } return out; };
  const shown = (c, future = false) => {
    if (measure === 'customers') return [future ? null : c.cust.size, null];
    if (measure === 'perday') return [future || !c.days.size ? null : c.v / c.days.size, null];
    const none = pl && !blocked && !(c.pl > 0.5);
    return [future || none ? null : (pl ? c.vt : c.v), pl ? (blocked || none ? null : c.pl) : null];
  };
  const begun = (q) => [q * 3 - 2, q * 3 - 1, q * 3].filter((m) => m <= lastM);
  const line = (cells) => ({ months: cells.map((c, i) => shown(c, i + 1 > lastM)), quarters: [1, 2, 3, 4].map((q) => shown(join(begun(q).map((m) => cells[m - 1])), !begun(q).length)), year: shown(join(cells.slice(0, lastM)), lastM === 0) });
  const total = join(months.filter((_, i) => inP(i + 1)));
  const times = [0, 0, 0, 0];
  for (const n of per.values()) times[Math.min(n, 4) - 1]++;
  const picked = (k) => sel[by].includes(k);
  const listRows = (source) => [...source].map(([k, c]) => [k, ...shown(c)]).filter(([k, ac, ref]) => picked(k) || Math.abs(ac ?? 0) > 1e-9 || Math.abs(ref ?? 0) > 0.5).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  return {
    ...line(months), all: months.map((c, i) => (i + 1 > lastM ? null : c.v)),
    totals: { visits: total.v, vt: total.vt, pl: pl && !blocked ? total.pl : null, customers: total.cust.size, times, days: total.days.size, reps: reps.size, withTarget: withGoal.size,
      types: [...types.values()].sort((a, b) => b - a), perCustomer: per.size ? [...per.values()].reduce((a, b) => a + b, 0) / per.size : null },
    rows: listRows(rows), table: listRows([...grid].map(([k, cells]) => [k, join(cells.slice(0, lastM))])).map(([k]) => [k, line(grid.get(k))]), cmp: pl ? 'PL' : 'NO', blocked,
    rest: (keys, yearly) => shown(join(keys.flatMap((k) => (yearly ? (grid.get(k) ?? []).slice(0, lastM) : rows.has(k) ? [rows.get(k)] : [])))),
    restLine: (keys) => line(Array.from({ length: 12 }, (_, i) => join(keys.map((k) => (grid.get(k) ?? [])[i]).filter(Boolean)))),
  };
}

let views = 0;
const near = (a, b) => (a === null || b === null ? a === b : Math.abs(a - b) < 1e-9);
const pairs = (name, got, want) => { checks++; if (got.length !== want.length || got.some((g, i) => !near(g[0], want[i][0]) || !near(g[1], want[i][1]))) { problems++; if (problems <= 40) console.log(`PROBLEM ${name}: got ${JSON.stringify(got).slice(0, 260)}, expected ${JSON.stringify(want).slice(0, 260)}`); } };
function compare(tag, M, W, st) {
  views++;
  const view = computeVisitsView(M, { ...st, shown: { [st.by]: 1e9 } }), want = longhand(W, st), t = view.totals;
  const name = `${tag} ${JSON.stringify(st)}`;
  eq(`${name}: what is compared, and whether the target is blocked`, [view.cmp, view.blocked, view.by], [want.cmp, want.blocked, st.by]);
  pairs(`${name}: months`, view.months.map((m) => [m.ac, m.ref]), want.months);
  pairs(`${name}: quarters`, view.quarters.map((q) => [q.ac, q.ref]), want.quarters);
  pairs(`${name}: the year`, [[view.yearRow.ac, view.yearRow.ref]], [want.year]);
  if (view.cmp === 'PL') eq(`${name}: all visits under the months`, view.months.map((m) => m.all), want.all);
  eq(`${name}: headline`, [t.visits, t.vt, t.pl, t.customers, t.times, t.days, t.reps, t.withTarget, t.types.map((x) => x.visits)],
    [want.totals.visits, want.totals.vt, want.totals.pl, want.totals.customers, want.totals.times, want.totals.days, want.totals.reps, want.totals.withTarget, want.totals.types]);
  eq(`${name}: per day and per customer`, [t.perDay, t.perCustomer], [want.totals.days ? want.totals.visits / want.totals.days : null, want.totals.perCustomer]);
  const sorted = (rows) => [...rows].sort((a, b) => String(a.key).localeCompare(String(b.key)));
  const got = st.matrix ? null : sorted(view.dim.rows);
  if (!st.matrix) {
    eq(`${name}: the rows of the breakdown`, got.map((r) => r.key), want.rows.map((r) => r[0]));
    pairs(`${name}: their figures`, got.map((r) => [r.ac, r.ref]), want.rows.map((r) => [r[1], r[2]]));
    eq(`${name}: the largest first`, view.dim.rows.every((r, i, a) => i === 0 || (a[i - 1].ac ?? 0) >= (r.ac ?? 0)), true);
  } else {
    const mx = sorted(view.matrix.rows);
    eq(`${name}: the rows of the table`, mx.map((r) => r.key), want.table.map((r) => r[0]));
    mx.forEach((r, i) => { const w = want.table[i]?.[1]; if (!w) return; pairs(`${name}: table row ${r.key}, months`, r.months.map((m) => [m.ac, m.ref]), w.months); pairs(`${name}: table row ${r.key}, quarters`, r.quarters.map((q) => [q.ac, q.ref]), w.quarters); pairs(`${name}: table row ${r.key}, year`, [[r.year.ac, r.year.ref]], [w.year]); });
    pairs(`${name}: the table's total line`, [...view.matrix.total.months.map((m) => [m.ac, m.ref]), ...view.matrix.total.quarters.map((q) => [q.ac, q.ref]), [view.matrix.total.year.ac, view.matrix.total.year.ref]], [...want.months, ...want.quarters, want.year]);
  }
  // the rows below the largest fifteen, taken together: counted again as one group
  const short = computeVisitsView(M, st);
  if (short.dim.other) {
    const listed = new Set((st.matrix ? short.matrix.rows : short.dim.rows).map((r) => r.key)), restKeys = (st.matrix ? want.table : want.rows).map((r) => r[0]).filter((k) => !listed.has(k));
    eq(`${name}: how many rows are not listed`, [short.dim.hidden, short.dim.rows.length >= PAGE_ROWS], [restKeys.length, true]);
    pairs(`${name}: the rows that are not listed, together`, [[short.dim.other.ac, short.dim.other.ref]], [want.rest(restKeys, Boolean(st.matrix))]);
    if (st.matrix) { const w = want.restLine(restKeys); pairs(`${name}: ... in the table`, [...short.matrix.other.months.map((m) => [m.ac, m.ref]), ...short.matrix.other.quarters.map((q) => [q.ac, q.ref]), [short.matrix.other.year.ac, short.matrix.other.year.ref]], [...w.months, ...w.quarters, w.year]); }
  }
}

const files = [
  ['one year', makeVisits({ reps: 26, customers: 500, spellings: true }), [2026]],
  ['into a second year', makeVisits({ through: '2027-02-28', years: [2026, 2027], targetMonths: { 2026: [7, 8, 9], 2027: [1, 2] }, reps: 22, customers: 420, seedWith: 77 }), [2026, 2027]],
];
for (const [tag, made, years] of files) {
  const M = buildVisitsModel(made.file), W = world(made);
  eq(`${tag}: the visits in the file are the visits made`, [M.N, [...M.pn].reduce((a, b) => a + b, 0)], [new Set(made.raw.map((r) => `${r.ym}|${r.emp}|${r.cust}`)).size, made.raw.length]);
  // the customer types offered as a choice: those of the visits, in the order of their names in the file, the customers without a type last
  const typesUsed = [...new Set(made.raw.map((r) => made.cust[r.cust].ch))].sort((a, b) => a - b), named = (i) => String(made.file.channels[i] ?? '').trim();
  eq(`${tag}: the customer types offered: in the order of their names, the customers without a type last`, computeVisitsView(M, { year: years[0] }).typeChoices.map((t) => [t.key, t.label]),
    [...typesUsed.filter(named), ...typesUsed.filter((i) => !named(i))].map((i) => [String(i), named(i) || '(no customer type)']));
  eq(`${tag}: ... and some visits are to a customer without a type`, typesUsed.some((i) => !named(i)), true);
  const someEmp = ['0', '5', '-1'], kinds = { NO: ['line', 'employee', 'position', 'geo', 'province', 'type', 'speciality'], PL: ['line', 'employee', 'position', 'call'] };
  const sels = [{}, { line: [M.lineList[0]] }, { employee: someEmp }, { position: ['MR', 'TL'] }, { geo: ['KRG'] }, { province: ['5', '1'], type: ['2'] }, { speciality: ['5'], line: [M.lineList[1]] }, { type: ['1', '2'], employee: ['3', '4', '8'] }];
  const callSels = [{ call: ['0'] }, { call: ['1', '2'], position: ['MR', 'PHR', 'KAS'] }];
  for (const year of years) {
    const periods = year === years.at(-1) ? [[], [1], [1, 2]] : [[], [3], [7, 8, 9], [1, 2, 12]];
    for (const [measure, cmp] of [['visits', 'NO'], ['customers', 'NO'], ['perday', 'NO'], ['visits', 'PL']]) {
      for (const period of periods) for (const by of kinds[cmp]) for (const sel of [...sels, ...(cmp === 'PL' ? callSels : [])]) for (const matrix of [false, true]) {
        // the table shows the whole year whatever the period: one period is run on it to hold that, with nothing selected; fewer selections there
        if (matrix && ((period.length && (period !== periods[1] || Object.keys(sel).length)) || (Object.keys(sel).length && by !== 'employee' && by !== 'province'))) continue;
        compare(tag, M, W, { year, measure, cmp, period, by, sel, ...(matrix ? { matrix: true } : {}) });
      }
    }
  }
}
// the model does not change with the order in which views are asked, and a view is the same when asked twice
{
  const made = files[0][1], M1 = buildVisitsModel(made.file), M2 = buildVisitsModel(made.file);
  const st = { year: 2026, measure: 'customers', by: 'employee', sel: { type: ['2'] } };
  computeVisitsView(M2, { year: 2026, by: 'province', matrix: true }); computeVisitsView(M2, { year: 2026, cmp: 'PL', by: 'call' });
  eq('a view does not depend on the views asked before it', JSON.stringify(computeVisitsView(M2, st)), JSON.stringify(computeVisitsView(M1, st)));
  eq('the measures', MEASURES, ['visits', 'customers', 'perday']);
}

console.log(`${checks} checks, ${problems} problems (${views} views counted again)`);
process.exit(problems ? 1 : 0);
