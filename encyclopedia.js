/* encyclopedia.js: the list of entries, the entry page and its earlier versions. */
VIEWS.encyclopedia = {
  title: 'Encyclopedia',
  f: { q: '', kind: '', subject: '', sort: 'az', show: 200 },
  render() {
    const f = this.f;
    return `<div class="page"><header class="top"><h1>Encyclopedia</h1><button class="b main" data-act="newEntry">${icon('plus')}New entry</button></header>
    <div class="filters"><input id="enc-q" type="search" placeholder="Search titles and text" value="${esc(f.q)}" aria-label="Search entries">${select('enc-kind', [['', 'Every kind'], ...Store.config.kinds.map(k => [k.id, k.name])], f.kind, 'aria-label="Kind"')}${select('enc-subject', [['', 'Every subject'], ...Store.config.subjects.map(k => [k.id, k.name])], f.subject, 'aria-label="Subject"')}${select(
      'enc-sort',
      [
        ['az', 'A to Z'],
        ['new', 'Newest first'],
        ['old', 'Least recently visited'],
        ['level', 'Least mastered'],
        ['deg', 'Most connected']
      ],
      f.sort,
      'aria-label="Order"'
    )}</div><div id="enc-list">${this.list()}</div></div>`;
  },
  list() {
    const f = this.f,
      key = r => r.title.replace(/^(the|a|an) /i, '');
    let rs = (f.q.trim() ? M.search(f.q, { types: ['entry'], limit: 500 }) : Store.all('entry')).filter(
      r => (!f.kind || r.kind === f.kind) && (!f.subject || r.subjects?.includes(f.subject))
    );
    const by = {
      az: (a, b) => key(a).localeCompare(key(b)),
      new: (a, b) => b.created - a.created,
      old: (a, b) => (a.visited || a.created) - (b.visited || b.created),
      level: (a, b) => (a.level || 1) - (b.level || 1),
      deg: (a, b) => M.links(b.id).length - M.links(a.id).length
    }[f.sort];
    if (!f.q.trim() || f.sort !== 'az') rs.sort(by);
    if (!rs.length)
      return empty('Nothing here yet', f.q ? `No entry matches “${esc(f.q)}”.` : 'Write a title and a single line. The rest can wait.');
    let last = '';
    const more = rs.length - f.show;
    return `<div class="enc">${rs
      .slice(0, f.show)
      .map(r => {
        const L = f.sort === 'az' && !f.q ? (key(r)[0] || '#').toUpperCase() : '',
          head = L && L !== last ? `<h2 class="letter">${esc((last = L))}</h2>` : '';
        return (
          head +
          `<a class="erow" href="#r-${r.id}">${masteryRing(r.level, 30)}<span><b>${esc(M.title(r))}</b><small>${esc(clip(r.gist, 130))}</small></span><em>${glyph(M.kind(r.kind))}${esc(M.kind(r.kind).name)}</em></a>`
        );
      })
      .join(
        ''
      )}</div>${more > 0 ? `<button class="b more" data-act="encMore">Show ${Math.min(more, 200)} more of ${rs.length}</button>` : ''}`;
  },
  mount() {
    const f = this.f,
      re = () => {
        f.show = 200;
        $('#enc-list').innerHTML = this.list();
      };
    $('#enc-q').oninput = e => {
      f.q = e.target.value;
      re();
    };
    for (const k of ['kind', 'subject', 'sort'])
      $('#enc-' + k).onchange = e => {
        f[k] = e.target.value;
        re();
      };
  }
};
ACT.encMore = () => {
  VIEWS.encyclopedia.f.show += 200;
  $('#enc-list').innerHTML = VIEWS.encyclopedia.list();
};
ACT.newEntry = async () => {
  const v = await ask({
    title: 'New entry',
    fields: [
      { id: 'title', label: 'Title', hint: 'A name, an idea, a question', value: VIEWS.encyclopedia.f.q },
      { id: 'kind', label: 'Kind', type: 'select', options: Store.config.kinds.map(k => [k.id, k.name]), value: 'concept' }
    ],
    ok: 'Begin'
  });
  if (!v?.title.trim()) return;
  const old = M.find(v.title);
  if (old) {
    toast('You already have that one');
    return App.go(M.href(old));
  }
  App.go(
    M.href(
      M.create('entry', {
        title: v.title.trim(),
        kind: v.kind,
        subjects: VIEWS.encyclopedia.f.subject ? [VIEWS.encyclopedia.f.subject] : []
      })
    )
  );
  Editor.open($('.gist')); // straight on to the one line that matters most
};

const sectionView = (r, s, i) => {
  const src = s.source && Store.get(s.source);
  return `<section class="sec st-${s.stance} ${s.quote ? 'quote' : ''}"><header><button data-act="secEdit" data-id="${r.id}" data-i="${i}" title="Change this section"><b>${esc(s.label)}</b><small>${STANCES[s.stance]?.name || ''}</small></button></header><div>${editable(r, `sections.${i}.text`, s.stance === 'open' ? 'One question per line' : 'Tap to write. Type [[ to refer to another entry.')}${s.quote || src || s.cite ? `<p class="cite">${src ? `<a href="#r-${src.id}">${esc(src.title)}</a>` : esc(s.cite || '') || 'No source recorded yet'}${s.page ? `, p. ${esc(s.page)}` : ''}</p>` : ''}</div></section>`;
};
const entryView = {
  hide: new Set(), // voices hidden on this page only
  arrive() {
    this.hide.clear();
  },
  render(r) {
    const vs = M.versions(r.id),
      cards = Store.all('card').filter(c => c.on?.includes(r.id)),
      used = new Set(r.sections.map(s => s.label)),
      hide = this.hide;
    return `<div class="rec"><article class="sheet ${[...hide].map(h => 'hide-' + h).join(' ')}">${demoMark(r)}
      <div class="meta">${select('ekind', [...Store.config.kinds.map(k => [k.id, k.name]), ['+', 'New kind…']], r.kind, `data-act-change="setKind" data-id="${r.id}" aria-label="Kind"`)}${subjectChips(r)}</div>
      <textarea class="title" rows="1" id="rtitle" data-title="${r.id}" aria-label="Title" placeholder="Untitled">${esc(r.title)}</textarea>
      ${editable(r, 'gist', 'The idea in one sentence', 'gist')}
      ${jumps([
        ['connections', 'Connections', M.links(r.id).length],
        ['ladder', levelName(r.level)],
        ['exercises', 'Exercises', cards.length],
        ['more', 'More']
      ])}
      <dl>${(r.fields || []).map((f, i) => `<div><dt>${esc(f.k)}</dt><dd><button data-act="fieldEdit" data-id="${r.id}" data-i="${i}">${esc(f.v)}</button></dd></div>`).join('')}<button class="chip add" data-act="fieldEdit" data-id="${r.id}" data-i="-1">+ Fact</button></dl>
      ${
        r.sections.length > 1
          ? `<div class="voices" role="group" aria-label="Show or hide by voice"><span>Whose voice</span>${Object.entries(STANCES)
              .filter(([k]) => r.sections.some(s => s.stance === k))
              .map(
                ([k, s]) =>
                  `<button class="v-${k}" data-act="voice" data-k="${k}" aria-pressed="${!hide.has(k)}" title="${s.about}">${s.name}</button>`
              )
              .join('')}</div>`
          : ''
      }
      ${r.sections.map((s, i) => sectionView(r, s, i)).join('')}
      <div class="addsec"><span class="soft">Add</span>${Store.config.sections.map((s, i) => (used.has(s.label) && !s.quote ? '' : `<button class="chip" data-act="secAdd" data-id="${r.id}" data-i="${i}">${esc(s.label)}</button>`)).join('')}<button class="chip add" data-act="secEdit" data-id="${r.id}" data-i="-1">Something else…</button></div></article>
    <aside><section class="side" id="ladder"><h3>How well do you know it?</h3><ol class="ladder">${[...LEVELS]
      .reverse()
      .map(l => {
        const pr = (r.proofs || []).filter(p => p.n === l.n).at(-1);
        return `<li class="${l.n <= (r.level || 1) ? 'on' : ''} ${l.n === (r.level || 1) ? 'now' : ''}"><button data-act="level" data-id="${r.id}" data-n="${l.n}" ${l.n === (r.level || 1) ? 'aria-current="true"' : ''}><b>${l.name}</b><small>${l.test}</small></button>${pr ? `<button class="proof" data-act="proof" data-id="${r.id}" data-n="${l.n}">Your words, ${fmtDate(pr.at)}</button>` : ''}</li>`;
      })
      .join('')}</ol></section>
      ${connections(r)}
      <section class="side" id="exercises"><h3>Exercises</h3>${cards.map(c => cardRow(c)).join('')}<div class="chips">${Object.entries(
        CARD_TYPES
      )
        .map(([k, t]) => `<button class="chip" data-act="cardNew" data-k="${k}" data-id="${r.id}">+ ${t.name}</button>`)
        .join('')}</div></section>
      <section class="side" id="more"><h3>More</h3><div class="stack"><a class="b" href="#map" data-act="onMap" data-id="${r.id}">${icon('map')}See it on the map</a><button class="b" data-act="aliases" data-id="${r.id}">Other names and tags</button>${historyButton(r, vs)}<button class="b quiet" data-act="trash" data-id="${r.id}">${icon('trash')}Delete entry</button></div><p class="soft">Added ${fmtDate(r.created)}${r.aliases?.length ? `. Also known as ${esc(r.aliases.join(', '))}` : ''}${r.tags?.length ? `. Tagged ${esc(r.tags.join(', '))}` : ''}</p></section></aside></div>`;
  }
};
/* on a phone the side column sits below the page, so these lead to it */
const jumps = xs =>
  `<nav class="jumps" aria-label="On this page">${xs.map(([to, n, c]) => `<button data-act="jump" data-to="${to}">${n}${c ? ` <b>${c}</b>` : ''}</button>`).join('')}</nav>`;
const historyButton = (r, vs = M.versions(r.id)) =>
  `<button class="b" data-act="history" data-id="${r.id}">${vs.length ? `${count(vs.length, 'earlier version')}` : 'Keep this version'}</button>`;
const nameNew = async (what, list) => {
  const v = await ask({
    title: `New ${what}`,
    fields: [
      { id: 'name', label: 'Name' },
      { id: 'color', label: 'Colour', type: 'color', value: '#8fcdb8' },
      ...(what === 'kind'
        ? [
            {
              id: 'glyph',
              label: 'Mark on the map',
              type: 'select',
              options: Object.keys(GLYPHS).map(g => [g, g[0].toUpperCase() + g.slice(1)])
            }
          ]
        : [])
    ],
    ok: 'Add'
  });
  if (!v?.name.trim()) return;
  const id = slug(v.name);
  if (!Store.config[list].some(x => x.id === id))
    M.editConfig(c => c[list].push({ id, name: v.name.trim(), color: v.color, ...(v.glyph ? { glyph: v.glyph } : {}) }));
  return id;
};
ACT.setKind = async el => {
  const id = el.value === '+' ? await nameNew('kind', 'kinds') : el.value;
  if (id) mutate(el.dataset.id, r => (r.kind = id));
  else App.refresh();
};
ACT.fieldEdit = async b => {
  const i = +b.dataset.i,
    r = Store.get(b.dataset.id),
    f = r.fields?.[i] || {},
    v = await ask({
      title: i < 0 ? 'Add a fact' : 'Edit fact',
      note: 'Leave the value empty to remove it.',
      fields: [
        { id: 'k', label: 'Name', value: f.k, hint: 'Born, School, First published…' },
        { id: 'v', label: 'Value', value: f.v }
      ]
    });
  if (!v?.k.trim()) return;
  mutate(r.id, r => {
    r.fields ??= [];
    if (i < 0) {
      if (v.v.trim()) r.fields.push({ k: v.k, v: v.v });
    } else v.v.trim() ? (r.fields[i] = { k: v.k, v: v.v }) : r.fields.splice(i, 1);
  });
};
ACT.voice = b => {
  const h = entryView.hide;
  h.has(b.dataset.k) ? h.delete(b.dataset.k) : h.add(b.dataset.k);
  App.refresh();
};
ACT.secAdd = b => {
  const s = Store.config.sections[+b.dataset.i],
    r = mutate(b.dataset.id, r =>
      r.sections.push({ id: uid(), label: s.label, stance: s.stance, ...(s.quote ? { quote: true } : {}), text: '' })
    );
  App.refresh();
  Editor.open($(`[data-path="sections.${r.sections.length - 1}.text"]`));
};
ACT.secEdit = async b => {
  const i = +b.dataset.i,
    r = Store.get(b.dataset.id),
    s = r.sections[i] || { stance: 'mine' },
    n = r.sections.length;
  const v = await ask({
    title: i < 0 ? 'New section' : 'This section',
    fields: [
      { id: 'label', label: 'Heading', value: s.label, hint: 'Applications, Influence, Etymology…' },
      {
        id: 'stance',
        label: 'Whose voice is it?',
        type: 'select',
        options: Object.entries(STANCES).map(([k, x]) => [k, `${x.name}: ${x.about.toLowerCase()}`]),
        value: s.stance
      },
      { id: 'quote', label: 'It is a direct quotation', type: 'check', value: s.quote },
      {
        id: 'source',
        label: 'Source from your library',
        type: 'select',
        options: [['', 'None'], ...Store.all('source').map(x => [x.id, x.title])],
        value: s.source || ''
      },
      { id: 'cite', label: 'Or a source in words', value: s.cite, hint: 'Author, title, year' },
      { id: 'page', label: 'Page', value: s.page },
      ...(i < 0
        ? [{ id: 'keep', label: 'Offer this heading on every entry', type: 'check' }]
        : [
            {
              id: 'pos',
              label: 'Place',
              type: 'select',
              options: [...Array(n)].map((_, k) => [
                String(k),
                k === i ? 'Where it is' : k === 0 ? 'First' : k === n - 1 ? 'Last' : `Position ${k + 1}`
              ]),
              value: String(i)
            },
            { id: 'del', label: 'Delete this section', type: 'check' }
          ])
    ]
  });
  if (!v || !v.label.trim()) return;
  const out = {
    ...s,
    id: s.id || uid(),
    label: v.label.trim(),
    stance: v.stance,
    quote: v.quote,
    source: v.source,
    cite: v.cite,
    page: v.page,
    text: s.text || ''
  };
  if (v.keep && !Store.config.sections.some(x => x.label === out.label))
    M.editConfig(c => c.sections.push({ label: out.label, stance: out.stance, quote: out.quote }));
  if (v.del) {
    const before = structuredClone(r);
    mutate(r.id, r => r.sections.splice(i, 1));
    return toast('Section deleted', () => Store.put(before));
  }
  mutate(r.id, r => {
    if (i < 0) r.sections.push(out);
    else {
      r.sections.splice(i, 1);
      r.sections.splice(+v.pos, 0, out);
    }
  });
};
ACT.aliases = async b => {
  const r = Store.get(b.dataset.id),
    v = await ask({
      title: 'Other names and tags',
      note: 'Separate with commas. References like [[other name]] will find this entry.',
      fields: [
        { id: 'a', label: 'Also known as', value: (r.aliases || []).join(', ') },
        { id: 't', label: 'Tags', value: (r.tags || []).join(', ') }
      ]
    }),
    cut = s =>
      s
        .split(',')
        .map(x => x.trim())
        .filter(Boolean);
  if (v)
    mutate(r.id, r => {
      r.aliases = cut(v.a);
      r.tags = cut(v.t);
    });
};
ACT.onMap = b => {
  VIEWS.map.focus = b.dataset.id;
  Object.assign(VIEWS.map.f, { kinds: new Set(), subjects: new Set(), level: 0, root: '' });
  App.go('#map');
};
ACT.level = async b => {
  const r = Store.get(b.dataset.id),
    n = +b.dataset.n,
    l = LEVELS[n - 1];
  if (n <= (r.level || 1) || !l.task) {
    if (n !== (r.level || 1)) M.setLevel(r, n);
    return;
  }
  const v = await ask({
    title: l.name,
    note: l.task,
    fields: [
      {
        id: 'text',
        label: 'In your own words',
        type: 'area',
        rows: 8,
        hint: 'Writing it is the test. You can also leave this empty and simply mark the level.'
      }
    ],
    ok: 'Mark this level'
  });
  if (v) {
    M.setLevel(Store.get(r.id), n, v.text);
    toast(`${clip(M.title(r), 40)}: ${l.name.toLowerCase()}`);
  }
};
ACT.proof = b => {
  const r = Store.get(b.dataset.id),
    ps = r.proofs.filter(p => p.n === +b.dataset.n);
  dialog(
    `<h2>${LEVELS[b.dataset.n - 1].name}</h2>${ps
      .reverse()
      .map(p => `<h4>${fmtDate(p.at)}</h4>${md(p.text)}`)
      .join('')}`
  );
};

/* earlier versions, with what changed */
function diff(a, b) {
  const x = a.split(/(\s+)/),
    y = b.split(/(\s+)/);
  if (x.length * y.length > 4e6) return esc(b);
  const L = Array.from({ length: x.length + 1 }, () => new Uint16Array(y.length + 1));
  for (let i = x.length - 1; i >= 0; i--)
    for (let j = y.length - 1; j >= 0; j--) L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  let i = 0,
    j = 0,
    out = '',
    del = '',
    ins = '';
  const flush = () => {
    out += (del.trim() ? `<del>${esc(del)}</del>` : '') + (ins ? (ins.trim() ? `<ins>${esc(ins)}</ins>` : esc(ins)) : '');
    del = ins = '';
  };
  while (i < x.length || j < y.length)
    if (i < x.length && j < y.length && x[i] === y[j]) {
      flush();
      out += esc(x[i++]);
      j++;
    } else if (j < y.length && (i >= x.length || L[i][j + 1] >= L[i + 1][j])) ins += y[j++];
    else del += x[i++];
  flush();
  return out;
}
ACT.history = b => {
  const r = Store.get(b.dataset.id),
    vs = M.versions(r.id);
  if (!vs.length) {
    M.keepVersion(r, 'Kept by you');
    toast('This version is kept');
    return App.refresh();
  }
  const all = [{ at: r.edited || r.created, text: M.body(r), now: true }, ...vs],
    d = dialog(
      `<h2>How this changed</h2><p class="soft">Newest first. <ins>Added</ins> and <del>removed</del> compared with the version before it.</p><div class="vers">${all.map((v, i) => `<article><header><b>${v.now ? 'Now' : fmtDate(v.at)}</b><small>${esc(v.note || '')}</small>${v.now ? `<button class="chip" data-k="keep">Keep a copy</button>` : `<button class="chip" data-k="${v.id}">Bring this back</button>`}</header><div class="vtext">${all[i + 1] ? diff(all[i + 1].text, v.text) : esc(v.text)}</div></article>`).join('')}</div>`,
      'wide'
    );
  d.addEventListener('click', e => {
    const k = e.target.closest('[data-k]')?.dataset.k;
    if (!k) return;
    const cur = structuredClone(Store.get(r.id));
    M.keepVersion(cur, k === 'keep' ? 'Kept by you' : '');
    if (k !== 'keep') {
      Object.assign(cur, structuredClone(Store.get(k).data));
      M.touch(cur);
      Store.put(cur);
      toast('Earlier version is back. The newer one is kept too.');
    } else toast('This version is kept');
    d.close();
    App.refreshSoon();
  });
};
