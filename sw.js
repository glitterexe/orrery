/* sw.js: keeps a complete copy of the app on the device, so it opens without a connection.
   A new version is downloaded in the background, checked file by file, and used only when you tap Update.
   It never touches your library, which lives in a separate database. The next two lines are written by stamp.py. */
const VERSION = '2026-12-30.427e37';
const FILES = {"app.css": "1948b4dad9eb71a57f07f38ef575c85c4670728117a40cc7000be26b840acfa7", "app.js": "c599f5a950c6735021f9c350419acd8269e2993717320c403c503b904e0adcc2", "core.js": "93212edab663145f8ba81c2df6dd96948cc7d9db5dfe0f376e9b4a44bd2a9677", "demonstration.json": "2b579547ece9d791f7ae4bd311ca1c38429041dda73fd93f0f2b5af94f482ace", "icon-180.png": "c755756c6151520613c3def3d8a32bf42b0cb377db06e3fcae5b42fc90f272d9", "icon-192.png": "70cca379c3b9d0cd4ce1dda102cc7eb85ee5b751cf4fda0f7f9c868e30b64cf2", "icon-512.png": "134c7a5a35f757c9e80a561b5b645f24ccfc1428dbe6af9efe9059f4a7759888", "index.html": "9d305a7f2621b510b11791bdcfb01e267a8ee56ef3e71e58617bda4cfc30edc3", "manifest.webmanifest": "b8a9857b899721cab98a5abda69af74729e33bef59eccebc8cbabb1c532730a5", "map.js": "72c006e4d2db5910753548589a1fabf4c6fe222d476c7bbfe274682caa0934ad", "model.js": "2f65595bbe9056507b92a68e21c611f4947d43d4ff1b7094d1bf46fad64b47e6", "panzoom.js": "00badea2bbcfb554350ce195718eee91d89bf151700fecb141639fc038c5c691", "pwa.js": "9d7a09b0fba604876e70c612ca9af779feadf83c69bc6f721f899ddbf1c12911", "setup-guide.html": "a8b812decabe2af252dd8622b4974c87ba3c6249b744ec18d5b2fc648ca436a3", "store.js": "1b6553943de9bfb4cc67df00599053f401c40ce25b75005a7c17fbefc912418c", "sync-github.js": "b44591c393a5542218ddbd33f1373906b32d0225bfcd748a50aaad6a41431dbc", "ui.js": "c1c916f29a7687a593d69012a0169b95b9b18db01b1ec67ffadf97352f7f2d9d", "views-study.js": "cb5b94698c1ba2bc7123292443b6005c5a8003ad8b0a6db93097011aef35561e", "views-work.js": "e727aa134d3ef9bf258a8e5e1c54e76f296cb29b683a73d1bf13660165e1d5f5"};
const SHELL = 'orrery-' + VERSION, FONTS = 'orrery-fonts', FONT_CSS = 'https://fonts.googleapis.com/css2?family=Alegreya+Sans:wght@400;500;700&family=Alegreya:ital,wght@0,400;0,500;0,700;1,400;1,500&family=IM+Fell+DW+Pica:ital@0;1&display=swap';

self.addEventListener('install', e => e.waitUntil((async () => {
  const got = await Promise.all(Object.entries(FILES).map(async ([name, sum]) => {
    const r = await fetch(`${name}?v=${VERSION}`, { cache: 'reload' }); if (!r.ok) throw new Error(name + ' is missing');
    const hex = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await r.clone().arrayBuffer()))].map(b => b.toString(16).padStart(2, '0')).join('');
    if (hex !== sum) throw new Error(name + ' belongs to another version'); return [name, r];      // half-uploaded update: keep the old version, try again later
  }));
  const c = await caches.open(SHELL); await Promise.all(got.map(([n, r]) => c.put(n, r)));
})()));
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('orrery-') && k !== SHELL && k !== FONTS) await caches.delete(k); await self.clients.claim(); fonts(); })()));
self.addEventListener('message', e => { if (e.data === 'activate') self.skipWaiting(); });

/* the typefaces come from Google Fonts once and are then kept */
async function fonts() { try { const c = await caches.open(FONTS); if (await c.match(FONT_CSS)) return; const r = await fetch(FONT_CSS), css = await r.clone().text(), urls = css.split('/* ').filter(b => /^latin(-ext)? /.test(b)).map(b => b.match(/url\((https:[^)]+)\)/)?.[1]).filter(Boolean); await Promise.all(urls.map(async u => c.put(u, await fetch(u)))); await c.put(FONT_CSS, r); } catch { } }

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  if (u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') return e.respondWith((async () => { const c = await caches.open(FONTS), hit = await c.match(e.request.url); if (hit) return hit; const r = await fetch(e.request); if (r.ok) c.put(e.request.url, r.clone()); return r; })().catch(() => Response.error()));
  if (u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  const name = u.pathname.slice(new URL(self.registration.scope).pathname.length) || 'index.html'; if (!(name in FILES)) return;
  e.respondWith((async () => (await (await caches.open(SHELL)).match(name)) || fetch(e.request))());
});
