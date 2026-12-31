/* files.js: backup and import: JSON, Markdown, zip. */
const Files = {
  json: () =>
    JSON.stringify({ app: 'orrery', schema: SCHEMA, exported: new Date().toISOString(), records: [...Store.mem.values()] }, null, 1),
  /* one readable .md per record, with [[links]] that other note apps understand */
  markdown() {
    const out = [],
      used = new Set(),
      name = (dir, t) => {
        let n =
            String(t || 'Untitled')
              .replace(/[\\/:*?"<>|#^[\]]/g, '')
              .trim()
              .slice(0, 90) || 'Untitled',
          f = n,
          i = 2;
        while (used.has((dir + f).toLowerCase())) f = `${n} ${i++}`;
        used.add((dir + f).toLowerCase());
        return `${dir}/${f}.md`;
      },
      fm = o =>
        '---\n' +
        Object.entries(o)
          .filter(([, v]) => v !== '' && v != null && !(Array.isArray(v) && !v.length))
          .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
          .join('\n') +
        '\n---\n\n',
      con = r => {
        const l = M.links(r.id);
        return l.length ? '\n## Connections\n' + l.map(l => `- ${l.name} [[${M.title(Store.get(l.id))}]]`).join('\n') + '\n' : '';
      },
      iso = t => dayKey(t);
    for (const r of Store.all('entry'))
      out.push([
        name('Entries', r.title),
        fm({
          id: r.id,
          kind: M.kind(r.kind).name,
          subjects: (r.subjects || []).map(s => M.subject(s).name),
          aliases: r.aliases,
          tags: r.tags,
          mastery: levelName(r.level),
          created: iso(r.created),
          demonstration: r.demo || null
        }) +
          `# ${r.title}\n\n${r.gist || ''}\n` +
          (r.fields || []).map(f => `\n- **${f.k}**: ${f.v}`).join('') +
          (r.sections || [])
            .map(
              s =>
                `\n\n## ${s.label} (${STANCES[s.stance]?.name || ''})\n\n${s.text || ''}${s.source ? `\n\nSource: [[${M.title(Store.get(s.source))}]]${s.page ? ', p. ' + s.page : ''}` : s.cite ? `\n\nSource: ${s.cite}` : ''}`
            )
            .join('') +
          '\n' +
          con(r)
      ]);
    for (const r of Store.all('source'))
      out.push([
        name('Reading', r.title),
        fm({ id: r.id, author: r.author, year: r.year, type: r.medium, status: READ_STATUS[r.status], url: r.url }) +
          `# ${r.title}\n\n${r.takeaway || ''}\n` +
          Store.all('passage')
            .filter(p => p.source === r.id)
            .map(
              p =>
                `\n## ${PASSAGE_KINDS[p.kind]}${p.page ? `, p. ${p.page}` : ''}\n\n${
                  p.kind === 'quote'
                    ? p.text
                        .split('\n')
                        .map(l => '> ' + l)
                        .join('\n')
                    : p.text
                }\n${p.note ? `\n${p.note}\n` : ''}`
            )
            .join('') +
          con(r)
      ]);
    for (const r of Store.all('journal'))
      out.push([
        name('Journal', `${iso(r.created)} ${clip(r.title || r.text, 50)}`),
        fm({ id: r.id, kind: JOURNAL_KINDS[r.kind], created: iso(r.created) }) +
          (r.title ? `# ${r.title}\n\n` : '') +
          r.text +
          '\n' +
          con(r) +
          M.versions(r.id)
            .map(v => `\n## Earlier version, ${iso(v.at)}\n\n${v.text}\n`)
            .join('')
      ]);
    for (const a of Store.all('arg'))
      out.push([
        name('Arguments', a.title),
        fm({ id: a.id, created: iso(a.created) }) +
          `# ${a.title}\n\n` +
          a.cards
            .map(
              c =>
                `- **${ROLES[c.role].name}**: ${c.text}` +
                a.edges
                  .filter(e => e.from === c.id)
                  .map(e => `\n  - ${e.rel}: ${a.cards.find(x => x.id === e.to)?.text || ''}`)
                  .join('')
            )
            .join('\n') +
          '\n' +
          con(a)
      ]);
    const cs = Store.all('card');
    if (cs.length)
      out.push([
        'Exercises.md',
        '# Exercises\n' + cs.map(c => `\n## ${CARD_TYPES[c.kind].name}\n\n**Q.** ${c.front}\n\n**A.** ${c.back}\n`).join('')
      ]);
    const xs = Store.all('inbox');
    if (xs.length) out.push(['Inbox.md', '# Inbox\n\n' + xs.map(i => `- ${i.text}`).join('\n')]);
    return out;
  },
  zip(files) {
    // uncompressed zip, no library needed
    const T = (Files.crcT ??= Uint32Array.from({ length: 256 }, (_, n) => {
        for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
        return n >>> 0;
      })),
      crc = b => {
        let c = ~0;
        for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8);
        return ~c >>> 0;
      },
      enc = new TextEncoder(),
      parts = [],
      dir = [];
    let at = 0;
    const d = new Date(),
      time = (d.getHours() << 11) | (d.getMinutes() << 5),
      date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
      head = (sig, n, b, extra) => {
        const v = new DataView(new ArrayBuffer(extra ? 46 : 30));
        let p = 0;
        const u2 = x => {
            v.setUint16(p, x, true);
            p += 2;
          },
          u4 = x => {
            v.setUint32(p, x, true);
            p += 4;
          };
        u4(sig);
        if (extra) u2(20);
        u2(20);
        u2(0x800);
        u2(0);
        u2(time);
        u2(date);
        u4(crc(b));
        u4(b.length);
        u4(b.length);
        u2(n.length);
        u2(0);
        if (extra) {
          u2(0);
          u2(0);
          u2(0);
          u4(0);
          u4(at);
        }
        return new Uint8Array(v.buffer);
      };
    for (const [name, text] of files) {
      const n = enc.encode(name),
        b = enc.encode(text),
        h = head(0x04034b50, n, b);
      dir.push(head(0x02014b50, n, b, true), n);
      parts.push(h, n, b);
      at += h.length + n.length + b.length;
    }
    const len = dir.reduce((a, b) => a + b.length, 0),
      e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true);
    e.setUint16(8, files.length, true);
    e.setUint16(10, files.length, true);
    e.setUint32(12, len, true);
    e.setUint32(16, at, true);
    return new Blob([...parts, ...dir, new Uint8Array(e.buffer)], { type: 'application/zip' });
  },
  async save(filename, data) {
    const done = () => {
      Store.save({ backupAt: Date.now() });
      toast('Backup saved');
      App.refresh();
    };
    const blob = typeof data === 'string' ? new Blob([data], { type: 'application/json' }) : data;
    if (Pwa.ios) {
      const f = new File([blob], filename, { type: blob.type });
      if (navigator.canShare?.({ files: [f] }))
        try {
          await navigator.share({ files: [f] });
          return done();
        } catch (e) {
          if (e?.name === 'AbortError') return;
        }
    } // iPhone: Share sheet, then “Save to Files”
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
    done();
  },
  async copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      Store.save({ backupAt: Date.now() });
      toast('Copied. Paste it into a file or note to keep it.');
    } catch {
      const d = dialog(`<h2>Your backup</h2><p class="soft">Select all and copy.</p><textarea id="dump" rows="14" readonly></textarea>`);
      $('#dump', d).value = text;
      $('#dump', d).select();
    }
  },
  async import(list) {
    let n = 0,
      kept = 0;
    const before = [];
    await Store.keepSafe('Before bringing in files');
    const take = r => {
      if (!r || typeof r !== 'object' || !TYPES.includes(r.t) || !/^[\w.~:@+-]{1,180}$/.test(r.id || '')) return;
      r = migrate(structuredClone(r));
      if (r.t === 'log' && Store.get(r.id)) {
        const seen = new Set();
        r.ev = [...Store.get(r.id).ev, ...(r.ev || [])]
          .filter(e => {
            const k = e.at + e.k + e.id;
            return !seen.has(k) && seen.add(k);
          })
          .sort((a, b) => a.at - b.at);
      } else if ((Store.get(r.id)?.updated || 0) >= (r.updated || 0) && Store.get(r.id)) {
        kept++;
        return;
      }
      r = { ...(M.make[r.t]?.({}) || {}), ...r };
      if (r.t === 'arg')
        r.cards = r.cards.map(c => ({
          ...c,
          id: String(c.id).replace(/[^\w-]/g, ''),
          role: ROLES[c.role] ? c.role : 'claim',
          x: +c.x || 0,
          y: +c.y || 0
        }));
      if (r.t === 'arg') r.edges = r.edges.filter(e => EDGE_RELS[e.rel]).map(e => ({ ...e, id: String(e.id).replace(/[^\w-]/g, '') }));
      if (r.t === 'card' && !CARD_TYPES[r.kind]) r.kind = 'recall';
      if (r.sections) r.sections = r.sections.map(s => ({ ...s, stance: STANCES[s.stance] ? s.stance : 'mine' }));
      if (r.level) r.level = Math.min(6, Math.max(1, Math.round(+r.level) || 1));
      before.push([r.id, Store.get(r.id)]);
      Store.put(r, { quiet: true, keepTime: !Store.tombs.has(r.id) });
      n++;
    };
    for (const f of list) {
      const text = await f.text();
      if (/\.json$/i.test(f.name)) {
        let d;
        try {
          d = JSON.parse(text);
        } catch {
          toast(`${f.name} is not readable JSON`);
          continue;
        }
        (Array.isArray(d) ? d : d.records || []).forEach(take);
      } else take(Files.fromMd(f.name, text));
    }
    Store.emit();
    toast(
      `${count(n, 'record')} brought in${kept ? `, ${kept} already up to date` : ''}`,
      n ? () => before.forEach(([id, old]) => (old ? Store.put(old) : Store.del(id))) : null
    );
  },
  fromMd(name, text) {
    const meta = {},
      m = text.match(/^---\n([\s\S]*?)\n---\n?/);
    if (m) {
      text = text.slice(m[0].length);
      for (const l of m[1].split('\n')) {
        const p = l.match(/^(\w+):\s*(.*)$/);
        if (p) {
          try {
            meta[p[1]] = JSON.parse(p[2]);
          } catch {
            meta[p[1]] = p[2];
          }
        }
      }
    }
    const title = text.match(/^# (.+)$/m)?.[1] || name.replace(/\.md$/i, '');
    text = text.replace(/^# .+\n*/m, '');
    const [lead, ...rest] = text.split(/^## /m),
      by = Object.fromEntries(Object.entries(STANCES).map(([k, s]) => [s.name, k])),
      list = v =>
        Array.isArray(v)
          ? v.map(String)
          : v
            ? String(v)
                .split(',')
                .map(s => s.trim())
            : [],
      subs = list(meta.subjects).map(n => {
        const id = slug(n);
        if (!Store.config.subjects.some(s => s.id === id)) M.editConfig(c => c.subjects.push({ id, name: n, color: '#8fcdb8' }));
        return id;
      }),
      k = Store.config.kinds.find(k => k.name === meta.kind || k.id === meta.kind),
      old = M.find(title),
      para = lead.trim().split(/\n{2,}/);
    return {
      ...M.make.entry(),
      id: /^[\w-]+$/.test(meta.id || '') && !Store.get(meta.id) ? meta.id : uid(),
      title: old ? `${title} (imported)` : title,
      kind: k?.id || 'concept',
      subjects: subs,
      tags: list(meta.tags),
      aliases: list(meta.aliases),
      gist: para[0]?.length < 300 ? para.shift() || '' : '',
      level: LEVELS.find(l => l.name === meta.mastery)?.n || 1,
      created: Date.now(),
      updated: Date.now(),
      sections: [
        ...(para.join('\n\n').trim() ? [{ id: uid(), label: 'Notes', stance: 'mine', text: para.join('\n\n') }] : []),
        ...rest
          .map(s => {
            const [h, ...b] = s.split('\n'),
              q = h.match(/^(.*?) \(([^)]+)\)\s*$/);
            return { id: uid(), label: q && by[q[2]] ? q[1] : h.trim(), stance: by[q?.[2]] || 'mine', text: b.join('\n').trim() };
          })
          .filter(s => s.label !== 'Connections')
      ]
    };
  }
};
