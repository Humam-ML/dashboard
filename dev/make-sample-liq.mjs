// Writes dev/sample-liquidation.json: made-up figures in the shape of a person's real liquidation file, for working on the
// Liquidation page on your own computer (http://localhost:8000/?sample&page=liquidation). Nothing in it comes from company data.
//   node dev/make-sample-liq.mjs
// makeLiq() is also used by the checks (dev/test-liq.mjs), which need a second file that runs into a second year.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export function makeLiq({ through = '2026-12-26', years = [2026], targetMonths = { 2026: [7, 8, 9] }, fullAccess = false } = {}) {
  let seed = 20261227;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  const [ty, tm, td] = through.split('-').map(Number);
  const provinces = ['بغداد', 'اربيل', 'السليمانية', 'دهوك', 'نينوى', 'كركوك', 'البصرة', 'النجف', 'كربلاء', 'بابل', 'الانبار', 'ديالى', ''];   // the last one: orders with no city
  const weight = [30, 14, 6, 3, 8, 4, 7, 7, 5, 5, 6, 4, 1];
  const sources = ['Mercato', 'Capsula', 'NMO', 'Other'];
  // company lines: one written in two ways, one that has employees but no products of its own, and none
  const lines = ['Line one', 'LINE TWO', 'line two', 'Line three', 'Line four', ''];
  const lineOfCompany = [0, 0, 1, 2, 3, 3, 5];          // seven made-up companies; the last has no line
  const products = [], base = [];
  lineOfCompany.forEach((li, ci) => {
    for (let k = 1; k <= 4 + ci; k++) {
      products.push([`M${ci + 1}${String(k).padStart(4, '0')}`, `Sample product ${String.fromCharCode(65 + ci)}${k}`, `Sample Co. ${String.fromCharCode(65 + ci)}`, lines[li], `S${ci + 1}${String(k).padStart(3, '0')}`]);
      base.push((0.3 + rnd() * 1.6) * 1e6 * (8 - ci));
    }
  });
  const lineIndexOfProduct = products.map((p, i) => lineOfCompany[Number(p[0][1]) - 1]);
  // employees: of line one, of line two (written the second way), and of line four, which sells every product
  const employees = [];
  for (let i = 1; i <= 26; i++) {
    const li = i <= 8 ? 0 : i <= 14 ? 2 : i <= 25 ? 4 : 5;
    employees.push([`REP${String(i).padStart(3, '0')}`, `Sample rep ${String(i).padStart(2, '0')}`, li, `Sample manager ${1 + (i % 4)}`]);
  }
  const orders = { ym: [], prov: [], prod: [], emp: [], src: [], line: [], value: [], value_td: [] };
  const targets = { ym: [], emp: [], value: [] };
  const push = (ym, prov, prod, emp, src, line, full, days, running) => {
    const toDay = Math.round(full * Math.min(td, days) / days * (0.9 + rnd() * 0.2));
    orders.ym.push(ym); orders.prov.push(prov); orders.prod.push(prod); orders.emp.push(emp); orders.src.push(src); orders.line.push(line);
    orders.value.push(running ? toDay : full); orders.value_td.push(Math.min(toDay, full));
  };
  for (const year of years) for (let m = 1; m <= 12; m++) {
    if (year > ty || (year === ty && m > tm)) continue;
    const ym = year * 100 + m, days = new Date(Date.UTC(year, m, 0)).getUTCDate(), running = year === ty && m === tm && td < days;
    const growth = 1 + (year - years[0]) * 0.18;
    products.forEach((p, pi) => provinces.forEach((_, vi) => {
      if ((pi * 5 + vi * 3) % 4 === 0) return;        // not every product is ordered everywhere
      const season = 1 + 0.3 * Math.sin((m + pi) / 2);
      for (const si of [0, 1]) {                       // pharmacies ordering by themselves, on the two platforms
        if ((pi + vi + si + m) % 3 === 0) continue;
        push(ym, vi, pi, -1, si, lineIndexOfProduct[pi], Math.round(base[pi] * weight[vi] / 100 * season * growth * (si ? 0.35 : 0.65) * (0.6 + rnd() * 0.8)), days, running);
      }
    }));
    employees.forEach((e, ei) => {                     // orders placed through a rep: they count for the rep's line, whatever the product
      if (ei === 3) return;                            // one employee has a target and never an order
      for (let k = 0; k < 7; k++) {
        const pi = (ei * 7 + k * 11 + m) % products.length, vi = (ei + k * 2) % provinces.length, si = k % 5 === 0 ? 2 : k % 2;
        push(ym, vi, pi, ei, si, e[2], Math.round((0.5 + rnd() * 2.5) * 1e6 * growth), days, running);
      }
    });
    if (m % 5 === 0) push(ym, 0, 0, -1, 3, lineIndexOfProduct[0], 123456, days, running);      // a line the platforms did not name
    if ((targetMonths[year] ?? []).includes(m)) {
      employees.forEach((e, ei) => {
        if (e[2] === 2 || e[2] === 5) return;          // the second line and the employee with no line have no targets
        if (ei === 5) { targets.ym.push(ym); targets.emp.push(ei); targets.value.push(0); return; }      // a target of nothing is no target
        if (ei === 20 && m !== (targetMonths[year][0])) return;                                          // one employee has a target in the first month only
        targets.ym.push(ym); targets.emp.push(ei); targets.value.push(Math.round((9 + rnd() * 8) * 1e6));
      });
    }
  }
  return {
    format: 1, page: 'liquidation', built_at: `${through}T14:32:00Z`, full_access: fullAccess, through, td_day: td,
    statuses: ['DELIVERED', 'NEW', 'NON_MERCATO_ORDER', 'READY TO DELIVER', 'UNDER PROCESS'], target_codes: ['MR5', 'PHR10', 'KAS16'],
    provinces, sources, lines, products, employees, orders, targets,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = makeLiq();
  writeFileSync(new URL('./sample-liquidation.json', import.meta.url), JSON.stringify(file));
  console.log(`sample: ${file.orders.ym.length} order rows, ${file.targets.ym.length} target rows, ${file.products.length} products, ${file.employees.length} employees`);
}
