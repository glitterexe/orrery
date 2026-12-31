/* arguments.js: argument laboratory: board, outline, reading view and structural checks. */
/* The reasoning checks. Each returns plain advice plus the cards it concerns. */
function examine(a) {
  const cs = a.cards || [],
    es = a.edges || [],
    out = [],
    add = (text, ids = []) => out.push({ text, ids }),
    into = id => es.filter(e => e.to === id),
    of = r => cs.filter(c => c.role === r),
    name = c => `“${clip(c.text, 46) || 'an empty card'}”`;
  if (!cs.length) return [{ text: 'Start with the claim you want to test.', ids: [] }];
  const cc = of('conclusion');
  if (!cc.length) add('There is no conclusion yet. What is all of this meant to show?');
  if (cc.length > 1)
    add(
      'There is more than one conclusion. Either they belong to separate arguments, or one of them supports the other.',
      cc.map(c => c.id)
    );
  for (const c of [...cc, ...of('claim')])
    if (!into(c.id).some(e => e.rel === 'supports' || e.rel === 'underlies'))
      add(`Nothing supports ${name(c)}. Why should anyone accept it?`, [c.id]);
  for (const c of of('premise'))
    if (!into(c.id).some(e => e.rel === 'supports'))
      add(`The premise ${name(c)} stands on its own. Is it evident, or does it need evidence?`, [c.id]);
  for (const c of of('evidence')) if (!c.ref) add(`The evidence ${name(c)} has no source attached.`, [c.id]);
  for (const c of of('objection'))
    if (!into(c.id).some(e => e.rel === 'opposes'))
      add(`The objection ${name(c)} has not been answered. Answer it, or let it weaken the conclusion.`, [c.id]);
  const loose = cs.filter(c => !es.some(e => e.from === c.id || e.to === c.id));
  if (loose.length && cs.length > 1)
    add(
      `${loose.length === 1 ? name(loose[0]) + ' is' : count(loose.length, 'card') + ' are'} not connected to anything.`,
      loose.map(c => c.id)
    );
  if (cc[0]) {
    const ok = new Set([cc[0].id]),
      q = [cc[0].id];
    while (q.length)
      for (const e of into(q.shift()))
        if (!ok.has(e.from)) {
          ok.add(e.from);
          q.push(e.from);
        }
    const lost = cs.filter(c => !ok.has(c.id) && !loose.includes(c) && c.role !== 'conclusion');
    if (lost.length)
      add(
        `Some reasoning never reaches the conclusion. Where is the missing step from A to B?`,
        lost.map(c => c.id)
      );
  }
  const state = new Map(),
    loop = id => {
      state.set(id, 1);
      for (const e of es.filter(e => e.from === id && (e.rel === 'supports' || e.rel === 'underlies'))) {
        if (state.get(e.to) === 1) return [id, e.to];
        if (!state.has(e.to)) {
          const r = loop(e.to);
          if (r) return r;
        }
      }
      state.set(id, 2);
    };
  for (const c of cs)
    if (!state.has(c.id)) {
      const r = loop(c.id);
      if (r) {
        add('This reasoning goes in a circle: a claim ends up supporting itself.', r);
        break;
      }
    }
  if (cc.length && cs.length > 2) {
    if (!of('assumption').length) add('No assumptions are written down. What must be true for the premises to lead to the conclusion?');
    if (!of('objection').length) add('No objections yet. What would its best critic say?');
    if (!of('alternative').length) add('No alternative explanation. What else could account for the same evidence?');
  }
  const blank = cs.filter(c => !c.text.trim());
  if (blank.length)
    add(
      `${count(blank.length, 'card')} still empty.`,
      blank.map(c => c.id)
    );
  return out;
}
VIEWS.arguments = {
  title: 'Arguments',
  render() {
    const as = Store.all('arg').sort((a, b) => b.updated - a.updated);
    return `<div class="page"><header class="top"><h1>Argument laboratory</h1><button class="b main" data-act="argNew">${icon('plus')}New argument</button></header>${
      as.length
        ? `<div class="args">${as
            .map(a => {
              const n = examine(a).length;
              return `<a class="argcard" href="#r-${a.id}">${thumb(a)}<b>${esc(M.title(a))}</b><small>${count(a.cards.length, 'card')}, ${n ? count(n, 'gap') + ' to look at' : 'no gaps found'}${a.demo ? ', demonstration' : ''}</small></a>`;
            })
            .join('')}</div>`
        : empty('Nothing on the bench', 'Take a claim you half believe and lay out why. The laboratory points at what is missing.')
    }</div>`;
  }
};
const ROLE_COLOR = {
  conclusion: '#f0d48a',
  claim: '#efe9d8',
  premise: '#8fcdb8',
  evidence: '#8bb8e0',
  assumption: '#cfc4ee',
  objection: '#f2836b',
  counter: '#e6b08a',
  alternative: '#dba6c6'
};
const thumb = a => {
  const c = a.cards;
  if (!c.length) return '<svg viewBox="0 0 200 110"></svg>';
  const x0 = Math.min(...c.map(c => c.x)),
    y0 = Math.min(...c.map(c => c.y)),
    x1 = Math.max(...c.map(c => c.x)) + 230,
    y1 = Math.max(...c.map(c => c.y)) + 120;
  return `<svg viewBox="${x0 - 20} ${y0 - 20} ${x1 - x0 + 40} ${y1 - y0 + 40}" aria-hidden="true">${a.edges
    .map(e => {
      const p = c.find(c => c.id === e.from),
        q = c.find(c => c.id === e.to);
      return p && q
        ? `<path d="M${p.x + 115} ${p.y + 50}L${q.x + 115} ${q.y + 50}" stroke="${e.rel === 'opposes' ? '#f2836b' : '#a9b8a9'}" stroke-width="5"/>`
        : '';
    })
    .join('')}${c.map(c => `<rect x="${c.x}" y="${c.y}" width="230" height="100" rx="6" fill="${ROLE_COLOR[c.role]}"/>`).join('')}</svg>`;
};
ACT.argNew = async () => {
  const v = await ask({
    title: 'New argument',
    fields: [
      { id: 'title', label: 'The question at stake', hint: 'Does …?' },
      { id: 'c', label: 'What do you want to conclude?', type: 'area', rows: 3, hint: 'State it as a claim someone could deny.' }
    ],
    ok: 'Start'
  });
  if (!v || !(v.title + v.c).trim()) return;
  App.go(
    '#r-' +
      M.create('arg', {
        title: v.title.trim() || clip(v.c, 120),
        cards: [{ id: uid(), role: 'conclusion', text: v.c.trim(), x: 0, y: 0, ref: '' }]
      }).id
  );
};

const argView = {
  full: true,
  sel: null,
  v: { x: 0, y: 0, k: 1 },
  mode: '',
  render(a) {
    const mode = this.mode || (innerWidth < 860 ? 'outline' : 'board'),
      gaps = examine(a);
    return `<div class="lab"><header class="labbar"><textarea class="title" rows="1" id="rtitle" data-title="${a.id}" aria-label="Title">${esc(a.title)}</textarea>${demoMark(a)}<div class="seg" role="group" aria-label="View">${[
      ['board', 'Board'],
      ['outline', 'Outline'],
      ['read', 'Read']
    ]
      .map(([k, n]) => `<button data-act="argMode" data-k="${k}" aria-pressed="${mode === k}">${n}</button>`)
      .join(
        ''
      )}</div><button class="b" data-act="argAdd">${icon('plus')}Card</button>${mode === 'board' ? '<button class="b" data-act="argTidy">Tidy</button>' : ''}<button class="b" data-act="argGaps">${gaps.length ? count(gaps.length, 'gap') : 'No gaps'}</button><button class="ib" data-act="argMore" data-id="${a.id}" aria-label="More">${icon('more')}</button></header>
    ${mode === 'board' ? `<div class="board" id="board"><div class="plane" id="plane"><svg id="wires" aria-hidden="true"></svg>${a.cards.map(c => this.card(c)).join('')}</div></div><div class="mapzoom"><button class="ib" data-act="argZoom" data-f="1.25" aria-label="Zoom in">${icon('plus')}</button><button class="ib" data-act="argZoom" data-f=".8" aria-label="Zoom out"><svg class="i" viewBox="0 0 24 24"><path d="M5 12h14"/></svg></button><button class="ib" data-act="argFit" aria-label="Show everything">${icon('fit')}</button></div>` : `<div class="outline">${mode === 'outline' ? this.outline(a) : this.read(a)}</div>`}
    <aside id="argcard" class="mapcard" hidden></aside></div>`;
  },
  card: c =>
    `<article class="acard r-${c.role} ${argView.sel === c.id ? 'sel' : ''}" data-card="${c.id}" tabindex="0" style="left:${c.x}px;top:${c.y}px"><small>${ROLES[c.role].name}</small><div>${c.text ? inline(clip2(c.text)) : '<p class="hint">Empty</p>'}</div>${c.ref && Store.get(c.ref) ? `<em>${glyph(M.mark(Store.get(c.ref)), 14)}${esc(clip(M.title(Store.get(c.ref)), 30))}</em>` : ''}</article>`,
  /* the same reasoning as a nested list: readable on a phone */
  outline(a) {
    const seen = new Set(),
      node = (c, e, d) => {
        if (seen.has(c.id)) return `<li class="again">↺ ${esc(clip(c.text, 60))}</li>`;
        seen.add(c.id);
        const kids = a.edges.filter(x => x.to === c.id);
        return `<li>${e ? `<span class="how ${e.rel}">${e.rel === 'supports' ? 'because' : e.rel === 'underlies' ? 'assuming' : e.rel === 'opposes' ? 'but' : 'or else'}</span>` : ''}<button class="oc r-${c.role} ${this.sel === c.id ? 'sel' : ''}" data-act="argSel" data-id="${c.id}"><small>${ROLES[c.role].name}</small>${c.text ? inline(c.text).replace(/<a [^>]*>|<\/a>|<\/?button[^>]*>/g, '') : '<i>Empty</i>'}</button>${
          kids.length
            ? `<ul>${kids
                .map(k => {
                  const f = a.cards.find(x => x.id === k.from);
                  return f ? node(f, k, d + 1) : '';
                })
                .join('')}</ul>`
            : ''
        }</li>`;
      };
    const tops = [
      ...a.cards.filter(c => c.role === 'conclusion'),
      ...a.cards.filter(c => c.role !== 'conclusion' && !a.edges.some(e => e.from === c.id))
    ];
    let h = tops.map(c => (seen.has(c.id) ? '' : node(c, null, 0))).join('');
    h += a.cards
      .filter(c => !seen.has(c.id))
      .map(c => node(c, null, 0))
      .join('');
    return `<ul class="otree">${h}</ul>` + (a.cards.length ? '' : empty('An empty bench', 'Add the first card.'));
  },
  /* the same reasoning from A to B, in order */
  read(a) {
    const into = (id, ...rel) =>
        a.edges
          .filter(e => e.to === id && rel.includes(e.rel))
          .map(e => a.cards.find(c => c.id === e.from))
          .filter(Boolean),
      done = new Set(),
      out = [],
      walk = c => {
        if (done.has(c.id)) return;
        done.add(c.id);
        into(c.id, 'supports').forEach(walk);
        const as = into(c.id, 'underlies').filter(x => !done.has(x.id));
        as.forEach(x => done.add(x.id));
        out.push(
          `<li><b>${ROLES[c.role].name}.</b> ${inline(c.text)}${as.length ? `<p class="soft">This assumes: ${as.map(x => inline(x.text)).join(' And: ')}</p>` : ''}</li>`
        );
      },
      obj = [];
    a.cards.filter(c => c.role === 'conclusion').forEach(walk);
    a.cards.filter(c => ['premise', 'claim', 'evidence', 'assumption'].includes(c.role)).forEach(walk);
    for (const o of a.cards.filter(c => c.role === 'objection')) {
      const rs = into(o.id, 'opposes');
      obj.push(
        `<li><b>Objection.</b> ${inline(o.text)}${rs.length ? rs.map(r => `<p><b>Reply.</b> ${inline(r.text)}</p>`).join('') : '<p class="soft">Not answered yet.</p>'}</li>`
      );
    }
    const alt = a.cards.filter(c => c.role === 'alternative');
    return `<article class="sheet reading"><h2>${esc(a.title)}</h2><ol>${out.join('')}</ol>${obj.length ? `<h3>What speaks against it</h3><ul>${obj.join('')}</ul>` : ''}${alt.length ? `<h3>What else might explain it</h3><ul>${alt.map(c => `<li>${inline(c.text)}</li>`).join('')}</ul>` : ''}</article>`;
  },
  mount(a) {
    this.id = a.id;
    if (this.last !== a.id) {
      this.last = a.id;
      this.sel = null;
      this.v.k = 0;
    }
    if (this.sel) this.panel();
    const b = $('#board');
    if (!b) return;
    this.pz = panzoom(b, this.v, {
      min: 0.25,
      max: 1.8,
      hit: e => {
        const el = e.target.closest?.('[data-card]');
        return el && { el, id: el.dataset.card };
      },
      change: () => this.place(),
      tap: o => (this.linking && o ? this.join(o.id) : this.pick(o?.id || null)),
      drag: (o, dx, dy) => {
        const c = this.arg().cards.find(c => c.id === o.id);
        c.x += dx;
        c.y += dy;
        o.el.style.left = c.x + 'px';
        o.el.style.top = c.y + 'px';
        this.wires();
      },
      drop: () => {
        const a = this.arg();
        a.cards.forEach(c => {
          c.x = Math.round(c.x);
          c.y = Math.round(c.y);
        });
        Store.put(a, { quiet: true });
      }
    });
    b.addEventListener('keydown', e => {
      const c = e.target.closest('[data-card]');
      if (c && e.key === 'Enter') this.pick(c.dataset.card);
    });
    if (!this.v.k) this.fit();
    this.place();
    this.wires();
  },
  arg() {
    return Store.get(this.id);
  },
  unmount() {
    this.linking = null;
    document.body.classList.remove('carded');
  },
  place() {
    const p = $('#plane'),
      b = $('#board');
    if (!p) return;
    p.style.transform = `translate(${this.v.x}px,${this.v.y}px) scale(${this.v.k})`;
    b.style.backgroundPosition = `${this.v.x}px ${this.v.y}px`;
    b.style.backgroundSize = `${28 * this.v.k}px ${28 * this.v.k}px`;
  },
  fit() {
    const c = this.arg().cards,
      b = $('#board');
    if (!c.length) {
      Object.assign(this.v, { x: 40, y: 60, k: 1 });
      return;
    }
    const x0 = Math.min(...c.map(c => c.x)),
      y0 = Math.min(...c.map(c => c.y)),
      w = Math.max(...c.map(c => c.x)) + 240 - x0,
      h = Math.max(...c.map(c => c.y)) + 170 - y0,
      k = Math.max(0.35, Math.min(1.05, (b.clientWidth - 60) / w, (b.clientHeight - 60) / h));
    Object.assign(this.v, { k, x: (b.clientWidth - w * k) / 2 - x0 * k, y: Math.max(24, (b.clientHeight - h * k) / 2) - y0 * k });
  },
  wires() {
    const s = $('#wires'),
      a = this.arg();
    if (!s) return;
    const box = id => {
      const el = $(`[data-card="${id}"]`),
        c = a.cards.find(c => c.id === id);
      return el && c && { x: c.x, y: c.y, w: el.offsetWidth, h: el.offsetHeight };
    };
    s.innerHTML =
      '<defs>' +
      Object.entries({ supports: '#c9d6c6', underlies: '#cfc4ee', opposes: '#f2836b', rivals: '#dba6c6' })
        .map(
          ([k, c]) =>
            `<marker id="m-${k}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${c}"/></marker>`
        )
        .join('') +
      '</defs>' +
      a.edges
        .map(e => {
          const p = box(e.from),
            q = box(e.to);
          if (!p || !q) return '';
          const px = p.x + p.w / 2,
            qx = q.x + q.w / 2,
            below = p.y > q.y + q.h,
            above = p.y + p.h < q.y;
          let d, mx, my;
          if (below || above) {
            const y1 = below ? p.y : p.y + p.h,
              y2 = below ? q.y + q.h + 5 : q.y - 5,
              m = (y1 + y2) / 2;
            d = `M${px} ${y1}C${px} ${m} ${qx} ${m} ${qx} ${y2}`;
            mx = (px + qx) / 2;
            my = m;
          } else {
            const r = px < qx,
              x1 = r ? p.x + p.w : p.x,
              x2 = r ? q.x - 5 : q.x + q.w + 5,
              y1 = p.y + p.h / 2,
              y2 = q.y + q.h / 2;
            d = `M${x1} ${y1}C${(x1 + x2) / 2} ${y1} ${(x1 + x2) / 2} ${y2} ${x2} ${y2}`;
            mx = (x1 + x2) / 2;
            my = (y1 + y2) / 2;
          }
          return `<path class="w-${e.rel}" d="${d}" marker-end="url(#m-${e.rel})"/><text x="${mx}" y="${my - 4}">${EDGE_RELS[e.rel]}</text>`;
        })
        .join('');
  },
  pick(id) {
    this.sel = id;
    $$('[data-card]').forEach(c => c.classList.toggle('sel', c.dataset.card === id));
    $$('.oc').forEach(c => c.classList.toggle('sel', c.dataset.id === id));
    this.panel();
  },
  panel() {
    const p = $('#argcard'),
      a = this.arg(),
      i = a.cards.findIndex(c => c.id === this.sel),
      c = a.cards[i];
    if (!p) return;
    p.hidden = !c;
    document.body.classList.toggle('carded', !!c);
    if (!c) return;
    const ref = c.ref && Store.get(c.ref),
      es = a.edges.filter(e => e.from === c.id || e.to === c.id);
    p.innerHTML = `<button class="ib close" data-act="argSel" data-id="" aria-label="Close">${icon('x')}</button><label class="f"><span>This card is a</span>${select(
      'crole',
      Object.entries(ROLES).map(([k, r]) => [k, r.name]),
      c.role
    )}</label><textarea id="ctext" rows="4" placeholder="One statement per card" aria-label="Card text">${esc(c.text)}</textarea>
    <div class="row wrap">${ref ? `<a class="rlink" href="${M.href(ref)}">${glyph(M.mark(ref))}<span>${esc(M.title(ref))}</span></a><button class="chip" data-act="argRef" data-x="1">Detach</button>` : `<button class="b" data-act="argRef">${icon('link')}Link an entry or source</button>`}<button class="b" data-act="argJoin">Lead it to another card</button></div>
    ${es
      .map(e => {
        const o = a.cards.find(x => x.id === (e.from === c.id ? e.to : e.from));
        return o
          ? `<div class="edge"><span>${e.from === c.id ? '' : 'the ' + ROLES[o.role].name.toLowerCase() + ' '}</span>${select('erel-' + e.id, Object.entries(EDGE_RELS), e.rel, `data-act-change="edgeRel" data-id="${e.id}" aria-label="Relationship"`)}<span>${e.from === c.id ? esc(clip(o.text, 36)) : 'this'}</span><button class="ib" data-act="edgeDel" data-id="${e.id}" aria-label="Remove link">${icon('x')}</button></div>`
          : '';
      })
      .join('')}
    <h3>Add beneath it</h3><div class="chips">${['premise', 'evidence', 'assumption', 'objection', ...(c.role === 'objection' ? ['counter'] : []), 'alternative'].map(r => `<button class="chip" data-act="argUnder" data-r="${r}">${ROLES[r].name}</button>`).join('')}</div><button class="b quiet" data-act="argDel">${icon('trash')}Delete card</button>`;
    const save = () =>
      Pending.set('card:' + c.id, () => {
        const a = this.arg(),
          x = a.cards.find(x => x.id === c.id);
        if (!x) return;
        x.text = c.text;
        M.touch(a);
        Store.put(a, { quiet: true });
      });
    $('#ctext').addEventListener('input', e => {
      c.text = e.target.value;
      const el = $(`[data-card="${c.id}"] div`);
      if (el) {
        el.innerHTML = inline(clip2(c.text));
        this.wires();
      }
      const o = $(`.oc[data-id="${c.id}"]`);
      if (o) o.innerHTML = `<small>${ROLES[c.role].name}</small>${esc(c.text)}`;
      save();
    });
    $('#crole').onchange = e => this.edit(a => (a.cards.find(x => x.id === c.id).role = e.target.value));
  },
  edit(f) {
    const a = structuredClone(this.arg());
    f(a);
    M.touch(a);
    return Store.put(a);
  },
  join(to) {
    const from = this.linking;
    this.linking = null;
    if (from === to) return;
    this.edit(a => {
      if (!a.edges.some(e => e.from === from && e.to === to))
        a.edges.push({ id: uid(), from, to, rel: ROLES[a.cards.find(c => c.id === from).role].rel });
    });
  },
  tidy(a) {
    // conclusion on top, each step of support one row lower
    const lv = new Map(),
      q = a.cards.filter(c => c.role === 'conclusion' || !a.edges.some(e => e.from === c.id)).map(c => c.id);
    q.forEach(i => lv.set(i, 0));
    while (q.length) {
      const id = q.shift();
      for (const e of a.edges.filter(e => e.to === id))
        if (!lv.has(e.from)) {
          lv.set(e.from, lv.get(id) + 1);
          q.push(e.from);
        }
    }
    const rows = [];
    a.cards.forEach(c => (rows[lv.get(c.id) || 0] ??= []).push(c));
    const px = new Map();
    rows.forEach((r, y) => {
      r?.sort((a2, b2) => par(a2) - par(b2));
      r?.forEach((c, i) => {
        c.x = Math.round((i - (r.length - 1) / 2) * 262);
        c.y = y * 205;
        px.set(c.id, c.x);
      });
    });
    function par(c) {
      const e = a.edges.find(e => e.from === c.id);
      return px.get(e?.to) ?? 0;
    }
  }
};
const clip2 = s => (s.length > 170 ? s.slice(0, 168) + '…' : s);
{
  const V = argView;
  ACT.argMode = b => {
    V.mode = b.dataset.k;
    if (V.mode === 'read') V.sel = null;
    App.refresh();
  };
  ACT.argSel = b => V.pick(b.dataset.id || null);
  ACT.argZoom = b => V.pz.zoom(+b.dataset.f);
  ACT.argFit = () => {
    V.fit();
    V.place();
  };
  ACT.argAdd = () => {
    const id = uid();
    V.edit(a => {
      const s = a.cards.find(c => c.id === V.sel);
      a.cards.push({
        id,
        role: a.cards.some(c => c.role === 'conclusion') ? 'premise' : 'conclusion',
        text: '',
        x: s ? s.x + 270 : 0,
        y: s ? s.y : Math.max(-200, ...a.cards.map(c => c.y)) + 200,
        ref: ''
      });
    });
    V.pick(id);
    App.refresh();
    $('#ctext')?.focus();
  };
  ACT.argUnder = b => {
    const id = uid(),
      role = b.dataset.r;
    V.edit(a => {
      const s = a.cards.find(c => c.id === V.sel),
        sib = a.edges
          .filter(e => e.to === s.id)
          .map(e => a.cards.find(c => c.id === e.from))
          .filter(Boolean);
      a.cards.push({ id, role, text: '', x: sib.length ? Math.max(...sib.map(c => c.x)) + 262 : s.x, y: s.y + 205, ref: '' });
      a.edges.push({ id: uid(), from: id, to: s.id, rel: ROLES[role].rel });
    });
    V.sel = id;
    App.refresh();
    $('#ctext')?.focus();
  };
  ACT.argDel = () => {
    const before = structuredClone(V.arg()),
      id = V.sel;
    V.sel = null;
    V.edit(a => {
      a.cards = a.cards.filter(c => c.id !== id);
      a.edges = a.edges.filter(e => e.from !== id && e.to !== id);
    });
    toast('Card deleted', () => Store.put(before));
  };
  ACT.argRef = async b => {
    const id = V.sel;
    if (b.dataset.x) return V.edit(a => (a.cards.find(c => c.id === id).ref = ''));
    const r = await pick({ title: 'What does this card rest on?', types: ['entry', 'source', 'journal', 'passage'] });
    if (!r) return;
    V.edit(a => {
      const c = a.cards.find(c => c.id === id);
      c.ref = r.id;
      if (!c.text) c.text = r.gist || M.title(r);
    });
    M.connect(V.id, r.t === 'passage' ? r.source : r.id, 'discusses');
  };
  ACT.argJoin = async () => {
    const a = V.arg();
    if ($('#board')) {
      V.linking = V.sel;
      $('#argcard').hidden = true;
      return toast('Now tap the card it leads to', () => ((V.linking = null), V.panel()), 'Cancel');
    }
    const v = await ask({
      title: 'Where does it lead?',
      fields: [
        {
          id: 'to',
          label: 'It bears on',
          type: 'select',
          options: a.cards.filter(c => c.id !== V.sel).map(c => [c.id, `${ROLES[c.role].name}: ${clip(c.text, 50)}`])
        }
      ],
      ok: 'Link'
    });
    if (v?.to) {
      V.linking = V.sel;
      V.join(v.to);
    }
  };
  ACT.edgeRel = el => V.edit(a => (a.edges.find(e => e.id === el.dataset.id).rel = el.value));
  ACT.edgeDel = b => V.edit(a => (a.edges = a.edges.filter(e => e.id !== b.dataset.id)));
  ACT.argTidy = () => {
    V.edit(a => V.tidy(a));
    V.fit();
    V.place();
  };
  ACT.argGaps = () => {
    const g = examine(V.arg()),
      d = dialog(
        `<h2>${g.length ? 'Where it could be stronger' : 'No structural gaps'}</h2><p class="soft">These checks look at structure only. Whether the claims are true is still yours to judge.</p><div class="gaps">${g.map((x, i) => `<button data-i="${i}" ${x.ids.length ? '' : 'disabled'}>${esc(x.text)}</button>`).join('')}</div>`
      );
    d.addEventListener('click', e => {
      const b = e.target.closest('[data-i]');
      if (!b) return;
      d.close();
      V.pick(g[b.dataset.i].ids[0]);
    });
  };
  ACT.argMore = b => {
    const r = Store.get(b.dataset.id);
    dialog(
      `<h2>${esc(r.title)}</h2>${connections(r)}<div class="row"><button class="b quiet" data-act="trash" data-id="${r.id}" data-close>${icon('trash')}Delete argument</button></div>`
    );
  };
}
