/* app.js: navigation, the trail of where you have been, and starting up. */
const NAV = [['desk', 'Desk', 'desk'], ['map', 'Map', 'map'], ['encyclopedia', 'Encyclopedia', 'book'], ['reading', 'Reading', 'shelf'], ['journal', 'Journal', 'journal'], ['arguments', 'Arguments', 'argue'], ['recall', 'Recall', 'recall'], ['mastery', 'Mastery', 'mastery'], ['inbox', 'Inbox', 'inbox'], ['archive', 'Archive', 'archive']];
const RECORDS = { entry: entryView, source: sourceView, arg: argView, journal: journalView };
const HOME = { entry: 'encyclopedia', source: 'reading', arg: 'arguments', journal: 'journal' };

const App = {
  route: '', view: null, rec: null, trail: [], scrolls: {}, stale: false,
  go(h) { h = String(h).replace(/^.*#/, '') || 'desk'; if (h === this.route) return this.refresh(); try { if (location.hash !== '#' + h) { this.moving = h; location.hash = h; } } catch { } this.show(h); },
  show(h) {
    if (document.activeElement?.closest?.('#view')) document.activeElement.blur();
    Pending.flush(); if (this.route) this.scrolls[this.route] = $('#view').scrollTop; this.view?.unmount?.(); $('#selbar').hidden = true;
    let rec = null, view = VIEWS[h]; if (h.startsWith('r-')) { rec = Store.get(h.slice(2)); view = rec && RECORDS[rec.t]; if (!view && !Store.ready) { this.route = h; this.view = null; $('#view').innerHTML = '<div class="empty"><p>Opening…</p></div>'; return; } } if (!view) { h = 'desk'; view = VIEWS.desk; rec = null; }
    this.route = h; this.view = view; this.rec = rec?.id || null;
    if (rec) { rec.visited = Date.now(); Store.put(rec, { quiet: true, keepTime: true }); this.trail = this.trail.filter(i => i !== rec.id).concat(rec.id).slice(-9); }
    this.paint(); $('#view').scrollTop = this.scrolls[h] && !rec ? this.scrolls[h] : rec && this.scrolls[h] || 0; $('#view').classList.remove('in'); void $('#view').offsetWidth; $('#view').classList.add('in');
  },
  paint() {
    const v = this.view, r = this.rec && Store.get(this.rec); if (this.rec && !r) return this.go('#' + (HOME.entry)); const el = $('#view'); el.className = v.full ? 'full' : ''; el.innerHTML = this.trailBar() + v.render(r); v.mount?.(r); $$('textarea.title', el).forEach(grow); this.chrome(); this.stale = false;
  },
  /* redraw in place, unless you are in the middle of typing */
  refresh() {
    if (!this.view) return this.route ? this.show(this.route) : null; const a = document.activeElement, typing = a?.closest?.('#view') && /^(TEXTAREA|INPUT)$/.test(a.tagName) && a.type !== 'checkbox'; if (typing || (this.view.quiet && this.view.update)) { this.stale = true; this.chrome(); return; }
    if (this.view === VIEWS.map && $('#atlas')) { VIEWS.map.update(); this.chrome(); return; } const el = $('#view'), y = el.scrollTop, o = $('.outline', el)?.scrollTop, open = $$('details', el).map(d => d.open); this.view.unmount?.(); this.paint(); el.scrollTop = y; if (o) $('.outline', el).scrollTop = o; $$('details', el).forEach((d, i) => d.open = open[i]);
  },
  refreshSoon: debounce(() => App.refresh(), 30),
  trailBar() { const t = this.trail.map(i => Store.get(i)).filter(Boolean); if (!this.rec || t.length < 2 || this.view.full) return ''; return `<nav class="trail" aria-label="Where you have been">${t.slice(-6).map(r => r.id === this.rec ? `<b>${esc(clip(M.title(r), 28))}</b>` : `<a href="${M.href(r)}">${esc(clip(M.title(r), 28))}</a>`).join('<i>·</i>')}</nav>`; },
  back() { if (this.trail.length > 1 && this.rec) { this.trail.pop(); const id = this.trail.pop(); return this.go('#r-' + id); } this.go('#' + (this.rec ? HOME[Store.get(this.rec)?.t] : this.trail.length ? 'r-' + this.trail.at(-1) : 'desk')); },
  chrome() {
    const due = M.queue().length, inbox = Store.all('inbox').length, here = this.rec ? HOME[Store.get(this.rec)?.t] : { session: 'recall', questions: 'desk' }[this.route] || this.route, badge = k => k === 'recall' && due ? `<em>${due}</em>` : k === 'inbox' && inbox ? `<em>${inbox}</em>` : '', link = ([k, n, i]) => `<a href="#${k}" ${k === here ? 'aria-current="page"' : ''}>${icon(i)}<span>${n}</span>${badge(k)}</a>`;
    $('#rail').innerHTML = NAV.map(link).join(''); const main = ['desk', 'map', null, 'encyclopedia']; $('#tabs').innerHTML = main.map(k => k ? link(NAV.find(n => n[0] === k)) : `<button class="plus" data-act="capture" aria-label="Capture something">${icon('plus')}</button>`).join('') + `<button data-act="more" ${main.includes(here) ? '' : 'aria-current="page"'}>${icon('more')}<span>More</span>${due + inbox ? `<em>${due + inbox}</em>` : ''}</button>`;
    $('#where').textContent = this.rec ? M.title(Store.get(this.rec)) : this.view?.title || ''; $('#back').hidden = !this.rec && !['session', 'questions'].includes(this.route); this.status();
  },
  status() { const b = $('#status'), s = Store.status; b.textContent = statusText()[0]; b.dataset.s = s; b.setAttribute('aria-label', statusText()[0]); }
};
ACT.back = () => App.back(); ACT.more = () => { const d = dialog(`<h2>Orrery</h2><nav class="moregrid">${NAV.slice(3).map(([k, n, i]) => `<a href="#${k}">${icon(i)}<span>${n}</span></a>`).join('')}</nav>`); d.addEventListener('click', e => e.target.closest('a') && d.close()); };

/* one listener for the whole app */
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#"]'), b = e.target.closest('[data-act]'); if (b && ACT[b.dataset.act]) { e.preventDefault(); ACT[b.dataset.act](b, e); return; }
  if (a) { e.preventDefault(); a.closest('dialog')?.close(); return App.go(a.getAttribute('href')); } const ed = e.target.closest('[data-ed]'); if (ed && !e.target.closest('a,button,textarea') && getSelection().isCollapsed) openEditor(ed);
});
document.addEventListener('change', e => { const a = e.target.dataset?.actChange; if (a) { e.target.blur(); ACT[a](e.target); } });
document.addEventListener('input', e => {
  const t = e.target; if (t.dataset?.title) { grow(t); Pending.set('title', () => { const r = Store.get(t.dataset.title); if (r) { M.touch(r); M.rename(r, t.value.replace(/\n/g, ' ')); } }, 500); }
  if (t.dataset?.in) { Pending.set('in:' + t.dataset.path, () => { const r = Store.get(t.dataset.in); if (r) { setPath(r, t.dataset.path, t.value); M.touch(r); Store.put(r, { quiet: true }); } }); }
});
document.addEventListener('focusout', e => { if (App.stale && e.target.closest?.('#view')) setTimeout(() => App.refresh(), 200); });
document.addEventListener('keydown', e => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || $('dialog[open]'); if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!$('dialog[open]')) ACT.search(); return; }
  if (e.key === 'Enter' && e.target.dataset?.ed) { e.preventDefault(); return openEditor(e.target); } if (e.key === 'Enter' && e.target.dataset?.title) { e.preventDefault(); return e.target.blur(); }
  if (App.route === 'session' && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) return VIEWS.session.reveal(); if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
  if (App.route === 'session') { if (e.key === ' ' && !VIEWS.session.shown) { e.preventDefault(); return VIEWS.session.reveal(); } if (VIEWS.session.shown && /^[1-4]$/.test(e.key)) { e.preventDefault(); return VIEWS.session.grade(+e.key - 1); } }
  const k = { n: () => ACT.capture(), '/': () => ACT.search(), m: () => App.go('#map'), b: () => App.back(), d: () => App.go('#desk') }[e.key]; if (k) { e.preventDefault(); k(); }
});
addEventListener('hashchange', () => { const h = location.hash.slice(1); if (h === App.moving) { App.moving = null; return; } if (h && h !== App.route) App.show(h); });

/* start: this device's copy first, then the account */
(async () => {
  Pwa.start(); await Store.open(); Store.onChange(debounce(() => App.refresh(), 60)); Store.onStatus = () => { App.status(); if (App.route === 'archive') App.refreshSoon(); };
  const h = location.hash.slice(1) || 'desk';
  if (Store.mem.size) App.show(h); else { App.route = h; const wait = setInterval(() => { if (!Store.ready && !Store.mem.size) return; clearInterval(wait); App.show(App.route); }, 80); }
  await Store.start(); if (h === 'capture' || !location.hash.slice(1) && local.get('openCapture', false)) ACT.capture();
})();
