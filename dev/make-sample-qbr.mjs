// Writes dev/sample-qbr.json: made-up rows in the shape of a person's real QBR file, for working on the QBR page on your own
// computer (http://localhost:8000/?sample&page=qbr). Nothing in it comes from company data.
//   node dev/make-sample-qbr.mjs
// makeQbr() is also used by the checks (dev/test-qbr.mjs): it gives the file and, beside it, the same rows one by one (raw), so
// that the checks can count them again without the file. The products are those of the made-up sales file (dev/sample-sales.json).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export function makeQbr({ through = '2026-12-24', years = [2026], fullAccess = false, customers = 2400, seedWith = 20270102, apart = ['Line three'], withoutId = false } = {}) {
  let seed = seedWith;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  const pickOf = (n) => Math.floor(rnd() * n);
  const [ty, tm] = through.split('-').map(Number);
  const sales = JSON.parse(readFileSync(new URL('./sample-sales.json', import.meta.url), 'utf8'));
  // the products that are shown: every second one of the sales file, and one that was never sold
  const shown = [...sales.products.filter((_, i) => i % 2 === 0).map((p) => [...p]), ['S9001', 'Sample product Z1', 'Sample Co. A', 'Line one']].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const specialities = ['', 'Cardiologist', 'Dentist', 'Dermatologist', 'Ent', 'Field staff', 'General Practitioner', 'Gynecologist', 'Internal Medicine', 'Neurologist', 'Orthopedist', 'Pediatrician',
    'Pharmacy', 'Psychiatrist', 'Surgeon', 'Urologist'];
  const provinces = ['', 'اربيل', 'البصرة', 'السليمانية', 'النجف', 'بغداد', 'دهوك', 'كركوك', 'نينوى'];      // the first one: a row without a province
  const KRG = ['اربيل', 'السليمانية', 'دهوك'];
  const AREA = { 'بغداد': 'بغداد', 'اربيل': 'كردستان', 'السليمانية': 'كردستان', 'دهوك': 'كردستان', 'نينوى': 'الشمال', 'كركوك': 'الشمال', 'البصرة': 'الجنوب', 'النجف': 'الفرات الاوسط' };
  const PHARMACY = specialities.indexOf('Pharmacy');
  // customers: each has one speciality and one province; every fifth is a pharmacy (never counted, and in the list all the same);
  // every 61st doctor is met under a second speciality, every 67th in a second province
  const people = [];
  for (let c = 0; c < customers; c++) {
    const spec = c % 5 === 4 ? PHARMACY : c % 43 === 0 ? 0 : [1, 2, 2, 3, 4, 5, 6, 6, 6, 7, 8, 8, 8, 8, 9, 10, 11, 11, 13, 14, 15][c % 21];
    people.push({ id: `C${String(c).padStart(5, '0')}`, spec, prov: c % 47 === 0 ? 0 : 1 + (Math.floor(c / 30) % (provinces.length - 1)) });
  }
  // the rows, one by one: a month, a product, a customer, the speciality and the province the row names, and how many rows
  const rows = [], entries = new Map();
  const entry = (id, spec, prov) => entries.set(`${id}|${spec}|${prov}`, { cust: id, spec: specialities[spec], prov: provinces[prov] });
  for (const p of people) entry(p.id, p.spec, p.prov);      // everyone is in the list, also who was never shown a product
  for (const year of years) for (let m = 1; m <= 12; m++) {
    if (year > ty || (year === ty && m > tm)) continue;
    people.forEach((p, c) => {
      if (p.spec === PHARMACY || rnd() > 0.55) return;
      const times = 1 + pickOf(3);
      for (let t = 0; t < times; t++) {
        const prod = (p.spec * 5 + pickOf(9) + (rnd() < 0.15 ? pickOf(shown.length) : 0)) % shown.length;      // a speciality is shown a few products, now and then any
        const spec = c % 61 === 0 && t === 1 ? (p.spec % 11) + 1 : p.spec, prov = c % 67 === 0 && t === 2 ? (p.prov % (provinces.length - 1)) + 1 : p.prov;
        const id = withoutId && c % 97 === 3 ? null : p.id;
        rows.push({ ym: year * 100 + m, code: shown[prod][0], cust: id, spec: specialities[spec], prov: provinces[prov], n: rnd() < 0.2 ? 2 : 1 });
        if (id !== null) entry(id, spec, prov);
      }
    });
  }
  // ---- the file, written as the dashboard cell writes it
  const list = [...entries.values()];
  const specsUsed = [...new Set([...list.map((e) => e.spec), ...rows.map((r) => r.spec)])].sort(), provsUsed = [...new Set([...list.map((e) => e.prov), ...rows.map((r) => r.prov)])].sort();
  const at = (names) => new Map(names.map((x, i) => [x, i]));
  const atSpec = at(specsUsed), atProv = at(provsUsed);
  // customers are numbered so that those of one speciality and province stand together: by their first entry, then by their id
  const byCust = new Map();
  for (const e of list) { if (!byCust.has(e.cust)) byCust.set(e.cust, []); byCust.get(e.cust).push([atSpec.get(e.spec), atProv.get(e.prov)]); }
  const bare = rows.filter((r) => r.cust === null);
  if (bare.length) byCust.set(null, [...new Set(bare.map((r) => `${atSpec.get(r.spec)}|${atProv.get(r.prov)}`))].map((k) => k.split('|').map(Number)));
  for (const own of byCust.values()) own.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const order = [...byCust.keys()].sort((a, b) => (a === null) - (b === null) || byCust.get(a)[0][0] - byCust.get(b)[0][0] || byCust.get(a)[0][1] - byCust.get(b)[0][1] || (a < b ? -1 : 1));
  const cu = { cust: [], spec: [], prov: [], none: byCust.has(null) ? order.length - 1 : null }, place = new Map();
  order.forEach((id, number) => byCust.get(id).forEach(([s, p], k) => {
    place.set(`${id}|${s}|${p}`, cu.cust.length);
    cu.cust.push(cu.cust.length === 0 ? 0 : k === 0 ? 1 : 0); cu.spec.push(s); cu.prov.push(p);
  }));
  const codes = [...new Set(rows.map((r) => r.code))].sort(), atCode = at(codes);
  const groups = new Map();      // month and product -> entry -> rows
  for (const r of rows) {
    const g = `${r.ym}|${String(atCode.get(r.code)).padStart(4, '0')}`, e = place.get(`${r.cust}|${atSpec.get(r.spec)}|${atProv.get(r.prov)}`);
    if (!groups.has(g)) groups.set(g, new Map());
    groups.get(g).set(e, (groups.get(g).get(e) ?? 0) + r.n);
  }
  const sh = { ym: [], prod: [], len: [], who: [], n: [] };
  for (const g of [...groups.keys()].sort()) {
    const inside = [...groups.get(g)].sort((a, b) => a[0] - b[0]);
    sh.ym.push(Number(g.split('|')[0])); sh.prod.push(Number(g.split('|')[1])); sh.len.push(inside.length);
    inside.forEach(([e, n], k) => { sh.who.push(k === 0 ? e : e - inside[k - 1][0]); sh.n.push(n); });
  }
  const file = {
    format: 1, page: 'qbr', built_at: '2026-12-26T14:32:00Z', full_access: fullAccess, through, td_day: Number(through.split('-')[2]),
    ...(apart.length ? { lines_full_access_only: apart } : {}), bar_specialities_out: ['field  STAFF'], first_year: years[0], types: rows.length ? [' doctor ', 'Doctor'] : [],
    provinces: provsUsed, province_geo: provsUsed.map((p) => (!p ? '' : KRG.includes(p) ? 'KRG' : 'BGD')), province_area: provsUsed.map((p) => AREA[p] ?? ''),
    specialities: specsUsed, products: codes.map((c) => shown.find((p) => p[0] === c)), customers: cu, shown: sh,
  };
  return { file, raw: { rows, entries: list, products: shown } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { file, raw } = makeQbr();
  writeFileSync(new URL('./sample-qbr.json', import.meta.url), JSON.stringify(file));
  console.log(`sample: ${raw.rows.reduce((a, r) => a + r.n, 0)} rows counted in ${file.shown.who.length} file rows, ${file.customers.cust.length} entries of customers, ${file.products.length} products`);
}
