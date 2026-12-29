// Writes dev/sample-stock.json: made-up figures in the shape of a person's real stock file, for working on the Stock page on
// your own computer (http://localhost:8000/?sample&page=stock). Nothing in it comes from company data.
//   node dev/make-sample-stock.mjs
// makeStock() is also used by the checks (dev/test-stock.mjs), which need a second file that runs into a second year.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const plusDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

// through: the day the office stock and the sales run up to. years: the years the file holds stock of.
// depotMonths: the months (as year * 100 + month) that have a depot list, dated the first of the month.
export function makeStock({ through = '2026-12-26', years = [2026], depotMonths = null, fullAccess = false } = {}) {
  let seed = 20261228;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  const [ty, tm, td] = through.split('-').map(Number);
  // company lines: one written in two ways, and products with none
  const lines = ['Line one', 'LINE TWO', 'line two', 'Line three', 'Line four', ''];
  const lineOfCompany = [0, 0, 1, 2, 3, 4, 5];           // seven made-up companies; the last has no line
  const products = [];
  lineOfCompany.forEach((li, ci) => { for (let k = 1; k <= 5 + ci; k++) products.push([`S${ci + 1}${String(k).padStart(3, '0')}`, `Sample product ${String.fromCharCode(65 + ci)}${k}`, ci === 6 ? '' : `Sample Co. ${String.fromCharCode(65 + ci)}`, li]); });
  products.push(['name:Sample product on no list', 'Sample product on no list', 'Sample Co. A', 5]);      // on a depot list by a name the product list does not know
  const base = products.map((_, i) => Math.round((400 + rnd() * 6000) * (1 + (i % 5))));
  const stores = [['Sample store Baghdad 1', 'BGD', 'بغداد'], ['Sample store Baghdad 2', 'BGD', 'بغداد'], ['Sample store Erbil', 'KRG', 'اربيل'], ['Sample store Duhok', 'KRG', 'دهوك'],
    ['Sample store under inspection', 'BGD', 'أخرى'], ['Sample store set aside', 'KRG', 'أخرى'], ['Sample store without an area', '', '']];
  const statuses = ['Sellable', 'Under QC', 'Non-Sellable', ''];
  const geos = ['BGD', 'KRG', ''];
  const provinces = ['بغداد', 'نينوى', 'البصرة', 'النجف', 'اربيل', ''];
  const depots = [];
  for (let i = 1; i <= 14; i++) depots.push([`D${String(i).padStart(3, '0')}`, `Sample depot ${String(i).padStart(2, '0')}`, i === 14 ? 5 : i === 13 ? 4 : (i * 3) % 4]);

  // office: a snapshot at each month end, and one on the day the file runs up to when that is not a month end
  const officeDates = [];
  for (const y of years) for (let m = 1; m <= 12; m++) {
    if (y > ty || (y === ty && m > tm)) continue;
    officeDates.push(iso(y, m, y === ty && m === tm ? td : lastDay(y, m)));
  }
  const office = { dates: officeDates, stock: { date: [], prod: [], store: [], status: [], bucket: [], units: [] }, out: { ym: [], prod: [], geo: [], units: [] },
    // the batches that have expired or expire within three months of their stock date, one by one: they add up to the rows of those two classes
    batches: { date: [], prod: [], store: [], status: [], expiry: [], batch: [], units: [] } };
  const batch = (di, pi, si, status, expiry, no, units) => { if (!units) return; const b = office.batches; b.date.push(di); b.prod.push(pi); b.store.push(si); b.status.push(status); b.expiry.push(expiry); b.batch.push(no); b.units.push(units); };
  officeDates.forEach((_, di) => products.forEach((p, pi) => {
    if (pi === products.length - 1) return;               // the product known by name only is on the depot lists alone
    if (pi % 11 === 7) return;                            // sold, never in stock
    stores.forEach((s, si) => {
      if ((pi + si * 2 + (di % 3)) % 3 === 0 && si < 4) return;
      const status = si === 4 ? 1 : si === 5 ? 2 : si === 6 ? 3 : 0;
      for (let b = 0; b < 6; b++) {
        if ((pi + si + b + di) % 4 !== 0 && !(b === 4 && si < 4)) continue;
        let units = Math.round(base[pi] * (si < 2 ? 1 : 0.5) * (b === 4 ? 1 : 0.15) * (0.7 + 0.6 * Math.sin((di + pi) / 3) ** 2) * (0.6 + rnd() * 0.8));
        if (pi === 3 && si === 1 && b === 0) units = -Math.abs(units) - 5;      // a batch booked below nothing
        if (pi % 13 === 9 && b !== 5) continue;             // products whose batches carry no expiry date
        if (units === 0) continue;
        office.stock.date.push(di); office.stock.prod.push(pi); office.stock.store.push(si); office.stock.status.push(status); office.stock.bucket.push(b); office.stock.units.push(units);
        if (b < 2) {                                        // two batches where there is enough to split; one of them can expire on the very day of the stock
          const first = units > 3 ? Math.floor(units * 0.6) : units, k = pi * 7 + si * 3 + di;
          // a batch has a number; some have none, and two numbers can share one expiry date
          const no = (x) => (k % 17 === 3 ? '' : `00${26000000 + (pi * 131 + si * 17 + x) % 9000}`), one = plusDays(officeDates[di], b === 0 ? -(1 + k % 90) : k % 85);
          batch(di, pi, si, status, one, no(0), first);
          batch(di, pi, si, status, k % 5 === 0 ? one : plusDays(officeDates[di], b === 0 ? -(120 + k % 200) : 86 + k % 3), k % 17 === 3 ? '0010124' : no(1), units - first);
        }
      }
    });
  }));
  // what went out: from October of the year before the first one, up to the day the file runs to
  const months = [];
  for (let y = years[0] - 1; y <= ty; y++) for (let m = y === years[0] - 1 ? 10 : 1; m <= (y === ty ? tm : 12); m++) months.push([y, m]);
  for (const [y, m] of months) products.forEach((p, pi) => {
    if (pi === products.length - 1 || pi % 7 === 5) return;       // in stock, never sold
    geos.forEach((g, gi) => {
      if ((pi + gi) % 5 === 4 || (gi === 2 && pi % 6)) return;
      const part = y === ty && m === tm ? td / lastDay(y, m) : 1;
      let units = Math.round(base[pi] * (gi === 0 ? 0.5 : gi === 1 ? 0.3 : 0.02) * (0.8 + 0.4 * Math.cos((m + pi) / 2)) * part * (0.7 + rnd() * 0.6) * 4) / 4;
      if (pi === 4) units = -Math.abs(units) * 0.2;        // more came back than went out
      if (units === 0) return;
      office.out.ym.push(y * 100 + m); office.out.prod.push(pi); office.out.geo.push(gi); office.out.units.push(units);
    });
  });

  // depots: a list on the first of a month; not every month has one, and the lists do not hold the same depots and lines
  const listMonths = depotMonths ?? years.flatMap((y) => Array.from({ length: 12 }, (_, i) => y * 100 + i + 1)).filter((k) => k % 100 !== 5 && k <= ty * 100 + tm - 1);
  const depot = { dates: listMonths.map((k) => iso(Math.floor(k / 100), k % 100, 1)), stock: { date: [], prod: [], depot: [], units: [] }, out: { ym: [], prod: [], depot: [], units: [] } };
  const listed = (pi) => pi % 3 !== 1 || pi === products.length - 1;        // the products the lists hold
  listMonths.forEach((k, di) => depots.forEach((d, xi) => {
    if ((xi + di) % 6 === 5) return;                       // a depot that is not on this list
    products.forEach((p, pi) => {
      if (!listed(pi) || (pi + xi) % 4 === 3) return;
      if (products[pi][3] === 3 && ![8, 9].includes(k % 100)) return;        // one line is on the lists of two months only
      // a depot that says it holds nothing of a product: the row is kept. One product has run out at every depot since October.
      const units = (pi + 2 * xi + di) % 11 === 0 || (pi === 3 && k % 100 >= 10) ? 0 : Math.round(base[pi] * 0.04 * (0.5 + rnd()));
      depot.stock.date.push(di); depot.stock.prod.push(pi); depot.stock.depot.push(xi); depot.stock.units.push(units);
    });
  }));
  const pairs = new Set(depot.stock.prod.map((pi, i) => pi * depots.length + depot.stock.depot[i]));
  for (const [y, m] of months) depots.forEach((d, xi) => products.forEach((p, pi) => {
    if (!listed(pi) || pi === products.length - 1 || (pi + xi + m) % 3 === 0 || pi % 9 === 6) return;
    const part = y === ty && m === tm ? td / lastDay(y, m) : 1;
    const units = Math.round(base[pi] * 0.012 * (0.5 + rnd()) * part);
    if (units === 0 || !pairs.has(pi * depots.length + xi)) return;      // as the dashboard cell does: only the pairs that are on a list
    depot.out.ym.push(y * 100 + m); depot.out.prod.push(pi); depot.out.depot.push(xi); depot.out.units.push(units);
  }));

  return { format: 1, page: 'stock', built_at: `${through}T14:29:00Z`, full_access: fullAccess, first_year: years[0],
    lines, products, stores, statuses, geos, provinces, depots, office: { ...office, out_through: through }, depot: { ...depot, out_through: through } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const doc = makeStock();
  writeFileSync(new URL('./sample-stock.json', import.meta.url), JSON.stringify(doc));
  console.log(`sample-stock.json: ${doc.office.stock.date.length} office rows, ${doc.office.out.ym.length} sales rows, ${doc.depot.stock.date.length} depot rows, ${doc.depot.out.ym.length} order rows, ${doc.products.length} products`);
}
