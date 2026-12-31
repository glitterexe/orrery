/* journal.js: journal pages. */
VIEWS.journal = {
  title: 'Journal',
  kind: '',
  render() {
    const js = Store.all('journal')
      .filter(j => !this.kind || j.kind === this.kind)
      .sort((a, b) => b.created - a.created);
    let m = '';
    return `<div class="page"><header class="top"><h1>Journal</h1><button class="b main" data-act="jNew">${icon('plus')}Write</button></header><div class="chips"><button class="chip" data-act="jKind" data-k="" aria-pressed="${!this.kind}">Everything</button>${chipSet('jKind', Object.entries(JOURNAL_KINDS), k => this.kind === k)}</div>${
      js.length
        ? `<div class="jlist">${js
            .map(j => {
              const mm = new Date(j.created).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
                h = mm !== m ? `<h2>${(m = mm)}</h2>` : '',
                n = M.versions(j.id).length;
              return (
                h +
                `<a href="#r-${j.id}"><time>${new Date(j.created).getDate()}</time><span><small>${JOURNAL_KINDS[j.kind] || 'Thought'}${n ? `, revised ${n === 1 ? 'once' : n + ' times'}` : ''}${j.demo ? ', demonstration' : ''}</small>${j.title ? `<b>${esc(j.title)}</b>` : ''}<span>${esc(clip(j.text, 180))}</span></span></a>`
              );
            })
            .join('')}</div>`
        : empty('A blank page', 'Write whatever is on your mind. You can connect it to the rest later.')
    }</div>`;
  }
};
ACT.jNew = () => {
  App.go(M.href(M.create('journal', { kind: VIEWS.journal.kind || 'thought', draft: true })));
  Editor.open($('.jpage .long'));
};
ACT.jKind = b => {
  VIEWS.journal.kind = b.dataset.k;
  App.refresh();
};
const journalView = {
  render: r =>
    `<div class="rec"><article class="sheet jpage">${demoMark(r)}<div class="meta">${select('jkind', Object.entries(JOURNAL_KINDS), r.kind, `data-act-change="setKind" data-id="${r.id}" aria-label="Kind"`)}<span class="soft">${new Date(r.created).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span></div><textarea class="title" rows="1" id="rtitle" data-title="${r.id}" placeholder="Title, if it wants one" aria-label="Title">${esc(r.title)}</textarea>${editable(r, 'text', 'Begin anywhere. Type [[ to refer to an entry.', 'long')}${jumps(
      [
        ['connections', 'Connections', M.links(r.id).length],
        ['changes', 'Earlier versions', M.versions(r.id).length],
        ['more', 'More']
      ]
    )}</article><aside>${connections(r)}<section class="side" id="changes"><h3>How this idea has changed</h3><p class="soft">Returning after an hour or more keeps the older wording automatically.</p>${historyButton(r)}</section><section class="side" id="more">${deriveButtons(r, ['journal', 'passage'])}<button class="b quiet" data-act="trash" data-id="${r.id}">${icon('trash')}Delete</button></section></aside></div>`
};
