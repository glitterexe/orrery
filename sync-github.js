/* sync-github.js: provider for the installed app. Copies the library to a private GitHub repository that you own.
   Files are plain JSON, one record per line, split into small shards: library/<type>/<0-f>.json.
   Every sync is one commit, so nothing is ever half-written and every past state stays recoverable.
   Order is always: read what changed, merge, write what changed. If another device got there first, start again. */
const GitHubSync = {
  busy: null,
  get c() {
    return Store.kv.github;
  }, // { repo, branch, token, commit, files:{path:sha}, key?, salt? }
  shard: r => `library/${r.t}/${Math.floor(hash(r.id) * 16).toString(16)}.json`, // never change: other devices rely on it

  async api(path, { method = 'GET', body, raw } = {}, c = this.c) {
    let r;
    try {
      r = await fetch(`https://api.github.com/repos/${c.repo}${path}`, {
        method,
        cache: 'no-store',
        headers: { Authorization: `Bearer ${c.token}`, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' },
        body: body && JSON.stringify(body)
      });
    } catch {
      throw Object.assign(new Error('network'), { code: 'network' });
    }
    if (!r.ok)
      throw Object.assign(new Error('GitHub ' + r.status), {
        status: r.status,
        code:
          r.status === 401
            ? 'token'
            : r.status === 429 || (r.status === 403 && r.headers.get('x-ratelimit-remaining') === '0')
              ? 'busy'
              : r.status === 403
                ? 'permission'
                : r.status === 404
                  ? 'missing'
                  : 'github'
      });
    return raw ? r.text() : r.json();
  },

  /* optional lock: AES-GCM with a key derived from your passphrase. The passphrase itself is never stored. */
  b64: b => {
    let s = '';
    for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
    return btoa(s);
  },
  un64: s => Uint8Array.from(atob(s), x => x.charCodeAt(0)),
  async makeKey(pass, salt) {
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt: this.un64(salt) },
      k,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  },
  async lock(text, key) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    return (
      JSON.stringify({
        locked: 1,
        iv: this.b64(iv),
        data: this.b64(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text))))
      }) + '\n'
    );
  },
  async unlock(text, key) {
    const o = JSON.parse(text);
    if (!o.locked) return text;
    if (!key) throw Object.assign(new Error('locked'), { code: 'passphrase' });
    try {
      return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: this.un64(o.iv) }, key, this.un64(o.data)));
    } catch {
      throw Object.assign(new Error('locked'), { code: 'passphrase' });
    }
  },

  /* first connection. Checks everything before anything is stored. */
  async connect({ repo, token, pass }) {
    repo = repo
      .trim()
      .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
      .replace(/\.git$|\/+$/g, '');
    token = token.trim();
    const c = { repo, token, commit: '', files: {} };
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw Object.assign(new Error(), { code: 'name' });
    const info = await this.api('', {}, c);
    if (!info.private) throw Object.assign(new Error(), { code: 'public' });
    c.branch = info.default_branch || 'main';
    try {
      await this.api(`/git/ref/heads/${c.branch}`, {}, c);
    } catch (e) {
      if (e.status !== 409 && e.status !== 404) throw e;
      await this.api(
        '/contents/README.md',
        {
          method: 'PUT',
          body: {
            message: 'Begin',
            content: btoa(
              '# Orrery library\n\nThis private repository holds the records of an Orrery library. Please do not edit the files by hand.\n'
            )
          }
        },
        c
      );
    }
    let man = null;
    try {
      man = JSON.parse(await this.api(`/contents/orrery.json?ref=${c.branch}`, { raw: true }, c));
    } catch (e) {
      if (e.status !== 404) throw e;
    }
    if (man?.salt) {
      if (!pass) throw Object.assign(new Error(), { code: 'passphrase' });
      c.salt = man.salt;
      c.key = await this.makeKey(pass, man.salt);
      await this.unlock(man.check, c.key);
    } else if (pass) {
      if (man) throw Object.assign(new Error(), { code: 'unlocked' });
      c.salt = this.b64(crypto.getRandomValues(new Uint8Array(16)));
      c.key = await this.makeKey(pass, c.salt);
    }
    if (man?.schema > SCHEMA) throw Object.assign(new Error(), { code: 'newer' });
    await Store.keepSafe('Before connecting sync');
    for (const id of Store.mem.keys()) Store.dirty.add(id);
    for (const id of Store.tombs.keys()) Store.dirty.add(id);
    Store.provider = this;
    await Store.save({ github: c });
    return this.sync();
  },
  async disconnect() {
    clearTimeout(this.timer);
    Store.kv.github = null;
    Store.provider = null;
    await Store.save();
    Store.setStatus('device');
  },

  start() {
    Store.ready = true;
    Store.setStatus(navigator.onLine === false ? 'waiting' : 'saving');
    Store.emit();
    this.sync();
    setInterval(() => {
      if (!document.hidden) this.pull();
    }, 60000);
    return true;
  },
  nudge() {
    if (Store.status === 'saved') Store.setStatus('saving');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.sync(), 6000);
  },
  pull() {
    if (Date.now() - (this.last || 0) > 4000) this.sync();
  },
  push() {
    if (Store.dirty.size) this.sync();
  },

  /* one at a time; a request made meanwhile runs afterwards */
  sync() {
    if (!this.c) return;
    if (this.busy) {
      this.more = true;
      return this.busy;
    }
    clearTimeout(this.timer);
    return (this.busy = this.run()
      .catch(e => ({ code: e?.code || 'error', e }))
      .then(r => {
        this.busy = null;
        this.last = Date.now();
        if (!this.c) return r;
        if (r?.code) {
          if (r.code === 'error') console.error(r.e);
          Store.setStatus(r.code === 'network' ? 'waiting' : 'unsent', r.code);
          if (['busy', 'github', 'error'].includes(r.code)) this.timer = setTimeout(() => this.sync(), 60000);
        } else Store.setStatus(Store.dirty.size ? 'saving' : 'saved');
        if (this.more || (Store.dirty.size && !r?.code)) {
          this.more = false;
          this.nudge();
        }
        return r;
      }));
  },
  async run() {
    for (let round = 0; round < 5; round++) {
      const c = this.c,
        head = (await this.api(`/git/ref/heads/${c.branch}`)).object.sha;
      if (head !== c.commit) await this.read(head);
      if (!Store.dirty.size) return {};
      const wrote = await this.write(head);
      if (wrote) return {};
      await new Promise(r => setTimeout(r, 300 + Math.random() * 900));
    }
    throw Object.assign(new Error('contention'), { code: 'busy' });
  },
  async files(commit) {
    const t = await this.api(`/git/trees/${commit}?recursive=1`);
    return Object.fromEntries(
      t.tree.filter(f => f.type === 'blob' && (f.path.startsWith('library/') || f.path === 'orrery.json')).map(f => [f.path, f.sha])
    );
  },
  async read(head) {
    const c = this.c,
      files = await this.files(head),
      jobs = Object.keys(files).filter(p => files[p] !== c.files[p]),
      got = [];
    const run = async () => {
      for (let p; (p = jobs.shift());) got.push([p, await this.api(`/git/blobs/${files[p]}`, { raw: true })]);
    };
    await Promise.all([run(), run(), run(), run(), run()]);
    const man = got.find(g => g[0] === 'orrery.json');
    if (man) {
      c.schema = JSON.parse(man[1]).schema;
      if (c.schema > SCHEMA) throw Object.assign(new Error(), { code: 'newer' });
    }
    const recs = [];
    for (const [p, text] of got) if (p !== 'orrery.json') recs.push(...JSON.parse(await this.unlock(text, c.key))); // everything is readable before anything is changed
    let n = 0;
    for (const r of recs) if (Store.adopt(r)) n++;
    c.files = files;
    c.commit = head;
    await Store.save();
    if (n) Store.emit();
  },
  async write(head) {
    const c = this.c,
      S = Store,
      sent = [...S.dirty].map(id => [id, S.mem.get(id)?.updated, S.tombs.get(id)?.at]),
      by = new Map(),
      want = new Set();
    Store.setStatus('saving');
    for (const [id] of sent) {
      const r = S.mem.get(id) || S.tombs.get(id);
      if (r) want.add(this.shard({ id, t: r.t }));
    }
    const add = r => {
      const p = this.shard(r);
      if (want.has(p)) (by.get(p) || by.set(p, []).get(p)).push(r);
    };
    for (const r of S.mem.values()) add(r);
    for (const [id, x] of S.tombs) if (!S.mem.has(id)) add({ id, t: x.t, gone: 1, updated: x.at });
    const out = [];
    for (const [p, rs] of by) {
      const text =
        '[\n' +
        rs
          .sort((a, b) => (a.id < b.id ? -1 : 1))
          .map(r => JSON.stringify(r))
          .join(',\n') +
        '\n]\n';
      out.push({ path: p, mode: '100644', type: 'blob', content: c.key ? await this.lock(text, c.key) : text });
    }
    if (!c.files['orrery.json'] || (c.schema || 0) < SCHEMA)
      out.push({
        path: 'orrery.json',
        mode: '100644',
        type: 'blob',
        content:
          JSON.stringify(
            { app: 'orrery', schema: SCHEMA, ...(c.key ? { salt: c.salt, check: await this.lock('ok', c.key) } : {}) },
            null,
            1
          ) + '\n'
      });
    let tree = head;
    while (out.length) {
      let size = 0;
      const part = [];
      while (out.length && (size < 2e6 || !part.length)) {
        size += out[0].content.length;
        part.push(out.shift());
      }
      tree = (await this.api('/git/trees', { method: 'POST', body: { base_tree: tree, tree: part } })).sha;
    }
    const commit = (await this.api('/git/commits', { method: 'POST', body: { message: `Library, ${dayKey()}`, tree, parents: [head] } }))
      .sha;
    try {
      await this.api(`/git/refs/heads/${c.branch}`, { method: 'PATCH', body: { sha: commit, force: false } });
    } catch (e) {
      if (e.status === 422 || e.status === 409) return false;
      throw e;
    }
    const files = await this.files(commit);
    if (!this.c) return true;
    c.files = files;
    c.commit = commit;
    c.schema = SCHEMA;
    for (const [id, up, at] of sent) if (S.mem.get(id)?.updated === up && S.tombs.get(id)?.at === at) S.dirty.delete(id);
    await S.save();
    return true;
  }
};
const SYNC_ERRORS = {
  name: 'Write the repository as name/repository, for example yourname/orrery-data.',
  public: 'That repository is public, so anyone could read your library. Make it private on GitHub first, then connect again.',
  token: 'GitHub did not accept the token. It may have expired or been copied incompletely.',
  permission: 'The token may read but not write. On GitHub, give it “Contents: Read and write” for this repository.',
  missing: 'GitHub cannot find that repository with this token. Check the spelling, and that the token was given access to it.',
  passphrase: 'This library is locked. Enter the same passphrase you chose on your first device.',
  unlocked: 'This library was started without a passphrase. Leave that box empty, or use a new empty repository.',
  newer: 'This library was saved by a newer version of Orrery. Update the app on this device, then sync again. Nothing has been changed.',
  network: 'No connection right now. Everything is safe on this device and will be sent later.',
  busy: 'GitHub is asking the app to wait a moment. It will try again by itself.',
  github: 'GitHub had a problem. The app will try again by itself.',
  error: 'Something unexpected happened while syncing. Everything is safe on this device.'
};
