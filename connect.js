/* connect.js: relationships between records, the same on every page. */
function connections(r) {
  const links = M.links(r.id).filter(l => l.link.id),
    groups = Map.groupBy
      ? Map.groupBy(links, l => l.name)
      : links.reduce((m, l) => m.set(l.name, [...(m.get(l.name) || []), l]), new Map()),
    known = new Set(links.map(l => l.id)),
    ment = M.mentions(r.id).filter(m => !known.has(m.id)),
    row = (o, link) =>
      `<div class="lk"><a href="${M.href(o)}">${glyph(M.mark(o))}${esc(M.title(o))}</a>${link ? `<button class="ib" data-act="linkEdit" data-id="${link}" data-on="${r.id}" aria-label="Change the connection to ${esc(M.title(o))}">${icon('more')}</button>` : ''}</div>`;
  return `<section class="side conn" id="connections"><h3>Connections</h3>${[...groups]
    .map(([n, ls]) => `<div class="rel"><span>${esc(n)}</span>${ls.map(l => row(Store.get(l.id), l.link.id)).join('')}</div>`)
    .join('')}${ment.length ? `<div class="rel"><span>mentioned in</span>${ment.map(o => row(o)).join('')}</div>` : ''}${
    links.length || ment.length ? '' : '<p class="soft">Nothing yet. One connection is enough to place it on the map.</p>'
  }<button class="b" data-act="connect" data-id="${r.id}">${icon('link')}Connect</button></section>`;
}

/* 'wrote>' reads from a to b, 'wrote<' the other way round. The likeliest come first. */
const LIKELY = {
  'thinker>concept': ['developed>', 'discusses>'],
  'thinker>theory': ['developed>', 'criticises>'],
  'thinker>book': ['wrote>'],
  'thinker>source': ['wrote>'],
  'thinker>thinker': ['influenced>', 'influenced<', 'broke>', 'criticises>'],
  'concept>concept': ['requires>', 'contrasts>'],
  'book>concept': ['discusses>'],
  'source>concept': ['discusses>'],
  'arg>entry': ['discusses>'],
  'journal>entry': ['discusses>']
};
const relationName = k => {
  const r = M.relation(k.slice(0, -1));
  return k.endsWith('<') ? r.inverse || r.name : r.name;
};
function relationOptions(a, b) {
  const kind = r => (r.t === 'entry' ? r.kind : r.t),
    flip = k => k.slice(0, -1) + (k.endsWith('>') ? '<' : '>'),
    likely = (x, y) => LIKELY[`${kind(x)}>${kind(y)}`] || LIKELY[`${kind(x)}>${y.t}`] || [],
    all = Store.config.relations.flatMap(r => (r.inverse && r.inverse !== r.name ? [r.id + '>', r.id + '<'] : [r.id + '>'])),
    first = [...likely(a, b), ...likely(b, a).map(flip), local.get('rel', 'related>')];
  return [...new Set([...first.filter(k => all.includes(k)), ...all])];
}
/* one tap chooses the relationship. Resolves to a key like 'wrote>', 'remove', or null. */
function chooseRelation(a, b, current) {
  return new Promise(res => {
    const d = dialog(
      `<h2>${esc(clip(M.title(a), 50))} …</h2><div class="hits rels">${relationOptions(a, b)
        .map(k => `<button data-k="${esc(k)}" class="${k === current ? 'at' : ''}"><span>${esc(relationName(k))}</span></button>`)
        .join(
          ''
        )}</div><p class="soft">… ${esc(clip(M.title(b), 60))}</p><div class="row wrap"><button class="b" data-k="+">Another relationship…</button>${current ? `<button class="b quiet" data-k="remove">${icon('trash')}Remove</button>` : ''}</div>`
    );
    let out = null;
    d.addEventListener('click', e => {
      const k = e.target.closest('[data-k]')?.dataset.k;
      if (!k) return;
      out = k;
      d.close();
    });
    d.addEventListener('close', async () => res(out === '+' ? await newRelation(a, b) : out));
  });
}
async function newRelation(a, b) {
  const v = await ask({
    title: 'Name the relationship',
    note: `${clip(M.title(a), 40)} … ${clip(M.title(b), 40)}`,
    fields: [
      { id: 'name', label: 'How it reads', hint: 'anticipates' },
      { id: 'inv', label: 'From the other side (optional)', hint: 'is anticipated by' }
    ],
    ok: 'Connect'
  });
  if (!v?.name.trim()) return null;
  const id = slug(v.name);
  if (!Store.config.relations.some(r => r.id === id))
    M.editConfig(c => c.relations.push({ id, name: v.name.trim(), inverse: v.inv.trim() || v.name.trim() }));
  return id + '>';
}
const linkEnds = (a, b, k) => ({ from: k.endsWith('<') ? b : a, to: k.endsWith('<') ? a : b, rel: k.slice(0, -1) });
async function connectTo(a, b) {
  const k = await chooseRelation(a, b);
  if (!k) return;
  local.set('rel', k);
  for (const r of [a, b]) if (Store.get(r.id)?.draft) mutate(r.id, () => {});
  const e = linkEnds(a.id, b.id, k),
    had = M.links(a.id).some(l => l.id === b.id && l.rel === e.rel),
    link = M.connect(e.from, e.to, e.rel);
  toast(`${clip(M.title(a), 24)} ${relationName(k)} ${clip(M.title(b), 24)}`, had ? null : () => Store.del(link.id));
}
ACT.connect = async b => {
  const a = Store.get(b.dataset.id),
    o = await pick({ title: `Connect ${clip(M.title(a), 40)} to…`, types: ['entry', 'source', 'arg', 'journal'], not: [a.id] });
  if (o) connectTo(a, o);
};
ACT.linkEdit = async b => {
  const l = structuredClone(Store.get(b.dataset.id)),
    here = b.dataset.on,
    mine = l.from === here,
    other = mine ? l.to : l.from,
    same = M.relation(l.rel).name === M.relation(l.rel).inverse,
    now = l.rel + (mine || same ? '>' : '<'),
    k = await chooseRelation(Store.get(here), Store.get(other), now);
  if (!k || k === now) return;
  const before = structuredClone(l);
  if (k === 'remove') Store.del(l.id);
  else Store.put({ ...l, ...linkEnds(here, other, k) });
  toast(k === 'remove' ? 'Connection removed' : 'Relationship changed', () => Store.put(before));
};
