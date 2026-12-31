/* reading.js: sources and their passages. */
const LEATHER = ['#7c2f26', '#23493f', '#2f4563', '#6a5227', '#54355a', '#2d5a5c', '#803f4d', '#454b2a'];
const spine = s => {
  const h = hash(s.id),
    t = s.title || 'Untitled';
  return `<a class="spine" href="#r-${s.id}" style="--c:${LEATHER[Math.floor(h * 8)]};--h:${196 + Math.round((h * 997) % 44)}px;--w:${46 + Math.round((h * 379) % 20)}px"><b>${esc(clip(t, 34))}</b><small>${esc((s.author || '').split(' ').at(-1))}</small></a>`;
};
VIEWS.reading = {
  title: 'Reading',
  render() {
    const ss = Store.all('source');
    return `<div class="page"><header class="top"><h1>Reading and research</h1><button class="b main" data-act="srcNew">${icon('plus')}Add a source</button></header>${
      ss.length
        ? Object.entries(READ_STATUS)
            .map(([k, n]) => {
              const g = ss.filter(s => s.status === k).sort((a, b) => b.updated - a.updated);
              return g.length
                ? `<section class="case"><h2>${n}<small>${g.length}</small></h2><div class="shelf">${g.map(spine).join('')}</div></section>`
                : '';
            })
            .join('')
        : empty('Bare shelves', 'Add a book, article, lecture or essay. A title is enough.')
    }${
      Store.all('passage').length
        ? `<h2>Latest passages</h2><div class="passages">${Store.all('passage')
            .sort((a, b) => b.created - a.created)
            .slice(0, 6)
            .map(p => passage(p, true))
            .join('')}</div>`
        : ''
    }</div>`;
  }
};
ACT.srcNew = async () => {
  const v = await ask({
    title: 'Add a source',
    fields: [
      { id: 'title', label: 'Title' },
      { id: 'author', label: 'Author or speaker' },
      { id: 'medium', label: 'Type', type: 'select', options: SOURCE_KINDS.map(k => [k, k]) },
      { id: 'status', label: 'Status', type: 'select', options: Object.entries(READ_STATUS), value: 'reading' }
    ],
    ok: 'Shelve it'
  });
  if (!v?.title.trim()) return;
  const old = M.find(v.title);
  if (old?.t === 'source') toast('This one is already on your shelf');
  App.go(M.href(old?.t === 'source' ? old : M.create('source', { ...v, title: v.title.trim() })));
};
const passage = (p, where) =>
  `<article class="pass p-${p.kind}"><header><button data-act="passEdit" data-id="${p.id}"><b>${PASSAGE_KINDS[p.kind]}</b>${p.page ? `, p. ${esc(p.page)}` : ''}</button>${where && Store.get(p.source) ? `<a href="#r-${p.source}">${esc(M.title(Store.get(p.source)))}</a>` : ''}${p.demo ? '<small>demonstration</small>' : ''}</header>${editable(p, 'text', p.kind === 'quote' ? 'The exact words' : 'Your note')}${where ? '' : editable(p, 'note', 'Why it matters', 'pnote')}${where ? '' : deriveButtons(p, ['passage'])}</article>`;
const sourceView = {
  render(r) {
    const ps = Store.all('passage')
        .filter(p => p.source === r.id)
        .sort((a, b) => (parseFloat(a.page) || 1e9) - (parseFloat(b.page) || 1e9) || a.created - b.created),
      pg = parseFloat(r.page),
      all = parseFloat(r.pages);
    return `<div class="rec"><article class="sheet">${demoMark(r)}<div class="meta">${select(
      'smed',
      SOURCE_KINDS.map(k => [k, k]),
      r.medium,
      `data-act-change="setMedium" data-id="${r.id}" aria-label="Type"`
    )}${select('sstat', Object.entries(READ_STATUS), r.status, `data-act-change="setStatus" data-id="${r.id}" aria-label="Status"`)}${subjectChips(r)}</div><textarea class="title" rows="1" id="rtitle" data-title="${r.id}" aria-label="Title">${esc(r.title)}</textarea>
    <div class="facts">${field(r, 'author', 'Author')}${field(r, 'year', 'Year')}${field(r, 'page', 'On page', 'inputmode="numeric"')}${field(r, 'pages', 'Of', 'inputmode="numeric"')}${field(r, 'url', 'Link', 'type="url" placeholder="https://"')}</div>${/^https:\/\//.test(r.url || '') ? `<p><a href="${esc(r.url)}" target="_blank" rel="noopener">Open the source</a></p>` : ''}${pg && all ? `<div class="ribbon" role="img" aria-label="Page ${pg} of ${all}"><i style="width:${Math.min(100, (pg / all) * 100)}%"></i></div>` : ''}
    ${jumps([
      ['passages', 'Passages', ps.length],
      ['connections', 'Connections', M.links(r.id).length]
    ])}
    <h3>What I take from it</h3>${editable(r, 'takeaway', 'The one thing worth remembering')}<header class="top" id="passages"><h3>Passages and notes</h3><div class="chips">${Object.entries(
      PASSAGE_KINDS
    )
      .map(([k, n]) => `<button class="chip" data-act="passNew" data-k="${k}" data-id="${r.id}">+ ${n}</button>`)
      .join(
        ''
      )}</div></header>${ps.map(p => passage(p)).join('') || '<p class="soft">Add a quotation, annotation or takeaway. Any of them can become an entry, an exercise, an argument or a journal page.</p>'}</article><aside>${connections(r)}<section class="side" id="more"><button class="b quiet" data-act="trash" data-id="${r.id}">${icon('trash')}Delete source and its passages</button></section></aside></div>`;
  }
};
ACT.setMedium = el => mutate(el.dataset.id, r => (r.medium = el.value));
ACT.setStatus = el => {
  mutate(el.dataset.id, r => (r.status = el.value));
  if (el.value === 'finished' && !M.events().some(e => e.k === 'finish' && e.id === el.dataset.id)) {
    M.log('finish', el.dataset.id);
    toast('Finished. What will you keep from it?', () => Editor.open($('[data-path=takeaway]')), 'Write it');
  }
};
const passForm = p =>
  ask({
    title: p.id ? 'This passage' : PASSAGE_KINDS[p.kind],
    fields: [
      { id: 'kind', label: 'Type', type: 'select', options: Object.entries(PASSAGE_KINDS), value: p.kind },
      { id: 'text', label: 'Text', type: 'area', rows: 6, value: p.text, hint: p.kind === 'quote' ? 'Copy the exact words' : '' },
      { id: 'page', label: 'Page, chapter or timestamp', value: p.page },
      { id: 'note', label: 'Why it matters', type: 'area', rows: 2, value: p.note },
      ...(p.id ? [{ id: 'del', label: 'Delete this passage', type: 'check' }] : [])
    ]
  });
ACT.passNew = async b => {
  const v = await passForm({ kind: b.dataset.k });
  if (!v?.text.trim()) return;
  M.create('passage', { ...v, source: b.dataset.id });
  toast('Kept with this source');
};
ACT.passEdit = async b => {
  const p = Store.get(b.dataset.id),
    v = await passForm(p);
  if (!v) return;
  if (v.del) return removeWithUndo(p.id, 'Passage');
  delete v.del;
  mutate(p.id, r => Object.assign(r, v));
};
