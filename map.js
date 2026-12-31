/* map.js: the star atlas. A small force layout drawn on canvas; also draws the live miniature on the desk. */
class Atlas {
  constructor(canvas, opts = {}) {
    Object.assign(this, {
      cv: canvas,
      cx: canvas.getContext('2d'),
      o: opts,
      v: { x: 0, y: 0, k: 1 },
      nodes: [],
      edges: [],
      by: new Map(),
      sel: null,
      hot: null,
      alpha: 0,
      sprites: new Map(),
      birth: new Map()
    });
    this.pz = panzoom(canvas, this.v, {
      hit: (e, x, y) => this.at(x, y, e.pointerType === 'touch' ? 12 : 4),
      tap: n => opts.tap?.(n),
      hover: n => {
        if (n !== this.hot) {
          this.hot = n;
          canvas.style.cursor = n ? 'pointer' : 'grab';
          this.draw();
        }
      },
      change: () => {
        this.moved = true;
        this.draw();
      },
      drag: (n, dx, dy) => {
        n.x += dx;
        n.y += dy;
        n.held = true;
        this.wake(0.25);
      },
      drop: n => {
        n.held = false;
        n.pin = true;
        opts.pin?.(n);
      },
      min: 0.12,
      max: 3.5
    });
    this.ro = new ResizeObserver(() => {
      this.size();
      if (!this.moved) this.fit();
      this.draw();
    });
    this.ro.observe(canvas);
    this.size();
    document.fonts?.ready.then(() => this.draw());
  }
  size() {
    const d = Math.min(devicePixelRatio || 1, 2.5);
    this.w = this.cv.clientWidth;
    this.h = this.cv.clientHeight;
    this.cv.width = this.w * d;
    this.cv.height = this.h * d;
    this.d = d;
  }
  stop() {
    this.ro.disconnect();
    cancelAnimationFrame(this.raf);
    this.dead = true;
  }

  /* recs: what to show; positions survive, so the map grows rather than reshuffles */
  setData(recs) {
    const pins = Store.get('layout')?.pos || {},
      seen = local.get('pos', {}),
      old = this.by,
      ids = new Set(recs.map(r => r.id)),
      fresh = !this.nodes.length;
    this.by = new Map();
    this.nodes = recs.map((r, i) => {
      const o = old.get(r.id),
        p = pins[r.id],
        q = seen[r.id],
        a = hash(r.id) * 6.283,
        d = 60 + 26 * Math.sqrt(i) * 1.6,
        near = M.links(r.id)
          .map(l => old.get(l.id) || (seen[l.id] && { x: seen[l.id][0], y: seen[l.id][1] }))
          .find(Boolean);
      const n = o || {
        x: p?.[0] ?? q?.[0] ?? (near ? near.x + 70 * Math.cos(a) : d * Math.cos(a)),
        y: p?.[1] ?? q?.[1] ?? (near ? near.y + 70 * Math.sin(a) : d * Math.sin(a)),
        vx: 0,
        vy: 0,
        placed: !!(p || q)
      };
      n.id = r.id;
      n.r = r;
      n.kind = M.mark(r);
      n.pin = !!p;
      n.deg = 0;
      n.label = M.title(r);
      n.subs = (r.subjects || []).slice(0, 1);
      if (!o && !fresh) this.birth.set(r.id, performance.now());
      this.by.set(r.id, n);
      return n;
    });
    this.edges = [];
    const pair = new Set();
    for (const l of Store.all('link'))
      if (ids.has(l.from) && ids.has(l.to)) {
        const a = this.by.get(l.from),
          b = this.by.get(l.to);
        a.deg++;
        b.deg++;
        pair.add(l.from + l.to).add(l.to + l.from);
        this.edges.push({ a, b, rel: M.relation(l.rel), id: l.id });
      }
    for (const [to, from] of M.index().ment)
      for (const f of from)
        if (ids.has(to) && ids.has(f) && !pair.has(to + f)) {
          pair.add(to + f).add(f + to);
          this.edges.push({ a: this.by.get(f), b: this.by.get(to), faint: true });
        }
    for (const n of this.nodes) n.s = 7 + Math.min(9, Math.sqrt(n.deg) * 2.6);
    const settled = this.nodes.every(n => n.placed || old.has(n.id));
    if (fresh) {
      if (!settled) {
        this.alpha = 1;
        for (let i = 0, n = Math.min(320, 50000 / this.nodes.length); i < n; i++) this.tick();
      }
      this.remember();
      if (!this.moved) this.fit();
      this.draw();
    } else this.wake(settled ? 0.08 : 0.5);
  }
  remember() {
    if (this.nodes.length) {
      const p = local.get('pos', {});
      for (const n of this.nodes) p[n.id] = [Math.round(n.x), Math.round(n.y)];
      local.set('pos', p);
    }
  }

  tick() {
    const N = this.nodes,
      al = this.alpha,
      cell = 420,
      grid = new Map(),
      cen = new Map();
    for (const n of N) {
      const k = Math.floor(n.x / cell) + ',' + Math.floor(n.y / cell);
      (grid.get(k) || grid.set(k, []).get(k)).push(n);
      for (const s of n.subs) {
        const c = cen.get(s) || cen.set(s, { x: 0, y: 0, n: 0 }).get(s);
        c.x += n.x;
        c.y += n.y;
        c.n++;
      }
    }
    for (const n of N) {
      const gx = Math.floor(n.x / cell),
        gy = Math.floor(n.y / cell);
      for (let i = -1; i < 2; i++)
        for (let j = -1; j < 2; j++)
          for (const m of grid.get(gx + i + ',' + (gy + j)) || []) {
            if (m === n) continue;
            let dx = n.x - m.x,
              dy = n.y - m.y;
            if (!dx && !dy) dx = hash(n.id) - 0.5;
            const d2 = Math.max(120, dx * dx + dy * dy),
              f = (15000 / d2) * al,
              d = Math.sqrt(d2);
            n.vx += (dx / d) * f;
            n.vy += (dy / d) * f * 1.1;
          }
      n.vx -= n.x * 0.008 * al;
      n.vy -= n.y * (this.w > this.h * 1.2 ? 0.015 : 0.008) * al;
      for (const s of n.subs) {
        const c = cen.get(s);
        if (c.n > 2) {
          n.vx += (c.x / c.n - n.x) * 0.016 * al;
          n.vy += (c.y / c.n - n.y) * 0.016 * al;
        }
      }
    }
    for (const e of this.edges) {
      const dx = e.b.x - e.a.x,
        dy = e.b.y - e.a.y,
        d = Math.hypot(dx, dy) || 1,
        f = (d - (e.faint ? 260 : 185)) * (e.faint ? 0.008 : 0.045) * al,
        u = 1 / Math.max(1, Math.sqrt(e.a.deg)),
        w = 1 / Math.max(1, Math.sqrt(e.b.deg));
      e.a.vx += (dx / d) * f * u;
      e.a.vy += (dy / d) * f * u;
      e.b.vx -= (dx / d) * f * w;
      e.b.vy -= (dy / d) * f * w;
    }
    for (const n of N) {
      if (n.held || n.pin) {
        n.vx = n.vy = 0;
        continue;
      }
      n.vx *= 0.82;
      n.vy *= 0.82;
      n.x += Math.max(-24, Math.min(24, n.vx));
      n.y += Math.max(-24, Math.min(24, n.vy));
    }
    this.alpha *= 0.985;
  }
  wake(a) {
    this.alpha = Math.max(this.alpha, a);
    if (calm) {
      while (this.alpha > 0.03) this.tick();
      this.draw();
      return;
    }
    this.loop();
  }
  loop() {
    if (this.running || this.dead) return;
    this.running = true;
    const step = () => {
      if (this.dead) return;
      const live = this.alpha > 0.02 || this.birth.size || this.fly;
      if (this.alpha > 0.02) this.tick();
      if (this.fly) this.stepFly();
      this.paint();
      if (live) this.raf = requestAnimationFrame(step);
      else {
        this.running = false;
        this.remember();
      }
    };
    this.raf = requestAnimationFrame(step);
  }
  draw() {
    if (this.queued || this.running || this.dead) return;
    this.queued = true;
    requestAnimationFrame(() => {
      this.queued = false;
      if (!this.dead) this.paint();
    });
  }

  at(x, y, slack = 4) {
    let best = null,
      bd = 1e9;
    for (const n of this.nodes) {
      const d = Math.hypot(n.x - x, n.y - y);
      if (d < n.s + 6 + slack / this.v.k && d < bd) {
        bd = d;
        best = n;
      }
    }
    return best;
  }
  fit(list = this.nodes, pad = this.o.pad ?? 70) {
    if (!list.length || !this.w) {
      this.v.x = this.w / 2;
      this.v.y = this.h / 2;
      return;
    }
    const xs = list.map(n => n.x),
      ys = list.map(n => n.y),
      x0 = Math.min(...xs),
      x1 = Math.max(...xs),
      y0 = Math.min(...ys),
      y1 = Math.max(...ys),
      cover = this.o.cover || 0,
      head = this.o.head || 0;
    const k = Math.min(
      1.5,
      Math.max(0.2, Math.min((this.w - pad * 1.6) / (x1 - x0 || 1), (this.h - pad * 1.5 - cover - head) / (y1 - y0 || 1)))
    );
    this.v.k = k;
    this.v.x = this.w / 2 - ((x0 + x1) / 2) * k;
    this.v.y = (this.h - cover + head) / 2 - ((y0 + y1) / 2) * k;
  }
  flyTo(n, off = 0, left = 0) {
    const k = Math.max(this.v.k, 0.95),
      to = { x: this.w / 2 - left - n.x * k, y: this.h / 2 - off - n.y * k, k };
    this.moved = true;
    if (calm) {
      Object.assign(this.v, to);
      return this.draw();
    }
    this.fly = { from: { ...this.v }, to, t: performance.now() };
    this.loop();
  }
  stepFly() {
    const f = this.fly,
      p = Math.min(1, (performance.now() - f.t) / 520),
      e = 1 - (1 - p) ** 3;
    for (const c of ['x', 'y', 'k']) this.v[c] = f.from[c] + (f.to[c] - f.from[c]) * e;
    if (p === 1) this.fly = null;
  }

  halo(color) {
    let s = this.sprites.get(color);
    if (!s) {
      s = document.createElement('canvas');
      s.width = s.height = 128;
      const c = s.getContext('2d'),
        g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, color + '38');
      g.addColorStop(0.45, color + '17');
      g.addColorStop(1, color + '00');
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
      this.sprites.set(color, s);
    }
    return s;
  }

  paint() {
    const { cx: c, v, w, h, d } = this,
      now = performance.now();
    if (!w) return;
    c.setTransform(d, 0, 0, d, 0, 0);
    const bg = c.createRadialGradient(w / 2, h * 0.45, 0, w / 2, h * 0.45, Math.max(w, h) * 0.75);
    bg.addColorStop(0, '#1b3d34');
    bg.addColorStop(1, '#0d1f1b');
    c.fillStyle = bg;
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 150; i++) {
      const z = 0.12 + hash('z' + i) * 0.3,
        x = ((((hash('x' + i) * w * 1.4 + v.x * z) % (w + 20)) + w + 20) % (w + 20)) - 10,
        y = ((((hash('y' + i) * h * 1.4 + v.y * z) % (h + 20)) + h + 20) % (h + 20)) - 10;
      c.fillStyle = `rgba(236,232,214,${0.1 + z * 0.9})`;
      c.fillRect(x, y, z * 4, z * 4);
    }
    c.translate(v.x, v.y);
    c.scale(v.k, v.k);
    // engraved rings and degree marks, like the plate of an old atlas
    let R = 300;
    for (const n of this.nodes) R = Math.max(R, Math.hypot(n.x, n.y) + 90);
    c.lineWidth = 0.8 / v.k;
    const steps = 4;
    for (let i = 1; i <= steps; i++) {
      c.strokeStyle = `rgba(236,232,214,${i === steps ? 0.3 : 0.09})`;
      c.beginPath();
      c.arc(0, 0, (R * i) / steps, 0, 7);
      c.stroke();
    }
    c.strokeStyle = 'rgba(236,232,214,.16)';
    c.beginPath();
    c.arc(0, 0, R + 16, 0, 7);
    for (let a = 0; a < 360; a += 5) {
      const t = (a * Math.PI) / 180,
        l = a % 30 ? 7 : 16;
      c.moveTo(R * Math.cos(t), R * Math.sin(t));
      c.lineTo((R + l) * Math.cos(t), (R + l) * Math.sin(t));
    }
    c.stroke();
    c.strokeStyle = 'rgba(236,232,214,.055)';
    c.beginPath();
    for (let a = 0; a < 360; a += 30) {
      const t = (a * Math.PI) / 180;
      c.moveTo(0, 0);
      c.lineTo(R * Math.cos(t), R * Math.sin(t));
    }
    c.stroke();
    // subject nebulae and their names
    const cen = new Map();
    for (const n of this.nodes)
      for (const s of n.subs) {
        const S = M.subject(s),
          q = 170 + n.s * 6;
        c.globalAlpha = this.sel && !this.lit(n) ? 0.3 : 0.85;
        c.drawImage(this.halo(safeColor(S.color)), n.x - q, n.y - q, q * 2, q * 2);
        const g = cen.get(s) || cen.set(s, { x: 0, y: 0, n: 0, S, top: 1e9 }).get(s);
        g.x += n.x;
        g.y += n.y;
        g.n++;
        g.top = Math.min(g.top, n.y);
      }
    c.globalAlpha = 1;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    if (!this.o.mini)
      for (const g of cen.values())
        if (g.n > 1) {
          c.font = `italic ${Math.max(30, 26 / v.k)}px "IM Fell DW Pica", Georgia, serif`;
          c.fillStyle = 'rgba(236,232,214,.2)';
          try {
            c.letterSpacing = '6px';
          } catch {}
          c.fillText(g.S.name, g.x / g.n, g.top - 58);
          try {
            c.letterSpacing = '0px';
          } catch {}
        }
    // connections
    for (const e of this.edges) {
      const on = this.sel && (e.a.id === this.sel || e.b.id === this.sel),
        hot = this.hot && (e.a === this.hot || e.b === this.hot),
        path = this.route && this.route.has(e.a.id) && this.route.has(e.b.id),
        dim = this.sel && !on,
        mx = (e.a.x + e.b.x) / 2 + (e.b.y - e.a.y) * 0.1,
        my = (e.a.y + e.b.y) / 2 - (e.b.x - e.a.x) * 0.1;
      c.beginPath();
      c.moveTo(e.a.x, e.a.y);
      c.quadraticCurveTo(mx, my, e.b.x, e.b.y);
      c.setLineDash(e.faint ? [2, 5] : e.rel.prereq ? [9, 3] : []);
      c.lineWidth = (on || hot || path ? 1.8 : 1) / Math.max(0.6, Math.sqrt(v.k));
      c.strokeStyle = on || path ? '#f2836b' : hot ? 'rgba(240,212,138,.8)' : `rgba(236,232,214,${dim ? 0.1 : e.faint ? 0.24 : 0.4})`;
      c.stroke();
      c.setLineDash([]);
      if ((on || hot) && !e.faint && v.k > 0.55 && !this.o.mini) {
        const q = e.a.id === (this.sel || this.hot?.id) ? 0.64 : 0.36,
          x = (1 - q) ** 2 * e.a.x + 2 * q * (1 - q) * mx + q * q * e.b.x,
          y = (1 - q) ** 2 * e.a.y + 2 * q * (1 - q) * my + q * q * e.b.y,
          t = e.rel.name;
        c.font = `${13 / Math.max(0.8, v.k)}px "Alegreya Sans", sans-serif`;
        const tw = c.measureText(t).width;
        c.fillStyle = 'rgba(13,31,27,.88)';
        c.fillRect(x - tw / 2 - 5, y - 9 / v.k, tw + 10, 18 / v.k);
        c.fillStyle = '#f4c9bd';
        c.fillText(t, x, y);
      }
    }
    // bodies
    const boxes = [],
      order = [...this.nodes].sort(
        (a, b) => (b.id === this.sel) - (a.id === this.sel) || (b === this.hot) - (a === this.hot) || b.deg - a.deg
      );
    for (const n of [...order].reverse()) {
      let s = n.s;
      const b = this.birth.get(n.id);
      if (b) {
        const p = (now - b) / 700;
        if (p >= 1) this.birth.delete(n.id);
        else s *= p < 0 ? 0 : 1 + Math.sin(p * Math.PI) * 0.7 - (1 - p);
        if (s <= 0) continue;
      }
      const dim = this.sel && !this.lit(n);
      c.globalAlpha = dim ? 0.3 : 1;
      c.drawImage(this.halo(safeColor(n.kind.color)), n.x - s * 3.4, n.y - s * 3.4, s * 6.8, s * 6.8);
      c.save();
      c.translate(n.x, n.y);
      c.fillStyle = safeColor(n.kind.color);
      c.fill(new Path2D(glyphPath(n.kind.glyph, s)), 'evenodd');
      const lv = n.r.t === 'entry' ? n.r.level || 1 : 0;
      if (lv && !(this.o.mini && v.k < 0.5))
        for (let i = 0; i < 6; i++) {
          const a = -Math.PI / 2 + (i * Math.PI) / 3 + 0.1;
          c.beginPath();
          c.arc(0, 0, s * 1.3 + 5, a, a + Math.PI / 3 - 0.2);
          c.lineWidth = i < lv ? 2 : 1;
          c.strokeStyle = i < lv ? '#f0d48a' : 'rgba(236,232,214,.26)';
          c.stroke();
        }
      if (n.id === this.sel) {
        c.beginPath();
        c.arc(0, 0, s * 1.3 + 12, 0, 7);
        c.lineWidth = 1.5;
        c.strokeStyle = '#f2836b';
        c.stroke();
      }
      c.restore();
    }
    // names, most connected first; one that would collide is left out until you zoom in
    const fs = Math.max(15, (this.o.mini ? 14 : 14.5) / v.k);
    c.font = `${fs}px "IM Fell DW Pica", Georgia, serif`;
    const hits = B => boxes.some(q => q[4] !== B[4] && B[0] < q[2] && B[2] > q[0] && B[1] < q[3] && B[3] > q[1]);
    for (const n of order) boxes.push([n.x - n.s, n.y - n.s, n.x + n.s, n.y + n.s, n.id]); // names keep off the stars too
    for (const n of order) {
      if (this.birth.has(n.id)) continue;
      const tw = c.measureText(n.label).width,
        off = n.s * 1.3 + 9 + fs * 0.6,
        edge = this.o.mini ? [(6 - v.x) / v.k + tw / 2, (w - 6 - v.x) / v.k - tw / 2] : [-Infinity, Infinity], // the miniature never cuts a name off
        x = Math.max(edge[0], Math.min(edge[1], n.x)),
        at = [n.y + off, n.y - off].map(y => [x - tw / 2 - 4, y - fs * 0.6, x + tw / 2 + 4, y + fs * 0.6, n.id, y]),
        B = at.find(b => !hits(b)) || ((n.id === this.sel || n === this.hot) && at[0]);
      if (!B) continue;
      const y = B[5];
      boxes.push(B);
      c.globalAlpha = this.sel && !this.lit(n) ? 0.35 : 1;
      c.lineWidth = 4 / v.k;
      c.strokeStyle = 'rgba(13,31,27,.85)';
      c.lineJoin = 'round';
      c.strokeText(n.label, x, y);
      c.fillStyle = '#f3efe2';
      c.fillText(n.label, x, y);
    }
    c.globalAlpha = 1;
  }
  lit(n) {
    return (
      n.id === this.sel ||
      (this._ls === this.sel + Store.rev
        ? this._l
        : ((this._ls = this.sel + Store.rev),
          (this._l = new Set(this.edges.flatMap(e => (e.a.id === this.sel ? [e.b.id] : e.b.id === this.sel ? [e.a.id] : [])))))
      ).has(n.id)
    );
  }
}

/* ---- the map screen ---- */
VIEWS.map = {
  title: 'Map',
  full: true,
  f: { kinds: new Set(), subjects: new Set(), level: 0, extra: false, root: '', depth: 2, upto: 0 },
  render() {
    return `<div class="mapwrap"><canvas id="atlas" aria-label="Map of your ideas. Use the search button to find any entry as text."></canvas>
    <div class="mapbar"><button class="b" data-act="mapFind">${icon('search')}Find</button><button class="b" data-act="mapFilter" aria-expanded="false">${icon('filter')}<span id="mapflt">Filter</span></button><button class="b" data-act="mapGrow">${icon('play')}Watch it grow</button></div>
    <div class="mapzoom"><button class="ib" data-act="mapZoom" data-f="1.35" aria-label="Zoom in">${icon('plus')}</button><button class="ib" data-act="mapZoom" data-f=".74" aria-label="Zoom out"><svg class="i" viewBox="0 0 24 24"><path d="M5 12h14"/></svg></button><button class="ib" data-act="mapFit" aria-label="Show everything">${icon('fit')}</button></div>
    <div id="mapfilter" class="mapfilter" hidden></div><div id="mapgrow" class="mapgrow" hidden></div><aside id="mapcard" class="mapcard" hidden></aside></div>`;
  },
  mount() {
    const keep = this.keep;
    this.atlas = new Atlas($('#atlas'), {
      tap: n => this.tap(n),
      pin: n => {
        const l = Store.get('layout') || { id: 'layout', t: 'meta', pos: {} };
        l.pos[n.id] = [Math.round(n.x), Math.round(n.y)];
        Store.put(l, { quiet: true });
      }
    });
    if (keep) {
      // coming back: the same view, with the same star chosen
      Object.assign(this.atlas.v, keep.v);
      this.atlas.moved = true;
    }
    this.update();
    const n = this.atlas.by.get(this.focus || keep?.sel);
    if (n && this.focus) requestAnimationFrame(() => this.atlas && this.tap(n, true));
    else if (n) {
      this.atlas.sel = n.id;
      $('#mapcard').hidden = false;
      this.card(n.r);
      this.atlas.draw();
    }
    this.focus = null;
  },
  unmount() {
    clearInterval(this.timer);
    this.keep = { v: { ...this.atlas.v }, sel: this.atlas.sel };
    this.atlas.stop();
    this.atlas = null;
    this.linking = null;
    this.f.upto = 0;
  },
  pool() {
    const f = this.f;
    return [...Store.all('entry'), ...(f.extra ? [...Store.all('source'), ...Store.all('arg'), ...Store.all('journal')] : [])].sort(
      (a, b) => a.created - b.created
    );
  },
  update() {
    const f = this.f;
    let rs = this.pool();
    if (f.upto) rs = rs.slice(0, f.upto);
    if (f.kinds.size) rs = rs.filter(r => f.kinds.has(r.t === 'entry' ? r.kind : r.t));
    if (f.subjects.size) rs = rs.filter(r => (r.subjects || []).some(s => f.subjects.has(s)));
    if (f.level) rs = rs.filter(r => r.t === 'entry' && (f.level > 0 ? (r.level || 1) >= f.level : (r.level || 1) < 3));
    if (f.root && Store.get(f.root)) {
      const near = new Map([[f.root, 0]]),
        q = [f.root];
      while (q.length) {
        const x = q.shift();
        if (near.get(x) >= f.depth) continue;
        for (const id of [...M.links(x).map(l => l.id), ...M.mentions(x).map(r => r.id)])
          if (!near.has(id)) {
            near.set(id, near.get(x) + 1);
            q.push(id);
          }
      }
      rs = rs.filter(r => near.has(r.id));
    }
    this.atlas.setData(rs);
    const n = f.kinds.size + f.subjects.size + (f.level ? 1 : 0) + (f.root ? 1 : 0);
    $('#mapflt').textContent = f.root ? `Branch of ${clip(M.title(Store.get(f.root)), 18)}` : n ? count(n, 'filter') : 'Filter';
    if (this.atlas.sel && !$('#mapcard').hidden) {
      const s = this.atlas.by.get(this.atlas.sel);
      s ? this.card(s.r) : this.tap(null);
    }
    return true;
  },
  tap(n, fly) {
    const a = this.atlas;
    if (this.linking && n && n.id !== this.linking) {
      const from = Store.get(this.linking);
      this.linking = null;
      connectTo(from, n.r);
      return;
    }
    this.linking = null;
    if (n && a.sel === n.id && !fly) return App.go(M.href(n.r));
    a.sel = n?.id || null;
    a.route = null;
    $('#mapcard').hidden = !n;
    if (n) {
      this.card(n.r);
      innerWidth < 860 ? a.flyTo(n, a.h * 0.2) : a.flyTo(n, 0, 170);
    }
    a.draw();
  },
  card(r) {
    const ls = M.links(r.id);
    $('#mapcard').innerHTML =
      `<button class="ib close" data-act="mapClose" aria-label="Close">${icon('x')}</button><div class="row tight">${r.t === 'entry' ? masteryRing(r.level) : ''}<div><small class="soft">${esc(M.mark(r).name)}${r.subjects?.length ? ', ' + r.subjects.map(s => esc(M.subject(s).name)).join(', ') : ''}</small><h2>${esc(M.title(r))}</h2></div></div><p>${inline(clip(r.gist || M.texts(r)[0] || '', 220))}</p>
    <div class="nbrs">${ls
      .slice(0, 14)
      .map(l => `<button data-act="mapGo" data-id="${l.id}"><span>${esc(l.name)}</span> ${esc(M.title(Store.get(l.id)))}</button>`)
      .join('')}</div>
    <div class="row"><a class="b main" href="${M.href(r)}">Open</a><button class="b" data-act="mapLink" data-id="${r.id}">${icon('link')}Connect</button><button class="b" data-act="mapBranch" data-id="${r.id}">${this.f.root === r.id ? 'Whole map' : 'Only this branch'}</button></div>`;
  }
};
{
  const V = VIEWS.map,
    tog = (set, k) => (set.has(k) ? set.delete(k) : set.add(k));
  ACT.mapZoom = b => V.atlas.pz.zoom(+b.dataset.f);
  ACT.mapFit = () => {
    V.atlas.moved = false;
    V.atlas.fit();
    V.atlas.draw();
  };
  ACT.mapClose = () => V.tap(null);
  ACT.mapGo = b => {
    const n = V.atlas.by.get(b.dataset.id);
    n ? V.tap(n, true) : App.go(M.href(Store.get(b.dataset.id)));
  };
  ACT.mapFind = async () => {
    const r = await pick({ title: 'Find on the map', types: ['entry'] });
    if (!r) return;
    if (!V.atlas.by.has(r.id)) {
      Object.assign(V.f, { kinds: new Set(), subjects: new Set(), level: 0, root: '' });
      V.update();
    }
    const n = V.atlas.by.get(r.id);
    if (n) V.tap(n, true);
  };
  ACT.mapLink = b => {
    V.linking = b.dataset.id;
    $('#mapcard').hidden = true;
    toast(`Now tap the idea to connect ${clip(M.title(Store.get(b.dataset.id)), 30)} to`, () => (V.linking = null), 'Cancel');
  };
  ACT.mapBranch = b => {
    V.f.root = V.f.root === b.dataset.id ? '' : b.dataset.id;
    V.atlas.moved = false;
    V.update();
    setTimeout(() => {
      if (V.atlas) {
        V.atlas.fit();
        V.atlas.draw();
      }
    }, 500);
  };
  const drawFilter = () => {
    const f = V.f,
      chip = (k, v, n, on) => `<button class="chip" data-act="mapF" data-k="${k}" data-v="${v}" aria-pressed="${on}">${n}</button>`;
    $('#mapfilter').innerHTML =
      `<h3>Kind</h3><div class="chips">${Store.config.kinds.map(k => chip('kinds', k.id, glyph(k) + esc(k.name), f.kinds.has(k.id))).join('')}</div><h3>Subject</h3><div class="chips">${Store.config.subjects.map(s => chip('subjects', s.id, `<i class="dot" style="background:${safeColor(s.color)}"></i>${esc(s.name)}`, f.subjects.has(s.id))).join('')}</div><h3>Mastery</h3><div class="chips">${chip('level', 0, 'Any', !f.level)}${chip('level', -1, 'Still new to me', f.level === -1)}${chip('level', 3, 'Understood or beyond', f.level === 3)}${chip('level', 6, 'Can evaluate', f.level === 6)}</div>${f.root ? `<h3>Branch reach</h3><div class="chips">${[1, 2, 3, 4].map(n => chip('depth', n, count(n, 'step'), f.depth === n)).join('')}</div>` : ''}<h3>Also show</h3><div class="chips">${chip('extra', 1, 'Reading, arguments and journal', f.extra)}</div><div class="row"><button class="b" data-act="mapReset">Clear filters</button><button class="b main" data-act="mapFilter">Done</button></div>`;
  };
  ACT.mapFilter = () => {
    const p = $('#mapfilter');
    p.hidden = !p.hidden;
    $('[data-act=mapFilter]').setAttribute('aria-expanded', !p.hidden);
    if (!p.hidden) drawFilter();
  };
  ACT.mapF = b => {
    const f = V.f,
      { k, v } = b.dataset;
    k === 'level' || k === 'depth' ? (f[k] = +v) : k === 'extra' ? (f.extra = !f.extra) : tog(f[k], v);
    V.update();
    drawFilter();
  };
  ACT.mapReset = () => {
    Object.assign(V.f, { kinds: new Set(), subjects: new Set(), level: 0, extra: false, root: '' });
    V.update();
    drawFilter();
  };
  ACT.mapGrow = () => {
    // replay the order in which you added things
    const box = $('#mapgrow'),
      all = V.pool().length;
    clearInterval(V.timer);
    if (!box.hidden) {
      box.hidden = true;
      V.f.upto = 0;
      return V.update();
    }
    if (all < 2) return toast('Add a few entries first');
    V.tap(null);
    box.hidden = false;
    box.innerHTML = `<button class="ib" data-act="mapPlay" aria-label="Play or pause">${icon('pause')}</button><input type="range" id="growr" min="1" max="${all}" value="1" aria-label="Point in time"><output id="growo"></output><button class="ib" data-act="mapGrow" aria-label="Close">${icon('x')}</button>`;
    const set = n => {
      V.f.upto = n;
      $('#growr').value = n;
      const r = V.pool()[n - 1];
      $('#growo').textContent = `${n} of ${all}, ${fmtDate(r.created)}`;
      V.update();
    };
    $('#growr').oninput = e => {
      clearInterval(V.timer);
      set(+e.target.value);
    };
    V.play = () => {
      let n = V.f.upto >= all ? 0 : V.f.upto;
      V.timer = setInterval(
        () => {
          if (++n > all) return clearInterval(V.timer);
          set(n);
        },
        Math.max(90, Math.min(650, 14000 / all))
      );
      V.timerOn = true;
    };
    set(1);
    V.play();
  };
  ACT.mapPlay = b => {
    if (V.timerOn) {
      clearInterval(V.timer);
      V.timerOn = false;
      b.innerHTML = icon('play');
    } else {
      V.play();
      b.innerHTML = icon('pause');
    }
  };
}
