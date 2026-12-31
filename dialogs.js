/* dialogs.js: short messages, sheets, forms and the finder. */

/* toast('Deleted', undo) or toast('Kept', { Open: f, Undo: g }) */
let toastTimer;
const hideToast = () => {
  const t = $('#toast');
  t.hidden = true;
  try {
    t.hidePopover();
  } catch {}
};
function toast(text, action, label = 'Undo') {
  const t = $('#toast'),
    acts = typeof action === 'function' ? { [label]: action } : action || {};
  t.innerHTML = `<span>${esc(text)}</span>${Object.keys(acts)
    .map(k => `<button data-k="${esc(k)}">${esc(k)}</button>`)
    .join('')}`;
  hideToast();
  t.hidden = false;
  try {
    t.showPopover(); // above any open sheet
  } catch {}
  t.onclick = e => {
    const k = e.target.dataset.k;
    if (k) {
      hideToast();
      acts[k]();
    }
  };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, action ? 8000 : 3000);
}

/* a sheet. Unsaved writing in it is never dropped by a stray tap. */
function dialog(html, cls = '') {
  const d = document.createElement('dialog');
  d.className = cls;
  d.innerHTML = `<button class="ib close" data-close aria-label="Close">${icon('x')}</button>${html}`;
  document.body.append(d);
  d.leave = () => {
    const wrote =
      !d.keepsDraft && $$('textarea', d).some(t => !t.readOnly && t.value.trim() !== t.defaultValue.trim() && t.value.trim().length > 12);
    if (!wrote) return d.close();
    if ($('.leave', d)) return;
    const w = document.createElement('div');
    w.className = 'leave';
    w.innerHTML = `<span>Leave without saving?</span><button class="b" type="button">Keep writing</button><button class="b main" type="button">Discard</button>`;
    d.append(w);
    const [keep, drop] = $$('button', w);
    keep.onclick = () => {
      w.remove();
      $('textarea', d).focus();
    };
    drop.onclick = () => d.close();
    w.scrollIntoView({ block: 'end' });
  };
  d.addEventListener('cancel', e => {
    e.preventDefault();
    d.leave();
  });
  let down = null; // a selection that ends outside the sheet is not a tap outside
  d.addEventListener('pointerdown', e => (down = e.target));
  d.addEventListener('click', e => {
    if ((e.target === d && down === d) || e.target.closest('[data-close]')) d.leave();
  });
  d.addEventListener('close', () => {
    d.remove();
    if (App.stale) App.refreshSoon();
  });
  d.showModal();
  if (Editor.touch) document.activeElement?.blur?.();
  return d;
}
const topDialog = () => $$('dialog[open]').at(-1);

/* ask({title, fields:[{id,label,type,value,options,hint,attrs}], ok}) → values, or null */
const askField = f => {
  const id = 'q-' + f.id,
    v = esc(f.value || ''),
    hint = esc(f.hint || '');
  if (f.type === 'check')
    return `<label class="check"><input type="checkbox" id="${id}" ${f.value ? 'checked' : ''}>${esc(f.label)}</label>`;
  const box =
    f.type === 'area'
      ? `<textarea id="${id}" rows="${f.rows || 4}" placeholder="${hint}">${v}</textarea>`
      : f.type === 'select'
        ? select(id, f.options, f.value)
        : `<input id="${id}" type="${f.type || 'text'}" value="${v}" placeholder="${hint}" autocomplete="off" enterkeyhint="done" ${f.type === 'password' ? 'autocapitalize="off" spellcheck="false"' : ''} ${f.attrs || ''}>`;
  return `<label class="f"><span>${esc(f.label)}</span>${box}</label>`;
};
function ask({ title, note = '', fields = [], ok = 'Save', danger }) {
  return new Promise(res => {
    const d = dialog(
      `<form method="dialog"><h2>${esc(title)}</h2>${note ? `<p class="soft">${esc(note)}</p>` : ''}${fields.map(askField).join('')}<div class="row end"><button type="button" class="b" data-close>Cancel</button><button class="b main ${danger ? 'danger' : ''}">${esc(ok)}</button></div></form>`
    );
    let out = null;
    $('form', d).addEventListener('submit', e => {
      e.preventDefault();
      out = Object.fromEntries(
        fields.map(f => {
          const el = $('#q-' + f.id, d);
          return [f.id, f.type === 'check' ? el.checked : el.value];
        })
      );
      d.close();
    });
    d.addEventListener('close', () => res(out));
    // open the keyboard only when writing is clearly the next step
    const first = $('input:not([type=color]):not([type=checkbox]),textarea', d);
    if (first && (!Editor.touch || (fields.length < 4 && !first.value))) first.focus();
  });
}

/* the finder: searches everything and also creates. Used to go somewhere, to connect and to cite. */
function pick({ title = 'Go to', types, create = true, not = [], place = 'Search titles and text', screens = false } = {}) {
  return new Promise(res => {
    const newType = types?.length === 1 && types[0] === 'source' ? 'source' : 'entry',
      d = dialog(
        `<h2>${esc(title)}</h2><input id="pick" type="search" placeholder="${esc(place)}" autocomplete="off" autocapitalize="off" enterkeyhint="go" aria-label="${esc(place)}"><div class="hits" role="listbox"></div>`,
        'pick'
      ),
      inp = $('#pick', d),
      box = $('.hits', d);
    let at = 0,
      hits = [],
      out = null;
    const row = (r, q) =>
      r.fresh
        ? `${icon('plus')}<span>New ${newType}: <b>${esc(r.fresh)}</b></span>`
        : r.screen
          ? `${icon(r.icon)}<span>${esc(r.name)}<small>Go to this screen</small></span>`
          : `${glyph(M.mark(r))}<span>${esc(M.title(r))}<small>${esc(M.mark(r).name)}${M.snippet(r, q)}</small></span>`;
    const draw = () => {
      const q = inp.value.trim();
      hits = M.search(q, { types, limit: 40 }).filter(r => !not.includes(r.id));
      if (screens && q)
        hits.unshift(
          ...NAV.filter(n => n[1].toLowerCase().startsWith(q.toLowerCase())).map(([screen, name, icon]) => ({ screen, name, icon }))
        );
      if (create && q && !M.find(q)) hits.push({ fresh: q });
      at = Math.min(at, Math.max(0, hits.length - 1));
      box.innerHTML =
        (q || !hits.length ? '' : '<p class="soft">Recently visited</p>') +
          hits.map((r, i) => `<button data-i="${i}" class="${i === at ? 'at' : ''}">${row(r, q)}</button>`).join('') ||
        '<p class="soft">Nothing here yet. Type a name to begin one.</p>';
    };
    const take = i => {
      const h = hits[i];
      if (!h) return;
      out = h.fresh ? M.create(newType, { title: h.fresh }) : h;
      d.close();
    };
    inp.addEventListener('input', () => {
      at = 0;
      box.scrollTop = 0;
      draw();
    });
    inp.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        at = (at + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % (hits.length || 1);
        draw();
        $('.at', box)?.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter') {
        e.preventDefault();
        take(at);
      }
    });
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-i]');
      if (b) take(+b.dataset.i);
    });
    d.addEventListener('close', () => res(out));
    draw();
    inp.focus();
  });
}
ACT.search = async () => {
  const r = await pick({
    title: 'Find anything',
    place: 'A thinker, a book, half a phrase…',
    screens: true,
    types: ['entry', 'source', 'arg', 'journal', 'passage', 'card', 'inbox']
  });
  if (r) r.screen ? App.go('#' + r.screen) : r.t === 'card' ? editCard(r) : App.go(M.href(r));
};
/* delete, with a way back */
const removeWithUndo = (id, label) => {
  const r = Store.get(id),
    here = App.rec === id,
    gone = M.remove(id);
  toast(`${label} deleted`, () => {
    M.restore(gone);
    if (here) App.go(M.href(r));
  });
};
ACT.trash = b => removeWithUndo(b.dataset.id, clip(M.title(Store.get(b.dataset.id)), 34));
