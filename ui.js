/* ui.js: shared interface pieces: text rendering, edit-in-place, dialogs, picker, capture, connections. */
const ACT = {};          // every button names an action: data-act="name"; views add their own here
const VIEWS = {};        // every screen registers itself here

/* ---- text: a small Markdown with [[cross-references]] ---- */
function inline(s) {
  return esc(s)
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, t, label) => { const raw = t.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>'), r = M.find(raw); return r ? `<a class="ref" href="${M.href(r)}">${label || t}</a>` : `<button class="ref new" data-act="stub" data-title="${t}" title="Not written yet. Tap to begin it.">${label || t}</button>`; })
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*\w])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/(^|[\s(])(https:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
}
function md(text) {
  return String(text || '').trim().split(/\n{2,}/).map(b => {
    const ls = b.split('\n');
    if (ls.every(l => /^\s*[-*] /.test(l))) return `<ul>${ls.map(l => `<li>${inline(l.replace(/^\s*[-*] /, ''))}</li>`).join('')}</ul>`;
    if (ls.every(l => /^\s*\d+[.)] /.test(l))) return `<ol>${ls.map(l => `<li>${inline(l.replace(/^\s*\d+[.)] /, ''))}</li>`).join('')}</ol>`;
    if (ls.every(l => /^>/.test(l))) return `<blockquote>${inline(ls.map(l => l.replace(/^>\s?/, '')).join('\n')).replace(/\n/g, '<br>')}</blockquote>`;
    const h = b.match(/^(#{1,3}) (.+)$/); if (h) return `<h4>${inline(h[2])}</h4>`;
    return `<p>${inline(b).replace(/\n/g, '<br>')}</p>`;
  }).join('');
}

/* ---- edit in place ----
   editable(rec, 'path.to.text', hint) draws text; tapping it swaps in a textarea; leaving saves. */
const editable = (r, path, hint = 'Tap to write', cls = '') => `<div class="ed ${cls}" tabindex="0" role="button" aria-label="Edit: ${esc(hint)}" data-ed="${r.id}" data-path="${path}" data-hint="${esc(hint)}">${edBody(getPath(r, path), hint)}</div>`;
const edBody = (v, hint) => v?.trim() ? md(v) : `<p class="hint">${esc(hint)}</p>`;
const grow = t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; };
function openEditor(box) {
  const r = Store.get(box.dataset.ed); if (!r || $('textarea', box)) return;
  M.beforeEdit(r); const path = box.dataset.path, ta = document.createElement('textarea');
  ta.value = getPath(r, path) || ''; ta.id = 'ed-' + path.replace(/\W/g, '-'); ta.placeholder = box.dataset.hint; ta.setAttribute('aria-label', box.dataset.hint);
  box.replaceChildren(ta); box.classList.add('on'); box.removeAttribute('role'); box.removeAttribute('tabindex'); grow(ta); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
  let dirty = false; const save = () => { if (!dirty) return; dirty = false; const cur = Store.get(r.id); if (!cur) return; setPath(cur, path, ta.value); M.touch(cur); Store.put(cur, { quiet: true }); }, soon = () => Pending.set('ed:' + r.id + path, save);
  ta.addEventListener('input', () => { dirty = true; grow(ta); soon(); suggestRefs(ta); });
  ta.addEventListener('keydown', e => { if (e.key === 'Escape' && !refBox) { e.stopPropagation(); ta.blur(); } });
  ta.addEventListener('blur', () => setTimeout(() => { if (document.activeElement === ta) return; closeRefs(); const wrote = dirty; save(); box.classList.remove('on'); box.setAttribute('role', 'button'); box.tabIndex = 0; const cur = Store.get(r.id); box.innerHTML = edBody(cur ? getPath(cur, path) : '', box.dataset.hint); if (wrote || App.stale) App.refreshSoon(); }, 120));
}
/* single-line inputs: data-in="id" data-path="…" save as you type */
const field = (r, path, label, attrs = '') => `<label class="f"><span>${label}</span><input id="f-${path.replace(/\W/g, '-')}" data-in="${r.id}" data-path="${path}" value="${esc(getPath(r, path) ?? '')}" ${attrs}></label>`;
const select = (id, options, value, attrs = '') => `<select id="${id}" ${attrs}>${options.map(([v, n]) => `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;

/* ---- [[ autocomplete ---- */
let refBox = null;
const closeRefs = () => { refBox?.remove(); refBox = null; };
function suggestRefs(ta) {
  const before = ta.value.slice(0, ta.selectionStart), m = before.match(/\[\[([^\]\n]{0,60})$/); closeRefs(); if (!m) return;
  const hits = M.search(m[1], { types: ['entry', 'source', 'arg'], limit: 6 }); refBox = document.createElement('div'); refBox.className = 'refs';
  refBox.innerHTML = hits.map(r => `<button type="button" data-t="${esc(r.title)}">${glyph(M.mark(r))}${esc(r.title)}</button>`).join('') + (m[1].trim() && !M.find(m[1]) ? `<button type="button" data-t="${esc(m[1].trim())}">Refer to “${esc(m[1].trim())}”, to be written later</button>` : '') || '<p>Keep typing a title</p>';
  refBox.addEventListener('pointerdown', e => { const b = e.target.closest('[data-t]'); if (!b) return; e.preventDefault(); const start = ta.selectionStart - m[1].length, after = ta.value.slice(ta.selectionStart).replace(/^\]\]/, ''); ta.value = ta.value.slice(0, start) + b.dataset.t + ']]' + after; const p = start + b.dataset.t.length + 2; ta.focus(); ta.setSelectionRange(p, p); closeRefs(); ta.dispatchEvent(new Event('input')); });
  ta.after(refBox);
}

/* ---- toast, with undo ---- */
let toastTimer;
function toast(text, undo, label = 'Undo') {
  const t = $('#toast'); t.innerHTML = `<span>${esc(text)}</span>${undo ? `<button id="undo">${esc(label)}</button>` : ''}`; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidden = true, undo ? 9000 : 3200);
  if (undo) $('#undo').onclick = () => { undo(); t.hidden = true; };
}
const removeWithUndo = (id, label) => { const gone = M.remove(id); toast(`${label} deleted`, () => M.restore(gone)); };

/* ---- dialogs ---- */
function dialog(html, cls = '') {
  const d = document.createElement('dialog'); d.className = cls; d.innerHTML = `<button class="ib close" data-close aria-label="Close">${icon('x')}</button>${html}`; document.body.append(d);
  d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-close]')) d.close(); }); d.addEventListener('close', () => { d.remove(); App.stale && App.refreshSoon(); });
  d.showModal(); return d;
}
/* ask({title, fields:[{id,label,type,value,options,hint}], ok}) → values, or null */
function ask({ title, note = '', fields = [], ok = 'Save', danger }) {
  return new Promise(res => {
    const d = dialog(`<form method="dialog"><h2>${esc(title)}</h2>${note ? `<p class="soft">${esc(note)}</p>` : ''}${fields.map(f => `<label class="f"><span>${esc(f.label)}</span>${f.type === 'area' ? `<textarea id="q-${f.id}" rows="${f.rows || 4}" placeholder="${esc(f.hint || '')}">${esc(f.value || '')}</textarea>` : f.type === 'select' ? select('q-' + f.id, f.options, f.value) : f.type === 'check' ? `<input type="checkbox" id="q-${f.id}" ${f.value ? 'checked' : ''}>` : `<input id="q-${f.id}" type="${f.type || 'text'}" value="${esc(f.value || '')}" placeholder="${esc(f.hint || '')}" autocomplete="off">`}</label>`).join('')}<div class="row end"><button type="button" class="b" data-close>Cancel</button><button class="b main ${danger ? 'danger' : ''}">${esc(ok)}</button></div></form>`);
    let out = null; $('form', d).addEventListener('submit', e => { e.preventDefault(); out = Object.fromEntries(fields.map(f => { const el = $('#q-' + f.id, d); return [f.id, f.type === 'check' ? el.checked : el.value]; })); d.close(); });
    d.addEventListener('close', () => res(out)); $('input:not([type=color]):not([type=checkbox]),textarea', d)?.focus();
  });
}

/* ---- picker: search everything; also creates. Used by ⌘K, connecting and referencing ---- */
function pick({ title = 'Go to', types, create = true, not = [], place = 'Search titles and text' } = {}) {
  return new Promise(res => {
    const d = dialog(`<h2>${esc(title)}</h2><input id="pick" placeholder="${esc(place)}" autocomplete="off" aria-label="${esc(place)}"><div class="hits" role="listbox"></div>`, 'pick'), inp = $('#pick', d), box = $('.hits', d); let at = 0, hits = [], out = null;
    const draw = () => { const q = inp.value.trim(); hits = M.search(q, { types, limit: 40 }).filter(r => !not.includes(r.id)); if (create && q && !M.find(q)) hits.push({ fresh: q }); at = Math.min(at, Math.max(0, hits.length - 1)); box.innerHTML = hits.map((r, i) => r.fresh ? `<button data-i="${i}" class="${i === at ? 'at' : ''}">${icon('plus')}<span>New entry: <b>${esc(r.fresh)}</b></span></button>` : `<button data-i="${i}" class="${i === at ? 'at' : ''}">${glyph(M.mark(r))}<span>${esc(M.title(r))}<small>${esc(M.mark(r).name)}${r.subjects?.length ? ', ' + r.subjects.map(s => M.subject(s).name).join(', ') : ''}</small></span></button>`).join('') || `<p class="soft">Nothing by that name yet.</p>`; };
    const take = i => { const h = hits[i]; if (!h) return; out = h.fresh ? M.create('entry', { title: h.fresh }) : h; d.close(); };
    inp.addEventListener('input', () => { at = 0; draw(); });
    inp.addEventListener('keydown', e => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % (hits.length || 1); draw(); $('.at', box)?.scrollIntoView({ block: 'nearest' }); } else if (e.key === 'Enter') { e.preventDefault(); take(at); } });
    box.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) take(+b.dataset.i); }); d.addEventListener('close', () => res(out)); draw(); inp.focus();
  });
}
ACT.search = async () => { const r = await pick({ title: 'Find anything', place: 'A thinker, a book, half a phrase…' }); if (r) App.go(M.href(r)); };

/* ---- capture: one box, nothing required ---- */
const CAPTURE = { thought: 'Thought', quote: 'Quotation', question: 'Question', concept: 'Concept' };
ACT.capture = () => {
  const draft = local.get('draft', {}); let kind = draft.kind || '';
  const guess = t => /^["“>]/.test(t.trim()) ? 'quote' : /\?\s*$/.test(t) ? 'question' : t.trim() && t.trim().split(/\s+/).length <= 4 ? 'concept' : 'thought';
  const d = dialog(`<form method="dialog"><h2>Catch it before it goes</h2><textarea id="cap" rows="5" placeholder="A thought, a line you just read, a question, a name to look up…" aria-label="Capture">${esc(draft.text || '')}</textarea><div class="chips" role="group" aria-label="Kind">${Object.entries(CAPTURE).map(([k, n]) => `<button type="button" class="chip" data-k="${k}">${n}</button>`).join('')}</div><div class="row end"><span class="soft grow">Goes to your inbox. Sort it later.</span><button type="button" class="b" id="capmore">Keep, add another</button><button class="b main">Keep it</button></div></form>`, 'capture');
  if (Pwa.on && navigator.clipboard?.readText) { const p = document.createElement('button'); p.type = 'button'; p.className = 'chip add'; p.textContent = 'Paste'; p.onclick = async () => { try { const t = await navigator.clipboard.readText(); if (t) { ta.value += (ta.value && !/\s$/.test(ta.value) ? '\n' : '') + t; ta.dispatchEvent(new Event('input')); } } catch { toast('Hold the text box and choose Paste'); } ta.focus(); }; $('.chips', d).append(p); }
  const ta = $('#cap', d), show = () => $$('.chip[data-k]', d).forEach(c => c.setAttribute('aria-pressed', c.dataset.k === (kind || (ta.value.trim() ? guess(ta.value) : '')))); show();
  ta.addEventListener('input', () => { local.set('draft', { text: ta.value, kind }); show(); }); $$('.chip[data-k]', d).forEach(c => c.onclick = () => { kind = kind === c.dataset.k ? '' : c.dataset.k; show(); ta.focus(); });
  const save = more => { const text = ta.value.trim(); if (!text) return ta.focus(); M.create('inbox', { text, kind: kind || guess(text) }); local.set('draft', {}); if (more) { ta.value = ''; kind = ''; show(); ta.focus(); } else d.close(); toast('Kept in your inbox'); }; $('#capmore', d).onclick = () => save(true);
  $('form', d).addEventListener('submit', e => { e.preventDefault(); save(); }); ta.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save(); } }); ta.focus();
};

/* ---- turn anything into anything ----
   derive(text, target, origin): the new record keeps a link to where it came from. */
const TARGETS = { entry: 'Entry', card: 'Exercise', arg: 'Argument', journal: 'Journal entry', passage: 'Passage in a source' };
async function derive(text, target, origin, { quote } = {}) {
  const from = origin && origin.t !== 'inbox' ? origin : null; let made; quote ??= origin?.kind === 'quote';
  const src = origin?.t === 'passage' ? origin : null, short = text.length <= 60 && !text.includes('\n');
  if (target === 'card') return editCard({ kind: 'recall', back: text, on: from?.t === 'entry' ? [from.id] : [], from: from?.id }, origin);
  if (target === 'entry') {
    let title = short ? text.replace(/[.?]$/, m => m === '?' ? '?' : '') : null; if (title === null) { const a = await ask({ title: 'Name this entry', note: clip(text, 160), fields: [{ id: 'title', label: 'Title', hint: 'The idea in a few words' }], ok: 'Create entry' }); if (!a?.title.trim()) return; title = a.title.trim(); }
    const old = M.find(title); if (old?.t === 'entry') { const c = structuredClone(old); if (!short) c.sections.push({ id: uid(), label: 'Note', stance: 'mine', text }); M.touch(c); made = Store.put(c); toast('Added to the entry you already have'); }
    else made = M.create('entry', { title, kind: origin?.kind === 'question' ? 'question' : 'concept', sections: short ? [] : [quote ? { id: uid(), label: 'Quotation', stance: 'author', quote: true, text, source: src?.source || '', page: src?.page || '' } : { id: uid(), label: 'My interpretation', stance: 'mine', text }] });
  }
  if (target === 'journal') made = M.create('journal', { kind: ['question'].includes(origin?.kind) ? 'question' : 'thought', text: quote ? text.split('\n').map(l => '> ' + l).join('\n') + '\n\n' : text });
  if (target === 'arg') {
    const args = Store.all('arg'), a = args.length ? await ask({ title: 'Use this in an argument', note: clip(text, 160), fields: [{ id: 'arg', label: 'Where', type: 'select', options: [['', 'A new argument'], ...args.map(x => [x.id, M.title(x)])] }, { id: 'role', label: 'As', type: 'select', options: Object.entries(ROLES).map(([k, r]) => [k, r.name]), value: quote || src ? 'evidence' : 'claim' }], ok: 'Add it' }) : { arg: '', role: quote ? 'evidence' : 'claim' }; if (!a) return;
    const card = { id: uid(), role: a.role, text, x: 0, y: 0, ref: from?.id || '' };
    if (a.arg) { made = structuredClone(Store.get(a.arg)); card.y = Math.max(0, ...made.cards.map(c => c.y)) + 190; made.cards.push(card); Store.put(made); } else made = M.create('arg', { title: clip(text, 60), cards: [card] });
  }
  if (target === 'passage') { const s = await pick({ title: 'Which source is it from?', types: ['source'], create: false, place: 'Search your reading' }); if (!s) return; M.create('passage', { source: s.id, text, kind: origin?.kind === 'quote' ? 'quote' : 'note' }); made = s; }
  if (from && made) M.connect(made.id, from.t === 'passage' ? from.source : from.id, 'drawn');
  if (origin?.t === 'inbox') { const gone = Store.del(origin.id); toast(`Moved out of the inbox`, () => { Store.put(gone); }); }
  if (made) App.go(M.href(made)); return made;
}
const deriveButtons = (r, skip = []) => `<div class="turn"><span class="soft">Make it</span>${Object.entries(TARGETS).filter(([k]) => !skip.includes(k)).map(([k, n]) => `<button class="chip" data-act="derive" data-to="${k}" data-id="${r.id}">${n}</button>`).join('')}</div>`;
ACT.derive = b => { const r = Store.get(b.dataset.id); derive(r.text || M.title(r), b.dataset.to, r); };
ACT.stub = async b => { const t = b.dataset.title, on = b.closest('[data-ed]')?.dataset.ed, r = M.create('entry', { title: t }); if (['entry', 'source', 'arg', 'journal'].includes(Store.get(on)?.t)) M.connect(on, r.id); App.go(M.href(r)); };

/* selected text anywhere → a floating bar offering the same transformations */
let picked = null;
document.addEventListener('selectionchange', debounce(() => {
  const s = getSelection(), bar = $('#selbar'), host = !s.isCollapsed && s.anchorNode?.parentElement?.closest?.('[data-ed]'); const text = s.toString().trim();
  if (!host || text.length < 3 || $('textarea', host)) { bar.hidden = true; return; } picked = { text, id: host.dataset.ed }; bar.hidden = false;
}, 180));
ACT.sel = b => { const p = picked; $('#selbar').hidden = true; getSelection().removeAllRanges(); if (p) derive(p.text, b.dataset.to, Store.get(p.id), { quote: false }); };

/* ---- connections, the same block on every record ---- */
function connections(r) {
  const groups = new Map(); for (const l of M.links(r.id)) (groups.get(l.name) || groups.set(l.name, []).get(l.name)).push(l); const ment = M.mentions(r.id).filter(m => !M.links(r.id).some(l => l.id === m.id));
  return `<section class="side"><h3>Connections</h3>${[...groups].map(([n, ls]) => `<div class="rel"><span>${esc(n)}</span>${ls.map(l => { const o = Store.get(l.id); return `<div class="lk"><a href="${M.href(o)}">${glyph(M.mark(o))}${esc(M.title(o))}</a><button class="ib" data-act="unlink" data-id="${l.link.id}" aria-label="Remove connection to ${esc(M.title(o))}">${icon('x')}</button></div>`; }).join('')}</div>`).join('')}
  ${ment.length ? `<div class="rel"><span>mentioned in</span>${ment.map(o => `<div class="lk"><a href="${M.href(o)}">${glyph(M.mark(o))}${esc(M.title(o))}</a></div>`).join('')}</div>` : ''}${groups.size || ment.length ? '' : '<p class="soft">Nothing yet. One connection is enough to place it on the map.</p>'}<button class="b" data-act="connect" data-id="${r.id}">${icon('link')}Connect</button></section>`;
}
async function connectTo(a, b) {
  const opts = Store.config.relations.flatMap(r => r.inverse && r.inverse !== r.name ? [[r.id + '>', r.name], [r.id + '<', r.inverse]] : [[r.id + '>', r.name]]);
  const v = await ask({ title: 'How are they related?', fields: [{ id: 'rel', label: `${M.title(a)} …`, type: 'select', options: opts, value: 'related>' }, { id: 'new', label: 'Or name your own relationship', hint: 'anticipates' }, { id: 'inv', label: 'How it reads from the other side (optional)', hint: 'is anticipated by' }], ok: `… ${clip(M.title(b), 26)}` }); if (!v) return;
  let id = v.rel.slice(0, -1), back = v.rel.endsWith('<'); if (v.new.trim()) { id = slug(v.new); back = false; if (!Store.config.relations.some(r => r.id === id)) M.editConfig(c => c.relations.push({ id, name: v.new.trim(), inverse: v.inv.trim() || v.new.trim() })); }
  back ? M.connect(b.id, a.id, id) : M.connect(a.id, b.id, id); toast(`Connected ${M.title(a)} and ${M.title(b)}`);
}
ACT.connect = async b => { const a = Store.get(b.dataset.id), o = await pick({ title: `Connect ${M.title(a)} to…`, types: ['entry', 'source', 'arg', 'journal'], not: [a.id] }); if (o) connectTo(a, o); };
ACT.unlink = b => { const l = Store.del(b.dataset.id); toast('Connection removed', () => Store.put(l)); };

const demoMark = r => r.demo ? `<span class="demo">Demonstration${r.touched ? ', edited by you' : ''}</span>` : '';
const recLink = r => `<a class="rlink" href="${M.href(r)}">${glyph(M.mark(r))}<span>${esc(M.title(r))}</span></a>`;
const empty = (title, text, act = '') => `<div class="empty"><h3>${title}</h3><p>${text}</p>${act}</div>`;
ACT.trash = b => { const r = Store.get(b.dataset.id); removeWithUndo(r.id, M.title(r)); if (b.dataset.then) App.go(b.dataset.then); };
