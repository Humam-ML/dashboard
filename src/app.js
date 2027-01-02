// Qimma dashboard: the Sales page, the SVT page (./?page=svt), the Liquidation page (./?page=liquidation), the Stock page (./?page=stock),
// the Visits page (./?page=visits) and the QBR page (./?page=qbr).
// A page holds no data of its own. A person signs in with their hub login (the same sign-in, on the same site address),
// the hub hands out a short-lived link to the summary file in that person's own data folder, and everything is worked out
// in the browser from that one file. So nobody can see more here than their data folder already holds.
//
// Speed: the tab keeps the figures of every page, so going from one page to another loads nothing and draws at once. The page
// that is open is read first, the others behind it. Nothing is kept on the device: a reload or a new tab reads from the hub again.
// While a tab stays open the page asks the hub now and then when the person's file was written (the data is refreshed during the
// day), and reads the file again only when the hub names another one than the tab holds.
import { SUPABASE_URL, SUPABASE_KEY, HUB_URL, DATA_FUNCTION } from '../config.js';
import { DIMS, PAGE_ROWS, buildModel, computeView, monthsOfQuarter, salesOptions, toggleMonth, toggleQuarter } from './model.js?v=20270102a';
import { renderDashboard, wire } from './render.js?v=20270102a';
import { SVT_DIMS, buildSvtModel, computeSvtView, svtOptions } from './svt.js?v=20270102a';
import { renderSvt } from './render-svt.js?v=20270102a';
import { QBR_DIMS, buildActivityModel, buildQbrModel, computeQbrView, qbrOpens, qbrOptions } from './qbr.js?v=20270102a';
import { renderQbr } from './render-qbr.js?v=20270102a';
import { LIQ_DIMS, buildLiqModel, computeLiqView, liqOptions } from './liquidation.js?v=20270102a';
import { renderLiquidation } from './render-liq.js?v=20270102a';
import { FLAG_BUCKETS, STOCK_DIMS, buildStockModel, computeStockView, stockOptions } from './stock.js?v=20270102a';
import { renderStock } from './render-stock.js?v=20270102a';
import { MEASURES, VISIT_DIMS, buildVisitsModel, computeVisitsView, visitOptions } from './visits.js?v=20270102a';
import { renderVisits } from './render-visits.js?v=20270102a';
import { esc } from './charts.js?v=20270102a';
import { mountFilter } from './filter.js?v=20270102a';

const root = document.getElementById('page');
const whoBox = document.getElementById('who');
const statusBox = document.getElementById('status');
const menu = document.querySelector('nav.pages');
const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);
const SAMPLE = LOCAL && new URLSearchParams(location.search).has('sample');   // made-up figures, on a developer's own computer only
// Each page has its own model and its own drawing, and reads one summary file of the person's data folder: the file of its own
// name, or the one named in file (the SVT page reads the sales file, which is then read once for the two pages).
// cmp is what a page opens with; cmps is what its figures can be held against (the liquidation model says itself what there is).
// options: the names the page's filter can be searched for.
// extra: a second file, for one part of a page. The page is drawn from its own file as soon as that is in; the part that waits for the
// second file says so, and is drawn when the file is there.
const PAGES = {
  sales: { name: 'Sales', build: buildModel, compute: computeView, render: renderDashboard, dims: DIMS, cmp: 'PL', cmps: ['PL', 'PY'], options: (m) => salesOptions(m) },
  // sales against targets as the old dashboard's page of that name counts them, from the sales file
  svt: { name: 'SVT', file: 'sales', build: buildSvtModel, compute: computeSvtView, render: renderSvt, dims: SVT_DIMS, cmp: 'NO', cmps: ['NO'], options: (m) => svtOptions(m) },
  liquidation: { name: 'Liquidation', build: buildLiqModel, compute: computeLiqView, render: renderLiquidation, dims: LIQ_DIMS, cmp: 'NO', cmps: ['NO', 'PL', 'PY'], options: (m) => liqOptions(m) },
  // a stock is a level at a date: one month is shown at a time, and nothing is added up over months
  stock: { name: 'Stock', build: buildStockModel, compute: computeStockView, render: renderStock, dims: STOCK_DIMS, cmp: 'NO', cmps: ['NO'], oneMonth: true, flags: FLAG_BUCKETS, options: (m, v) => stockOptions(m)[v.kind] },
  // measures: what the page can show (the Sales page has value and units; this one counts three things)
  visits: { name: 'Visits', build: buildVisitsModel, compute: computeVisitsView, render: renderVisits, dims: VISIT_DIMS, cmp: 'NO', cmps: ['NO', 'PL'], measures: MEASURES, options: (m) => visitOptions(m) },
  // the quarter's review as the old dashboard's page of that name lays it out: its tables, chart and free units from the sales file, its
  // activity review from a file of its own. One quarter is shown at a time (quarterly), and the page opens on the last finished one (opens)
  qbr: { name: 'QBR', file: 'sales', extra: { file: 'qbr', build: buildActivityModel }, build: buildQbrModel, compute: computeQbrView, render: renderQbr, dims: QBR_DIMS, cmp: 'NO', cmps: ['NO'], quarterly: true, opens: qbrOpens, options: (m) => qbrOptions(m) },
};
const NAMES = Object.keys(PAGES);
const fileOf = (page) => PAGES[page].file ?? page;                                      // the summary file a page reads
const readers = (page) => NAMES.filter((name) => fileOf(name) === fileOf(page));      // the pages that read the same file as this one
const EXTRAS = NAMES.filter((name) => PAGES[name].extra);                               // the pages that read a second file
// What is read: a page's own file, for every page that reads it; or a page's second file, for that page alone.
// held: where what the tab holds of it is kept, page by page. build: how a page makes its model of it.
const ownFile = (page) => ({ file: fileOf(page), names: readers(page), held: (name) => held[name], build: (name) => PAGES[name].build, own: true });
const secondFile = (page) => ({ file: PAGES[page].extra.file, names: [page], held: () => more[page], build: () => PAGES[page].extra.build, own: false });
const ASK_EVERY = 10 * 60 * 1000;      // ms. While a tab stays open: how long the hub's last answer about a file is taken as current
const TRY_AGAIN = 2 * 60 * 1000;       // ms. After a file could not be read: when the next try may start
const HUB_PATIENCE = 12 * 1000;        // ms. How long the hub is given for an answer before it is asked a second time (it takes 1 to 5 seconds)
const HUB_PATIENCE_AGAIN = 30 * 1000;  // ms. How long the second asking is given before the page says that the hub did not answer
const SAY_NEW = 8 * 1000;              // ms. How long the line "updated just now" stays
// What the hub can refuse. The login itself: nothing of it stays in the tab. One page: the person has no file of that page.
const LOGIN_REFUSED = ['unauthenticated', 'must_change_password', 'deactivated', 'no_access'];
const PAGE_REFUSED = ['not_found', 'bad_request', 'unknown_page'];

const pageOf = (search) => { const name = new URLSearchParams(search).get('page') ?? ''; return Object.hasOwn(PAGES, name) ? name : 'sales'; };
const addressOf = (page) => location.pathname + (SAMPLE ? (page === 'sales' ? '?sample' : `?sample&page=${page}`) : (page === 'sales' ? '' : `?page=${page}`));
// What the person has chosen on a page. It stays while the tab is open, page by page; nothing of it is kept between visits.
const choices = (p) => ({ year: 0, cmp: p.cmp, period: [], measure: (p.measures ?? ['value'])[0], show: 'charts', fig: 'ac', by: null, sel: Object.fromEntries(p.dims.map((dim) => [dim, []])), shown: {}, open: [], kind: null, status: null, order: 'stock' });
// What the tab holds of a page: the model built from the person's file, whose file it is and when it was written (both as the hub
// says), when the hub was last asked, and the request that is under way.
const nothing = () => ({ model: null, owner: null, updatedAt: null, asked: 0, busy: null, error: null, loading: false, late: false, changed: 0 });

// The hub's own sign-in: signed in there is signed in here. With made-up figures nothing is asked of the hub.
const sb = SAMPLE ? null : (await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm')).createClient(SUPABASE_URL, SUPABASE_KEY);

const states = Object.fromEntries(NAMES.map((name) => [name, choices(PAGES[name])]));
const held = Object.fromEntries(NAMES.map((name) => [name, nothing()]));
const more = Object.fromEntries(EXTRAS.map((name) => [name, nothing()]));      // what the tab holds of a page's second file
let PAGE = pageOf(location.search), P = PAGES[PAGE], state = states[PAGE];
let model = null, me = null, view = null;
let gate = null;            // the hub refuses this login: what it said
let signedOut = false;      // the sign-in form is showing
let run = 0;                // goes up whenever a login ends, so that an answer still on its way for it is thrown away
let boot = 0;               // goes up with every start, so that an earlier start that is still running stops

function mark() {           // the menu: mark the page that is open, and stay in the made-up figures if they are on
  for (const a of menu.querySelectorAll('a')) {
    const name = a.dataset.page || 'sales', on = name === PAGE;
    a.classList.toggle('on', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    if (SAMPLE) a.href = addressOf(name);
  }
}

function message(title, text, extra = '') {
  root.innerHTML = `<div class="notice"><h1>${esc(title)}</h1><p>${esc(text)}</p>${extra}</div>`;
}

function draw() {
  if (!model) return;
  // a page with a second file is told what the tab holds of it: its model, or why there is none yet
  const extra = P.extra ? { model: more[PAGE].model, error: more[PAGE].error?.code ?? (more[PAGE].error ? 'error' : null) } : undefined;
  view = P.compute(model, { ...state, matrix: state.show === 'table', ...(extra ? { extra } : {}) });
  P.render(root, view, me);
  filter.sync();           // an open filter shows what is selected now
}

function onAction(act, key) {
  if (!model) return;
  if (act === 'filter') { filter.toggle(); return; }       // the box that finds a name: it picks through this same function
  const lastM = view ? view.lastM : 0;
  if (act === 'year') { state.year = Number(key); state.period = []; }
  else if (act === 'cmp') state.cmp = P.cmps.includes(key) ? key : P.cmp;
  else if (act === 'measure') { const list = P.measures ?? ['value', 'units']; state.measure = list.includes(key) ? key : list[0]; }
  else if (P.oneMonth && (act === 'period' || act === 'month')) state.period = key === '0' || state.period[0] === Number(key) ? [] : [Number(key)];      // that month's stock; the same month again: back to the latest
  else if (P.quarterly && act === 'period') state.period = /^Q[1-4]$/.test(key) ? monthsOfQuarter(Number(key[1])) : [];      // one quarter at a time
  else if (act === 'period') state.period = key === '0' ? [] : /^Q[1-4]$/.test(key) ? toggleQuarter(state.period, Number(key[1]), lastM) : toggleMonth(state.period, Number(key), lastM);
  else if (act === 'month') state.period = toggleMonth(state.period, Number(key), lastM);
  else if (act === 'quarter') state.period = toggleQuarter(state.period, Number(key), lastM);
  else if (act === 'by') state.by = P.dims.includes(key) ? key : null;
  else if (act === 'show') state.show = key === 'table' ? 'table' : 'charts';
  else if (act === 'fig') state.fig = key;
  else if (act === 'kind') state.kind = key;
  else if (act === 'status') state.status = Number(key);
  else if (act === 'order') state.order = ['cover', 'risk'].includes(key) ? key : 'stock';
  else if (act === 'flag' && P.flags?.[key]) {      // an expiry flag stands for its expiry classes: a click selects them all, a click on a flag that is on takes them out
    const list = state.sel.expiry, mine = P.flags[key];
    state.sel.expiry = mine.every((k) => list.includes(k)) ? list.filter((k) => !mine.includes(k)) : [...list, ...mine.filter((k) => !list.includes(k))];
  }
  else if (act === 'tobatches') {      // from the expiry flags to the list of batches: nothing is worked out again, the page moves to the list
    const card = document.querySelector('.batchcard');
    if (card) { card.scrollIntoView({ block: 'start' }); card.focus({ preventScroll: true }); }
    return;
  }
  else if (act === 'open') {           // a row of a matrix: a click opens it, a click on an opened row closes it
    const i = state.open.indexOf(key);
    if (i >= 0) state.open.splice(i, 1); else state.open.push(key);
  }
  else if (act === 'depth' && view?.depth) state.open = key === '0' ? [] : [...view.depth[key === '2' ? 1 : 0]];      // every line closed, every line opened, every company opened
  else if (act === 'morebatches' && view?.batches) state.shown.batches = key === 'all' ? 1e9 : key === 'less' ? PAGE_ROWS : view.batches.rows.length + PAGE_ROWS;
  else if (P.dims.includes(act)) {         // a click adds to the selection, a click on something selected takes it out
    const list = state.sel[act], i = list.indexOf(key);
    if (i >= 0) list.splice(i, 1); else list.push(key);
  } else if (act === 'clear') { for (const dim of P.dims) state.sel[dim] = []; }
  else if (act === 'more' && view) {
    const by = view.dim.name;
    state.shown[by] = key === 'all' ? 1e9 : key === 'less' ? PAGE_ROWS : view.dim.rows.length + PAGE_ROWS;
  } else return;
  draw();
  // a row of the matrix was opened or closed from the keyboard or by a click: the page is drawn anew, and the row keeps the focus
  if (act === 'open' || act === 'depth') root.querySelector(`[data-act="${act}"][data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}

// What the hub said when it gave no figures, in the page's words.
function explain(e) {
  const hub = `<p><a class="btn" href="${HUB_URL}">Open the hub</a></p>`, first = PAGE === 'sales';
  if (e.code === 'unauthenticated') signIn('Please sign in again.');
  else if (e.code === 'must_change_password') message('Set your own password first', 'Open the hub once and choose your own password. Then come back here.', hub);
  else if (e.code === 'deactivated' || e.code === 'no_access') message('No access', e.message, hub);
  else if (e.code === 'bad_request' || e.code === 'unknown_page') message(first ? 'The dashboard is not switched on yet' : 'This page is not switched on yet', first ? 'The hub does not hand out dashboard figures yet. Nothing is wrong on your side.' : `The hub does not hand out the figures of the ${P.name} page yet. Nothing is wrong on your side.`, hub);
  else if (e.code === 'not_found' || e.code === 'no_file') message('No figures yet', `${first ? 'There is no dashboard file in your data folder yet.' : `There is no file for the ${P.name} page in your data folder yet.`} It is written after the next data refresh. If it is still missing tomorrow, tell Humam.`, hub);
  else message('That did not work', e.message || 'The figures could not be read. Try again in a minute.', hub);
}

// One line above the page, only while the figures on screen are about to change, have just changed, or could not be checked.
function note() {
  const h = held[PAGE];
  let text = '';
  if (!signedOut && !gate && h.model) {
    if (h.loading) text = 'Newer figures are being read\u2026';
    else if (h.late) text = 'Newer figures could not be looked for just now. The page tries again by itself.';
    else if (Date.now() - h.changed < SAY_NEW) text = 'The figures were updated just now.';
  }
  statusBox.textContent = text;
  statusBox.hidden = !text;
}

// Draws the page that is open from what the tab holds of it.
function show() {
  if (signedOut) return;
  const h = held[PAGE];
  model = null;
  if (gate) explain(gate);
  else if (h.model) {
    model = h.model;
    if (!model.years.includes(state.year)) state.year = P.opens ? P.opens(model) : model.years.at(-1) ?? model.through?.y ?? 0;
    draw();
  } else if (h.error) explain(h.error);
  else message('One moment\u2026', 'Reading your figures.');
  if (!model) filter.close();          // no figures on screen: nothing to filter
  note();
}

// Nothing of a login stays in the tab once it is signed out or refused: no figures, and none of what was chosen (names are in it).
function drop() {
  run += 1;
  filter.close();          // the names in it go with the login
  for (const name of NAMES) { held[name] = nothing(); states[name] = choices(PAGES[name]); }
  for (const name of EXTRAS) more[name] = nothing();
  state = states[PAGE]; model = null; view = null;
}

async function unzipped(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return new TextDecoder().decode(bytes);       // already unpacked by the browser
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

// The hub's answer for one page: a short link to the person's file, when the file was written, and whose it is.
// The hub's workers are replaced every minute or two, and now and then a request lands on one that is on its way out: it then
// hangs until that worker is stopped and comes back as a server fault a minute later (seen on the live site on 29 Dec 2026:
// 78 seconds, then status 546). So the hub is asked a second time when its first answer does not come in time or is a server
// fault. A refusal is an answer and is not asked again; a hub that cannot be reached at all is left to the next look.
async function ask(page) {
  const once = async () => {
    const { data, error } = await sb.functions.invoke(DATA_FUNCTION, { body: { action: 'dash', page } });
    if (!error) return data;
    let text = error.message, code = 'error';
    try { const j = await error.context.json(); text = j.error || text; code = j.code || code; } catch { /* the hub was not reached, or it sent no words */ }
    throw Object.assign(new Error(text), { code, status: Number(error.context?.status) || 0 });
  };
  // an answer within a time: the answer, or the word that it did not come in time
  const within = (answer, ms) => new Promise((yes, no) => {
    const timer = setTimeout(() => no(Object.assign(new Error('The hub did not answer in time.'), { code: 'late' })), ms);
    answer.then((v) => { clearTimeout(timer); yes(v); }, (e) => { clearTimeout(timer); no(e); });
  });
  const first = once();
  first.catch(() => {});                    // when its answer is no longer waited for, its fault is nobody's
  try { return await within(first, HUB_PATIENCE); } catch (e) {
    if (e.code !== 'late' && !(e.status >= 500)) throw e;
    const second = once();
    second.catch(() => {});
    // the first may still answer: whichever of the two answers first is taken. Both at fault: the second one's words.
    return within(e.code === 'late' ? Promise.any([first, second]).catch(() => second) : second, HUB_PATIENCE_AGAIN);
  }
}

async function read(url) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw Object.assign(new Error('The file could not be read.'), { code: 'no_file' });
  return JSON.parse(await unzipped(await res.arrayBuffer()));
}

// Brings what the tab holds of one file level with the hub: a page's own file, or (src: secondFile(page)) its second file. The file
// is read when the tab holds none, or when the hub names another one (written at another time, or another person's). One request
// per file at a time.
function sync(page, src = ownFile(page)) {
  const h = src.held(page), mine = run;
  if (h.busy) return h.busy;
  const names = src.names;                  // the pages that read this file: what is learned of it holds for each of them
  const all = (facts) => { for (const name of names) Object.assign(src.held(name), facts); };
  const keep = (doc, facts) => { for (const name of names) Object.assign(src.held(name), { model: src.build(name)(doc), error: null, late: false, ...facts }); };
  const over = () => mine !== run;          // the login this was asked for has ended meanwhile
  const job = (async () => {
    let result = 'same';
    try {
      if (SAMPLE) {
        const doc = await (await fetch(`dev/sample-${src.file}.json`, { cache: 'no-store' })).json();
        if (over()) return 'dropped';
        keep(doc, { asked: Date.now() }); result = 'new';
      } else {
        const got = await ask(src.file);
        if (over()) return 'dropped';
        all({ asked: Date.now() });
        const owner = got.owner?.id ?? null, stamp = got.updatedAt ?? null;
        if (h.model && owner !== h.owner) { drop(); start(); return 'dropped'; }       // the hub now answers for someone else: begin again, with nothing
        if (!(h.model && stamp !== null && stamp === h.updatedAt)) {
          const again = Boolean(h.model);
          all({ loading: again });
          if (again && src.own && names.includes(PAGE)) note();
          let doc;
          try { doc = await read(got.url); } catch (e) { all({ asked: Date.now() - ASK_EVERY + TRY_AGAIN }); throw e; }
          if (over()) return 'dropped';
          keep(doc, { owner, updatedAt: stamp, ...(again ? { changed: Date.now() } : {}) });
          if (again && src.own) setTimeout(note, SAY_NEW + 50);
          result = 'new';
        }
      }
      all({ error: null, late: false });
    } catch (e) {
      if (over()) return 'dropped';
      const code = e.code || 'error';
      if (code !== 'error' && code !== 'no_file') all({ asked: Date.now() });         // the hub did answer
      if (LOGIN_REFUSED.includes(code)) { drop(); gate = e; result = 'refused'; }
      else if (PAGE_REFUSED.includes(code)) { all({ model: null, owner: null, updatedAt: null, error: e }); result = 'failed'; }
      else if (h.model) { all({ late: true }); result = 'late'; }                     // the figures the tab holds stay on screen
      else { all({ error: e }); result = 'failed'; }
    } finally { for (const name of names) if (src.held(name).busy === job) Object.assign(src.held(name), { loading: false, busy: null }); }
    // what is on screen follows. A page's own file decides the whole page; a second file only the part of the page that waits for it
    if (src.own || result === 'refused') { if (result === 'refused' || names.includes(PAGE)) { if (result === 'same' || result === 'late') note(); else show(); } }
    else if (names.includes(PAGE) && result !== 'same' && result !== 'late') draw();
    return result;
  })();
  all({ busy: job });
  return job;
}

// While the tab stays open: ask the hub again once its last answer about the open page is old enough. The same for its second file.
function due() {
  if (SAMPLE || signedOut || gate || !me) return;
  const h = held[PAGE], x = P.extra ? more[PAGE] : null;
  if (!h.busy && Date.now() - h.asked >= ASK_EVERY) sync(PAGE);
  if (x && !x.busy && Date.now() - x.asked >= ASK_EVERY) sync(PAGE, secondFile(PAGE));
}

// Another page, without loading anything: the address changes, the tab draws what it holds.
function go(page, push = true) {
  if (!Object.hasOwn(PAGES, page) || page === PAGE) return;
  filter.close();          // the filter belongs to the page that is left
  PAGE = page; P = PAGES[page]; state = states[page]; view = null;
  if (push) history.pushState(null, '', addressOf(page));
  mark();
  show();
  window.scrollTo(0, 0);
  due();
}

function signIn(text = '') {
  signedOut = true; me = null; gate = null;
  drop();
  note();
  whoBox.textContent = '';
  root.innerHTML = `<form class="notice" id="signin"><h1>Sign in</h1><p>Use your Qimma Hub login.</p>${text ? `<p class="err" role="alert">${esc(text)}</p>` : ''}
<label for="email">Hub email</label><input class="input" id="email" type="email" required autocomplete="username">
<label for="password">Password</label><input class="input" id="password" type="password" required autocomplete="current-password">
<button class="btn primary" type="submit">Sign in</button><p class="soft">First time, or forgot your password? Go to <a href="${HUB_URL}">the hub</a>.</p></form>`;
  const form = document.getElementById('signin');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    form.querySelector('button').disabled = true;
    const { error } = await sb.auth.signInWithPassword({ email: form.email.value.trim(), password: form.password.value });
    if (error) signIn(/banned/i.test(error.message) ? 'This account has been deactivated.' : 'Wrong email or password.');
    else start();
  });
  form.email.focus();
}

async function start() {
  const turn = ++boot, mine = run;
  const stale = () => turn !== boot || mine !== run;
  signedOut = false; gate = null;
  show();
  if (!SAMPLE) {
    const { data } = await sb.auth.getSession();
    if (stale()) return;
    if (!data?.session) { signIn(); return; }
    me = { id: data.session.user.id ?? null, email: data.session.user.email };
  } else me = { id: null, email: 'sample figures, not real' };
  whoBox.textContent = me.email;
  const open = PAGE;
  await Promise.all([sync(open), ...(PAGES[open].extra ? [sync(open, secondFile(open))] : [])]);      // the page that is open first, with its second file if it has one
  for (const name of NAMES) {                    // then the others, one after the other, so that they are there when asked for
    if (stale() || gate || signedOut) return;
    if (!held[name].model && !held[name].error) await sync(name);
  }
  for (const name of EXTRAS) {                   // and the second files
    if (stale() || gate || signedOut) return;
    if (!more[name].model && !more[name].error) await sync(name, secondFile(name));
  }
}

wire(root, onAction);
// The filter reads what the open page offers and picks through the page's own action, as a click on a bar does.
const filter = mountFilter({ current: () => (model && view ? { options: P.options(model, view), sel: view.sel } : null), act: onAction });
menu.addEventListener('click', (e) => {          // a plain click changes the page here; a click for a new tab or window is left to the browser
  const a = e.target.closest('a');
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  go(a.dataset.page || 'sales');
});
window.addEventListener('popstate', () => go(pageOf(location.search), false));      // Back and Forward
let timer = 0, lastWidth = window.innerWidth;
window.addEventListener('resize', () => {
  if (window.innerWidth === lastWidth) return;          // phones fire this when the address bar hides
  lastWidth = window.innerWidth;
  clearTimeout(timer); timer = setTimeout(draw, 150);
});
document.addEventListener('visibilitychange', () => {   // back on this tab: a refused login is tried again, figures are checked if that is due
  if (document.visibilityState !== 'visible') return;
  if (gate) start(); else due();
});
setInterval(() => { if (document.visibilityState === 'visible') due(); }, 60 * 1000);
if (sb) sb.auth.onAuthStateChange((event, session) => {
  if (event === 'SIGNED_OUT') { signIn(); return; }
  const id = session?.user?.id ?? null;
  // Signed in from another tab while the form shows here, or signed in as someone else: begin again, with nothing of before.
  // Not from inside this call: the sign-in library must not be asked anything while it is telling us this.
  if (session) setTimeout(() => {
    if (signedOut) start();
    else if (me && id !== me.id) { drop(); start(); }
  }, 0);
});
mark();
start();
