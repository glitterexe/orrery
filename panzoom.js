/* panzoom.js: one gesture handler for the map and the argument board.
   v = {x,y,k}: screen = world*k + (x,y). hit(e, wx, wy) returns whatever was pressed, or null. */
function panzoom(
  el,
  v,
  { hit = () => null, tap = () => {}, drag = () => {}, drop = () => {}, change = () => {}, hover, min = 0.15, max = 3 }
) {
  const ps = new Map();
  let obj = null,
    moved = false,
    start = null,
    pinch = null;
  const at = e => {
      const b = el.getBoundingClientRect();
      return [e.clientX - b.left, e.clientY - b.top];
    },
    world = ([x, y]) => [(x - v.x) / v.k, (y - v.y) / v.k];
  const zoom = (f, [x, y]) => {
    const k = Math.min(max, Math.max(min, v.k * f));
    v.x = x - ((x - v.x) * k) / v.k;
    v.y = y - ((y - v.y) * k) / v.k;
    v.k = k;
    change();
  };
  el.addEventListener('pointerdown', e => {
    if (e.button > 0 || e.target.closest?.('input,textarea,select,button,a')) return;
    const p = at(e);
    ps.set(e.pointerId, p);
    try {
      el.setPointerCapture(e.pointerId);
    } catch {}
    if (ps.size === 1) {
      moved = false;
      start = p;
      obj = hit(e, ...world(p));
    } else if (ps.size === 2) {
      if (obj && moved) drop(obj);
      obj = null;
      moved = true;
      const [a, b] = [...ps.values()];
      pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
    }
  });
  el.addEventListener('pointermove', e => {
    const p = at(e),
      old = ps.get(e.pointerId);
    if (!old) {
      hover?.(hit(e, ...world(p)));
      return;
    }
    ps.set(e.pointerId, p);
    if (ps.size === 2 && pinch) {
      const [a, b] = [...ps.values()],
        d = Math.hypot(a[0] - b[0], a[1] - b[1]),
        m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      v.x += m[0] - pinch.m[0];
      v.y += m[1] - pinch.m[1];
      zoom(d / (pinch.d || 1), m);
      pinch = { d, m };
      return;
    }
    if (!moved && Math.hypot(p[0] - start[0], p[1] - start[1]) < 6) return;
    moved = true;
    if (obj) drag(obj, (p[0] - old[0]) / v.k, (p[1] - old[1]) / v.k);
    else {
      v.x += p[0] - old[0];
      v.y += p[1] - old[1];
      change();
    }
  });
  const end = e => {
    if (!ps.delete(e.pointerId)) return;
    if (ps.size < 2) pinch = null;
    if (ps.size) return;
    if (!moved && e.type === 'pointerup') tap(obj, e);
    else if (obj && moved) drop(obj);
    obj = null;
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener(
    'wheel',
    e => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey || (Math.abs(e.deltaY) >= 40 && !e.deltaX)) zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)), at(e));
      else {
        v.x -= e.deltaX;
        v.y -= e.deltaY;
        change();
      }
    },
    { passive: false }
  );
  return { zoom: f => zoom(f, [el.clientWidth / 2, el.clientHeight / 2]) };
}
