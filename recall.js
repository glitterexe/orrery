/* recall.js: exercises, the review session and spaced repetition settings. */
const untilText = s =>
  s.ivl
    ? s.ivl < 31
      ? count(s.ivl, 'day')
      : s.ivl < 365
        ? count(Math.round(s.ivl / 30), 'month')
        : `${(s.ivl / 365).toFixed(1)} years`
    : '10 min';
VIEWS.recall = {
  title: 'Recall',
  sub: '',
  render() {
    const cards = Store.all('card').sort((a, b) => (a.srs.due || 0) - (b.srs.due || 0)),
      q = M.queue({ subject: this.sub }),
      subs = Store.config.subjects.filter(s => cards.some(c => c.on?.some(i => Store.get(i)?.subjects?.includes(s.id)))),
      soon = [1, 2, 3, 4, 5, 6, 7].map(d => {
        const a = dayStart() + d * DAY;
        return {
          d: new Date(a + 4e7).toLocaleDateString(undefined, { weekday: 'short' }),
          n: cards.filter(c => c.srs.last && c.srs.due >= a && c.srs.due < a + DAY).length
        };
      });
    return `<div class="page"><header class="top"><h1>Recall</h1><button class="b main" data-act="cardNew" data-k="recall">${icon('plus')}New exercise</button></header>
    <section class="begin"><div><p class="big">${q.length}</p><p>${q.length === 1 ? 'exercise' : 'exercises'} ready${this.sub ? ` in ${esc(M.subject(this.sub).name)}` : ''}. Subjects are mixed on purpose, since telling ideas apart is part of knowing them.</p></div><div class="row">${q.length ? '<a class="b main" href="#session">Begin</a>' : ''}${cards.length ? '<button class="b" data-act="ahead">Practise ahead</button>' : ''}<button class="b" data-act="provoke">${icon('dice')}Set me a problem</button></div>${subs.length > 1 ? `<div class="chips"><button class="chip" data-act="recSub" data-s="" aria-pressed="${!this.sub}">All subjects</button>${subs.map(s => `<button class="chip" data-act="recSub" data-s="${s.id}" aria-pressed="${this.sub === s.id}">${esc(s.name)}</button>`).join('')}</div>` : ''}
    ${soon.some(s => s.n) ? `<div class="soon">${soon.map(s => `<span><b>${s.n}</b>${s.d}</span>`).join('')}</div>` : ''}</section>
    <h2>${count(cards.length, 'exercise')}</h2>${cards.length ? `<div class="cards">${cards.map(c => cardRow(c, `${c.srs.last && c.srs.ease < 1.9 ? ', hard for you' : ''}${c.demo ? ', demonstration' : ''}`)).join('')}</div>` : empty('No exercises yet', 'Open any entry and add one. Recall, explain, compare, apply or critique.')}
    <h2>Pace</h2><div class="row wrap"><label class="f"><span>Time between reviews</span>${select(
      'pace',
      [
        ['0.75', 'Shorter: see things more often'],
        ['1', 'Standard'],
        ['1.3', 'Longer: fewer reviews, harder recall']
      ],
      String(Store.config.srs?.pace ?? 1)
    )}</label><label class="f"><span>New exercises a day</span><input id="newday" type="number" min="0" max="200" value="${Store.config.srs?.newPerDay ?? 10}"></label></div></div>`;
  },
  mount() {
    $('#pace').onchange = e => M.editConfig(c => (c.srs = { ...c.srs, pace: +e.target.value }));
    $('#newday').onchange = e => M.editConfig(c => (c.srs = { ...c.srs, newPerDay: Math.max(0, +e.target.value || 0) }));
  }
};
ACT.recSub = b => {
  VIEWS.recall.sub = b.dataset.s;
  App.refresh();
};
ACT.ahead = () => {
  VIEWS.session.ahead = true;
  App.go('#session');
};
async function editCard(o) {
  const old = o.id && Store.get(o.id),
    v = await ask({
      title: old ? 'Exercise' : 'New exercise',
      fields: [
        { id: 'kind', label: 'Type', type: 'select', options: Object.entries(CARD_TYPES).map(([k, t]) => [k, t.name]), value: o.kind },
        { id: 'front', label: 'Question', type: 'area', rows: 3, value: o.front, hint: 'What should future you be asked?' },
        { id: 'back', label: 'Answer, or what a good answer includes', type: 'area', rows: 5, value: o.back },
        ...(old
          ? [
              { id: 'rest', label: 'Let it rest (no reviews)', type: 'check', value: o.suspended },
              { id: 'reset', label: 'Start its schedule over', type: 'check' },
              { id: 'del', label: 'Delete this exercise', type: 'check' }
            ]
          : [])
      ],
      ok: old ? 'Save' : 'Add exercise'
    });
  if (!v || !v.front.trim()) return;
  if (v.del) return removeWithUndo(old.id, 'Exercise');
  const c = {
    ...(old ? structuredClone(old) : {}),
    kind: v.kind,
    front: v.front.trim(),
    back: v.back.trim(),
    on: o.on || [],
    ...(o.from ? { from: o.from } : {})
  };
  if (old) {
    c.suspended = v.rest;
    if (v.reset) c.srs = M.make.card().srs;
    M.touch(c);
    return Store.put(c);
  }
  const made = M.create('card', c);
  return made;
}
ACT.cardEdit = b => editCard(Store.get(b.dataset.id));
ACT.cardNew = async b => {
  const e = b.dataset.id ? Store.get(b.dataset.id) : await pick({ title: 'Which entry is it about?', types: ['entry'] });
  if (!e) return;
  const k = b.dataset.k,
    def = e.sections?.find(s => s.stance === (k === 'critique' ? 'author' : 'established') && s.text)?.text || e.gist || '';
  let front = CARD_TYPES[k].prompt(e.title),
    back = k === 'apply' ? '' : k === 'critique' ? e.sections?.find(s => /critic/i.test(s.label))?.text || '' : def,
    on = [e.id];
  if (k === 'compare') {
    const o = await pick({ title: `Compare ${e.title} with…`, types: ['entry'], not: [e.id] });
    if (!o) return;
    front = `How does ${e.title} differ from ${o.title}, and where do they agree?`;
    back = [e, o].map(x => `**${x.title}**: ${x.gist || ''}`).join('\n\n');
    on.push(o.id);
  }
  if (await editCard({ kind: k, front, back, on })) toast('Exercise added. It joins your next review.');
};
/* a problem made from your own entries, brought together at random */
const PROBLEMS = [
  (a, b) => `Read ${b} through ${a}. What becomes visible, and what gets distorted?`,
  (a, b) => `${a} and ${b} cannot both have the last word. Where exactly do they collide?`,
  a => `Describe an ordinary day this week in terms of ${a}. Where does the description fail?`,
  a => `Suppose ${a} is simply wrong. What would you expect to see in the world?`,
  (a, b) => `Someone claims ${a} is only another name for ${b}. Show them the difference with one example.`,
  a => `Teach ${a} to a twelve-year-old without using its name.`
];
ACT.provoke = async () => {
  const es = Store.all('entry')
    .filter(e => e.title && e.kind !== 'question')
    .sort(() => Math.random() - 0.5);
  if (es.length < 2) return toast('Add a couple of entries first');
  const [a, b] = es,
    i = Math.floor(Math.random() * PROBLEMS.length),
    text = PROBLEMS[i](a.title, b.title),
    v = await ask({
      title: 'A problem for you',
      note: text,
      fields: [{ id: 'text', label: 'Work it out', type: 'area', rows: 9 }],
      ok: 'Save to journal'
    });
  if (!v?.text.trim()) return;
  const j = M.create('journal', { kind: 'reflection', title: text, text: v.text.trim() });
  M.connect(j.id, a.id);
  if (PROBLEMS[i].length > 1) M.connect(j.id, b.id);
  toast('Saved to your journal', () => App.go(M.href(j)), 'Open');
};

VIEWS.session = {
  title: 'Review',
  full: true,
  render: () => '<div class="session" id="sess"></div>',
  mount() {
    this.list = M.queue({ subject: VIEWS.recall.sub, ahead: this.ahead }).map(c => c.id);
    this.extra = !!this.ahead;
    this.ahead = false;
    this.done = 0;
    this.last = null;
    this.good = 0;
    this.next();
  },
  update: () => true, // a review is never redrawn from outside

  next() {
    const id = this.list.shift(),
      c = Store.get(id),
      box = $('#sess');
    if (!box) return;
    if (id && !c) return this.next();
    this.c = c;
    this.shown = false;
    if (!c) {
      box.innerHTML = `<div class="done"><h1>${this.done ? 'That’s all for now' : 'Nothing is due'}</h1><p>${this.done ? `You worked through ${count(this.done, 'exercise')} and held on to ${this.good}. The others will come back sooner.` : 'Come back tomorrow, or write a new exercise from any entry.'}</p><div class="row mid"><button class="b main" data-act="sessionEnd">Done</button>${this.last ? '<button class="b" data-act="ungrade">Undo last</button>' : ''}<button class="b" data-act="reseedGo">Follow a tangent</button></div></div>`;
      return;
    }
    const T = CARD_TYPES[c.kind];
    box.innerHTML = `<header><small>${T.name}${c.demo ? ', demonstration' : ''}</small><small>${count(this.list.length, 'more', 'more')}</small><span class="grow"></span>${this.last ? '<button class="b quiet" data-act="ungrade">Undo last</button>' : ''}<button class="b quiet" data-act="back">Stop</button></header><div class="qcard"><h1>${inline(c.front)}</h1><p class="soft">${T.nudge}</p><textarea id="try" rows="${c.kind === 'recall' ? 2 : 6}" placeholder="Answer here, or out loud" aria-label="Your answer"></textarea><button class="b main" data-act="reveal">Show the answer</button></div>`;
    if (innerWidth > 860) $('#try').focus();
  },
  reveal() {
    if (this.shown || !this.c) return;
    this.shown = true;
    const c = this.c,
      mine = $('#try').value.trim(),
      g = ['Forgot', 'Hard', 'Good', 'Easy'];
    $('#sess .qcard').innerHTML =
      `<h1>${inline(c.front)}</h1><div class="reveal ${mine ? 'both' : ''}">${mine ? `<section><h3>You wrote</h3>${md(mine)}</section>` : ''}<section><h3>${c.kind === 'recall' ? 'Answer' : 'A good answer includes'}</h3>${c.back ? md(c.back) : '<p class="soft">No model answer. Judge your own against the entry.</p>'}${(
        c.on || []
      )
        .map(i => Store.get(i))
        .filter(Boolean)
        .map(r => recLink(r))
        .join(
          ''
        )}</section></div><div class="grades" role="group" aria-label="How did it go?">${g.map((n, i) => `<button data-act="grade" data-g="${i}"><b>${n}</b><small>${untilText(M.schedule(c, i))}</small></button>`).join('')}</div>`;
    this.mine = mine;
    $('.grades button:nth-child(3)').focus({ preventScroll: true });
  },
  grade(g) {
    const c = structuredClone(this.c),
      fresh = !c.srs.last;
    this.last = { card: this.c, list: [c.id, ...this.list], done: this.done, good: this.good };
    c.srs = { ...M.schedule(c, g), last: Date.now() };
    if (this.mine) (c.attempts ??= []).push({ at: Date.now(), g, text: this.mine });
    c.attempts = (c.attempts || []).slice(-12);
    Store.put(c, { quiet: true });
    M.log('review', c.id, { g, ...(fresh ? { fresh: 1 } : {}) });
    this.done++;
    if (g > 1) this.good++;
    if (!g) this.list.splice(Math.min(4, this.list.length), 0, c.id);
    const want = { explain: 4, apply: 5, critique: 6 }[c.kind],
      e = Store.get(c.on?.[0]);
    if (g >= 2 && want && this.mine && e?.t === 'entry' && (e.level || 1) < want) {
      const words = this.mine;
      toast(
        `Does that answer show you ${LEVELS[want - 1].name.toLowerCase()} ${clip(e.title, 30)}?`,
        () => M.setLevel(Store.get(e.id), want, words),
        'Yes, mark it'
      );
    }
    this.next();
  }
};
ACT.reveal = () => VIEWS.session.reveal();
ACT.grade = b => VIEWS.session.grade(+b.dataset.g);
ACT.sessionEnd = () => (App.i ? App.back() : App.go('#desk', { replace: true }));
/* a slip of the thumb: put the last exercise back as it was and ask it again */
ACT.ungrade = () => {
  const s = VIEWS.session,
    { card, ...was } = s.last;
  Store.put(structuredClone(card), { quiet: true });
  const day = Store.get('log-' + dayKey()),
    at = day?.ev.findLastIndex(e => e.k === 'review' && e.id === card.id);
  if (at >= 0) Store.put({ ...day, ev: day.ev.filter((_, i) => i !== at) }, { quiet: true });
  Object.assign(s, was, { last: null });
  s.next();
};
ACT.reseedGo = () => {
  const es = Store.all('entry');
  es.length && App.go('#r-' + es[Math.floor(Math.random() * es.length)].id);
};
