// The filter: one box that finds anything the page can be narrowed to by name (a product, an employee, a company, a depot ...)
// and adds it to what is selected, or takes it out again.
// It works nothing out. A pick is passed on as the same action a click on a bar is, so the figures come from the same arithmetic,
// and what is picked shows as the same buttons above the page. The lists come from the page's model (salesOptions and its kin).
// The panel lives outside the page, so it stays open, with what was typed, while the page behind it is drawn again.
// Names that the data never holds together with what is already selected (a product of another company, say) are listed last and
// set back, so that a pick that would empty the page is seen before it is made.
import { esc } from './charts.js?v=20261230a';
import { together } from './model.js?v=20261230a';

export const KIND = { line: 'Company line', company: 'Company', product: 'Product', province: 'Province', employee: 'Employee', source: 'Source', store: 'Store', depot: 'Depot', position: 'Position', speciality: 'Speciality' };
const MANY = { line: 'company lines', company: 'companies', product: 'products', province: 'provinces', employee: 'employees', source: 'sources', store: 'stores', depot: 'depots', position: 'positions', speciality: 'specialities' };
const ONE = { line: 'a company line', company: 'a company', product: 'a product', province: 'a province', employee: 'an employee', source: 'a source', store: 'a store', depot: 'a depot', position: 'a position', speciality: 'a speciality' };
export const SHOWN = 60;         // how many names of one kind are listed at a time: more are found by typing
export const TASTE = 5;          // how many names of each kind are listed while all kinds are shown together

// The words on the button that opens the filter: the first three of the kinds this page can be searched for (two on a phone,
// where three do not fit on one line).
export function findWords(kinds, most = 3) {
  const names = kinds.slice(0, most).map((k) => ONE[k]);
  return !names.length ? '' : `Find ${names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} or ${names.at(-1)}`}\u2026`;
}

// Letters as they are compared: no capitals, no accents or Arabic vowel marks, and the Arabic letters that are written in more than
// one way as one letter (the alefs, the final yeh, the teh marbuta), so that a name is found however it was typed.
// Taking a letter apart (NFKD) leaves an alef and a mark for the alefs with a hamza or a madda; the marks are then dropped.
export const fold = (s) => String(s ?? '').toLowerCase().normalize('NFKD')
  .replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640]/g, '').replace(/\u0671/g, '\u0627').replace(/\u0649/g, '\u064a').replace(/\u0629/g, '\u0647')
  .replace(/\s+/g, ' ').trim();

// The names of a list that fit what was typed. Every word typed must be found in the name, its second line or its code.
// First the names that begin with what was typed, then those in which every word begins a word, then the rest; within each of the
// three the list keeps its own order (the largest first). Nothing typed: the whole list.
export function search(list, typed) {
  const words = fold(typed).split(' ').filter(Boolean);
  if (!words.length) return list;
  const whole = words.join(' '), found = [[], [], []];
  for (const o of list) {
    const name = o.folded ?? (o.folded = fold(o.label)), text = o.text ?? (o.text = ` ${name} ${fold(o.sub)} ${fold(o.code)}`);
    if (!words.every((w) => text.includes(w))) continue;
    found[name.startsWith(whole) ? 0 : words.every((w) => text.includes(` ${w}`)) ? 1 : 2].push(o);
  }
  return found.flat();
}

// current(): what the page that is open offers, or null when it shows no figures:
//   { options: { kinds, lists, combos }, sel: { <kind>: [keys] } }
// act(kind, key): the page's own action for a click on a bar; act('clear', '') takes everything out.
export function mountFilter({ current, act }) {
  const panel = document.createElement('div');
  panel.className = 'fpanel'; panel.hidden = true;
  panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Filter the page by name');
  panel.innerHTML = `<div class="fhead"><input class="input fbox" type="search" aria-label="Type a name to find it" placeholder="Type a name" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"><button type="button" class="btn fdone">Done</button></div>
<div class="fkinds" role="group" aria-label="Kind of name"></div>
<div class="flist" role="listbox" aria-multiselectable="true" aria-label="Names to filter by"></div>
<div class="ffoot"><p><span class="fcount" role="status"></span><small class="fhelp">Names of one kind are added up. Names of different kinds narrow each other.</small></p><button type="button" class="chip fclear">Clear all</button></div>`;
  document.body.append(panel);
  const box = panel.querySelector('.fbox'), kindsBox = panel.querySelector('.fkinds'), listBox = panel.querySelector('.flist');
  const countBox = panel.querySelector('.fcount'), clearBtn = panel.querySelector('.fclear');
  let open = false, kind = 'all';
  let pushed = false;      // a phone: opening is a step that Back takes back, so that Back closes the panel and does not leave the page
  const phone = () => window.matchMedia('(max-width: 640px)').matches;
  const anchor = () => document.querySelector('#page [data-act="filter"]');

  const option = (o, k, on, apart = false) => `<button type="button" class="fopt${on ? ' on' : ''}${apart ? ' apart' : ''}" role="option" aria-selected="${on}" data-kind="${k}" data-key="${esc(o.key)}" tabindex="-1"${apart ? ' title="Not in your data together with what is selected"' : ''}><i class="fcheck" aria-hidden="true"></i><span class="fname" dir="auto">${esc(o.label)}</span>${o.sub ? `<small dir="auto">${esc(o.sub)}</small>` : ''}</button>`;
  const count = (n) => n.toLocaleString('en-US');

  function paint() {
    const c = current();
    if (!c || !c.options.kinds.length) { close(); return; }
    const { kinds, lists } = c.options, typed = box.value;
    if (kind !== 'all' && !kinds.includes(kind)) kind = 'all';
    const isOn = (k, key) => (c.sel[k] ?? []).includes(key);
    kindsBox.innerHTML = ['all', ...kinds].map((k) => `<button type="button" class="chip${k === kind ? ' on' : ''}" data-kind="${k}" aria-pressed="${k === kind}">${k === 'all' ? 'All' : KIND[k]}</button>`).join('');
    // what is selected by name: the kinds of this filter only (a Geo, a status or an expiry flag has its own choice on the page)
    const named = kinds.reduce((n, k) => n + (c.sel[k] ?? []).length, 0);
    // what goes together with what is selected: the names of a kind that the data holds with the selection of the other kinds
    const goes = named ? together(c.options, c.sel).inside : null;
    const split = (k) => { const hits = search(lists[k], typed); return goes ? [hits.filter((o) => goes[k].has(o.key)), hits.filter((o) => !goes[k].has(o.key))] : [hits, []]; };
    const like = fold(typed) ? ' with this in the name' : '';
    let html = '';
    if (kind === 'all') {
      for (const k of kinds) {
        const [fit, apart] = split(k);
        if (!fit.length && !apart.length) continue;
        // Set back and listed all the same: a name that was typed for (as far as there is room), and one that is selected.
        const back = like ? apart.slice(0, Math.max(0, TASTE - fit.length)) : apart.filter((o) => isOn(k, o.key)), left = apart.length - back.length;
        html += `<div class="fgroup" role="group" aria-label="${KIND[k]}"><p class="fgname">${KIND[k]}</p>${fit.slice(0, TASTE).map((o) => option(o, k, isOn(k, o.key))).join('')}`
          + back.map((o) => option(o, k, isOn(k, o.key), true)).join('')
          + (fit.length > TASTE ? `<button type="button" class="fmore" data-kind="${k}" tabindex="-1">All ${count(fit.length)} ${MANY[k]}${like}</button>`
            : left > 0 ? `<button type="button" class="fmore" data-kind="${k}" tabindex="-1">${count(left)} more${like}, not together with what is selected</button>` : '') + '</div>';
      }
    } else {
      const [fit, apart] = split(kind), room = Math.max(0, SHOWN - fit.length);
      html = fit.slice(0, SHOWN).map((o) => option(o, kind, isOn(kind, o.key))).join('')
        + (fit.length > SHOWN ? `<p class="fnote">${count(fit.length - SHOWN)} more ${MANY[kind]}, the largest first. Type a few letters to find one.</p>` : '')
        + (apart.length ? `<p class="fgname">Not in your data together with what is selected</p>${apart.slice(0, room).map((o) => option(o, kind, isOn(kind, o.key), true)).join('')}`
          + (apart.length > room ? `<p class="fnote">${count(apart.length - room)} more ${MANY[kind]}. Type a few letters to find one.</p>` : '') : '');
    }
    listBox.innerHTML = html || `<p class="fnote">No name fits \u201c<span dir="auto">${esc(typed.trim())}</span>\u201d${kind === 'all' ? '' : ` among the ${MANY[kind]}`}.</p>`;
    const first = listBox.querySelector('.fopt, .fmore');
    if (first) first.tabIndex = 0;       // one stop for the Tab key; the arrow keys move inside the list
    if (fold(typed)) listBox.querySelector('.fopt')?.classList.add('next');      // the name the Enter key would pick
    countBox.textContent = named ? `${named} selected` : 'No name selected.';
    clearBtn.hidden = !named;
  }

  // Under the button on a wide screen; on a phone the stylesheet makes it fill the screen.
  function place() {
    const a = anchor();
    if (!a) return;
    a.setAttribute('aria-expanded', 'true');
    const r = a.getBoundingClientRect(), w = panel.offsetWidth;
    panel.style.left = `${Math.max(12, Math.min(r.left, document.documentElement.clientWidth - w - 12)) + window.scrollX}px`;
    panel.style.top = `${r.bottom + 6 + window.scrollY}px`;
  }

  // Nothing of the lists stays behind when the panel closes: names are in them.
  function close(backToButton = false, byBack = false) {
    if (!open && !listBox.firstChild) return;
    open = false; panel.hidden = true; kind = 'all';
    box.value = ''; kindsBox.innerHTML = ''; listBox.innerHTML = ''; countBox.textContent = '';
    if (pushed) { pushed = false; if (!byBack) history.back(); }       // the step that opening made is taken back
    const a = anchor();
    if (a) { a.setAttribute('aria-expanded', 'false'); if (backToButton) a.focus(); }
  }

  const stops = () => [...listBox.querySelectorAll('.fopt, .fmore')];
  const refocus = (sel) => { const el = sel && panel.querySelector(sel); if (el) el.focus({ preventScroll: true }); return Boolean(el); };
  const selectorOf = (el) => (el?.classList.contains('fopt') ? `.fopt[data-kind="${el.dataset.kind}"][data-key="${CSS.escape(el.dataset.key)}"]` : null);

  panel.addEventListener('click', (e) => {
    const opt = e.target.closest('.fopt'), tab = e.target.closest('.fkinds .chip, .fmore');
    if (opt) {
      const was = opt.getBoundingClientRect().top, again = selectorOf(opt);
      act(opt.dataset.kind, opt.dataset.key);            // the page takes it in or out and draws itself; sync() paints the panel again
      // A pick can make the lists above it shorter (fewer names go with it). The name that was picked stays where it was on the screen.
      const now = panel.querySelector(again);
      if (now) { listBox.scrollTop += now.getBoundingClientRect().top - was; now.focus({ preventScroll: true }); }
    } else if (tab) {
      kind = tab.dataset.kind; paint(); listBox.scrollTop = 0;
      if (tab.classList.contains('fmore')) { const s = stops()[0]; if (s) s.focus({ preventScroll: true }); else box.focus(); } else refocus(`.fkinds .chip[data-kind="${kind}"]`);
    } else if (e.target.closest('.fclear')) { act('clear', ''); box.focus(); }
    else if (e.target.closest('.fdone')) close(true);
  });
  box.addEventListener('input', () => { paint(); listBox.scrollTop = 0; });
  panel.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); close(true); return; }
    const list = stops(), i = list.indexOf(document.activeElement);
    if (e.target === box) {
      if (e.key === 'ArrowDown' && list.length) { e.preventDefault(); list[0].focus(); }
      else if (e.key === 'Enter') { e.preventDefault(); const one = listBox.querySelector('.fopt'); if (one && fold(box.value)) one.click(); box.focus(); }
    } else if (i >= 0) {
      if (e.key === 'ArrowDown') { e.preventDefault(); (list[i + 1] ?? list[i]).focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); if (i === 0) box.focus(); else list[i - 1].focus(); }
      else if (e.key === 'Home') { e.preventDefault(); list[0].focus(); }
      else if (e.key === 'End') { e.preventDefault(); list.at(-1).focus(); }
      else if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) box.focus();      // a letter goes on being typed into the box
    }
  });
  window.addEventListener('popstate', () => { if (pushed) close(false, true); });      // Back on a phone: the panel closes, the page stays
  // A click anywhere else closes it. The button that opens it is left to its own click.
  document.addEventListener('pointerdown', (e) => { if (open && !panel.contains(e.target) && !e.target.closest?.('[data-act="filter"]')) close(); });

  return {
    isOpen: () => open,
    // the button was pressed: open, or close when it is open
    toggle() {
      if (open) { close(true); return; }
      const c = current();
      if (!c || !c.options.kinds.length) return;
      open = true; panel.hidden = false;
      if (phone()) { history.pushState(history.state, ''); pushed = true; }
      paint(); place();
      box.focus({ preventScroll: true });
    },
    // the page was drawn again: the same panel, with what is selected now, under the button as it lies now
    sync() { if (open) { paint(); if (open) place(); } },
    close,
  };
}
