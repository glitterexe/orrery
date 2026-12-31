/* desk.js: the first screen, and the list of open questions. */
VIEWS.desk = {
  title: 'Desk',
  render() {
    const es = Store.all('entry'),
      links = Store.all('link').length,
      due = M.queue().length,
      inbox = Store.all('inbox'),
      h = new Date().getHours(),
      part = h < 5 ? 'Late night' : h < 12 ? 'Morning' : h < 18 ? 'Afternoon' : 'Evening';
    if (!es.length && !Store.all('journal').length && !inbox.length) return welcome();
    const going = M.unfinished(),
      recent = [...es].sort((a, b) => b.created - a.created).slice(0, 5),
      dev = [
        ...Store.all('journal').filter(j => ['theory', 'reflection'].includes(j.kind)),
        ...es.filter(e => e.kind === 'idea' || (e.sections || []).some(s => s.stance === 'speculation' && s.text?.trim())),
        ...Store.all('arg').filter(a => examine(a).length)
      ]
        .sort((a, b) => (b.edited || b.updated) - (a.edited || a.updated))
        .slice(0, 5);
    const reading = Store.all('source').filter(s => s.status === 'reading'),
      next = Store.all('source')
        .filter(s => s.status === 'want')
        .slice(0, 3),
      qs = M.questions(),
      lost = M.neglected().slice(0, 4),
      miles = M.milestones().slice(0, 4),
      th = M.thread((this.seed ??= Math.random())),
      q = qs.length ? qs[Math.floor(hash(this.seed + 'q') * qs.length)] : null;
    const block = (cls, t, body, more = '') => `<section class="panel ${cls}"><header><h2>${t}</h2>${more}</header>${body}</section>`,
      list = rs => rs.map(r => recLink(r)).join('');
    return `<section class="hero"><canvas id="mini" aria-hidden="true"></canvas><a class="heromap" href="#map" aria-label="Open the map"></a><div class="herotext"><p>${part}, ${new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</p><h1>${count(es.length, 'idea')}, ${count(links, 'connection')}</h1></div><button class="catch" data-act="capture">${icon('plus')}<span>What just crossed your mind?</span></button></section>
    <div class="desk">
      ${(nu => (nu ? block('', nu[0], `<p>${nu[1]}</p>${nu[2]}`) : ''))(Pwa.nudge())}
      ${going.length ? block('', 'Pick up where you left off', going.map(r => recLink(r, `${M.mark(r).name}, ${ago(r.edited)}`)).join('')) : ''}
      ${block('due', 'Ready to recall', due ? `<p class="big">${due}</p><p>${due === 1 ? 'exercise is' : 'exercises are'} waiting. Answer from memory, then look.</p><a class="b main" href="#session">Begin</a>` : `<p>Nothing is due${Store.all('card').length ? '. Let it settle.' : ' yet. Make an exercise from any entry.'}</p><a class="b" href="#recall">${Store.all('card').length ? 'See what’s coming' : 'How recall works'}</a>`)}
      ${th ? block('thread', 'A thread to follow', `<p class="soft">Two of your ideas, and the road between them.</p><ol class="path">${th.map((s, i) => `<li>${s.via ? `<span>${esc(s.via)}</span>` : ''}<a href="#r-${s.id}">${glyph(M.mark(Store.get(s.id)))}${esc(M.title(Store.get(s.id)))}</a></li>`).join('')}</ol>`, `<button class="ib" data-act="reseed" aria-label="Another thread">${icon('dice')}</button>`) : ''}
      ${q ? block('ask', 'Still open', `<blockquote>${inline(q.text)}</blockquote><p class="soft">From ${recLink(q.r)}</p><button class="b" data-act="answer" data-id="${q.r.id}" data-text="${esc(q.text)}">Think it through</button>`, `<a href="#questions">${count(qs.length, 'question')}</a>`) : ''}
      ${
        inbox.length
          ? block(
              '',
              'Inbox',
              inbox
                .slice(-3)
                .reverse()
                .map(i => `<p class="scrap">${inline(clip(i.text, 120))}</p>`)
                .join(''),
              `<a href="#inbox">Sort ${inbox.length}</a>`
            )
          : ''
      }
      ${block('', 'Recent discoveries', list(recent), `<a href="#encyclopedia">All</a>`)}
      ${dev.length ? block('', 'Developing ideas', list(dev), `<a href="#journal">Journal</a>`) : ''}
      ${block('', 'Reading', reading.length ? reading.map(s => recLink(s, `${s.author || ''}${s.page ? `, page ${s.page}${s.pages ? ' of ' + s.pages : ''}` : ''}`.replace(/^, p/, 'P'))).join('') : next.length ? `<p class="soft">Nothing open. Next on the shelf:</p>${list(next)}` : '<p class="soft">Your shelf is empty.</p>', `<a href="#reading">Shelf</a>`)}
      ${lost.length ? block('', 'Not visited lately', lost.map(e => recLink(e, ago(e.visited || e.created))).join('')) : ''}
      ${block('', 'Milestones', miles.length ? miles.map(milestone).join('') : '<p class="soft">Your first one arrives with the first entry you write or the first idea you explain. Demonstration content never counts.</p>', `<a href="#mastery">Mastery</a>`)}
    </div>`;
  },
  mount() {
    const c = $('#mini');
    if (c) {
      this.atlas = new Atlas(c, { mini: true, pad: innerWidth < 860 ? 52 : 40, cover: 92, head: innerWidth < 860 ? 92 : 0 });
      this.atlas.moved = false;
      this.atlas.setData(Store.all('entry').sort((a, b) => a.created - b.created));
    }
  },
  unmount() {
    this.atlas?.stop();
    this.atlas = null;
  }
};
const welcome = () =>
  `<section class="welcome"><svg viewBox="-200 -200 400 400" aria-hidden="true">${[60, 110, 165].map(r => `<circle r="${r}"/>`).join('')}${Store.config.kinds
    .map((k, i) => {
      const a = i * 0.785 + 0.3,
        r = [60, 110, 165][i % 3];
      return `<g transform="translate(${r * Math.cos(a)} ${r * Math.sin(a)})"><path d="${glyphPath(k.glyph, 11)}" fill="${k.color}" fill-rule="evenodd"/></g>`;
    })
    .join(
      ''
    )}<path d="${glyphPath('star', 22)}" fill="#f0d48a"/></svg><h1>An empty sky, for now</h1><p>Every thinker, idea and question you add becomes a body on the map. Begin with one thing you already know, or open the demonstration network to see how the pieces work together.</p><div class="row mid"><button class="b main" data-act="capture">Catch a first thought</button><button class="b" data-act="demoAdd">Open the demonstration</button>${Pwa.on ? '<a class="b" href="#archive">Bring in my library</a>' : ''}</div>${(nu => (nu ? `<p class="first"><b>${nu[0]}.</b> ${nu[1]}</p>` : ''))(Pwa.nudge())}</section>`;
ACT.reseed = () => {
  VIEWS.desk.seed = Math.random();
  App.refresh();
};
/* open the page where a question is being thought through, or begin one. A page left blank is not kept. */
ACT.answer = b => {
  const { id, text } = b.dataset,
    from = Store.get(id);
  if (from?.t === 'journal') return App.go(M.href(from));
  const title = clip(text, 1e4);
  let j = M.answerTo(id, title);
  if (!j) {
    j = M.create('journal', { kind: 'reflection', title, draft: true });
    M.connect(j.id, id, 'drawn');
  }
  App.go(M.href(j));
  Editor.open($('.jpage .long'));
};

VIEWS.questions = {
  title: 'Open questions',
  render: () => {
    const qs = M.questions();
    return `<div class="page"><h1>Open questions</h1>${qs.length ? `<div class="qs">${qs.map(q => `<article><blockquote>${inline(q.text)}</blockquote>${recLink(q.r)}<button class="b" data-act="answer" data-id="${q.r.id}" data-text="${esc(q.text)}">${M.answerTo(q.r.id, clip(q.text, 1e4)) ? 'Continue your answer' : 'Think it through'}</button></article>`).join('')}</div>` : empty('No open questions', 'Add an “Unanswered questions” section to any entry, one question per line.')}</div>`;
  }
};
