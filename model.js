/* model.js: what records mean and how they connect. No drawing here. */
const M = {
  kind: id => Store.config.kinds.find(k => k.id === id) || { id, name: id || 'Entry', color: '#a9b8a9', glyph: 'disc' },
  subject: id => Store.config.subjects.find(s => s.id === id) || { id, name: id, color: '#a9b8a9' },
  relation: id => Store.config.relations.find(r => r.id === id) || { id, name: id, inverse: id },
  editConfig(f) { const c = structuredClone(Store.config); f(c); Store.put(c); return c; },

  title(r) { if (!r) return 'Missing'; return clip(r.title || r.front || r.text || 'Untitled', 80); },
  mark(r) {      // the category mark for any record
    if (r.t === 'entry') return M.kind(r.kind);
    return { source: { name: r.medium || 'Source', color: '#e89b7c', glyph: 'square' }, arg: { name: 'Argument', color: '#ee6a50', glyph: 'triangle' }, journal: { name: 'Journal', color: '#c9dc84', glyph: 'spark' }, passage: { name: PASSAGE_KINDS[r.kind] || 'Passage', color: '#e89b7c', glyph: 'diamond' }, card: { name: 'Exercise', color: '#8bb8e0', glyph: 'hexagon' }, inbox: { name: 'Inbox', color: '#a9b8a9', glyph: 'drop' } }[r.t] || M.kind('');
  },
  href(r) { return r.t === 'passage' ? '#r-' + r.source : r.t === 'inbox' ? '#inbox' : r.t === 'card' ? '#recall' : '#r-' + r.id; },
  texts(r) {
    return { entry: () => [r.gist, ...(r.sections || []).map(s => s.text)], journal: () => [r.text], passage: () => [r.text, r.note], source: () => [r.takeaway], card: () => [r.front, r.back], arg: () => (r.cards || []).map(c => c.text), inbox: () => [r.text] }[r.t]?.().filter(Boolean) || [];
  },

  /* ---- index: titles, connections and [[mentions]], rebuilt only when data changed ---- */
  index() {
    if (this._ix?.rev === Store.rev) return this._ix;
    const titles = new Map(), adj = new Map(), ment = new Map(), add = (m, k, v) => { m.has(k) ? m.get(k).push(v) : m.set(k, [v]); };
    for (const r of Store.mem.values()) if (['entry', 'source', 'arg', 'journal'].includes(r.t)) for (const n of [r.title, ...(r.aliases || [])]) if (n) { const k = n.trim().toLowerCase(); if (!titles.has(k) || r.t === 'entry') titles.set(k, r.id); }
    for (const l of Store.all('link')) { const a = Store.get(l.from), b = Store.get(l.to); if (!a || !b) continue; const rel = M.relation(l.rel); add(adj, l.from, { id: l.to, name: rel.name, rel: l.rel, link: l, out: true }); add(adj, l.to, { id: l.from, name: rel.inverse || rel.name, rel: l.rel, link: l, out: false }); }
    for (const r of Store.mem.values()) { const seen = new Set(); for (const t of M.texts(r)) for (const m of t.matchAll(/\[\[([^\]|]+)/g)) { const id = titles.get(m[1].trim().toLowerCase()); if (id && id !== r.id && !seen.has(id)) { seen.add(id); add(ment, id, r.id); } } }
    return this._ix = { rev: Store.rev, titles, adj, ment };
  },
  find: title => Store.get(M.index().titles.get(String(title).trim().toLowerCase())),
  links: id => M.index().adj.get(id) || [],
  mentions: id => (M.index().ment.get(id) || []).map(i => Store.get(i)).filter(Boolean),

  search(q, { types = ['entry', 'source', 'arg', 'journal', 'passage'], limit = 30 } = {}) {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean), out = [];
    for (const r of Store.mem.values()) {
      if (!types.includes(r.t)) continue;
      const title = (r.title || (r.t === 'journal' || r.t === 'passage' ? '' : M.title(r))).toLowerCase(), alt = (r.aliases || []).join(' ').toLowerCase(), body = M.texts(r).join(' ').toLowerCase() + ' ' + (r.author || '').toLowerCase() + ' ' + (r.tags || []).join(' ').toLowerCase();
      let s = words.length ? 0 : (r.visited || r.updated || 0) / 1e13, ok = true;
      for (const w of words) { if (title.startsWith(w)) s += 9; else if (title.includes(w)) s += 6; else if (alt.includes(w)) s += 5; else if (body.includes(w)) s += 1; else { ok = false; break; } }
      if (ok) out.push([s, r]);
    }
    return out.sort((a, b) => b[0] - a[0] || (b[1].updated || 0) - (a[1].updated || 0)).slice(0, limit).map(x => x[1]);
  },

  /* ---- making things ---- */
  make: {
    entry: o => ({ t: 'entry', kind: 'concept', title: '', subjects: [], tags: [], aliases: [], gist: '', fields: [], sections: [], level: 1, ...o }),
    source: o => ({ t: 'source', title: '', author: '', year: '', medium: 'Book', status: 'want', url: '', pages: '', page: '', subjects: [], takeaway: '', ...o }),
    passage: o => ({ t: 'passage', kind: 'quote', text: '', page: '', note: '', ...o }),
    journal: o => ({ t: 'journal', kind: 'thought', title: '', text: '', ...o }),
    arg: o => ({ t: 'arg', title: '', subjects: [], cards: [], edges: [], ...o }),
    card: o => ({ t: 'card', kind: 'recall', front: '', back: '', on: [], srs: { ease: 2.5, ivl: 0, reps: 0, lapses: 0, due: 0 }, attempts: [], ...o }),
    inbox: o => ({ t: 'inbox', kind: 'thought', text: '', ...o })
  },
  create(t, o = {}) { const r = Store.put({ id: uid(), ...M.make[t](o) }); M.log(t === 'inbox' ? 'capture' : 'create', r.id, t); return r; },
  connect(from, to, rel = 'related') { if (from === to) return; const dup = Store.all('link').find(l => l.rel === rel && ((l.from === from && l.to === to))); if (dup) return dup; const l = Store.put({ id: uid(), t: 'link', from, to, rel }); M.log('connect', from, to); return l; },

  /* deleting takes dependants along and returns everything, so it can be undone */
  remove(id) {
    const out = [], r = Store.get(id); if (!r) return out;
    const drop = i => { const x = Store.del(i); if (x) out.push(x); };
    if (r.t === 'source') for (const p of Store.all('passage')) if (p.source === id) out.push(...M.remove(p.id));
    for (const l of Store.all('link')) if (l.from === id || l.to === id) drop(l.id);
    for (const v of Store.all('version')) if (v.of === id) drop(v.id);
    drop(id); return out;
  },
  restore(list) { for (const r of list) Store.put(r, { keepTime: false }); },

  rename(r, title) {     // keeps every [[mention]] pointing at the right place
    const old = r.title; if (!title.trim() || old === title) return; r.title = title.trim(); Store.put(r, { quiet: true });
    if (!old) return; const re = new RegExp('\\[\\[' + old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=[\\]|])', 'gi'), fix = s => typeof s === 'string' ? s.replace(re, () => '[[' + r.title) : s;
    for (const x of [...Store.mem.values()]) { if (!M.texts(x).some(t => t.search(re) >= 0)) continue; const c = structuredClone(x); for (const k of ['gist', 'text', 'note', 'front', 'back', 'takeaway']) if (c[k]) c[k] = fix(c[k]); c.sections?.forEach(s => s.text = fix(s.text)); c.cards?.forEach(s => s.text = fix(s.text)); Store.put(c, { quiet: true }); }
  },

  /* ---- history: a copy of the old wording is kept whenever you return to a text after an hour or more ---- */
  body: r => r.t === 'journal' ? r.text || '' : [r.gist, ...(r.sections || []).map(s => `## ${s.label}\n${s.text || ''}`)].filter(Boolean).join('\n\n'),
  keepVersion(r, note = '') {
    const text = M.body(r); if (!text.trim()) return; const last = M.versions(r.id)[0]; if (last?.text === text) { if (note) { last.note = note; Store.put(last); } return; }
    Store.put({ id: uid(), t: 'version', of: r.id, at: r.edited || r.created, title: r.title || '', text, note, data: r.t === 'journal' ? { text: r.text } : { gist: r.gist, sections: structuredClone(r.sections) } }, { quiet: true });
  },
  versions: id => Store.all('version').filter(v => v.of === id).sort((a, b) => b.at - a.at),
  beforeEdit(r) { if (!['journal', 'entry'].includes(r.t)) return; if (Date.now() - (r.edited || r.created) > 36e5) M.keepVersion(r); },
  touch(r) { r.edited = Date.now(); if (r.demo) r.touched = true; },

  /* ---- activity, one record per day ---- */
  log(k, id, x) { const day = 'log-' + dayKey(), r = Store.get(day) || { id: day, t: 'log', ev: [] }; r.ev = [...r.ev, { at: Date.now(), k, id, ...(x ? { x } : {}) }].slice(-2000); Store.put(r, { quiet: true }); },
  events: (since = 0) => Store.all('log').flatMap(l => l.ev).filter(e => e.at >= since).sort((a, b) => a.at - b.at),

  /* ---- mastery ---- */
  setLevel(r, n, proof) {
    const up = n > (r.level || 1); r.level = n; (r.rise ??= []).push({ n, at: Date.now() }); r.rise = r.rise.slice(-60);
    if (proof?.trim()) (r.proofs ??= []).push({ n, at: Date.now(), text: proof.trim() });
    M.touch(r); Store.put(r); M.log(up ? 'rise' : 'level', r.id, n);
  },
  needs: r => M.links(r.id).filter(l => l.rel && M.relation(l.rel).prereq && l.out).map(l => Store.get(l.id)).filter(x => x?.t === 'entry'),
  isReady: r => (r.level || 1) < 3 && M.needs(r).length > 0 && M.needs(r).every(x => (x.level || 1) >= 3),
  milestones() {
    const ev = M.events(), out = [], rec = id => Store.get(id), first = (test, text) => { const e = ev.find(test); if (e) out.push({ at: e.at, id: e.id, text: text(rec(e.id)) }); };
    first(e => e.k === 'create' && e.x === 'entry', r => `Wrote your first entry: ${M.title(r)}`);
    first(e => e.k === 'connect', r => `Drew your first connection, from ${M.title(r)}`);
    for (const l of LEVELS.slice(2)) { const e = ev.filter(e => e.k === 'rise' && e.x === l.n); const seen = [...new Map(e.map(x => [x.id, x])).values()]; if (seen[0]) out.push({ at: seen[0].at, id: seen[0].id, text: `First idea you ${l.n === 3 ? 'understood' : l.name.toLowerCase()}: ${M.title(rec(seen[0].id))}` }); for (const n of [10, 25, 50, 100, 250, 500, 1000]) if (seen[n - 1]) out.push({ at: seen[n - 1].at, text: `${n} ideas you ${l.n === 3 ? 'understand' : l.name.toLowerCase()}` }); }
    first(e => e.k === 'finish', r => `Finished your first source: ${M.title(r)}`);
    first(e => e.k === 'create' && e.x === 'arg', r => `Built your first argument: ${M.title(r)}`);
    const own = Store.all('entry').filter(e => !e.demo).sort((a, b) => a.created - b.created); for (const n of [10, 25, 50, 100, 250, 500, 1000, 2500]) if (own[n - 1]) out.push({ at: own[n - 1].created, text: `${n} entries of your own` });
    const subs = new Map(); for (const e of own) for (const s of e.subjects || []) if (!subs.has(s)) { subs.set(s, 1); if (subs.size === 3) out.push({ at: e.created, id: e.id, text: `Your map reached a third subject, ${M.subject(s).name}` }); }
    const c = Store.all('version').filter(v => !v.demo && Store.get(v.of)?.t === 'journal').sort((a, b) => a.at - b.at)[0]; if (c) out.push({ at: c.created, id: c.of, text: `Revised a journal entry and kept the earlier version` });
    return out.sort((a, b) => b.at - a.at);
  },

  /* ---- spaced repetition ---- */
  schedule(card, grade) {      // grade: 0 again, 1 hard, 2 good, 3 easy → the next srs state
    const s = { ...card.srs }, pace = Store.config.srs?.pace || 1, rnd = d => Math.max(1, Math.round(d));
    if (grade === 0) { s.ivl = 0; s.reps = 0; s.lapses = (s.lapses || 0) + 1; s.ease = Math.max(1.3, s.ease - .2); s.due = Date.now() + 6e5; return s; }
    s.ivl = grade === 1 ? rnd((s.ivl || 1) * 1.2) : grade === 2 ? (s.reps === 0 ? 1 : s.reps === 1 ? rnd(3 * pace) : rnd(s.ivl * s.ease * pace)) : (s.reps === 0 ? rnd(4 * pace) : rnd(s.ivl * s.ease * 1.3 * pace));
    s.ease = Math.max(1.3, Math.min(3.2, s.ease + [0, -.15, 0, .15][grade])); s.reps++; s.due = dayStart() + s.ivl * DAY; return s;
  },
  queue({ subject, ahead } = {}) {
    const now = Date.now(), fresh = new Set(M.events(dayStart()).filter(e => e.k === 'review' && e.x?.fresh).map(e => e.id)).size, cards = Store.all('card').filter(c => !c.suspended && (!subject || (c.on || []).some(i => Store.get(i)?.subjects?.includes(subject))));
    const seen = cards.filter(c => c.srs.last && c.srs.due <= now).sort((a, b) => a.srs.due - b.srs.due), nw = cards.filter(c => !c.srs.last).sort((a, b) => a.created - b.created).slice(0, Math.max(0, (Store.config.srs?.newPerDay ?? 10) - fresh));
    if (ahead) return cards.sort((a, b) => a.srs.due - b.srs.due).slice(0, 20);
    return seen.concat(nw).map(c => [hash(c.id + dayKey()), c]).sort((a, b) => a[0] - b[0]).map(x => x[1]);   // mixed subjects on purpose
  },

  /* ---- curiosity ---- */
  questions() {
    const out = []; for (const r of Store.all('entry')) { if (r.kind === 'question') out.push({ r, text: r.title }); for (const s of r.sections || []) if (s.stance === 'open') for (const l of (s.text || '').split('\n')) if (l.trim()) out.push({ r, text: l.replace(/^[-*]\s*/, '') }); }
    for (const r of Store.all('journal')) if (r.kind === 'question') out.push({ r, text: M.title(r) }); return out;
  },
  path(a, b) { const prev = new Map([[a, null]]), q = [a]; while (q.length) { const x = q.shift(); if (x === b) { const p = []; for (let n = b; n; n = prev.get(n)?.id) p.unshift({ id: n, via: prev.get(n)?.via }); return p; } for (const l of M.links(x)) if (!prev.has(l.id) && Store.get(l.id)?.t === 'entry') { prev.set(l.id, { id: x, via: l.name }); q.push(l.id); } } return null; },
  thread(seed = Math.random()) {     // an unexpected route between two entries
    const es = Store.all('entry').filter(e => M.links(e.id).length); if (es.length < 4) return null; let best = null;
    for (let i = 0; i < 14; i++) { const a = es[Math.floor(hash(seed + 'a' + i) * es.length)], b = es[Math.floor(hash(seed + 'b' + i) * es.length)]; if (a === b) continue; const p = M.path(a.id, b.id); if (p && p.length >= 3 && p.length <= 6 && (!best || p.length > best.length)) best = p; } return best;
  },
  neglected: () => Store.all('entry').filter(e => Date.now() - (e.visited || e.edited || e.created) > 21 * DAY).sort((a, b) => (a.visited || a.created) - (b.visited || b.created))
};
