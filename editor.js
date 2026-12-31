/* editor.js: writing. Tap any text to edit it in place; it saves by itself. Handles the caret, the toolbar and [[references]]. */
const editable = (r, path, hint = 'Tap to write', cls = '') =>
  `<div class="ed ${cls}" tabindex="0" role="button" aria-label="Edit: ${esc(hint)}" data-ed="${r.id}" data-path="${path}" data-hint="${esc(hint)}">${edBody(getPath(r, path), hint)}</div>`;
const edBody = (v, hint) => (v?.trim() ? md(v) : `<p class="hint">${esc(hint)}</p>`);

/* let a text box grow with its text, without the page jumping */
const SIZES_ITSELF = CSS.supports?.('field-sizing', 'content');
const grow = t => {
  if (SIZES_ITSELF) return;
  const s = t.closest('.outline,#view,dialog'),
    y = s?.scrollTop;
  t.style.height = 'auto';
  t.style.height = t.scrollHeight + 2 + 'px';
  if (s) s.scrollTop = y;
};

const Editor = {
  cur: null,
  touch: matchMedia('(pointer:coarse)').matches,

  open(box, x, y) {
    const r = Store.get(box?.dataset.ed);
    if (!r || this.cur?.box === box) return;
    this.close();
    if (!$('#toast button')) hideToast(); // a plain message never covers the line you are writing
    M.beforeEdit(r);
    const path = box.dataset.path,
      value = getPath(r, path) || '',
      at = x == null ? value.length : this.offset(box, x, y, value),
      ta = document.createElement('textarea');
    ta.value = value;
    ta.id = 'ed-' + path.replace(/\W/g, '-');
    ta.placeholder = box.dataset.hint;
    ta.setAttribute('aria-label', box.dataset.hint);
    box.replaceChildren(ta);
    box.classList.add('on');
    box.removeAttribute('role');
    box.removeAttribute('tabindex');
    this.cur = { box, ta, id: r.id, path, was: value };
    grow(ta);
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(at, at);
    document.body.classList.add('writing');
    this.showCaret();
    ta.addEventListener('input', () => {
      grow(ta);
      Pending.set('ed:' + r.id + path, () => this.save(r.id, path, ta.value));
      this.suggest();
      this.showCaret();
    });
    ta.addEventListener('keydown', e => this.key(e));
    ta.addEventListener('blur', () =>
      setTimeout(() => this.cur?.ta === ta && document.activeElement !== ta && !document.hidden && this.close(), 150)
    );
  },
  save(id, path, value) {
    const r = Store.get(id);
    if (!r || getPath(r, path) === value) return;
    setPath(r, path, value);
    M.touch(r);
    Store.put(r, { quiet: true });
  },
  close() {
    const c = this.cur;
    if (!c) return;
    this.cur = null;
    Pending.flush();
    this.closeRefs();
    document.body.classList.remove('writing');
    const now = getPath(Store.get(c.id) || {}, c.path) || '';
    c.box.classList.remove('on');
    c.box.setAttribute('role', 'button');
    c.box.tabIndex = 0;
    c.box.innerHTML = edBody(now, c.box.dataset.hint);
    if (now !== c.was || App.stale) App.refreshSoon();
  },

  key(e) {
    const ta = this.cur?.ta;
    if (!ta) return;
    if (e.key === 'Escape') {
      e.stopPropagation();
      return this.refs ? this.closeRefs() : this.close();
    }
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) return this.close();
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      // carry a list on to the next line; an empty item ends it
      const start = ta.value.lastIndexOf('\n', ta.selectionStart - 1) + 1,
        line = ta.value.slice(start, ta.selectionStart),
        m = line.match(/^(\s*)([-*]|(\d+)[.)]) (.*)$/);
      if (!m || ta.selectionStart !== ta.selectionEnd) return;
      e.preventDefault();
      if (!m[4].trim()) {
        ta.setSelectionRange(start, ta.selectionStart);
        return this.insert('');
      }
      this.insert('\n' + m[1] + (m[3] ? +m[3] + 1 + m[2].slice(m[3].length) : m[2]) + ' ');
    }
  },
  insert(text) {
    const ta = this.cur.ta;
    ta.focus({ preventScroll: true });
    // execCommand keeps the keyboard's own undo working
    if (!(text ? document.execCommand('insertText', false, text) : document.execCommand('delete'))) {
      ta.setRangeText(text, ta.selectionStart, ta.selectionEnd, 'end');
      ta.dispatchEvent(new Event('input'));
    }
  },
  tool(k) {
    const ta = this.cur?.ta;
    if (!ta) return;
    if (k === 'done') return (ta.blur(), this.close());
    const sel = ta.value.slice(ta.selectionStart, ta.selectionEnd);
    if (k === 'link') return (this.insert(sel ? `[[${sel}]]` : '[['), this.suggest());
    if (k === 'bold') {
      this.insert(`**${sel}**`);
      if (!sel) ta.setSelectionRange(ta.selectionStart - 2, ta.selectionStart - 2);
      return;
    }
    const mark = k === 'list' ? '- ' : '> ',
      at = ta.selectionStart,
      start = ta.value.lastIndexOf('\n', at - 1) + 1,
      has = ta.value.startsWith(mark, start);
    ta.setSelectionRange(start, has ? start + 2 : start);
    this.insert(has ? '' : mark);
    const p = Math.max(start, at + (has ? -2 : 2));
    ta.setSelectionRange(p, p);
  },

  /* where in the raw text did the finger land? walk the visible text through its source */
  offset(box, x, y, src) {
    const p = document.caretPositionFromPoint?.(x, y),
      r = p
        ? { n: p.offsetNode, o: p.offset }
        : (q => q && { n: q.startContainer, o: q.startOffset })(document.caretRangeFromPoint?.(x, y));
    if (!r || !box.contains(r.n) || $('.hint', box)) return src.length;
    const range = document.createRange();
    range.setStart(box, 0);
    range.setEnd(r.n, r.o);
    const before = range.toString(),
      seen = before.replace(/\s/g, '');
    let j = 0,
      i = 0;
    while (i < src.length && j < seen.length) {
      if (src[i] === seen[j]) j++;
      i++;
    }
    if (/\s$/.test(before)) while (/\s/.test(src[i] || '')) i++;
    return j === seen.length ? i : src.length;
  },
  /* keep the line being typed in view, above the keyboard and toolbar */
  showCaret() {
    const ta = this.cur?.ta,
      s = ta?.closest('.outline,#view');
    if (!s) return;
    const m = (this.mirror ??= document.body.appendChild(Object.assign(document.createElement('div'), { className: 'mirror' }))),
      c = getComputedStyle(ta);
    for (const k of ['font', 'letterSpacing', 'padding', 'border', 'lineHeight']) m.style[k] = c[k];
    m.style.width = ta.offsetWidth + 'px';
    m.textContent = ta.value.slice(0, ta.selectionEnd) + '\u200b';
    const line = parseFloat(c.lineHeight) || 28,
      bottom = ta.getBoundingClientRect().top + m.offsetHeight - parseFloat(c.paddingBottom),
      v = s.getBoundingClientRect();
    if (bottom > v.bottom - 20) s.scrollTop += bottom - v.bottom + 20;
    else if (bottom - line < v.top + 12) s.scrollTop -= v.top + 12 - bottom + line;
  },

  /* ---- [[ suggestions ---- */
  closeRefs() {
    this.refs?.remove();
    this.refs = null;
  },
  suggest() {
    this.closeRefs();
    const ta = this.cur?.ta,
      m = ta?.value.slice(0, ta.selectionStart).match(/\[\[([^\]\n]{0,60})$/);
    if (!m) return;
    const q = m[1].trim(),
      hits = M.search(q, { types: ['entry', 'source', 'arg'], limit: this.touch ? 4 : 6 }),
      box = (this.refs = document.createElement('div'));
    box.className = 'refs';
    box.innerHTML =
      hits.map(r => `<button type="button" data-t="${esc(r.title)}">${glyph(M.mark(r))}${esc(r.title)}</button>`).join('') +
        (q && !M.find(q) ? `<button type="button" data-t="${esc(q)}">${icon('plus')}“${esc(q)}”, to write later</button>` : '') ||
      '<p>Keep typing a title</p>';
    box.addEventListener('mousedown', e => e.preventDefault());
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-t]');
      if (!b) return;
      const at = ta.selectionStart;
      ta.setSelectionRange(at - m[1].length, at + (ta.value.startsWith(']]', at) ? 2 : 0));
      this.insert(b.dataset.t + ']]');
      this.closeRefs();
    });
    this.touch ? $('#assist').prepend(box) : ta.after(box);
  }
};
$('#assist').addEventListener('mousedown', e => e.preventDefault()); // keeps the keyboard open
$('#assist').addEventListener('click', e => {
  const b = e.target.closest('[data-tool]');
  if (b) Editor.tool(b.dataset.tool);
});

/* titles are committed when you leave them, so references are rewritten once, from the old name to the final one */
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset?.title) {
    grow(t);
    Pending.set('title', () => commitTitle(t), null);
  }
  if (t.dataset?.in)
    Pending.set('in:' + t.dataset.path, () => {
      const r = Store.get(t.dataset.in);
      if (!r || getPath(r, t.dataset.path) === t.value) return;
      setPath(r, t.dataset.path, t.value);
      M.touch(r);
      M.noticed(r, t.dataset.path);
      Store.put(r, { quiet: true });
    });
});
function commitTitle(t) {
  const r = Store.get(t.dataset.title),
    title = t.value.replace(/\s+/g, ' ').trim();
  if (!r) return;
  if (!title && r.t !== 'journal') {
    t.value = r.title;
    return grow(t);
  }
  if (M.rename(r, title) === 'clash') toast(`Another record is also called “${clip(title, 30)}”`);
}
document.addEventListener('focusout', e => {
  if (!e.target.closest?.('#view')) return;
  if (e.target.dataset.title || e.target.dataset.in) {
    Pending.flush();
    App.stale = true;
  }
  if (App.stale && !Editor.cur) App.refreshSoon();
});
