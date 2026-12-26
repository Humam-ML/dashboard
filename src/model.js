// The sales model: turns a person's sales file into the numbers the page shows.
// Pure functions, no page and no network, so they can be tested by themselves (dev/test-model.mjs).
//
// The file has two fact tables at the grain month x province x product, and one product list:
//   sales[ym, prov, prod]   -> value (net sales, IQD), units, value_td (the part of value on days 1..td_day of the month)
//   targets[ym, prov, prod] -> value (plan, IQD), units          (latest target version only)
//   products[prod]          -> code, name, company, line
// These are the relationships of the old Power BI model: both facts meet in the product list
// (MaterialCode / Product Code = Product Code Phenix) and in the province (ClientCity / Province).
// Company and line are read from the product list only.

export const FIRST_YEAR = 2026;   // the page starts here; the year before is only used as "last year"
export const TOP_ROWS = 15;        // companies and products: the largest ones by name, the rest as one line
export const NO_COMPANY = '(no company)';
export const NO_PROVINCE = '(no province)';
const COLUMNS = { sales: ['ym', 'prov', 'prod', 'value'], targets: ['ym', 'prov', 'prod', 'value'] };

export function buildModel(file) {
  if (!file || file.format !== 1 || file.page !== 'sales') throw new Error('This is not a sales file the page can read.');
  for (const [table, cols] of Object.entries(COLUMNS)) {
    const t = file[table];
    if (!t) throw new Error(`The sales file has no "${table}" part.`);
    for (const c of cols) if (!Array.isArray(t[c]) || t[c].length !== t.ym.length) throw new Error(`The sales file is damaged: ${table}.${c}.`);
  }
  // One company can be written with different capitals in the product list: such spellings are one company here,
  // shown in the spelling met first. An empty company or '0' means it was not filled in.
  const spelling = new Map();
  const companyOf = (raw) => {
    const name = String(raw ?? '').trim();
    if (!name || name === '0') return NO_COMPANY;
    const k = name.toUpperCase();
    if (!spelling.has(k)) spelling.set(k, name);
    return spelling.get(k);
  };
  const products = file.products.map(([code, name, company, line]) => ({ code: String(code), name: name || String(code), company: companyOf(company), line: line || '' }));
  const provinces = file.provinces.map((p) => p || NO_PROVINCE);
  const hasTarget = new Uint8Array(products.length);       // a product "has a target" when the latest target version names it at all
  for (const i of file.targets.prod) hasTarget[i] = 1;
  const [y, m, d] = String(file.sales_through).split('-').map(Number);
  if (!y || !m || !d) throw new Error('The sales file does not say up to which day it runs.');
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const years = new Set([y]);
  for (const ym of file.sales.ym) years.add(Math.floor(ym / 100));
  for (const ym of file.targets.ym) years.add(Math.floor(ym / 100));
  return {
    products, provinces, hasTarget,
    sales: file.sales, targets: file.targets,
    through: { y, m, d, complete: d >= lastDay },
    years: [...years].filter((v) => v >= FIRST_YEAR && v <= y).sort(),
    nTargeted: hasTarget.reduce((a, b) => a + b, 0),
    targetVersion: file.target_version || null,
    fullAccess: Boolean(file.full_access),
    builtAt: file.built_at || null,
  };
}

const cell = () => ({ acAll: 0, acT: 0, py: 0, pl: 0 });

// state: { year, cmp: 'PL' | 'PY', month: 0 for the year so far or 1..12, company, province, product }
// company is a company name; province and product are positions in the file's lists, as text; null means no filter.
export function computeView(M, state) {
  const year = state.year;
  const lastM = year === M.through.y ? M.through.m : (year < M.through.y ? 12 : 0);    // last month that has sales
  const partialM = year === M.through.y && !M.through.complete ? M.through.m : 0;       // the month that is still running
  const month = state.month && state.month <= lastM ? state.month : 0;
  const inPeriod = (m) => (month ? m === month : m <= lastM);
  const fCompany = state.company ?? null;
  const fProvince = state.province == null ? null : Number(state.province);
  const fProduct = state.product == null ? null : Number(state.product);

  const months = Array.from({ length: 12 }, cell);
  const total = cell();
  const by = { company: new Map(), province: new Map(), product: new Map() };
  const at = (map, key) => { let c = map.get(key); if (!c) map.set(key, c = cell()); return c; };
  let anyPL = false, anyPY = false;

  const add = (prov, prod, m, field, v) => {
    const okC = fCompany === null || M.products[prod].company === fCompany;
    const okP = fProvince === null || prov === fProvince;
    const okD = fProduct === null || prod === fProduct;
    if (okC && okP && okD) {
      months[m - 1][field] += v;
      if (inPeriod(m)) total[field] += v;
    }
    if (!inPeriod(m)) return;
    // each breakdown keeps the filters of the two other breakdowns, so its own bars stay comparable
    if (okP && okD) at(by.company, M.products[prod].company)[field] += v;
    if (okC && okD) at(by.province, String(prov))[field] += v;
    if (okC && okP) at(by.product, String(prod))[field] += v;
  };

  const S = M.sales, td = S.value_td;
  for (let i = 0; i < S.ym.length; i++) {
    const y = Math.floor(S.ym[i] / 100), m = S.ym[i] % 100, prod = S.prod[i];
    if (y === year) {
      if (m > lastM) continue;
      add(S.prov[i], prod, m, 'acAll', S.value[i]);
      if (M.hasTarget[prod]) add(S.prov[i], prod, m, 'acT', S.value[i]);
    } else if (y === year - 1) {
      anyPY = true;
      // last year is counted to the same day for the month that is still running
      add(S.prov[i], prod, m, 'py', m === partialM && td ? td[i] : S.value[i]);
    }
  }
  const T = M.targets;
  for (let i = 0; i < T.ym.length; i++) {
    if (Math.floor(T.ym[i] / 100) !== year) continue;
    anyPL = true;
    add(T.prov[i], T.prod[i], T.ym[i] % 100, 'pl', T.value[i]);
  }

  const cmp = state.cmp === 'PY' ? 'PY' : 'PL';
  // A plan of nothing is "no target", not a plan that was beaten: such a row gets no plan and no variance.
  // Its sales still count in the totals against the plan, as they do in the connector.
  const none = (c) => cmp === 'PL' && anyPL && Math.abs(c.pl) < 0.5;
  const pick = (c, future = false) => ({
    ac: future ? null : (cmp === 'PL' ? c.acT : c.acAll),
    ref: cmp === 'PL' ? (anyPL && !none(c) ? c.pl : null) : (anyPY ? c.py : null),
    noTarget: none(c),
  });
  const rowsOf = (map, label, selected) => [...map.entries()]
    .map(([key, c]) => ({ key, ...label(key), ...pick(c), selected: selected !== null && String(selected) === key }))
    .filter((r) => r.selected || Math.abs(r.ac) > 0.5 || Math.abs(r.ref ?? 0) > 0.5)
    .sort((a, b) => (b.ac - a.ac) || ((b.ref ?? 0) - (a.ref ?? 0)) || a.label.localeCompare(b.label));

  // The largest rows by name, the rest together as one line. A row the person picked always stays on the list.
  const top = (rows, noun) => {
    let shown = rows.slice(0, TOP_ROWS);
    const chosen = rows.find((r) => r.selected);
    if (chosen && !shown.includes(chosen)) shown = [...shown.slice(0, TOP_ROWS - 1), chosen];
    const rest = rows.filter((r) => !shown.includes(r));
    return {
      rows: shown,
      other: rest.length ? {
        key: null, label: `Other ${noun} (${rest.length})`, sub: '', selected: false, noTarget: rest.every((r) => r.noTarget),
        ac: rest.reduce((a, r) => a + r.ac, 0), ref: rest.some((r) => r.ref !== null) ? rest.reduce((a, r) => a + (r.ref ?? 0), 0) : null,
      } : null,
    };
  };

  return {
    year, cmp, month, lastM, partialM, tdDay: M.through.d, through: M.through,
    years: M.years, hasPL: anyPL, hasPY: anyPY,
    targetVersion: M.targetVersion, nTargeted: M.nTargeted, fullAccess: M.fullAccess, builtAt: M.builtAt,
    months: months.map((c, i) => ({ m: i + 1, future: i + 1 > lastM, partial: i + 1 === partialM, ...pick(c, i + 1 > lastM) })),
    totals: { acAll: total.acAll, acT: total.acT, py: anyPY ? total.py : null, pl: anyPL ? total.pl : null, untargeted: total.acAll - total.acT, noTarget: anyPL && Math.abs(total.pl) < 0.5 },
    empty: M.sales.ym.length === 0 && M.targets.ym.length === 0,
    dims: {
      company: top(rowsOf(by.company, (k) => ({ label: k, sub: '' }), fCompany), 'companies'),
      province: { rows: rowsOf(by.province, (k) => ({ label: M.provinces[k], sub: '' }), fProvince), other: null },
      product: top(rowsOf(by.product, (k) => ({ label: M.products[k].name, sub: M.products[k].company }), fProduct), 'products'),
    },
    filters: {
      company: fCompany,
      province: fProvince === null ? null : M.provinces[fProvince],
      product: fProduct === null ? null : M.products[fProduct].name,
    },
  };
}
