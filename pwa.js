/* pwa.js: everything that belongs to the installed app: offline use, updates, durable storage and reminders. */
const Pwa = {
  on: 'serviceWorker' in navigator && isSecureContext,
  installed: matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
  ios: /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
  async start() {
    if (!this.on) return;
    try {
      this.durable = await navigator.storage?.persist?.();
    } catch {}
    try {
      const reg = (this.reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })),
        had = () => !!navigator.serviceWorker.controller, // false only while the very first copy is being stored
        offer = w => w.addEventListener('statechange', () => w.state === 'installed' && had() && this.offer());
      if (reg.waiting && had()) this.offer();
      if (reg.installing) offer(reg.installing);
      reg.addEventListener('updatefound', () => offer(reg.installing));
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (this.applying) location.reload();
      });
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && Date.now() - (this.checked || 0) > 36e5) this.check();
      });
    } catch (e) {
      console.warn('Offline mode is not available', e);
    }
  },
  check() {
    this.checked = Date.now();
    return this.reg?.update().catch(() => {});
  },
  offer() {
    this.fresh = true;
    toast('A new version of Orrery is ready', () => this.apply(), 'Update');
    if (['archive', 'desk'].includes(App.route)) App.refreshSoon();
  },
  async apply() {
    Pending.flush();
    await Store.keepSafe('Before a new version of the app');
    await Store.save();
    this.applying = true;
    this.reg?.waiting ? this.reg.waiting.postMessage('activate') : location.reload();
  },
  /* a quiet nudge on the desk, only when it matters */
  nudge() {
    if (this.fresh)
      return [
        'A new version is ready',
        'Your library is not touched, and a safety copy is taken first.',
        '<button class="b main" data-act="appUpdate">Update now</button>'
      ];
    if (!this.on) return '';
    const own = [...Store.mem.values()].some(r => !r.demo && ['entry', 'journal', 'source', 'arg', 'inbox'].includes(r.t)),
      last = Store.kv.backupAt || 0;
    if (this.ios && !this.installed)
      return [
        'Put Orrery on your Home Screen',
        'Do this before adding anything. In Safari, tap Share, then “Add to Home Screen”, and open it from its icon. The installed app keeps its own library, separate from this Safari page.',
        ''
      ];
    if (!Store.provider && own && Date.now() - last > (last ? 14 : 2) * DAY && Store.all('log').some(l => !last || l.created > last))
      return [
        'Your library is only on this device',
        last ? `Your last backup was ${ago(last)}.` : 'You have not made a backup yet. It takes two taps.',
        '<button class="b main" data-act="expJson">Save a backup</button> <a class="b" href="#archive">Set up sync</a>'
      ];
    return '';
  }
};
ACT.appUpdate = async () => {
  if (Pwa.fresh) return Pwa.apply();
  await Pwa.check();
  setTimeout(() => Pwa.fresh || toast('You have the newest version'), 2500);
};
ACT.syncSetup = async () => {
  const v = await ask({
    title: 'Sync through your own GitHub',
    note: 'You need a private repository and a token that can write to it. The setup guide in Archive shows both, step by step. The token is kept on this device only.',
    fields: [
      { id: 'repo', label: 'Repository', value: ACT.syncDraft?.repo, hint: 'yourname/orrery-data' },
      { id: 'token', label: 'Token', type: 'password', value: ACT.syncDraft?.token, hint: 'github_pat_…' },
      { id: 'pass', label: 'Passphrase (optional, at least 10 characters)', type: 'password', hint: 'So even GitHub cannot read it' }
    ],
    ok: 'Connect'
  });
  if (!v) return;
  ACT.syncDraft = v;
  if (v.pass && v.pass.length < 10) return toast('A passphrase needs at least 10 characters', () => ACT.syncSetup(), 'Try again');
  toast('Connecting…');
  const bad = c =>
    dialog(
      `<h2>Not connected yet</h2><p>${SYNC_ERRORS[c] || SYNC_ERRORS.error}</p><div class="row end"><button class="b main" data-close data-act="syncSetup">Try again</button></div>`
    );
  try {
    const r = await GitHubSync.connect(v);
    App.refresh();
    if (r?.code) {
      if (r.code !== 'network' && r.code !== 'busy') await GitHubSync.disconnect();
      App.refresh();
      return bad(r.code);
    }
    ACT.syncDraft = null;
    toast('Connected. Your library is synced.');
  } catch (e) {
    if (!e.code) console.error(e);
    bad(e.code);
  }
};
ACT.syncNow = async () => {
  toast('Syncing…');
  const r = await GitHubSync.sync();
  toast(r?.code ? SYNC_ERRORS[r.code] || SYNC_ERRORS.error : 'Everything is up to date');
};
ACT.syncOff = async () => {
  if (
    await ask({
      title: 'Stop syncing on this device?',
      note: 'Your library stays here and on GitHub. The token is removed from this device.',
      ok: 'Stop syncing'
    })
  ) {
    await GitHubSync.disconnect();
    App.refresh();
  }
};
ACT.safeList = async () => {
  const xs = await Store.safeCopies(),
    d = dialog(
      `<h2>Safety copies</h2><p class="soft">Taken by the app before each update and once a week. Bringing one back restores what it holds and keeps anything newer you have added since.</p><div class="gaps">${xs.map((x, i) => `<button data-i="${i}"><b>${new Date(x.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</b><br><small>${esc(x.reason)}, ${count(x.records.length, 'record')}</small></button>`).join('') || '<p>None yet.</p>'}</div>`
    );
  d.addEventListener('click', async e => {
    const b = e.target.closest('[data-i]');
    if (!b) return;
    const x = xs[b.dataset.i];
    d.close();
    if (
      !(await ask({
        title: 'Bring this copy back?',
        note: `${count(x.records.length, 'record')} will return to how they were. A copy of the present state is kept first.`,
        ok: 'Bring it back'
      }))
    )
      return;
    await Store.keepSafe('Before bringing back an older copy');
    for (const r of x.records) {
      if (r.t === 'log' && Store.get(r.id)) {
        Store.adopt(r);
        continue;
      }
      if (JSON.stringify(Store.get(r.id)) !== JSON.stringify(r)) Store.put(migrate(structuredClone(r)), { quiet: true });
    }
    Store.emit();
    toast('That copy is back');
  });
};
