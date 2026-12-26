// Qimma dashboard: the Sales page and the Liquidation page (./?page=liquidation).
// A page holds no data of its own. A person signs in with their hub login (the same sign-in, on the same site address),
// the hub hands out a short-lived link to the summary file in that person's own data folder, and everything is worked out
// in the browser from that one file. So nobody can see more here than their data folder already holds.
import { SUPABASE_URL, SUPABASE_KEY, HUB_URL, DATA_FUNCTION } from '../config.js';
import { DIMS, PAGE_ROWS, buildModel, computeView, toggleMonth, toggleQuarter } from './model.js?v=20261227a';
import { renderDashboard, wire } from './render.js?v=20261227a';
import { LIQ_DIMS, buildLiqModel, computeLiqView } from './liquidation.js?v=20261227a';
import { renderLiquidation } from './render-liq.js?v=20261227a';
import { esc } from './charts.js?v=20261227a';

const root = document.getElementById('page');
const whoBox = document.getElementById('who');
const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);
const QUERY = new URLSearchParams(location.search);
const SAMPLE = LOCAL && QUERY.has('sample');   // made-up figures, on a developer's own computer only
// Each page has its own summary file in the person's data folder, its own model and its own drawing.
// cmp is what a page opens with; cmps is what its figures can be held against (the liquidation model says itself what there is).
const PAGES = {
  sales: { name: 'Sales', build: buildModel, compute: computeView, render: renderDashboard, dims: DIMS, cmp: 'PL', cmps: ['PL', 'PY'] },
  liquidation: { name: 'Liquidation', build: buildLiqModel, compute: computeLiqView, render: renderLiquidation, dims: LIQ_DIMS, cmp: 'NO', cmps: ['NO', 'PL', 'PY'] },
};
const PAGE = Object.hasOwn(PAGES, QUERY.get('page') ?? '') ? QUERY.get('page') : 'sales', P = PAGES[PAGE];
for (const a of document.querySelectorAll('nav.pages a')) {      // the menu: mark the page that is open, and stay in the made-up figures if they are on
  const on = (a.dataset.page || 'sales') === PAGE;
  a.classList.toggle('on', on);
  if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  if (SAMPLE) a.href = a.dataset.page && a.dataset.page !== 'sales' ? `./?sample&page=${a.dataset.page}` : './?sample';
}
// The hub's own sign-in: signed in there is signed in here. With made-up figures nothing is loaded from outside.
const sb = SAMPLE ? null : (await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm')).createClient(SUPABASE_URL, SUPABASE_KEY);

let model = null, me = null, view = null;
// What the person has chosen. Nothing of it is kept between visits.
const state = { year: 0, cmp: P.cmp, period: [], measure: 'value', show: 'charts', fig: 'ac', by: null, sel: Object.fromEntries(P.dims.map((dim) => [dim, []])), shown: {} };

function message(title, text, extra = '') {
  root.innerHTML = `<div class="notice"><h1>${esc(title)}</h1><p>${esc(text)}</p>${extra}</div>`;
}

function draw() {
  if (!model) return;
  view = P.compute(model, { ...state, matrix: state.show === 'table' });
  P.render(root, view, me);
}

function onAction(act, key) {
  if (!model) return;
  const lastM = view ? view.lastM : 0;
  if (act === 'year') { state.year = Number(key); state.period = []; }
  else if (act === 'cmp') state.cmp = P.cmps.includes(key) ? key : P.cmp;
  else if (act === 'measure') state.measure = key === 'units' ? 'units' : 'value';
  else if (act === 'period') state.period = key === '0' ? [] : /^Q[1-4]$/.test(key) ? toggleQuarter(state.period, Number(key[1]), lastM) : toggleMonth(state.period, Number(key), lastM);
  else if (act === 'month') state.period = toggleMonth(state.period, Number(key), lastM);
  else if (act === 'quarter') state.period = toggleQuarter(state.period, Number(key), lastM);
  else if (act === 'by') state.by = P.dims.includes(key) ? key : null;
  else if (act === 'show') state.show = key === 'table' ? 'table' : 'charts';
  else if (act === 'fig') state.fig = key;
  else if (P.dims.includes(act)) {         // a click adds to the selection, a click on something selected takes it out
    const list = state.sel[act], i = list.indexOf(key);
    if (i >= 0) list.splice(i, 1); else list.push(key);
  } else if (act === 'clear') { for (const dim of P.dims) state.sel[dim] = []; }
  else if (act === 'more' && view) {
    const by = view.dim.name;
    state.shown[by] = key === 'all' ? 1e9 : key === 'less' ? PAGE_ROWS : view.dim.rows.length + PAGE_ROWS;
  } else return;
  draw();
}

async function unzipped(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return new TextDecoder().decode(bytes);       // already unpacked by the browser
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

async function fetchFile() {
  if (SAMPLE) return (await fetch(`dev/sample-${PAGE}.json`, { cache: 'no-store' })).json();
  const { data, error } = await sb.functions.invoke(DATA_FUNCTION, { body: { action: 'dash', page: PAGE } });
  if (error) {
    let text = error.message, code = 'error';
    try { const j = await error.context.json(); text = j.error || text; code = j.code || code; } catch { /* keep the default */ }
    throw Object.assign(new Error(text), { code });
  }
  const res = await fetch(data.url, { cache: 'no-store' });
  if (!res.ok) throw Object.assign(new Error('The file could not be read.'), { code: 'not_found' });
  return JSON.parse(await unzipped(await res.arrayBuffer()));
}

function signIn(note = '') {
  whoBox.textContent = '';
  root.innerHTML = `<form class="notice" id="signin"><h1>Sign in</h1><p>Use your Qimma Hub login.</p>${note ? `<p class="err" role="alert">${esc(note)}</p>` : ''}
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
  message('One moment\u2026', 'Reading your figures.');
  if (!SAMPLE) {
    const { data } = await sb.auth.getSession();
    if (!data?.session) { signIn(); return; }
    me = { email: data.session.user.email };
    whoBox.textContent = me.email;
  } else { me = { email: 'sample figures, not real' }; whoBox.textContent = me.email; }
  try {
    model = P.build(await fetchFile());
  } catch (e) {
    model = null;
    const hub = `<p><a class="btn" href="${HUB_URL}">Open the hub</a></p>`;
    if (e.code === 'unauthenticated') { signIn('Please sign in again.'); return; }
    if (e.code === 'must_change_password') message('Set your own password first', 'Open the hub once and choose your own password. Then come back here.', hub);
    else if (e.code === 'deactivated' || e.code === 'no_access') message('No access', e.message, hub);
    else if (e.code === 'bad_request' || e.code === 'unknown_page') message(PAGE === 'sales' ? 'The dashboard is not switched on yet' : 'This page is not switched on yet', PAGE === 'sales' ? 'The hub does not hand out dashboard figures yet. Nothing is wrong on your side.' : `The hub does not hand out the figures of the ${P.name} page yet. Nothing is wrong on your side.`, hub);
    else if (e.code === 'not_found') message('No figures yet', `${PAGE === 'sales' ? 'There is no dashboard file in your data folder yet.' : `There is no file for the ${P.name} page in your data folder yet.`} It is written after the next data refresh. If it is still missing tomorrow, tell Humam.`, hub);
    else message('That did not work', e.message || 'The figures could not be read. Try again in a minute.', hub);
    return;
  }
  state.year = model.years.at(-1) ?? model.through.y;
  draw();
}

wire(root, onAction);
let timer = 0, lastWidth = window.innerWidth;
window.addEventListener('resize', () => {
  if (window.innerWidth === lastWidth) return;          // phones fire this when the address bar hides
  lastWidth = window.innerWidth;
  clearTimeout(timer); timer = setTimeout(draw, 150);
});
if (sb) sb.auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT') { model = null; signIn(); } });
start();
