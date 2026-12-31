/* ui.js: the smallest shared pieces: actions, screens, text, form fields and links to records. */
const ACT = {}; // every button names an action: data-act="name"; each file adds its own here
const VIEWS = {}; // every screen registers itself here

/* draw only when something changed, so a tap never lands on a button that was just replaced */
const setHtml = (el, html) => {
  if (el._html !== html) el.innerHTML = el._html = html;
};

/* ---- text: a small Markdown with [[cross-references]] ---- */
function inline(s) {
  return esc(s)
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, t, label) => {
      const raw = t
          .replace(/&amp;/g, '&')
          .replace(/&#39;/g, "'")
          .replace(/&quot;/g, '"')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>'),
        r = M.find(raw);
      return r
        ? `<a class="ref" href="${M.href(r)}">${label || t}</a>`
        : `<button class="ref new" data-act="stub" data-title="${t}" title="Not written yet. Tap to begin it.">${label || t}</button>`;
    })
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/(^|[\s(])(https:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
}
function md(text) {
  return String(text || '')
    .trim()
    .split(/\n{2,}/)
    .map(b => {
      const ls = b.split('\n');
      if (ls.every(l => /^\s*[-*] /.test(l))) return `<ul>${ls.map(l => `<li>${inline(l.replace(/^\s*[-*] /, ''))}</li>`).join('')}</ul>`;
      if (ls.every(l => /^\s*\d+[.)] /.test(l)))
        return `<ol>${ls.map(l => `<li>${inline(l.replace(/^\s*\d+[.)] /, ''))}</li>`).join('')}</ol>`;
      if (ls.every(l => /^>/.test(l)))
        return `<blockquote>${inline(ls.map(l => l.replace(/^>\s?/, '')).join('\n')).replace(/\n/g, '<br>')}</blockquote>`;
      const h = b.match(/^(#{1,3}) (.+)$/);
      if (h) return `<h4>${inline(h[2])}</h4>`;
      return `<p>${inline(b).replace(/\n/g, '<br>')}</p>`;
    })
    .join('');
}

/* single-line inputs: data-in="id" data-path="…" save as you type */
const field = (r, path, label, attrs = '') =>
  `<label class="f"><span>${label}</span><input id="f-${path.replace(/\W/g, '-')}" data-in="${r.id}" data-path="${path}" value="${esc(getPath(r, path) ?? '')}" ${attrs}></label>`;
const select = (id, options, value, attrs = '') =>
  `<select id="${id}" ${attrs}>${options.map(([v, n]) => `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;

const demoMark = r => (r.demo ? `<span class="demo">Demonstration${r.touched ? ', edited by you' : ''}</span>` : '');
const recLink = (r, small = '') =>
  `<a class="rlink" href="${M.href(r)}">${glyph(M.mark(r))}<span>${esc(M.title(r))}${small ? `<small>${esc(small)}</small>` : ''}</span></a>`;
const empty = (title, text, act = '') => `<div class="empty"><h3>${title}</h3><p>${text}</p>${act}</div>`;
const chipSet = (act, options, on, data = '') =>
  options
    .map(([k, n]) => `<button class="chip" data-act="${act}" data-k="${esc(k)}" ${data} aria-pressed="${on(k)}">${n}</button>`)
    .join('');
const milestone = m =>
  `<p class="mile"><small>${fmtDate(m.at)}</small>${m.id && Store.get(m.id) ? `<a href="${M.href(Store.get(m.id))}">${esc(m.text)}</a>` : esc(m.text)}</p>`;
/* an exercise, wherever one is listed */
const cardState = c => (c.suspended ? 'resting' : !c.srs.last ? 'new' : c.srs.due <= Date.now() ? 'due now' : 'next ' + fmtDate(c.srs.due));
const cardRow = (c, extra = '') =>
  `<button class="ex" data-act="cardEdit" data-id="${c.id}"><small>${CARD_TYPES[c.kind].name}, ${cardState(c)}${extra}</small>${esc(clip(c.front, 140))}</button>`;
/* subjects, on anything that has them */
const subjectChips = r =>
  `${(r.subjects || []).map(s => `<button class="chip" data-act="subjects" data-id="${r.id}">${esc(M.subject(s).name)}</button>`).join('')}<button class="chip add" data-act="subjects" data-id="${r.id}">${r.subjects?.length ? '+' : '+ Subject'}</button>`;
ACT.subjects = b => {
  const id = b.dataset.id,
    draw = () =>
      setHtml(
        $('.chips', d),
        chipSet(
          '',
          Store.config.subjects.map(s => [s.id, esc(s.name)]),
          k => !!Store.get(id).subjects?.includes(k)
        ) + '<button class="chip add" data-new>+ New subject</button>'
      ),
    d = dialog(
      `<h2>Subjects</h2><p class="soft">Tap every one that fits.</p><div class="chips"></div><div class="row end"><button class="b main" data-close>Done</button></div>`
    );
  draw();
  $('.chips', d).addEventListener('click', async e => {
    const c = e.target.closest('.chip');
    if (!c) return;
    const k = 'new' in c.dataset ? await nameNew('subject', 'subjects') : c.dataset.k;
    if (!k) return;
    mutate(id, r => {
      const on = (r.subjects ??= []).includes(k);
      r.subjects = on && !('new' in c.dataset) ? r.subjects.filter(x => x !== k) : [...new Set([...r.subjects, k])];
    });
    draw();
  });
};
/* change a record safely: keeps the older wording, marks it edited, saves */
const mutate = (id, f, quiet) => {
  const r = structuredClone(Store.get(id));
  M.beforeEdit(r);
  f(r);
  M.touch(r);
  return Store.put(r, { quiet });
};
