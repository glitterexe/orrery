/* mastery.js: progress by subject, skill tree, milestones. */
VIEWS.mastery = {
  title: 'Mastery',
  sub: '',
  render() {
    const es = Store.all('entry'),
      subs = Store.config.subjects.map(s => ({ s, es: es.filter(e => e.subjects?.includes(s.id)) })).filter(x => x.es.length),
      cur = subs.find(x => x.s.id === this.sub) || subs[0],
      wk = Date.now() - 7 * DAY,
      ev = M.events(wk),
      rv = ev.filter(e => e.k === 'review'),
      kept = rv.filter(e => e.x?.g > 1).length,
      proofs = es.flatMap(e => (e.proofs || []).map(p => ({ ...p, e }))).sort((a, b) => b.at - a.at),
      rise = [...new Map(ev.filter(e => e.k === 'rise').map(e => [e.id, e])).values()];
    const lines = [
      rv.length && `You recalled ${kept} of ${count(rv.length, 'exercise')} without much trouble.`,
      rise.length &&
        `${count(rise.length, 'idea')} moved up: ${rise
          .slice(0, 4)
          .map(e => `<a href="#r-${e.id}">${esc(M.title(Store.get(e.id)))}</a>`)
          .join(', ')}.`,
      ev.filter(e => e.k === 'connect').length && `You drew ${count(ev.filter(e => e.k === 'connect').length, 'new connection')}.`,
      ev.filter(e => e.k === 'create' && e.x === 'entry').length &&
        `You wrote ${count(ev.filter(e => e.k === 'create' && e.x === 'entry').length, 'new entry', 'new entries')}.`
    ].filter(Boolean);
    const miles = M.milestones();
    return `<div class="page"><h1>Mastery</h1><section class="week"><h2>These seven days</h2>${lines.length ? lines.map(l => `<p>${l}</p>`).join('') : '<p>Quiet so far. Raise an idea a level or answer an exercise, and it is written here.</p>'}</section>
    ${
      subs.length
        ? `<h2>What you know, by subject</h2><p class="soft">Each mark is one entry, standing at the level you gave it. Tap any mark to open it.</p><div class="strata"><div class="srow head"><span></span>${LEVELS.map(l => `<small>${l.name}</small>`).join('')}</div>${subs
            .map(
              ({ s, es }) =>
                `<div class="srow"><button data-act="tree" data-s="${s.id}" aria-pressed="${cur.s === s}">${esc(s.name)}</button>${LEVELS.map(
                  l =>
                    `<div data-l="${l.name}">${es
                      .filter(e => (e.level || 1) === l.n)
                      .map(
                        e =>
                          `<a href="#r-${e.id}" title="${esc(e.title)}" aria-label="${esc(e.title)}, ${l.name}">${glyph(M.kind(e.kind), 20)}</a>`
                      )
                      .join('')}</div>`
                ).join('')}</div>`
            )
            .join('')}</div>
    <h2>Skill tree: ${esc(cur.s.name)}</h2><p class="soft">Ideas rest on the ones they build on. When everything beneath an idea is understood, it lights up as ready for you. Connect entries with “builds on” to grow the tree.</p>${this.tree(cur.es)}`
        : ''
    }
    <div class="two"><section><h2>In your own words</h2>${
      proofs.length
        ? proofs
            .slice(0, 6)
            .map(
              p =>
                `<button class="ex" data-act="proof" data-id="${p.e.id}" data-n="${p.n}"><small>${LEVELS[p.n - 1].name}, ${fmtDate(p.at)}</small><b>${esc(p.e.title)}</b> ${esc(clip(p.text, 120))}</button>`
            )
            .join('')
        : '<p class="soft">Explanations you write when raising an idea to “Can explain” or beyond are collected here. They are the best evidence you will have.</p>'
    }</section>
    <section><h2>Milestones</h2>${
      miles.length
        ? miles.slice(0, 14).map(milestone).join('')
        : '<p class="soft">None yet. They record real firsts: the first idea explained, the first source finished, a third subject reached.</p>'
    }</section></div></div>`;
  },
  tree(es) {
    const ids = new Set(es.map(e => e.id)),
      depth = new Map(),
      dep = (e, trail = new Set()) => {
        if (depth.has(e.id)) return depth.get(e.id);
        if (trail.has(e.id)) return 0;
        trail.add(e.id);
        const ns = M.needs(e).filter(x => ids.has(x.id)),
          d = ns.length ? 1 + Math.max(...ns.map(x => dep(x, trail))) : 0;
        depth.set(e.id, d);
        return d;
      };
    es.forEach(e => dep(e));
    const inTree = es.filter(e => depth.get(e.id) || es.some(x => M.needs(x).some(n => n.id === e.id))),
      loose = es.filter(e => !inTree.includes(e));
    if (!inTree.length) return empty('No branches yet', 'Open an entry, choose Connect, and pick “builds on”.');
    const cols = [];
    inTree.forEach(e => (cols[depth.get(e.id)] ??= []).push(e));
    const W = 234,
      H = 86,
      pos = new Map(),
      rows = Math.max(...cols.map(c => c.length));
    cols.forEach((c, i) => {
      if (i) c.sort((a, b) => avg(a) - avg(b));
      c.forEach((e, j) => pos.set(e.id, [i * W + 10, (j + (rows - c.length) / 2) * H + 10]));
    });
    function avg(e) {
      const p = M.needs(e)
        .map(n => pos.get(n.id)?.[1])
        .filter(x => x != null);
      return p.reduce((a, b) => a + b, 0) / (p.length || 1);
    }
    return `<div class="scroll tree"><div style="width:${cols.length * W + 10}px;height:${rows * H + 14}px"><svg width="${cols.length * W + 10}" height="${rows * H + 14}" aria-hidden="true">${inTree
      .flatMap(e =>
        M.needs(e)
          .filter(n => pos.has(n.id))
          .map(n => {
            const [x1, y1] = pos.get(n.id),
              [x2, y2] = pos.get(e.id);
            return `<path class="${(n.level || 1) >= 3 ? 'lit' : ''}" d="M${x1 + 196} ${y1 + 34}C${x1 + 220} ${y1 + 34} ${x2 - 24} ${y2 + 34} ${x2} ${y2 + 34}"/>`;
          })
      )
      .join(
        ''
      )}</svg>${inTree.map(e => `<a href="#r-${e.id}" class="${M.isReady(e) ? 'ready' : ''}" style="left:${pos.get(e.id)[0]}px;top:${pos.get(e.id)[1]}px">${masteryRing(e.level, 32)}<span>${esc(clip(e.title, 34))}${M.isReady(e) ? '<small>Ready for you</small>' : `<small>${levelName(e.level)}</small>`}</span></a>`).join('')}</div></div>${
      loose.length
        ? `<p class="soft">Not on a branch yet: ${loose
            .slice(0, 12)
            .map(e => `<a href="#r-${e.id}">${esc(e.title)}</a>`)
            .join(', ')}${loose.length > 12 ? ` and ${loose.length - 12} more` : ''}</p>`
        : ''
    }`;
  }
};
ACT.tree = b => {
  VIEWS.mastery.sub = b.dataset.s;
  App.refresh();
};
