/* inbox.js: unsorted captures. */
VIEWS.inbox = {
  title: 'Inbox',
  render() {
    const xs = Store.all('inbox').sort((a, b) => b.created - a.created);
    return `<div class="page narrow"><header class="top"><h1>Inbox</h1><button class="b main" data-act="capture">${icon('plus')}Capture</button></header>${xs.length ? xs.map(i => `<article class="slip"><small>${CAPTURE[i.kind] || 'Thought'}, ${ago(i.created)}${i.demo ? ', demonstration' : ''}</small>${editable(i, 'text', 'Empty')}${Store.get(i.about) ? `<p class="soft">About ${recLink(Store.get(i.about))}</p>` : ''}${deriveButtons(i)}<button class="b quiet" data-act="trash" data-id="${i.id}">${icon('trash')}Discard</button></article>`).join('') : empty('Everything has a place', 'Whatever you capture waits here until you feel like sorting it. Nothing breaks if you never do.')}</div>`;
  }
};
