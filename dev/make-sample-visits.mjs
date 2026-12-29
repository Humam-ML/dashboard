// Writes dev/sample-visits.json: made-up visits in the shape of a person's real visits file, for working on the Visits page on
// your own computer (http://localhost:8000/?sample&page=visits). Nothing in it comes from company data.
//   node dev/make-sample-visits.mjs
// makeVisits() is also used by the checks (dev/test-visits.mjs): it gives the file and, beside it, the same visits one by one
// (raw), so that the checks can count them again without the file.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export function makeVisits({ through = '2026-12-26', years = [2026], targetMonths = { 2026: [7, 8, 9] }, fullAccess = false, reps = 30, customers = 3000, seedWith = 20261229, spellings = false } = {}) {
  let seed = seedWith;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  const pickOf = (n) => Math.floor(rnd() * n);
  const [ty, tm, td] = through.split('-').map(Number);
  const provinces = ['', 'اربيل', 'البصرة', 'السليمانية', 'النجف', 'بغداد', 'دهوك', 'نينوى'];      // the first one: a customer with no province
  const channels = ['', ' doctor ', 'Doctor', 'Hospital', 'Pharmacy'];                              // a type written in two ways, and one no call target is for
  const specialities = ['', 'Dentist', 'Ent', 'Internal Medicine', 'Pediatrician', 'Pharmacy'];
  const lines = ['', 'LINE TWO', 'Line four', 'Line one', 'Line three', 'line two'];                // one line written in two ways, and none
  const positions = ['MR', 'MR', 'MR', 'PHR', 'KAS', 'TL', ''];
  const employees = [];
  for (let i = 1; i <= reps; i++) {
    const li = i <= 9 ? 3 : i <= 15 ? 1 : i <= 19 ? 5 : i <= 26 ? 4 : i <= 28 ? 2 : 0;
    employees.push([`REP${String(i).padStart(3, '0')}`, `Sample rep ${String(i).padStart(2, '0')}`, li, `Sample manager ${1 + (i % 4)}`, positions[i % positions.length]]);
  }
  // customers: each lives in one province and has one type and one speciality; the last one stands for the visits with no customer id
  const cust = [];
  for (let c = 0; c < customers; c++) {
    const prov = c % 37 === 0 ? 0 : 1 + (Math.floor(c / 40) % (provinces.length - 1));
    const ch = c % 53 === 0 ? 0 : c % 29 === 0 ? 3 : c % 5 < 2 ? (spellings && c % 11 === 0 ? 1 : 2) : 4;      // the second spelling of a type only where the checks ask for it
    cust.push({ prov, ch, spec: ch === 4 ? 5 : ch === 0 ? 0 : 1 + (c % 4) });
  }
  const NONE = customers;
  cust.push({ prov: 5, ch: 4, spec: 0 });
  // a rep works a stretch of the customers; stretches overlap, so a customer is visited by more than one rep
  // and goes to some of them far more often than to others, so that many customers are seen once or twice and a few every week
  const home = employees.map((_, e) => ({ from: Math.floor(e * (customers - 60) / reps), size: Math.floor(customers / reps * 1.6) + pickOf(50), start: e % 7 === 3 ? 4 : 1 }));
  const near = (size) => Math.floor(size * rnd() ** 2.6);
  const raw = [];                // one entry for a visit: { ym, day, emp, cust }; emp -1 is a visit with no rep
  const seen = new Set();
  const visit = (ym, day, emp, c) => { const k = `${ym}|${day}|${emp}|${c}`; if (!seen.has(k)) { seen.add(k); raw.push({ ym, day, emp, cust: c }); } };
  for (const year of years) {
    const lastM = year === ty ? tm : 12;
    for (let m = 1; m <= lastM; m++) {
      const lastD = year === ty && m === tm ? td : new Date(Date.UTC(year, m, 0)).getUTCDate();
      for (let d = 1; d <= lastD; d++) {
        const weekday = new Date(Date.UTC(year, m - 1, d)).getUTCDay();
        for (let e = 0; e < reps; e++) {
          if (e === 27 || m < home[e].start || (weekday === 5 ? rnd() > 0.04 : rnd() > 0.86)) continue;      // a rep who has a target and makes no visit; not yet in the field; a Friday or a day off
          const calls = 3 + pickOf(9);
          for (let k = 0; k < calls; k++) visit(year * 100 + m, d, e, rnd() < 0.004 ? NONE : (home[e].from + near(home[e].size) + (rnd() < 0.06 ? pickOf(200) : 0)) % customers);
        }
        if (rnd() < 0.2) visit(year * 100 + m, d, -1, pickOf(customers));                       // a visit that carries no rep
      }
    }
  }
  raw.sort((a, b) => a.ym - b.ym || a.emp - b.emp || a.cust - b.cust || a.day - b.day);

  // the file: a month and rep once, then their customers as steps; the days as patterns; the targets
  const V = { ym: [], emp: [], len: [], cust: [], n: [] }, masks = new Map();
  let last = null, lastCust = -1;
  for (const r of raw) {
    if (!last || last.ym !== r.ym || last.emp !== r.emp) { V.ym.push(r.ym); V.emp.push(r.emp); V.len.push(0); last = r; lastCust = -1; }
    if (r.cust !== lastCust) { V.cust.push(V.len.at(-1) === 0 ? r.cust : r.cust - lastCust); V.n.push(0); V.len[V.len.length - 1]++; lastCust = r.cust; }
    V.n[V.n.length - 1]++;
    const k = [r.ym, r.emp, cust[r.cust].prov, cust[r.cust].ch, cust[r.cust].spec].join('|');
    masks.set(k, (masks.get(k) ?? 0) | (1 << (r.day - 1)));
  }
  const D = { ym: [], emp: [], prov: [], ch: [], spec: [], mask: [] };
  for (const [k, mask] of [...masks].sort((a, b) => { const x = a[0].split('|').map(Number), y = b[0].split('|').map(Number); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2] || x[3] - y[3] || x[4] - y[4]; })) {
    const [ym, emp, prov, ch, spec] = k.split('|').map(Number);
    D.ym.push(ym); D.emp.push(emp); D.prov.push(prov); D.ch.push(ch); D.spec.push(spec); D.mask.push(mask);
  }
  // call targets by position: an MR main and pharmacy calls, a PHR pharmacy calls, a KAS both of them, a TL calls to doctors and
  // pharmacies together. One rep has a target of nothing, one row is written twice, and one rep with a target (the 28th) makes no visit at all.
  const T = { ym: [], emp: [], kind: [], value: [] };
  const goal = (ym, emp, kind, value) => { T.ym.push(ym); T.emp.push(emp); T.kind.push(kind); T.value.push(value); };
  for (const [year, list] of Object.entries(targetMonths)) for (const m of list) employees.forEach((row, e) => {
    const ym = Number(year) * 100 + m, pos = row[4];
    if (e % 13 === 12) return;
    if (pos === 'MR' || pos === 'KAS') { goal(ym, e, 0, e === 2 ? 0 : 156); if (e % 4 !== 1) goal(ym, e, 1, 130); }
    if (pos === 'PHR') { if (e % 3 === 0) { goal(ym, e, 1, 100); goal(ym, e, 1, 30); } else goal(ym, e, 1, e % 2 ? 312 : 130); }
    if (pos === 'TL') goal(ym, e, 2, 40);
  });
  const file = {
    format: 1, page: 'visits', built_at: `${through}T18:30:00Z`, full_access: fullAccess, through, td_day: td, first_year: 2026,
    provinces, channels, specialities, lines, employees,
    customers: { prov: cust.map((c) => c.prov), ch: cust.map((c) => c.ch), spec: cust.map((c) => c.spec), none: NONE },
    visits: V, days: D,
    call_kinds: ['main', 'pharmacy', 'both'], call_types: [spellings ? [1, 2] : [2], [4], null], target_codes: { main: ['S1'], pharmacy: ['S2', 'S7'], both: ['S20'] },
    targets: T,
  };
  return { file, raw, cust, employees, NONE };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { file } = makeVisits();
  writeFileSync(new URL('./sample-visits.json', import.meta.url), JSON.stringify(file));
  console.log(`dev/sample-visits.json: ${file.visits.cust.length} rows of month, rep and customer, ${file.visits.n.reduce((a, b) => a + b, 0)} visits, ${file.days.mask.length} day rows, ${file.targets.ym.length} target rows`);
}
