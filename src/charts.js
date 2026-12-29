// Charts in IBCS notation, drawn by hand so every mark means one thing:
//   AC (actual)     solid dark
//   PY (last year)  solid light grey, behind and offset
//   PL (plan)       outlined, behind and offset
//   variance        green = better, red = worse, always with its sign; absolute as bars, relative as pins
// The axis of a variance row is drawn in the style of what it is measured against (outlined for PL, grey for PY).
// Columns and variance bars of one chart share one scale, so a variance bar can be held against the columns.

export const INK = { ac: '#404040', py: '#A6A6A6', good: '#7FA400', bad: '#E3170A', text: '#18212B', muted: '#5B6673' };
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const PCT_CAP = 100;           // a relative variance beyond this is drawn at the cap, with an arrow head
const MINUS = '\u2212';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Money is shown in million IQD, units in thousands: the page sets which before it draws.
// The number of decimals follows the largest value of the chart. A count (visits, customers) is written as it is, with no decimals,
// and a rate (visits per rep and day) with one, whatever the largest value.
let SCALE = 1e6, FIXED = null;
export const setMeasure = (measure) => { SCALE = measure === 'units' ? 1e3 : measure === 'count' || measure === 'rate' ? 1 : 1e6; FIXED = measure === 'count' ? 0 : measure === 'rate' ? 1 : null; };
export const decimalsFor = (max) => { if (FIXED !== null) return FIXED; const m = Math.abs(max) / SCALE; return m >= 100 ? 0 : m >= 10 ? 1 : 2; };
export function num(iqd, dec = 0) {
  if (iqd == null || !Number.isFinite(iqd)) return '';
  const v = iqd / SCALE;
  const text = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  return (v < 0 && Number(text.replace(/,/g, '')) !== 0 ? MINUS : '') + text;
}
// A figure that is not nothing is never written as 0. Where the decimals of a chart would hide a small amount, more are taken,
// up to two; less than that reads "<0.01". Used where small amounts matter: expired units among a large stock.
export function numSome(iqd, dec = 0) {
  if (iqd == null || !Number.isFinite(iqd) || Math.abs(iqd) < 1e-6) return num(iqd, dec);
  for (let d = dec; d <= 2; d++) { const text = num(iqd, d); if (/[1-9]/.test(text)) return text; }
  return (iqd < 0 ? MINUS : '') + '<0.01';
}
export function signed(iqd, dec = 0) {
  if (iqd == null || !Number.isFinite(iqd)) return '';
  const text = num(Math.abs(iqd), dec);
  if (Number(text.replace(/,/g, '')) === 0) return text;
  return (iqd > 0 ? '+' : MINUS) + text;
}
export function pct(p) {
  if (p == null || !Number.isFinite(p)) return '';
  const a = Math.abs(p);
  if (a >= 999.5) return p > 0 ? '>999' : `<${MINUS}999`;
  const text = a >= 9.95 ? a.toFixed(0) : a.toFixed(1);
  if (Number(text) === 0) return '0';
  return (p > 0 ? '+' : MINUS) + text;
}
export const variance = (ac, ref) => (ac == null || ref == null ? null : ac - ref);
export const variancePct = (ac, ref) => (ac == null || ref == null || !(ref > 0) ? null : (ac - ref) / ref * 100);
const tone = (v) => (v >= 0 ? INK.good : INK.bad);

const refMark = (cmp, x, y, w, h) => (cmp === 'PL'
  ? `<rect x="${(x + 0.75).toFixed(1)}" y="${(y + 0.75).toFixed(1)}" width="${Math.max(w - 1.5, 0.5).toFixed(1)}" height="${Math.max(h - 1.5, 0.5).toFixed(1)}" fill="#fff" stroke="${INK.ac}" stroke-width="1.5"/>`
  : `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${Math.max(h, 0.5).toFixed(1)}" fill="${INK.py}"/>`);
const refAxis = (cmp, x1, x2, y) => (cmp === 'PL'
  ? `<line x1="${x1}" x2="${x2}" y1="${y - 1.5}" y2="${y - 1.5}" stroke="${INK.ac}" stroke-width="1"/><line x1="${x1}" x2="${x2}" y1="${y + 1.5}" y2="${y + 1.5}" stroke="${INK.ac}" stroke-width="1"/>`
  : `<line x1="${x1}" x2="${x2}" y1="${y}" y2="${y}" stroke="${INK.py}" stroke-width="3"/>`);

// ------------------------------------------------------------------ months: columns, with two variance rows above

// Under the months: against the plan, a row with the sales of all products (the columns count only products with a target);
// then the quarters, each with the sum of its months. On a phone everything is drawn larger and the chart scrolls sideways.
export const quarterName = (q) => `Q${q.q}${q.future || q.whole ? '' : ` (${q.from === q.to ? MONTHS[q.from - 1] : `${MONTHS[q.from - 1]}\u2013${MONTHS[q.to - 1]}`})`}`;

// view.words (optional) names the page's figures: { title, all: the two words beside the row under the months, allName,
// to: the word before the day of a month that is not complete, notYet: what a month without a figure is called }.
// view.showAll (optional) says whether the row under the months is drawn; view.noQuarters leaves the quarters out: a stock
// is a level, and levels are not added up over months.
export function timeChart(view, width) {
  const cmp = view.cmp, ms = view.months, big = width < 520, noQ = Boolean(view.noQuarters);
  const words = { title: 'Net sales', all: ['all', 'products'], allName: 'All products', to: 'to', notYet: 'not yet', ...(view.words ?? {}) };
  const CH = big ? 7.4 : 6.2, LAB = big ? 17 : 15;                       // width of a figure's character, height of a row of figures
  const L = 58, R = 12, plotW = Math.max(width - L - R, 12 * (big ? 58 : 42)), W = L + plotW + R;
  const cw = plotW / 12, bw = Math.min(cw * 0.46, 34), shift = bw * 0.42;
  const vals = ms.flatMap((m) => [m.ac ?? 0, m.ref ?? 0]);
  const maxV = Math.max(1, ...vals), minV = Math.min(0, ...vals);
  const MAIN = 150, s = MAIN / (maxV - minV), dec = decimalsFor(Math.max(maxV, -minV));
  const d = ms.map((m) => variance(m.ac, m.ref)), p = ms.map((m) => variancePct(m.ac, m.ref));
  const have = d.some((v) => v !== null), havePct = p.some((v) => v !== null);
  const posD = Math.max(0, ...d.map((v) => v ?? 0)) * s, negD = Math.max(0, ...d.map((v) => -(v ?? 0))) * s;
  const ps = 0.36, clampP = (v) => Math.max(-PCT_CAP, Math.min(PCT_CAP, v));
  const posP = Math.max(0, ...p.map((v) => clampP(v ?? 0))) * ps, negP = Math.max(0, ...p.map((v) => -clampP(v ?? 0))) * ps;
  let y = 4, base3 = 0, base2 = 0;
  if (havePct) { base3 = y + LAB + posP; y = base3 + negP + LAB + 4; }
  if (have) { base2 = y + LAB + posD; y = base2 + negD + LAB + 6; }
  const top = y + LAB, base = top + maxV * s, foot = base + (-minV) * s;
  const ly = foot + (minV < 0 ? LAB : 0) + LAB;                           // the month names
  const showAll = view.showAll ?? (cmp === 'PL' && view.hasPL);           // against last year the columns already are all products
  const yAll = ly + (big ? 34 : 30);
  const yQ = (showAll ? yAll : ly + 14) + 13;                             // the line that brackets a quarter
  const q1 = yQ + LAB + 1, q2 = q1 + LAB - 1;
  const H = noQ ? (showAll ? yAll : ly + 14) + 8 : (showAll ? q2 : q1) + 9;
  const o = [];
  const text = (x, yy, t, extra = '') => `<text x="${x.toFixed(1)}" y="${yy.toFixed(1)}" ${extra}>${esc(t)}</text>`;

  for (const m of view.picks) o.push(`<rect class="picked" x="${(L + cw * (m - 1)).toFixed(1)}" y="0" width="${(cw + 0.5).toFixed(1)}" height="${H}" fill="#EEF1F4"/>`);     // the chosen months
  if (havePct) { o.push(refAxis(cmp, L, L + plotW, base3)); o.push(text(L - 8, base3 + 4, `\u0394${cmp}%`, 'text-anchor="end" class="tier"')); }
  if (have) { o.push(refAxis(cmp, L, L + plotW, base2)); o.push(text(L - 8, base2 + 4, `\u0394${cmp}`, 'text-anchor="end" class="tier"')); }
  if (showAll) { o.push(text(L - 8, yAll - 6, words.all[0], 'text-anchor="end" class="tier"')); o.push(text(L - 8, yAll + 6, words.all[1], 'text-anchor="end" class="tier"')); }

  ms.forEach((m, i) => {
    const cx = L + cw * (i + 0.5), xa = cx - bw / 2 + shift / 2, xr = cx - bw / 2 - shift / 2;
    const col = (v) => (v >= 0 ? [base - v * s, v * s] : [base, -v * s]);
    if (m.ref !== null) { const [yy, h] = col(m.ref); o.push(refMark(cmp, xr, yy, bw, h)); }
    if (m.ac !== null) {
      const [yy, h] = col(m.ac);
      o.push(`<rect x="${xa.toFixed(1)}" y="${yy.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(h, 0.5).toFixed(1)}" fill="${INK.ac}"/>`);
      // the figure sits above its column; where the plan or last-year column behind it is taller, it goes inside the column instead
      const label = num(m.ac, dec), inside = m.ref !== null && m.ref > m.ac && m.ac > 0 && h >= LAB + 3 && bw >= CH * label.length + 2;
      o.push(text(xa + bw / 2, inside ? yy + LAB - 2 : (m.ac >= 0 ? yy - 4 : yy + h + LAB - 4), label, `text-anchor="middle" class="val${inside ? ' in' : ''}"`));
    } else if (m.ref !== null) {
      const [yy] = col(m.ref);
      o.push(text(xr + bw / 2, yy - 4, num(m.ref, dec), 'text-anchor="middle" class="val soft"'));
    }
    if (d[i] !== null) {
      const h = Math.abs(d[i]) * s, w = bw * 0.9, up = d[i] >= 0;
      o.push(`<rect x="${(cx - w / 2).toFixed(1)}" y="${(up ? base2 - h : base2).toFixed(1)}" width="${w.toFixed(1)}" height="${Math.max(h, 0.5).toFixed(1)}" fill="${tone(d[i])}"/>`);
      o.push(text(cx, up ? base2 - h - 4 : base2 + h + LAB - 4, signed(d[i], dec), 'text-anchor="middle" class="val"'));
    }
    if (p[i] !== null) {
      const v = clampP(p[i]), h = Math.abs(v) * ps, up = v >= 0, end = up ? base3 - h : base3 + h, over = Math.abs(p[i]) > PCT_CAP;
      o.push(`<line x1="${cx.toFixed(1)}" x2="${cx.toFixed(1)}" y1="${base3}" y2="${end.toFixed(1)}" stroke="${tone(v)}" stroke-width="3"/>`);
      o.push(over
        ? `<path d="M${cx - 5} ${end + (up ? 5 : -5)} L${cx} ${end + (up ? -4 : 4)} L${cx + 5} ${end + (up ? 5 : -5)} Z" fill="${INK.ac}"/>`
        : `<rect x="${(cx - 3.5).toFixed(1)}" y="${(end - 3.5).toFixed(1)}" width="7" height="7" fill="${INK.ac}"/>`);
      o.push(text(cx, up ? end - 7 : end + LAB - 1, pct(p[i]), 'text-anchor="middle" class="val"'));
    }
    o.push(text(cx, ly, MONTHS[i], `text-anchor="middle" class="cat${view.picks.includes(m.m) ? ' on' : ''}"`));
    if (m.partial) o.push(text(cx, ly + (big ? 13 : 12), `${words.to} ${view.tdDay}`, 'text-anchor="middle" class="cat soft small"'));
    if (showAll && m.all !== null) o.push(text(cx, yAll, num(m.all, dec), 'text-anchor="middle" class="val soft"'));
  });
  o.push(`<line x1="${L}" x2="${L + plotW}" y1="${base}" y2="${base}" stroke="${INK.ac}" stroke-width="1"/>`);

  view.quarters.forEach((q) => {     // a bracket under its three months, the name and the sum of the months that have begun
    const x1 = L + cw * (q.q * 3 - 3) + 5, x2 = L + cw * q.q * 3 - 5, cx = (x1 + x2) / 2;
    o.push(`<path d="M${x1.toFixed(1)} ${yQ - 4} V${yQ} H${x2.toFixed(1)} V${yQ - 4}" fill="none" stroke="${INK.muted}" stroke-width="1"/>`);
    const figure = q.ac !== null ? num(q.ac, dec) : (q.ref !== null ? `${cmp} ${num(q.ref, dec)}` : '');
    o.push(`<text x="${cx.toFixed(1)}" y="${q1}" text-anchor="middle" class="cat${view.quartersPicked[q.q - 1] ? ' on' : ''}">${esc(quarterName(q))}<tspan dx="8" class="${q.ac !== null ? 'sum' : 'soft'}">${esc(figure)}</tspan></text>`);
    if (showAll && q.all !== null) o.push(text(cx, q2, `all ${num(q.all, dec)}`, 'text-anchor="middle" class="val soft"'));
  });

  // a month that has begun and has no target has nothing to wait for; with nothing to compare with (cmp 'NO') there is no second line
  const tipOf = (title, x, dv, pv) => [title,
    x.ac !== null ? `AC  ${num(x.ac, dec)}` : (x.noTarget && !x.future ? '' : `AC  ${words.notYet}`),
    x.ref !== null ? `${cmp}  ${num(x.ref, dec)}` : (x.noTarget ? 'PL  no target' : (cmp === 'NO' ? '' : `${cmp}  none`)),
    dv !== null ? `\u0394${cmp}  ${signed(dv, dec)}${pv !== null ? `  (${pct(pv)}%)` : ''}` : '',
    showAll && x.all !== null ? `${words.allName}  ${num(x.all, dec)}` : '', ...(x.tips ?? [])].filter(Boolean).join('\n');
  ms.forEach((m, i) => {     // one wide target per month: hover or focus shows the figures, a click picks the month
    const tip = tipOf(`${MONTHS[i]} ${view.year}${m.partial ? ` (${words.to} day ${view.tdDay})` : ''}`, m, d[i], p[i]);
    o.push(`<rect class="hit" x="${(L + cw * i).toFixed(1)}" y="0" width="${cw.toFixed(1)}" height="${noQ ? H : yQ - 8}" fill="transparent" data-tip="${esc(tip)}"${m.future ? '' : ` data-act="month" data-key="${m.m}" tabindex="0" role="button"`} aria-label="${esc(tip.replace(/\n/g, ', '))}"/>`);
  });
  view.quarters.forEach((q) => {     // and one per quarter, under its months
    const tip = tipOf(`${quarterName(q)} ${view.year}${q.partial ? ` (${MONTHS[view.partialM - 1]} to day ${view.tdDay})` : ''}`, q, variance(q.ac, q.ref), variancePct(q.ac, q.ref));
    o.push(`<rect class="hit" x="${(L + cw * (q.q * 3 - 3)).toFixed(1)}" y="${yQ - 8}" width="${(cw * 3).toFixed(1)}" height="${H - yQ + 8}" fill="transparent" data-tip="${esc(tip)}"${q.future ? '' : ` data-act="quarter" data-key="${q.q}" tabindex="0" role="button"`} aria-label="${esc(tip.replace(/\n/g, ', '))}"/>`);
  });
  return `<svg class="ibcs${big ? ' big' : ''}" viewBox="0 0 ${W.toFixed(0)} ${H.toFixed(0)}" width="${W.toFixed(0)}" height="${H.toFixed(0)}" role="img" aria-label="${esc(words.title)} by month${noQ ? '' : ' and quarter'}, ${view.year}${cmp === 'NO' ? '' : `, AC against ${cmp}`}">${o.join('')}</svg>`;
}

// ------------------------------------------------------------------ a breakdown: horizontal bars, variance beside them

// part: { rows, other }. "other" (the rows below the largest ones, taken together) is written as numbers only:
// drawn to scale it would dwarf every bar above it.
// Wide (a computer): name | AC over PL or PY | variance bars | variance % as pins, bars and variance bars on one scale.
// Narrow (a phone): the name on its own line, then AC over PL or PY, and the two variances as numbers.
export function barChart(dim, part, view, width) {
  const cmp = view.cmp, k = cmp.toLowerCase(), rows = part.rows, all = part.other ? [...rows, part.other] : rows;
  if (!all.length) return '<p class="none">Nothing to show for this choice.</p>';
  const wide = width >= 480, GAP = wide ? 16 : 8;
  const d = all.map((r) => variance(r.ac, r.ref)), p = all.map((r) => variancePct(r.ac, r.ref));
  const hasRef = all.some((r) => r.ref !== null || r.noTarget);
  const NT = 'no target';
  const maxV = Math.max(1, ...rows.flatMap((r) => [r.ac ?? 0, r.ref ?? 0])), minV = Math.min(0, ...rows.map((r) => r.ac ?? 0));
  const dRows = d.slice(0, rows.length), pRows = p.slice(0, rows.length);
  const posD = Math.max(0, ...dRows.map((v) => v ?? 0)), negD = Math.max(0, ...dRows.map((v) => -(v ?? 0)));
  const dec = decimalsFor(Math.max(maxV, -minV));
  const textW = (t) => 6 + (wide ? 6.3 : 7.4) * t.length;       // a phone draws its figures larger
  const VAL = Math.max(...all.map((r) => textW(num(r.ac, dec))));
  const DLpos = Math.max(0, ...d.map((v) => (v !== null && v >= 0 ? textW(signed(v, dec)) : 0)), all.some((r) => r.noTarget) ? textW(NT) : 0);
  const DLneg = Math.max(0, ...d.map((v) => (v !== null && v < 0 ? textW(signed(v, dec)) : 0)));
  const labW = wide ? Math.round(Math.max(96, Math.min(width >= 760 ? 300 : 220, width * 0.3))) : 0;
  const avail = width - labW;
  let acW = avail, dvW = 0, dpW = 0, s;
  if (!hasRef) s = (acW - VAL) / (maxV - minV);
  else if (wide) {            // the room is shared so that sales bars and variance bars get the same, largest possible scale
    dpW = Math.round(Math.max(96, Math.min(130, avail * 0.2)));
    const room = avail - dpW - 2 * GAP;
    s = (room - VAL - DLpos - DLneg) / (maxV - minV + posD + negD);
    acW = Math.round((maxV - minV) * Math.max(s, 0) + VAL); dvW = room - acW;
  } else {
    dpW = 46; dvW = Math.round(Math.max(DLpos, DLneg) + 12);
    acW = avail - dvW - dpW - 2 * GAP; s = (acW - VAL) / (maxV - minV);
  }
  s = Math.max(0, s);
  const acBase = Math.round(-minV * s), dvBase = Math.round(DLneg + negD * s);
  const clampP = (v) => Math.max(-PCT_CAP, Math.min(PCT_CAP, v));
  const posP = Math.max(0, ...pRows.map((v) => clampP(v ?? 0))), negP = Math.max(0, ...pRows.map((v) => -clampP(v ?? 0)));
  const PLAB = 38, ps = wide && posP + negP > 0 ? (dpW - (posP > 0 ? PLAB : 0) - (negP > 0 ? PLAB : 0)) / (posP + negP) : 0;
  const dpBase = Math.round((negP > 0 ? PLAB : 0) + negP * ps);
  const anySel = rows.some((r) => r.selected);
  const sq = (v) => (Math.abs(v) < 1e-9 ? '' : `<i class="sq" style="background:${tone(v)}"></i>`);

  const head = '<div class="bars-head" aria-hidden="true">' + (wide ? `<span style="width:${labW}px"></span>` : '') + `<span style="width:${acW}px">AC${hasRef ? ` \u00b7 ${cmp}` : ''}</span>`
    + (!hasRef ? '' : wide
      ? `<span style="width:${dvW}px;margin-left:${GAP}px;padding-left:${Math.max(dvBase - 10, 0)}px">\u0394${cmp}</span><span style="width:${dpW}px;margin-left:${GAP}px;padding-left:${Math.max(dpBase - 14, 0)}px">\u0394${cmp}%</span>`
      : `<span style="width:${dvW}px;margin-left:${GAP}px;text-align:right">\u0394${cmp}</span><span style="width:${dpW}px;margin-left:${GAP}px;text-align:right">\u0394${cmp}%</span>`) + '</div>';

  const body = all.map((r, i) => {
    const bare = r.key === null;                               // numbers only
    const acPx = bare ? 0 : Math.abs(r.ac) * s, acX = r.ac >= 0 ? acBase : acBase - acPx;
    const refPx = bare ? 0 : (r.ref ?? 0) * s;
    const v = d[i], q = p[i];
    const tip = [r.label + (r.sub ? ` \u00b7 ${r.sub}` : ''), `AC  ${num(r.ac, dec)}`, r.ref !== null ? `${cmp}  ${num(r.ref, dec)}` : (r.noTarget ? 'PL  no target' : ''),
      v !== null ? `\u0394${cmp}  ${signed(v, dec)}${q !== null ? `  (${pct(q)}%)` : ''}` : ''].filter(Boolean).join('\n');
    let cells = `<span class="cell" style="width:${acW}px">`
      + (!bare && r.ref !== null ? `<i class="ref ${k}" style="left:${acBase}px;width:${Math.max(refPx, 1).toFixed(1)}px"></i>` : '')
      + (bare ? '' : `<i class="ac" style="left:${acX.toFixed(1)}px;width:${Math.max(acPx, 1).toFixed(1)}px"></i>`)
      + `<b style="left:${(bare ? acBase : Math.max(acBase + (r.ac >= 0 ? acPx : 0), acBase + refPx) + 6).toFixed(1)}px">${num(r.ac, dec)}</b>`
      + (minV < 0 ? `<i class="axis" style="left:${acBase}px"></i>` : '') + '</span>';
    if (hasRef && !wide) {
      cells += `<span class="cell num" style="width:${dvW}px;margin-left:${GAP}px"><b${r.noTarget ? ' class="nt"' : ''}>${r.noTarget ? NT : v === null ? '' : sq(v) + signed(v, dec)}</b></span>`
        + `<span class="cell num" style="width:${dpW}px;margin-left:${GAP}px"><b>${q === null ? '' : pct(q)}</b></span>`;
    } else if (hasRef) {
      const px = bare ? 0 : Math.abs(v ?? 0) * s;
      cells += `<span class="cell" style="width:${dvW}px;margin-left:${GAP}px"><i class="axis ${k}" style="left:${dvBase}px"></i>`
        + (r.noTarget ? `<b class="nt" style="left:${dvBase + 6}px">${NT}</b>` : '')
        + (v === null ? '' : (bare ? '' : `<i class="dv" style="left:${(v >= 0 ? dvBase : dvBase - px).toFixed(1)}px;width:${Math.max(px, 1).toFixed(1)}px;background:${tone(v)}"></i>`)
          + (v >= 0 ? `<b style="left:${(dvBase + px + 6).toFixed(1)}px">${signed(v, dec)}</b>` : `<b style="right:${(dvW - dvBase + px + 6).toFixed(1)}px">${signed(v, dec)}</b>`)) + '</span>';
      const c = q === null ? 0 : clampP(q), px2 = bare ? 0 : Math.abs(c) * ps, over = q !== null && Math.abs(q) > PCT_CAP;
      cells += `<span class="cell" style="width:${dpW}px;margin-left:${GAP}px"><i class="axis ${k}" style="left:${dpBase}px"></i>`
        + (q === null ? '' : (bare ? '' : `<i class="pin" style="left:${(c >= 0 ? dpBase : dpBase - px2).toFixed(1)}px;width:${Math.max(px2, 1).toFixed(1)}px;background:${tone(c)}"></i>`
          + `<i class="pinhead${over ? ' over' : ''}${c < 0 ? ' neg' : ''}" style="left:${(dpBase + (c >= 0 ? px2 : -px2) - 3.5).toFixed(1)}px"></i>`)
          + (c >= 0 ? `<b style="left:${(dpBase + px2 + 9).toFixed(1)}px">${pct(q)}</b>` : `<b style="right:${(dpW - dpBase + px2 + 9).toFixed(1)}px">${pct(q)}</b>`)) + '</span>';
    }
    const inner = wide
      ? `<span class="lab" style="width:${labW}px"><span dir="auto">${esc(r.label)}</span></span>${cells}`
      : `<span class="lab2" dir="auto">${esc(r.label)}</span><span class="line">${cells}</span>`;
    const cls = `bar-row${wide ? '' : ' two'}${r.selected ? ' on' : ''}${anySel && !r.selected ? ' dim' : ''}`;
    return bare
      ? `<div class="${cls} rest" data-tip="${esc(tip)}">${inner}</div>`
      : `<button type="button" class="${cls}" data-act="${dim}" data-key="${esc(r.key)}" data-tip="${esc(tip)}" aria-pressed="${r.selected}" aria-label="${esc(tip.replace(/\n/g, ', '))}">${inner}</button>`;
  }).join('');
  return `<div class="bars" style="width:${width}px">${head}${body}</div>`;
}

// ------------------------------------------------------------------ a breakdown of a stock: bars, what goes out, and the cover

// Months of cover, with one decimal.
export const months1 = (c) => (c == null || !Number.isFinite(c) ? '' : c >= 99.95 ? '>99' : c.toFixed(1));
const COVER_CAP = 12;          // a cover beyond this many months is drawn at the cap, with an arrow head

// The expiry flag of a stock: a mark, a word and, where something is at risk, its units. The mark has its own shape for each flag,
// so the colour never stands alone. [the full name, the short one]
// one word for a flag wherever it is shown: the strip, the rows, the key and the list of batches
export const FLAG_WORDS = { expired: ['Expired', 'Expired'], near: ['Under 3 months', 'Under 3 months'], ok: ['Not at risk', 'Not at risk'], none: ['No expiry date', 'No expiry date'] };
const FLAG_MARK = {
  expired: '<circle cx="7" cy="7" r="6.5" fill="#E3170A"/><path d="M4.4 4.4l5.2 5.2M9.6 4.4l-5.2 5.2" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>',
  near: '<path d="M7 1L13.4 12.6H0.6Z" fill="#FBB315" stroke="#8A6200" stroke-width="0.8" stroke-linejoin="round"/><path d="M7 5v3.6" stroke="#18212B" stroke-width="1.6" stroke-linecap="round"/><circle cx="7" cy="10.6" r="0.95" fill="#18212B"/>',
  ok: '<circle cx="7" cy="7" r="6.5" fill="#7FA400"/><path d="M3.9 7.3l2.2 2.2 4.1-4.6" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  none: '<circle cx="7" cy="7" r="5.6" fill="none" stroke="#8A939E" stroke-width="1.6"/><path d="M4.6 7h4.8" stroke="#8A939E" stroke-width="1.6" stroke-linecap="round"/>',
};
export const flagMark = (flag) => (FLAG_MARK[flag] ? `<svg class="fm" viewBox="0 0 14 14" width="14" height="14" aria-hidden="true">${FLAG_MARK[flag]}</svg>` : '');
// The units a flag speaks of: what is expired, or what expires within three months. The other two flags carry no figure.
export const flagUnits = (r) => (r.flag === 'expired' ? r.risk.expired : r.flag === 'near' ? r.risk.near : null);
const SPLIT = [['expired', 'fx'], ['near', 'fn'], ['ok', ''], ['none', 'f0']];

// part: { rows, other, older }, each row { ac: the stock, rate: the units going out per month, cover: months, or noOut: stock and nothing going out,
//   flag and risk: the expiry flag of an office stock and its units in the four flags }.
// Wide: name | the flag | the stock as a bar, split by expiry | going out per month, a figure | the cover as a pin on a scale of twelve months.
// Narrow: the name and the flag on one line, then the bar and the two figures.
// Where nothing is known to go out (view.rowsHaveOut is false) the last two columns are left out.
// older: company lines that the depot list shown does not hold, at their own latest list: figures only, with that list's date.
export function stockBars(dim, part, view, width) {
  const rows = part.rows, all = part.other ? [...rows, part.other] : rows, older = part.older ?? [];
  if (!all.length && !older.length) return '<p class="none">Nothing to show for this choice.</p>';
  const wide = width >= 480, roomy = width >= 760, GAP = wide ? 16 : 8;
  const flows = Boolean(view.rowsHaveOut), flagged = Boolean(view.flagged);
  const none = view.words?.noOut ?? 'nothing out';
  const maxV = Math.max(1, ...rows.map((r) => r.ac ?? 0)), minV = Math.min(0, ...rows.map((r) => r.ac ?? 0));
  const dec = decimalsFor(Math.max(maxV, -minV, ...older.map((r) => Math.abs(r.ac ?? 0))));
  const textW = (t) => 6 + (wide ? 6.3 : 7.4) * t.length;       // a phone draws its figures larger
  const coverText = (r) => (r.cover !== null ? months1(r.cover) : r.noOut ? none : '');
  const every = [...all, ...older];
  const VAL = Math.max(...every.map((r) => textW(numSome(r.ac, dec))));
  const rateW = flows ? Math.round(Math.max(textW('per month') - 6, ...every.map((r) => textW(numSome(r.rate, dec))))) : 0;
  const labW = wide ? Math.round(Math.max(96, Math.min(roomy ? 300 : 220, width * 0.3))) : 0;
  // the flag: its mark, on a roomy page its word, and the units at risk
  const flagText = (r) => { const u = flagUnits(r); return [roomy || !wide ? FLAG_WORDS[r.flag][1] : '', u === null ? '' : numSome(u, dec)].filter(Boolean).join(' '); };
  const flagW = flagged && wide ? Math.round(Math.max(textW('expiry'), ...all.map((r) => (r.flag ? 18 + textW(flagText(r)) : 0)))) : 0;
  const avail = width - labW - (flagW ? flagW + GAP : 0);
  const coverW = !flows ? 0 : wide ? Math.round(Math.max(120, Math.min(180, avail * 0.26))) : Math.round(Math.max(textW('cover') - 6, ...every.map((r) => textW(coverText(r)))));
  const acW = flows ? avail - rateW - coverW - 2 * GAP : avail;
  const s = Math.max(0, (acW - VAL) / (maxV - minV));
  const acBase = Math.round(-minV * s);
  const NUMW = 40, cs = wide && flows ? (coverW - NUMW) / COVER_CAP : 0;
  const anySel = rows.some((r) => r.selected) || older.some((r) => r.selected);

  const head = '<div class="bars-head" aria-hidden="true">' + (wide ? `<span style="width:${labW}px"></span>` : '') + (flagW ? `<span style="width:${flagW}px;margin-right:${GAP}px">expiry</span>` : '')
    + `<span style="width:${acW}px">AC</span>`
    + (flows ? `<span style="width:${rateW}px;margin-left:${GAP}px;text-align:right">per month</span>`
      + `<span style="width:${coverW}px;margin-left:${GAP}px${wide ? '' : ';text-align:right'}">cover${wide ? ', months' : ''}</span>` : '') + '</div>';

  // the stock as a bar: one piece, or split into what is expired, what expires within three months, what is not at risk and what has no date
  const bar = (r, x, px) => {
    const parts = flagged && r.risk && (r.ac ?? 0) > 0 && SPLIT.every(([f]) => r.risk[f] >= 0) ? SPLIT.map(([f, cls]) => [cls, r.risk[f] / r.ac * px, f]).filter(([, w]) => w > 0) : null;
    if (!parts || parts.length < 2) {
      const cls = parts ? parts[0][0] : '';
      return `<i class="ac${cls ? ` ${cls}` : ''}" style="left:${x.toFixed(1)}px;width:${Math.max(px, 1).toFixed(1)}px"></i>`;
    }
    // what is at risk stays visible however small its share: at least two pixels, taken from the largest piece
    const widths = parts.map(([, w, f]) => (f === 'expired' || f === 'near' ? Math.max(w, 2) : w));
    const big = widths.indexOf(Math.max(...widths)); widths[big] = Math.max(1, widths[big] - (widths.reduce((a, w) => a + w, 0) - px));
    let at = x;
    return parts.map(([cls], i) => { const w = widths[i], piece = `<i class="ac${cls ? ` ${cls}` : ''}" style="left:${at.toFixed(1)}px;width:${Math.max(w - (i < parts.length - 1 ? 1 : 0), 1).toFixed(1)}px"></i>`; at += w; return piece; }).join('');
  };
  const flagCell = (r) => (r.flag ? `<span class="flag f-${r.flag}">${flagMark(r.flag)}<span>${esc(flagText(r))}</span></span>` : '');
  const riskLines = (r) => (flagged && r.risk ? SPLIT.map(([f]) => (Math.abs(r.risk[f]) > 1e-9 ? `${FLAG_WORDS[f][0]}  ${numSome(r.risk[f], dec)}` : '')) : []);

  const line = (r, kind) => {
    const bare = r.key === null || kind === 'older';             // numbers only
    const acPx = bare ? 0 : Math.abs(r.ac ?? 0) * s, acX = (r.ac ?? 0) >= 0 ? acBase : acBase - acPx;
    const cover = coverText(r);
    const tip = [r.label + (r.sub ? ` \u00b7 ${r.sub}` : ''),
      kind === 'older' ? `List of ${r.date.d} ${MONTHS[r.date.m - 1]} ${r.date.y} \u00b7 ${r.depots} ${r.depots === 1 ? 'depot' : 'depots'} \u00b7 not on the list shown` : '',
      `AC  ${numSome(r.ac, dec)}`, ...riskLines(r),
      r.rate !== null && r.rate !== undefined ? `Going out per month  ${numSome(r.rate, dec)}${kind === 'older' && r.window?.length ? ` (average of ${MONTHS[r.window[0].m - 1]}\u2013${MONTHS[r.window.at(-1).m - 1]} ${r.window.at(-1).y})` : ''}` : '',
      r.cover !== null && r.cover !== undefined ? `Cover  ${months1(r.cover)} months` : r.noOut ? `Cover  none: ${none} in the three months` : ''].filter(Boolean).join('\n');
    let cells = `<span class="cell" style="width:${acW}px">`
      + (bare ? '' : bar(r, acX, acPx))
      + `<b style="left:${(bare ? acBase : acBase + ((r.ac ?? 0) >= 0 ? acPx : 0) + 6).toFixed(1)}px">${numSome(r.ac, dec)}</b>`
      + (minV < 0 ? `<i class="axis" style="left:${acBase}px"></i>` : '') + '</span>';
    if (flows) {
      cells += `<span class="cell num" style="width:${rateW}px;margin-left:${GAP}px"><b>${numSome(r.rate, dec)}</b></span>`;
      if (!wide) cells += `<span class="cell num" style="width:${coverW}px;margin-left:${GAP}px"><b${r.noOut ? ' class="nt"' : ''}>${cover}</b></span>`;
      else {
        const over = r.cover !== null && r.cover > COVER_CAP, px = bare || r.cover === null ? 0 : Math.min(r.cover, COVER_CAP) * cs;
        cells += `<span class="cell" style="width:${coverW}px;margin-left:${GAP}px"><i class="axis" style="left:0"></i>`
          + (r.cover === null ? (r.noOut ? `<b class="nt" style="left:7px">${none}</b>` : '')
            : (bare ? '' : `<i class="pin" style="left:0;width:${Math.max(px, 1).toFixed(1)}px;background:${INK.ac}"></i><i class="pinhead${over ? ' over' : ''}" style="left:${(px - 3.5).toFixed(1)}px"></i>`)
              + `<b style="left:${(px + 9).toFixed(1)}px">${cover}</b>`) + '</span>';
      }
    }
    const name = kind === 'older' ? `<span dir="auto">${esc(r.label)}</span><small> \u00b7 list of ${r.date.d} ${MONTHS[r.date.m - 1]} ${r.date.y}</small>` : `<span dir="auto">${esc(r.label)}</span>`;
    const inner = wide
      ? `<span class="lab" style="width:${labW}px">${kind === 'older' ? `<span>${name}</span>` : name}</span>${flagW ? `<span class="flagcell" style="width:${flagW}px;margin-right:${GAP}px">${flagCell(r)}</span>` : ''}${cells}`
      : `<span class="lab2 fl"><span class="nm">${name}</span>${flagged ? flagCell(r) : ''}</span><span class="line">${cells}</span>`;
    const cls = `bar-row${wide ? '' : ' two'}${r.selected ? ' on' : ''}${anySel && !r.selected ? ' dim' : ''}${kind === 'older' ? ' old' : ''}`;
    return r.key === null
      ? `<div class="${cls} rest" data-tip="${esc(tip)}">${inner}</div>`
      : `<button type="button" class="${cls}" data-act="${dim}" data-key="${esc(r.key)}" data-tip="${esc(tip)}" aria-pressed="${r.selected}" aria-label="${esc(tip.replace(/\n/g, ', '))}">${inner}</button>`;
  };
  const body = all.map((r) => line(r, 'row')).join('');
  const old = older.length ? `<div class="bars-sub">Not on the list shown \u00b7 at their own latest list, outside the figures above</div>${older.map((r) => line(r, 'older')).join('')}` : '';
  return `<div class="bars" style="width:${width}px">${all.length ? head + body : ''}${old}</div>`;
}
