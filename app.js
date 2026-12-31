/* app.js: navigation, the frame around every screen, and starting up. */
const NAV = [
  ['desk', 'Desk', 'desk'],
  ['map', 'Map', 'map'],
  ['encyclopedia', 'Encyclopedia', 'book'],
  ['reading', 'Reading', 'shelf'],
  ['journal', 'Journal', 'journal'],
  ['arguments', 'Arguments', 'argue'],
  ['recall', 'Recall', 'recall'],
  ['mastery', 'Mastery', 'mastery'],
  ['inbox', 'Inbox', 'inbox'],
  ['archive', 'Archive', 'archive']
];
const TABS = ['desk', 'map', null, 'encyclopedia']; // the phone's bottom bar; the rest is under More
const RECORDS = { entry: entryView, source: sourceView, arg: argView, journal: journalView };
const HOME = { entry: 'encyclopedia', source: 'reading', arg: 'arguments', journal: 'journal' };
const PARENT = { session: 'recall', questions: 'desk' };

const App = {
  route: '',
  view: null,
  rec: null,
  stale: false,

  /* ---- where you are ----
     There is one history: the browser's. `stack` mirrors it (a route and a scroll position for each step), so the
     back button, the iPhone's edge swipe and the trail always agree. Every entry in it is a place you really were. */
  i: 0,
  stack: [],
  remember() {
    try {
      sessionStorage.setItem('orrery.nav', JSON.stringify({ i: this.i, stack: this.stack }));
    } catch {}
  },
  scroller: () => $('#view .outline') || $('#view'),
  mark() {
    if (this.stack[this.i]) this.stack[this.i].y = this.scroller().scrollTop;
  },
  resolve(route) {
    if (!route.startsWith('r-')) return VIEWS[route] && { view: VIEWS[route] };
    const rec = Store.get(route.slice(2));
    return rec && RECORDS[rec.t] && { view: RECORDS[rec.t], rec };
  },
  go(h, { replace } = {}) {
    h = String(h).replace(/^.*#/, '') || 'desk';
    if (!this.resolve(h)) h = 'desk';
    if (h === this.route) {
      this.refresh();
      return this.scroller().scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' });
    }
    this.mark();
    if (!replace && this.stack[this.i - 1]?.h === h) return history.back(); // returning to where you just were
    if (!replace) this.stack.length = ++this.i;
    this.stack[this.i] = { h };
    history[replace ? 'replaceState' : 'pushState']({ i: this.i }, '', '#' + h);
    this.show(h, replace ? '' : 'fwd');
  },
  back() {
    const top = topDialog();
    if (top) return top.leave();
    if (this.i > 0) return history.back();
    const rec = Store.get(this.rec);
    this.go(HOME[rec?.t] || PARENT[this.route] || 'desk', { replace: true });
  },
  popped(e) {
    if (this.hold) return (this.hold = false);
    const at = e.state?.i,
      top = topDialog();
    if (top && at != null) {
      // back closes an open sheet before it leaves the page
      this.hold = true;
      history.go(this.i - at);
      return top.leave();
    }
    this.mark();
    if (at == null) {
      // an address typed or followed from outside
      this.stack.length = ++this.i;
      this.stack[this.i] = { h: location.hash.slice(1) || 'desk' };
      history.replaceState({ i: this.i }, '');
    }
    const dir = at == null || at > this.i ? 'fwd' : 'bwd';
    if (at != null) this.i = at;
    const s = (this.stack[this.i] ??= { h: location.hash.slice(1) || 'desk' });
    if (this.resolve(s.h)) return this.show(s.h, dir, s.y);
    this.lost();
  },
  /* the page here was deleted: step back to the last one that exists */
  lost() {
    if (this.i > 0) return history.back();
    this.stack[0] = { h: 'desk' };
    history.replaceState({ i: 0 }, '', '#desk');
    this.show('desk');
  },
  trailSteps() {
    const seen = new Set([this.route]),
      out = [];
    for (let i = this.i - 1; i >= 0 && out.length < 5; i--) {
      const { h } = this.stack[i];
      if (seen.has(h) || !h.startsWith('r-') || !Store.get(h.slice(2))) continue;
      seen.add(h);
      out.unshift({ i, r: Store.get(h.slice(2)) });
    }
    return out;
  },

  /* ---- drawing ---- */
  show(h, dir = '', y = 0) {
    Editor.close();
    if (document.activeElement?.closest?.('#view')) document.activeElement.blur();
    Pending.flush();
    this.view?.unmount?.();
    const left = Store.get(this.rec),
      { view, rec } = this.resolve(h);
    $('#selbar').hidden = true;
    if (left && left.id !== rec?.id && M.isBlank(left)) M.remove(left.id); // opened but never written in
    this.route = h;
    this.view = view;
    this.rec = rec?.id || null;
    if (rec) {
      rec.visited = Date.now();
      Store.put(rec, { quiet: true, keepTime: true });
    }
    view.arrive?.(rec);
    this.paint();
    this.scroller().scrollTop = y;
    this.scrolled();
    const el = $('#view');
    el.classList.remove('fwd', 'bwd');
    if (dir) {
      void el.offsetWidth;
      el.classList.add(dir);
    }
    this.remember();
  },
  paint() {
    const v = this.view,
      r = this.rec && Store.get(this.rec);
    if (this.rec && !r) return this.lost();
    const el = $('#view');
    el.classList.toggle('full', !!v.full);
    el.innerHTML = this.trailBar() + v.render(r);
    v.mount?.(r);
    $$('textarea.title', el).forEach(grow);
    this.chrome();
    this.stale = false;
  },
  /* redraw in place, unless you are in the middle of typing */
  refresh() {
    clearTimeout(this.soon);
    if (!this.view) return;
    const a = document.activeElement,
      typing = Editor.cur || (a?.closest?.('#view') && /^(TEXTAREA|INPUT)$/.test(a.tagName) && a.type !== 'checkbox');
    if ((typing || this.view.busy?.()) && (!this.rec || Store.get(this.rec))) {
      this.stale = true;
      return this.chrome();
    }
    if (this.view.update?.()) {
      this.stale = false;
      return this.chrome();
    }
    const y = this.scroller().scrollTop,
      open = $$('#view details').map(d => d.open);
    this.view.unmount?.();
    this.paint();
    this.scroller().scrollTop = y;
    $$('#view details').forEach((d, i) => (d.open = open[i]));
  },
  refreshSoon() {
    clearTimeout(App.soon);
    App.soon = setTimeout(() => App.refresh(), 40);
  },
  trailBar() {
    const t = this.trailSteps();
    if (!this.rec || !t.length || this.view.full) return '';
    return `<nav class="trail" aria-label="Where you have been">${t
      .map(s => `<button data-act="trail" data-i="${s.i}">${esc(clip(M.title(s.r), 28))}</button>`)
      .join('<i>›</i>')}<i>›</i><b>${esc(clip(M.title(Store.get(this.rec)), 28))}</b></nav>`;
  },
  chrome() {
    const due = M.queue().length,
      inbox = Store.all('inbox').length,
      rec = Store.get(this.rec),
      here = HOME[rec?.t] || PARENT[this.route] || this.route,
      n = { recall: due, inbox },
      link = ([k, name, i]) =>
        `<a href="#${k}" ${k === here ? 'aria-current="page"' : ''}>${icon(i)}<span>${name}</span>${n[k] ? `<em>${n[k]}</em>` : ''}</a>`,
      tab = k =>
        k
          ? link(NAV.find(x => x[0] === k))
          : `<button class="plus" data-act="capture" aria-label="Capture something">${icon('plus')}</button>`;
    setHtml($('#rail'), NAV.map(link).join(''));
    setHtml(
      $('#tabs'),
      TABS.map(tab).join('') +
        `<button data-act="more" ${TABS.includes(here) ? '' : 'aria-current="page"'}>${icon('more')}<span>More</span>${due + inbox ? `<em>${due + inbox}</em>` : ''}</button>`
    );
    const section = NAV.find(x => x[0] === here)?.[1] || '';
    setHtml($('#where'), `<span>${rec ? section : esc(this.view.title || '')}</span>${rec ? `<span>${esc(M.title(rec))}</span>` : ''}`);
    $('#back').hidden = this.route === 'desk' || (!this.i && !rec && !PARENT[this.route]);
    this.status();
  },
  /* the page's own name appears in the bar once its heading has scrolled away */
  scrolled() {
    document.body.classList.toggle('past', !!App.rec && (App.view.full || $('#view').scrollTop > 110));
  },
  status() {
    const b = $('#status'),
      s = Store.status;
    setHtml(b, statusText()[0]);
    b.dataset.s = s;
    b.setAttribute('aria-label', statusText()[0]);
  }
};
ACT.back = () => App.back();
ACT.trail = b => history.go(+b.dataset.i - App.i);
ACT.more = () => {
  const due = M.queue().length,
    inbox = Store.all('inbox').length,
    n = { recall: due && `${due} ready`, inbox: inbox && `${inbox} to sort` };
  dialog(
    `<h2>Orrery</h2><nav class="moregrid">${NAV.filter(([k]) => !TABS.includes(k))
      .map(([k, name, i]) => `<a href="#${k}">${icon(i)}<span>${name}${n[k] ? `<small>${n[k]}</small>` : ''}</span></a>`)
      .join('')}</nav>`
  );
};
/* jump to a part of a long page */
ACT.jump = b => $('#' + b.dataset.to)?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });

/* one listener for the whole app */
document.addEventListener('click', e => {
  const act = e.target.closest('[data-act]'),
    a = e.target.closest('a[href^="#"]'),
    ed = e.target.closest('[data-ed]');
  // the path is read as it was when the finger landed: a chosen suggestion has already left the page
  if (Editor.cur && !e.composedPath().some(n => n === Editor.cur.box || n.id === 'assist')) Editor.close();
  if (act && ACT[act.dataset.act]) {
    e.preventDefault();
    return ACT[act.dataset.act](act, e);
  }
  if (a) {
    e.preventDefault();
    $$('dialog[open]').forEach(d => d.close());
    return App.go(a.getAttribute('href'));
  }
  if (ed && !e.target.closest('a,button,textarea') && getSelection().isCollapsed) Editor.open(ed, e.clientX, e.clientY);
});
document.addEventListener('change', e => {
  const act = e.target.dataset?.actChange;
  if (act) {
    e.target.blur();
    ACT[act](e.target);
  }
});
$('#view').addEventListener('scroll', () => App.scrolled(), { passive: true });
addEventListener('popstate', e => App.popped(e));

const KEYS = { n: () => ACT.capture(), '/': () => ACT.search(), m: () => App.go('#map'), b: () => App.back(), d: () => App.go('#desk') };
document.addEventListener('keydown', e => {
  const t = e.target,
    ses = App.route === 'session' ? VIEWS.session : null,
    mod = e.metaKey || e.ctrlKey,
    run = f => {
      e.preventDefault();
      f();
    };
  if (mod && e.key.toLowerCase() === 'k') return run(() => topDialog() || ACT.search());
  if (e.key === 'Enter' && t.dataset?.ed) return run(() => Editor.open(t));
  if (e.key === 'Enter' && (t.dataset?.title || t.dataset?.in)) return run(() => t.blur());
  if (topDialog()) return;
  if (ses && e.key === 'Enter' && mod) return run(() => ses.reveal());
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || mod || e.altKey) return;
  if (ses && e.key === ' ' && !ses.shown) return run(() => ses.reveal());
  if (ses?.shown && /^[1-4]$/.test(e.key)) return run(() => ses.grade(+e.key - 1));
  if (KEYS[e.key]) run(KEYS[e.key]);
});

/* ---- start: this device's copy first, then any sync ---- */
(async () => {
  const asked = location.hash.slice(1),
    capture = asked === 'capture' || (!asked && local.get('openCapture', false));
  Viewport.start();
  Pwa.start();
  await Store.open();
  M.tidy();
  Store.onChange(App.refreshSoon);
  Store.onStatus = () => {
    App.status();
    if (App.route === 'archive') App.refreshSoon();
  };
  if (!Store.mem.size && Store.kv.github) await Promise.race([Store.start(), new Promise(r => setTimeout(r, 4000))]);
  /* after a reload, carry on from the same step */
  const h = App.resolve(asked) ? asked : 'desk';
  try {
    const s = JSON.parse(sessionStorage.getItem('orrery.nav')),
      at = history.state?.i;
    if (at != null && s.stack[at]?.h === h) Object.assign(App, { i: at, stack: s.stack });
  } catch {}
  if (!App.stack.length) {
    App.stack = [{ h }];
    history.replaceState({ i: 0 }, '', '#' + h);
  }
  App.show(h, '', App.stack[App.i].y);
  if (!Store.ready) await Store.start();
  if (capture) ACT.capture();
})();
