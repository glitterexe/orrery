/* capture.js: catching a thought in one box, and turning any text into any other kind of record. */
const CAPTURE = { thought: 'Thought', quote: 'Quotation', question: 'Question', concept: 'Concept' };
const guessKind = t => {
  t = t.trim();
  return /^["“>]/.test(t) ? 'quote' : /\?$/.test(t) ? 'question' : t && t.split(/\s+/).length <= 4 ? 'concept' : 'thought';
};
ACT.capture = () => {
  if ($('dialog.capture')) return;
  const draft = local.get('draft', {}),
    here = Store.get(App.rec);
  let kind = draft.kind || '',
    about = here ? here.id : ''; // remembers what you were reading, so it can be connected later
  const d = dialog(
    `<form method="dialog"><h2>Catch it before it goes</h2><textarea id="cap" rows="5" placeholder="A thought, a line you just read, a question, a name to look up…" aria-label="Capture">${esc(draft.text || '')}</textarea><div class="chips" role="group" aria-label="Kind">${Object.entries(
      CAPTURE
    )
      .map(([k, n]) => `<button type="button" class="chip" data-k="${k}">${n}</button>`)
      .join(
        ''
      )}<button type="button" class="chip add" id="cappaste">Paste</button></div>${here ? `<button type="button" class="about" aria-pressed="true">${icon('link')}<span>About ${esc(clip(M.title(here), 44))}</span></button>` : ''}<div class="row end"><span class="soft grow">Goes to your inbox. Sort it later.</span><button type="button" class="b" id="capmore">Keep, add another</button><button class="b main">Keep it</button></div></form>`,
    'capture'
  );
  d.keepsDraft = true;
  const ta = $('#cap', d),
    kinds = $$('.chip[data-k]', d),
    show = () => {
      const k = kind || (ta.value.trim() ? guessKind(ta.value) : '');
      for (const c of kinds) c.setAttribute('aria-pressed', c.dataset.k === k);
    },
    save = more => {
      const text = ta.value.trim();
      if (!text) return ta.focus();
      M.create('inbox', { text, kind: kind || guessKind(text), ...(about ? { about } : {}) });
      local.set('draft', {});
      ta.value = kind = '';
      show();
      more ? ta.focus() : d.close();
      toast('Kept in your inbox', more ? null : { 'Sort now': () => App.go('#inbox') });
    };
  show();
  ta.addEventListener('input', () => {
    local.set('draft', { text: ta.value, kind });
    show();
  });
  for (const c of kinds)
    c.onclick = () => {
      kind = kind === c.dataset.k ? '' : c.dataset.k;
      show();
      ta.focus();
    };
  const ab = $('.about', d);
  if (ab)
    ab.onclick = () => {
      about = about ? '' : here.id;
      ab.setAttribute('aria-pressed', !!about);
    };
  const paste = $('#cappaste', d);
  paste.hidden = !navigator.clipboard?.readText;
  paste.onclick = async () => {
    try {
      const t = await navigator.clipboard.readText();
      if (t) {
        ta.value += (ta.value && !/\s$/.test(ta.value) ? '\n' : '') + t;
        ta.dispatchEvent(new Event('input'));
      }
    } catch {
      toast('Hold the text box and choose Paste');
    }
    ta.focus();
  };
  $('#capmore', d).onclick = () => save(true);
  $('form', d).addEventListener('submit', e => {
    e.preventDefault();
    save();
  });
  ta.addEventListener('keydown', e => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      save();
    }
  });
  ta.focus();
};

/* ---- turn anything into anything ----
   derive(text, target, origin): the new record keeps a link to where it came from. You stay where you are,
   except for a journal page, where writing is the point. */
const TARGETS = {
  entry: 'New entry',
  into: 'Add to an entry',
  card: 'Exercise',
  arg: 'Argument',
  journal: 'Journal page',
  passage: 'Passage in a source'
};
const asSection = (text, { quote, question, src } = {}) =>
  quote
    ? { id: uid(), label: 'Quotation', stance: 'author', quote: true, text, source: src?.source || '', page: src?.page || '' }
    : question
      ? { id: uid(), label: 'Unanswered questions', stance: 'open', text }
      : { id: uid(), label: 'My interpretation', stance: 'mine', text };
/* questions and interpretations join the section that is already there */
const addSection = (id, s) =>
  mutate(id, r => {
    const same = !s.quote && r.sections.find(x => x.stance === s.stance && x.label === s.label);
    if (same) same.text = [same.text, s.text].filter(x => x?.trim()).join(s.stance === 'open' ? '\n' : '\n\n');
    else r.sections.push(s);
  });

const MAKE = {
  async entry(text, o) {
    const short = text.length <= 70 && !text.includes('\n');
    let title = short ? text.replace(/[.,;:]$/, '') : '';
    if (!short) {
      const a = await ask({
        title: 'Name this entry',
        note: clip(text, 160),
        fields: [{ id: 'title', label: 'Title', hint: 'The idea in a few words' }],
        ok: 'Create entry'
      });
      title = a?.title.trim();
      if (!title) return;
    }
    const old = M.find(title);
    if (old?.t === 'entry')
      return short ? { rec: old, said: 'You already have' } : { rec: addSection(old.id, asSection(text, o)), said: 'Added to', undo: old };
    return {
      rec: M.create('entry', { title, kind: o.question ? 'question' : 'concept', sections: short ? [] : [asSection(text, o)] }),
      fresh: true
    };
  },
  async into(text, o) {
    const e = await pick({ title: 'Add it to which entry?', types: ['entry'] });
    if (!e) return;
    const undo = structuredClone(e);
    return { rec: addSection(e.id, asSection(text, o)), said: 'Added to', undo };
  },
  async journal(text, o) {
    const body = o.quote
      ? text
          .split('\n')
          .map(l => '> ' + l)
          .join('\n') + '\n\n'
      : text;
    return { rec: M.create('journal', { kind: o.question ? 'question' : 'thought', text: body }), fresh: true, open: true };
  },
  async arg(text, o) {
    const args = Store.all('arg'),
      v = args.length
        ? await ask({
            title: 'Use this in an argument',
            note: clip(text, 160),
            fields: [
              { id: 'arg', label: 'Where', type: 'select', options: [['', 'A new argument'], ...args.map(x => [x.id, M.title(x)])] },
              {
                id: 'role',
                label: 'As',
                type: 'select',
                options: Object.entries(ROLES).map(([k, r]) => [k, r.name]),
                value: o.quote || o.src ? 'evidence' : 'claim'
              }
            ],
            ok: 'Add it'
          })
        : { arg: '', role: o.quote ? 'evidence' : 'claim' };
    if (!v) return;
    const card = { id: uid(), role: v.role, text, x: 0, y: 0, ref: o.from?.id || '' };
    if (!v.arg) return { rec: M.create('arg', { title: clip(text, 90), cards: [card] }), fresh: true };
    const undo = Store.get(v.arg);
    return {
      rec: mutate(v.arg, a => {
        card.y = Math.max(0, ...a.cards.map(c => c.y)) + 190;
        a.cards.push(card);
      }),
      said: 'Added to',
      undo
    };
  },
  async passage(text, o) {
    const s = await pick({ title: 'Which source is it from?', types: ['source'], place: 'Search your reading, or name a new source' });
    if (!s) return;
    const p = M.create('passage', { source: s.id, text, kind: o.quote ? 'quote' : 'note' });
    return { rec: s, said: 'Added to', extra: p.id };
  },
  async card(text, o) {
    const rec = await editCard({
      kind: 'recall',
      back: text,
      on: o.from?.t === 'entry' ? [o.from.id] : o.about ? [o.about.id] : [],
      from: o.from?.id
    });
    return rec && { rec, fresh: true, quiet: true };
  }
};
async function derive(text, target, origin, { quote = origin?.kind === 'quote', path } = {}) {
  const inbox = origin?.t === 'inbox',
    from = origin && !inbox ? origin : null,
    about = Store.get(origin?.about),
    o = { quote, question: origin?.kind === 'question', src: origin?.t === 'passage' ? origin : null, from, about },
    made = await MAKE[target](text, o);
  if (!made) return;
  const { rec } = made,
    linked = from ? Store.get(from.t === 'passage' ? from.source : from.id) : about,
    link =
      linked && rec.t !== 'card' && linked.id !== rec.id && linked.t !== 'card'
        ? M.connect(rec.id, linked.id, from ? 'drawn' : 'related')
        : null;
  // a phrase that became an entry turns into a reference where it stood
  if (target === 'entry' && path && from && rec.title.toLowerCase() === text.toLowerCase()) {
    const now = getPath(Store.get(from.id), path) || '',
      i = now.indexOf(text);
    if (i >= 0 && !/\[\[[^\]]*$/.test(now.slice(0, i)))
      mutate(from.id, r => setPath(r, path, now.slice(0, i) + `[[${text}]]` + now.slice(i + text.length)));
  }
  const kept = inbox && Store.del(origin.id),
    undo = () => {
      if (made.fresh) M.remove(rec.id);
      if (made.extra) M.remove(made.extra);
      if (made.undo) Store.put(structuredClone(made.undo));
      if (link && Store.get(link.id)) Store.del(link.id);
      if (kept) Store.put(kept);
    };
  if (made.open) {
    App.go(M.href(rec));
    if (kept) toast('Moved to your journal', undo);
  } else
    toast(
      `${made.said || (rec.t === 'card' ? 'Exercise added' : 'New ' + M.mark(rec).name.toLowerCase())}${rec.t === 'card' ? '' : ': ' + clip(M.title(rec), 34)}`,
      { ...(rec.t === 'card' ? {} : { Open: () => App.go(M.href(rec)) }), Undo: undo }
    );
  return rec;
}
const deriveButtons = (r, skip = []) =>
  `<div class="turn"><span class="soft">Make it</span>${Object.entries(TARGETS)
    .filter(([k]) => !skip.includes(k))
    .map(([k, n]) => `<button class="chip" data-act="derive" data-to="${k}" data-id="${r.id}">${n}</button>`)
    .join('')}</div>`;
ACT.derive = b => {
  const r = Store.get(b.dataset.id);
  derive(r.text || M.title(r), b.dataset.to, r);
};
/* a reference to something not written yet: begin it, connected to where you were */
ACT.stub = b => {
  const on = Store.get(b.closest('[data-ed]')?.dataset.ed),
    r = M.create('entry', { title: b.dataset.title });
  if (['entry', 'source', 'arg', 'journal'].includes(on?.t)) M.connect(on.id, r.id);
  App.go(M.href(r));
  Editor.open($('.gist'));
};

/* selected text anywhere → a floating bar offering the same transformations */
let picked = null;
document.addEventListener(
  'selectionchange',
  debounce(() => {
    const s = getSelection(),
      text = s.toString().trim(),
      host = !s.isCollapsed && s.anchorNode?.parentElement?.closest?.('[data-ed]'),
      ok = host && text.length > 2 && !Editor.cur;
    $('#selbar').hidden = !ok;
    if (ok) picked = { text, id: host.dataset.ed, path: host.dataset.path };
  }, 180)
);
ACT.sel = b => {
  const p = picked;
  $('#selbar').hidden = true;
  getSelection().removeAllRanges();
  if (p) derive(p.text, b.dataset.to, Store.get(p.id), { quote: false, path: p.path });
};
