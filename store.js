/* store.js: one flat set of records { id, t (type), created, updated, … }, kept on this device.
   Reads are always from memory. Every change is written to this device at once.
   Copying to other devices is the job of a "provider" (see sync-github.js); the app works fully without one.
   Adding a new record type means adding one word to TYPES. */
const TYPES = ['meta', 'entry', 'link', 'source', 'passage', 'card', 'arg', 'journal', 'inbox', 'version', 'log'];

/* Migrations: MIGRATIONS[n] upgrades one record from schema n to n+1. Runs on load, on sync and on import.
   Never rename or delete a stored field without writing one. A safety copy is taken before they run. */
const MIGRATIONS = {};
const migrate = r => {
  let v = r.v || 1;
  while (v < SCHEMA) {
    r = MIGRATIONS[v]?.(r) || r;
    r.v = ++v;
  }
  return r;
};

/* text still being typed is saved after a short pause, and at once when the app goes to the background */
const Pending = {
  map: new Map(),
  set(key, save, ms = 400) {
    clearTimeout(this.map.get(key)?.timer);
    this.map.set(key, {
      save,
      timer:
        ms !== null &&
        setTimeout(() => {
          this.map.delete(key);
          save();
        }, ms)
    });
  },
  flush() {
    for (const [k, p] of [...this.map]) {
      clearTimeout(p.timer);
      this.map.delete(k);
      p.save();
    }
  }
};

const Store = {
  mem: new Map(), // id → record
  dirty: new Set(), // ids the provider has not received yet
  tombs: new Map(), // id → { t, at }: what was deleted, so other devices delete it too
  unsaved: new Set(),
  rev: 0,
  subs: [],
  status: 'opening',
  error: '',
  ready: false,
  idb: null,
  provider: null,
  kv: {},

  get(id) {
    return this.mem.get(id);
  },
  all(t) {
    const out = [];
    for (const r of this.mem.values()) if (r.t === t) out.push(r);
    return out;
  },
  get config() {
    return this.mem.get('config') || (this._cfg ??= structuredClone(DEFAULT_CONFIG));
  },
  onChange(f) {
    this.subs.push(f);
  },
  emit(quiet) {
    this.rev++;
    if (!quiet) this.subs.forEach(f => f());
  },
  setStatus(s, e = '') {
    if (this.status === s && this.error === e) return;
    this.status = s;
    this.error = e;
    this.onStatus?.(s);
  },

  /* ---- changes ----
     quiet: the screen already shows this change (typing), so don't redraw */
  put(rec, { quiet = false, keepTime = false } = {}) {
    const now = Date.now(),
      before = Math.max(this.mem.get(rec.id)?.updated || 0, this.tombs.get(rec.id)?.at || 0);
    rec.v = SCHEMA;
    rec.created ??= now;
    if (!keepTime) rec.updated = Math.max(now, before + 1);
    this.mem.set(rec.id, rec);
    this.tombs.delete(rec.id);
    this.changed(rec.id);
    this.emit(quiet);
    return rec;
  },
  del(id) {
    const r = this.mem.get(id);
    if (!r) return;
    this.mem.delete(id);
    this.tombs.set(id, { t: r.t, at: Math.max(Date.now(), (r.updated || 0) + 1) });
    this.changed(id);
    this.emit();
    return r;
  },
  changed(id) {
    this.dirty.add(id);
    this.unsaved.add(id);
    clearTimeout(this._timer);
    this._timer = setTimeout(() => this.save(), 60);
    this.provider?.nudge();
  },

  /* take in one record from elsewhere. The newer wording wins; days of activity are merged. Returns true if anything changed here. */
  adopt(r) {
    if (!r || !r.id || !TYPES.includes(r.t)) return false;
    const cur = this.mem.get(r.id),
      tomb = this.tombs.get(r.id);
    if (r.gone) {
      if ((tomb && tomb.at >= r.updated) || (cur && (cur.updated || 0) > r.updated)) return false;
      this.mem.delete(r.id);
      this.tombs.set(r.id, { t: r.t, at: r.updated });
      this.dirty.delete(r.id);
      this.unsaved.add(r.id);
      return true;
    }
    if (!cur && tomb && tomb.at >= (r.updated || 0)) return false;
    if (cur && r.t === 'log') {
      const key = e => e.at + e.k + e.id,
        here = new Set(cur.ev.map(key)),
        there = new Set(r.ev.map(key)),
        more = r.ev.filter(e => !here.has(key(e))),
        extra = cur.ev.some(e => !there.has(key(e)));
      if (more.length) {
        cur.ev = [...cur.ev, ...more].sort((a, b) => a.at - b.at);
        this.unsaved.add(r.id);
      }
      if (more.length || extra) cur.updated = Math.max(cur.updated, r.updated) + (extra ? 1 : 0);
      if (extra && cur.ev.length < 2000) this.dirty.add(r.id);
      return more.length > 0;
    }
    if (cur && (cur.updated || 0) >= (r.updated || 0)) {
      if (cur.updated === r.updated && (r.visited || 0) > (cur.visited || 0)) {
        cur.visited = r.visited;
        this.unsaved.add(r.id);
      }
      return false;
    }
    this.mem.set(r.id, migrate(structuredClone(r)));
    this.tombs.delete(r.id);
    this.dirty.delete(r.id);
    this.unsaved.add(r.id);
    return true;
  },

  /* ---- this device ---- */
  connect() {
    return new Promise((res, rej) => {
      const q = indexedDB.open('orrery', 2);
      q.onupgradeneeded = () => {
        const d = q.result,
          has = n => d.objectStoreNames.contains(n);
        if (!has('recs')) d.createObjectStore('recs', { keyPath: 'id' });
        if (!has('kv')) d.createObjectStore('kv');
        if (!has('safe')) d.createObjectStore('safe', { keyPath: 'at' });
      };
      q.onerror = () => rej(q.error);
      q.onsuccess = () => {
        const db = q.result;
        db.onversionchange = () => db.close();
        db.onclose = () => this.idb === db && (this.idb = null);
        res(db);
      };
    });
  },
  async open() {
    // some iPhones leave the very first request unanswered, so ask again
    for (let n = 0; n < 4 && !this.idb; n++)
      try {
        this.idb = await Promise.race([this.connect(), new Promise(r => setTimeout(r, 3500))]);
      } catch {
        break;
      }
    if (!this.idb) return false;
    const read = (store, f) =>
      new Promise((res, rej) => {
        const q = f(this.idb.transaction(store).objectStore(store));
        q.onsuccess = () => res(q.result);
        q.onerror = () => rej(q.error);
      });
    try {
      const [raw, names, values] = await Promise.all([
        read('recs', s => s.getAll()),
        read('kv', s => s.getAllKeys()),
        read('kv', s => s.getAll())
      ]);
      this.kv = Object.fromEntries(names.map((n, i) => [n, values[i]]));
      const old = raw.some(r => (r.v || 1) < SCHEMA),
        fresh = this.kv.app !== APP_VERSION;
      if (raw.length && (old || fresh || Date.now() - (this.kv.safeAt || 0) > 7 * DAY))
        await this.keepSafe(old ? 'Before an update to your records' : fresh ? 'Before a new version of the app' : 'Weekly copy', raw);
      for (const r of raw) {
        const v = r.v || 1;
        this.mem.set(r.id, migrate(r));
        if (v < SCHEMA) this.unsaved.add(r.id);
      }
      for (const id of this.kv.dirty || []) this.dirty.add(id);
      for (const [id, x] of this.kv.gone || []) this.tombs.set(id, x);
      this.kv.app = APP_VERSION;
      this.rev++;
      return true;
    } catch (e) {
      this.idb = null; // never write over a library that could not be read
      this.unreadable = true;
      return false;
    }
  },
  /* one transaction: either all of it is stored or none of it */
  async save(extra) {
    clearTimeout(this._timer);
    if (extra) Object.assign(this.kv, extra);
    const ids = [...this.unsaved];
    this.unsaved.clear();
    let error;
    // iOS sometimes drops the connection while the app sleeps: reconnect once and try again
    for (let n = 0; n < 2 && !this.unreadable; n++)
      try {
        this.idb ||= await this.connect();
        await this.write(ids);
        if (this.status === 'memory') this.setStatus(this.provider ? 'saving' : 'device');
        this.tell(ids);
        return true;
      } catch (e) {
        error = e;
        this.idb = null;
      }
    for (const i of ids) this.unsaved.add(i);
    if (this.ready) this.setStatus('memory', error?.name || '');
    return false;
  },
  write(ids) {
    return new Promise((res, rej) => {
      const tx = this.idb.transaction(['recs', 'kv'], 'readwrite'),
        s = tx.objectStore('recs'),
        kv = tx.objectStore('kv');
      for (const id of ids) {
        const r = this.mem.get(id);
        r ? s.put(JSON.parse(JSON.stringify(r))) : s.delete(id);
      }
      kv.put([...this.dirty], 'dirty');
      kv.put([...this.tombs], 'gone');
      for (const k of ['app', 'github', 'safeAt', 'backupAt']) this.kv[k] == null ? kv.delete(k) : kv.put(this.kv[k], k);
      tx.oncomplete = res;
      tx.onerror = tx.onabort = () => rej(tx.error);
    });
  },
  /* a second window on this device hears about changes at once, so neither writes over the other */
  channel: globalThis.BroadcastChannel && new BroadcastChannel('orrery'),
  tell(ids) {
    if (!ids.length) return;
    const recs = ids
      .map(id => this.mem.get(id) || (this.tombs.has(id) && { id, t: this.tombs.get(id).t, gone: 1, updated: this.tombs.get(id).at }))
      .filter(Boolean);
    this.channel?.postMessage(JSON.parse(JSON.stringify(recs)));
  },
  hear(recs) {
    let n = 0;
    for (const r of recs) if (this.adopt(r)) n++;
    for (const r of recs) {
      this.unsaved.delete(r.id); // the other window has stored these
      this.dirty.add(r.id); // but whichever window saves last must still remember to sync them
    }
    if (n) this.emit();
  },

  /* ---- safety copies: the last five, kept on this device ---- */
  keepSafe(reason, records = [...this.mem.values()]) {
    if (!this.idb || !records.length) return Promise.resolve();
    return new Promise(res => {
      try {
        const tx = this.idb.transaction('safe', 'readwrite'),
          s = tx.objectStore('safe'),
          at = Date.now();
        s.put({ at, reason, records: JSON.parse(JSON.stringify(records)) });
        const k = s.getAllKeys();
        k.onsuccess = () => k.result.slice(0, -5).forEach(x => s.delete(x));
        tx.oncomplete = () => {
          this.kv.safeAt = at;
          res();
        };
        tx.onerror = tx.onabort = () => res();
      } catch {
        res();
      }
    });
  },
  safeCopies() {
    return new Promise(res => {
      if (!this.idb) return res([]);
      try {
        const q = this.idb.transaction('safe').objectStore('safe').getAll();
        q.onsuccess = () => res(q.result.reverse());
        q.onerror = () => res([]);
      } catch {
        res([]);
      }
    });
  },

  /* ---- start: choose where copies go ---- */
  async start() {
    this.provider = this.kv.github ? GitHubSync : null;
    if (!this.provider || !(await this.provider.start())) this.local();
  },
  local() {
    this.provider = null;
    this.ready = true;
    this.setStatus(this.idb ? 'device' : 'memory');
    this.emit();
  },
  flush() {
    Pending.flush();
    this.save();
    this.provider?.push?.();
  }
};
if (Store.channel) Store.channel.onmessage = e => Store.hear(e.data);
addEventListener('pagehide', () => Store.flush());
document.addEventListener('visibilitychange', () => (document.hidden ? Store.flush() : Store.provider?.pull?.()));
addEventListener('online', () => Store.provider?.pull?.());
