/* archive.js: storage status, vocabulary, demonstration, settings. */
const STATUS = {
  opening: ['Opening your library', ''],
  device: ['On this device', 'Everything is stored on this device and works without a connection. Your notes are not sent anywhere.'],
  memory: [
    'Not being saved',
    'This device refused to store something, perhaps because it is full or in private browsing. Save a backup before you close the app.'
  ],
  saved: ['Synced', 'Stored on this device, with a copy in your private GitHub repository.'],
  saving: ['Syncing', 'Already safe on this device. Now sending the copy.'],
  waiting: ['Offline, all safe here', 'Keep working. Changes are sent when you are connected again.'],
  unsent: ['Sync needs attention', 'Everything is safe on this device, but the copy could not be sent.']
};
const statusText = () => STATUS[Store.status];
VIEWS.archive = {
  title: 'Archive',
  render() {
    const c = Store.config,
      last = Store.kv.backupAt,
      demo = [...Store.mem.values()].filter(r => r.demo),
      st = statusText(),
      gh = Store.kv.github,
      vocab = (k, name, xs) =>
        `<details><summary>${name}<small>${xs.length}</small></summary><div class="vocab">${xs.map((x, i) => `<button class="chip" data-act="vocab" data-k="${k}" data-i="${i}">${k === 'kinds' ? glyph(x) : x.color ? `<i class="dot" style="background:${safeColor(x.color)}"></i>` : ''}${esc(x.name || x.label)}${x.prereq ? ' (forms the skill tree)' : ''}</button>`).join('')}<button class="chip add" data-act="vocab" data-k="${k}" data-i="-1">+ Add</button></div></details>`;
    return `<div class="page narrow"><h1>Archive</h1><section><h2>${st[0]}</h2><p>${st[1]}</p>${gh && SYNC_ERRORS[Store.error] && Store.status !== 'waiting' ? `<p>${SYNC_ERRORS[Store.error]}</p>` : ''}<p class="soft">${count(Store.all('entry').length, 'entry', 'entries')}, ${count(Store.all('source').length, 'source')}, ${count(Store.all('journal').length, 'journal page')}, ${count(Store.all('arg').length, 'argument')}, ${count(Store.all('card').length, 'exercise')}. Last backup from this device: ${last ? ago(last) : 'never'}.</p></section>
    <section><h2>Sync between devices</h2>${gh ? `<p>Connected to <b>${esc(gh.repo)}</b>${gh.key ? ', locked with your passphrase' : ''}. Every sync is kept as a separate version there.</p><div class="row wrap"><button class="b" data-act="syncNow">Sync now</button><button class="b" data-act="syncSetup">Replace the token</button><button class="b quiet" data-act="syncOff">Stop syncing here</button></div>` : '<p>Optional. Keep your iPhone and computer in step through a private repository in your own GitHub account.</p><button class="b" data-act="syncSetup">Set up sync</button> <a class="b quiet" href="setup-guide.html" target="_blank" rel="noopener">Setup guide</a>'}</section>
    <section><h2>Take a copy</h2><p>JSON holds everything and can restore it exactly. Markdown gives you a folder of plain notes that other apps can open.</p><div class="row wrap"><button class="b main" data-act="expJson">Full backup (JSON)</button><button class="b" data-act="expMd">Notes (Markdown, zip)</button><button class="b" data-act="expCopy">Copy backup as text</button></div></section>
    <section><h2>Bring something in</h2><p>Choose an Orrery backup, or any Markdown notes. For records in both places, the newer one wins.</p><label class="b file">${icon('archive')}Choose files<input type="file" id="imp" multiple accept=".json,.md,application/json,text/markdown"></label></section>
    <section><h2>Your vocabulary</h2><p>Every category in the app comes from these lists. Tap one to rename, recolour or remove it.</p>${vocab('kinds', 'Kinds of entry', c.kinds)}${vocab('subjects', 'Subjects', c.subjects)}${vocab('relations', 'Relationships', c.relations)}${vocab('sections', 'Section headings', c.sections)}</section>
    <section><h2>Demonstration network</h2>${demo.length ? `<p>${count(demo.length, 'demonstration record')}, each marked as such. Removing them leaves everything you wrote.</p><button class="b" data-act="demoDrop">Remove the demonstration</button>` : `<p>A small network around Otto Rank, Ernest Becker and the fear of death, to show how the pieces connect.</p><button class="b" data-act="demoAdd">Add the demonstration</button>`}</section>
    <section><h2>This app</h2><label class="check"><input type="checkbox" id="opencap" ${local.get('openCapture', false) ? 'checked' : ''}>Open straight to quick capture on this device</label><p class="soft">Version ${esc(APP_VERSION)}. Updates never touch your library, and a safety copy is taken first.</p><div class="row wrap"><button class="b" data-act="appUpdate">${Pwa.fresh ? 'Install the new version' : 'Check for a new version'}</button><button class="b" data-act="safeList">Safety copies</button></div></section>
    <section><h2>Keyboard</h2><p><kbd>N</kbd> capture, <kbd>/</kbd> or <kbd>⌘ K</kbd> find, <kbd>M</kbd> map, <kbd>B</kbd> back. In a review, <kbd>Space</kbd> shows the answer and <kbd>1</kbd> to <kbd>4</kbd> grade it.</p></section></div>`;
  },
  mount() {
    $('#imp').onchange = e => Files.import([...e.target.files]);
    const o = $('#opencap');
    if (o) o.onchange = () => local.set('openCapture', o.checked);
  }
};
ACT.expJson = () => Files.save(`orrery-${dayKey()}.json`, Files.json());
ACT.expMd = () => Files.save(`orrery-notes-${dayKey()}.zip`, Files.zip(Files.markdown()));
ACT.expCopy = () => Files.copy(Files.json());
ACT.vocab = async b => {
  const k = b.dataset.k,
    i = +b.dataset.i,
    x = i < 0 ? {} : Store.config[k][i],
    label = k === 'sections',
    one = { kinds: 'kind', subjects: 'subject', relations: 'relationship', sections: 'section heading' }[k];
  const v = await ask({
    title: i < 0 ? `New ${one}` : `Edit ${one}`,
    fields: [
      { id: 'name', label: 'Name', value: x.name || x.label },
      ...(k === 'kinds' || k === 'subjects' ? [{ id: 'color', label: 'Colour', type: 'color', value: safeColor(x.color) }] : []),
      ...(k === 'kinds'
        ? [
            {
              id: 'glyph',
              label: 'Mark on the map',
              type: 'select',
              options: Object.keys(GLYPHS).map(g => [g, g[0].toUpperCase() + g.slice(1)]),
              value: x.glyph
            }
          ]
        : []),
      ...(k === 'relations'
        ? [
            { id: 'inverse', label: 'From the other side', value: x.inverse, hint: 'is groundwork for' },
            { id: 'prereq', label: 'Use it to build the skill tree', type: 'check', value: x.prereq }
          ]
        : []),
      ...(label
        ? [
            {
              id: 'stance',
              label: 'Whose voice',
              type: 'select',
              options: Object.entries(STANCES).map(([k, s]) => [k, s.name]),
              value: x.stance
            }
          ]
        : []),
      ...(i < 0 ? [] : [{ id: 'del', label: 'Remove from the list', type: 'check' }])
    ]
  });
  if (!v || !v.name.trim()) return;
  if (v.del) {
    const n =
      k === 'kinds'
        ? Store.all('entry').filter(e => e.kind === x.id).length
        : k === 'relations'
          ? Store.all('link').filter(l => l.rel === x.id).length
          : k === 'subjects'
            ? Store.all('entry').filter(e => e.subjects?.includes(x.id)).length
            : 0;
    if (n) return toast(`Still used ${n === 1 ? 'once' : n + ' times'}. Change those first.`);
    return M.editConfig(c => c[k].splice(i, 1));
  }
  M.editConfig(c => {
    const o = i < 0 ? (label ? {} : { id: slug(v.name) }) : c[k][i];
    if (i < 0 && !label && c[k].some(y => y.id === o.id)) o.id += '-' + uid().slice(-3);
    o[label ? 'label' : 'name'] = v.name.trim();
    for (const f of ['color', 'glyph', 'inverse', 'prereq', 'stance']) if (f in v) o[f] = v[f];
    if (k === 'relations' && !o.inverse) o.inverse = o.name;
    if (i < 0) c[k].push(o);
  });
};
ACT.demoAdd = async () => {
  try {
    const d = await (await fetch('demonstration.json')).json();
    for (const r of d.records) if (!Store.get(r.id)) Store.put({ ...r, created: r.created }, { quiet: true });
    Store.emit();
    toast('Demonstration opened. Everything in it is marked.');
    App.go('#desk');
  } catch {
    toast('The demonstration could not be loaded. Check your connection and try again.');
  }
};
ACT.demoDrop = async () => {
  const all = [...Store.mem.values()].filter(r => r.demo),
    mine = all.filter(r => r.touched).length,
    v = await ask({
      title: 'Remove the demonstration?',
      note: `${count(all.length, 'record')} will go. Everything you wrote stays.`,
      fields: mine ? [{ id: 'keep', label: `Keep the ${mine} you have edited`, type: 'check', value: true }] : [],
      ok: 'Remove',
      danger: true
    });
  if (!v) return;
  const gone = all.filter(r => !(v.keep && r.touched)).flatMap(r => M.remove(r.id));
  toast('Demonstration removed', () => M.restore(gone));
};
