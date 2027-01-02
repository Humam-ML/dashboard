// Writes dev/sample-sales.json: made-up figures in the shape of a person's real sales file, for working on the page
// on your own computer (http://localhost:8000/?sample). Nothing in it comes from company data.
//   node dev/make-sample.mjs
import { writeFileSync } from 'node:fs';

let seed = 20261226;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const provinces = ['بغداد', 'اربيل', 'السليمانية', 'دهوك', 'نينوى', 'كركوك', 'البصرة', 'النجف', 'كربلاء', 'بابل', 'الانبار', 'ديالى', ''];   // the last one: sales with no province
const weight = [30, 16, 9, 8, 7, 4, 6, 5, 4, 4, 4, 3, 1];
const companies = ['Sample Co. A', 'Sample Co. B', 'Sample Co. C', 'Sample Co. D', 'Sample Co. E', 'Sample Co. F', 'Sample Co. G'];
// company lines as the product list has them: one written in two ways, one company with none
const lines = ['Line one', 'Line one', 'Line two', 'line two', 'Line three', 'Line three', ''];
const products = [], base = [], planned = [];
companies.forEach((c, ci) => {
  for (let k = 1; k <= 6 + ci * 2; k++) {
    products.push([`S${ci + 1}${String(k).padStart(3, '0')}`, `Sample product ${String.fromCharCode(65 + ci)}${k}`, c, lines[ci]]);
    base.push((0.4 + rnd() * 2.2) * 1e6 * (7 - ci));
    planned.push(rnd() < 0.72);                     // some products have no target, as in real life
  }
});
const THROUGH = '2026-12-26', TD = 26;
const sales = { ym: [], prov: [], prod: [], value: [], units: [], value_td: [] };
const targets = { ym: [], prov: [], prod: [], value: [], units: [] };
for (const year of [2025, 2026]) for (let m = 1; m <= 12; m++) {
  const days = new Date(Date.UTC(year, m, 0)).getUTCDate(), running = year === 2026 && m === 12;
  products.forEach((p, pi) => provinces.forEach((_, vi) => {
    if ((pi * 7 + vi * 3) % 5 === 0) return;        // not every product sells everywhere
    const season = 1 + 0.25 * Math.sin((m + pi) / 2), growth = year === 2026 ? 1.05 + (pi % 5) * 0.06 : 1;
    const full = Math.round(base[pi] * weight[vi] / 100 * season * growth * (0.6 + rnd() * 0.8));
    if (rnd() < 0.04) { sales.ym.push(year * 100 + m); sales.prov.push(vi); sales.prod.push(pi); sales.value.push(-Math.round(full * 0.3)); sales.units.push(-3); sales.value_td.push(-Math.round(full * 0.3)); return; }
    const toDay = Math.round(full * Math.min(TD, days) / days * (0.9 + rnd() * 0.2));
    sales.ym.push(year * 100 + m); sales.prov.push(vi); sales.prod.push(pi);
    sales.value.push(running ? toDay : full); sales.units.push(Math.round((running ? toDay : full) / 9000)); sales.value_td.push(Math.min(toDay, full));
    if (year === 2026 && planned[pi]) {
      targets.ym.push(year * 100 + m); targets.prov.push(vi); targets.prod.push(pi);
      targets.value.push(Math.round(base[pi] * weight[vi] / 100 * season * 1.12)); targets.units.push(Math.round(base[pi] * weight[vi] / 100 / 9000));
    }
  }));
}
// What dashboard cell version 10 adds, for the SVT page. None of it draws from the random numbers above, so every figure the
// Sales page shows of this sample stays what it was.
// Free units: some products give none; now and then goods come back. Their value: the free units at a price, for the products
// that have a target; a product without a target has no price, so its free units have no value (null).
sales.foc = sales.units.map((u, i) => (sales.prod[i] % 4 === 0 ? 0 : u < 0 ? -1 : Math.round(u * (sales.prod[i] % 4) * 0.04)));
sales.foc_value = sales.foc.map((f, i) => (f === 0 ? 0 : planned[sales.prod[i]] ? f * (9000 + 450 * (sales.prod[i] % 3)) : null));
// the targets as the old dashboard adds them up: each row a whole number first (these rows are whole numbers already)
targets.value_whole = targets.value.map((v) => Math.round(v)); targets.units_whole = targets.units.map((u) => Math.round(u));
// What dashboard cell version 11 adds, for the QBR page: the free units the plan itself names, and their value at the plan's price.
// Again nothing of it draws from the random numbers, and nothing the other pages show moves.
targets.foc_whole = targets.units_whole.map((u, i) => Math.round(u * (targets.prod[i] % 3) * 0.05));
targets.foc_value = targets.foc_whole.map((f, i) => f * (9000 + 450 * (targets.prod[i] % 3)));
const KRG = ['اربيل', 'السليمانية', 'دهوك'];
const AREA = { 'بغداد': 'بغداد', 'اربيل': 'كردستان', 'السليمانية': 'كردستان', 'دهوك': 'كردستان', 'نينوى': 'الشمال', 'كركوك': 'الشمال', 'البصرة': 'الجنوب', 'النجف': 'الفرات الاوسط', 'كربلاء': 'الفرات الاوسط', 'بابل': 'الفرات الاوسط', 'الانبار': 'الغربية', 'ديالى': 'الغربية' };
const file = { format: 1, page: 'sales', built_at: '2026-12-26T14:32:00Z', full_access: false, sales_through: THROUGH, td_day: TD, target_version: 'Version 4',
  bill_types_out: ['Sample bill type'], lines_full_access_only: ['Line three'], provinces, province_geo: provinces.map((p) => (!p ? '' : KRG.includes(p) ? 'KRG' : 'BGD')), province_area: provinces.map((p) => AREA[p] ?? ''),
  products, sales, targets };
writeFileSync(new URL('./sample-sales.json', import.meta.url), JSON.stringify(file));
console.log(`sample: ${sales.ym.length} sales rows, ${targets.ym.length} target rows, ${products.length} products`);
