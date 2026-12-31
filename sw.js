/* sw.js: keeps a complete copy of the app on the device, so it opens without a connection.
   A new version is downloaded in the background, checked file by file, and used only when you tap Update.
   It never touches your library, which lives in a separate database. The next two lines are written by stamp.py. */
const VERSION = '2026-12-31.cb6d26';
const FILES = {"app.css": "736584a9ecee760bc08eb18b9068c93ca27083f81b95eb9382cd32ecf12f97a7", "app.js": "3465c9ca19ad07be6f3697f35607cf11013597f1772997aa68cec9bf5b060eb6", "archive.js": "cd6b74eae6ea2bed7089b59ae06cd5e847141f1c3aac8793cedb04eb90072168", "arguments.js": "c5595851c74ad5b0723fecdeb4efd494e001fcbc6b92409dd1b3df88d47a0d74", "capture.js": "5fd894fc5c457c4fc72ad0bc66b0a9ac06b49df199bfef52da0a9443142101a5", "connect.js": "9275f37d26c65712d7774d19847b72961916ce7ac9497fcd9ac180f8b93f3ae2", "core.js": "ccbc58df911dff9206844fd37180a94a4680584c7f4fb388fd25c9f52fa6c092", "demonstration.json": "2b579547ece9d791f7ae4bd311ca1c38429041dda73fd93f0f2b5af94f482ace", "desk.js": "534926cd03c043703cd5f56aa7829468d9a3124e6c2b212418080b955c8e7233", "dialogs.js": "123706241c654e0bbce93325aacffe31c452c627d956f63043745bdd47a3703d", "editor.js": "6a4be48a072f90a7d956ccd97b3f57cb8cf948a94a1571d2162adc3bf8537104", "encyclopedia.js": "9ac58067ef4582814663e764e1cc2228de157b1bc9c30f7be9591e386c629a4d", "files.js": "d9292eda775ff453f028114717f26745d371dccecbafff5d8eb9848af77841f3", "icon-180.png": "c755756c6151520613c3def3d8a32bf42b0cb377db06e3fcae5b42fc90f272d9", "icon-192.png": "70cca379c3b9d0cd4ce1dda102cc7eb85ee5b751cf4fda0f7f9c868e30b64cf2", "icon-512.png": "134c7a5a35f757c9e80a561b5b645f24ccfc1428dbe6af9efe9059f4a7759888", "inbox.js": "20e59f17a16b56fc167705255b392783a00cc46fda773b83d938626ef4d9fc92", "index.html": "fb9f299be5b65ec93d1637be26e11643f1546e09320bb5346ede94e4c92002ac", "journal.js": "39db90120b9323e42b507058e06840b9af608a07324fb8e572fe397d726bec61", "manifest.webmanifest": "b8a9857b899721cab98a5abda69af74729e33bef59eccebc8cbabb1c532730a5", "map.js": "be1303480b5b24c262c930e7259d6fdde6d57f37487c64a9187f1653c7660f00", "mastery.js": "db6e5e5b32eed1f393312beb20fd52aaeebf203982b8b174081f9510917b1238", "model.js": "9d1467124ef74973ca1b6a28cde8c384db24cb131037e7687c99219d4f15ae27", "panzoom.js": "882e4b98f313c5986063373c436b699ca4da00b4b354d64c3d4f3e23c5cf4b22", "pwa.js": "ae17a8b8f573a69ad91b2c792d5ddf54fd23f13bd31de14c1ddd9fe24739497b", "reading.js": "7a3d685009392094cb5d76c809a04d96de537688b6cd15b893f1242fcbbfddef", "recall.js": "99667daa9d7f98537c23be1087eb67689a722da08ad9b012e28ddbe9767d23da", "setup-guide.html": "a8b812decabe2af252dd8622b4974c87ba3c6249b744ec18d5b2fc648ca436a3", "store.js": "60998e41eeb5d59db7c972be446e510fb6d772e49857c61a529c75ab8cece629", "sync-github.js": "a5ea3e634f68abba72e34136dd338b95e4a0ba184eacdfc66658d585ed65242d", "ui.js": "d10666de4a4d230805c1df72969027c45e42ad4cb4d06689edd81d1a53998819", "viewport.js": "e6e25e37ccaebdddb2fa8f5ee63549087d8733a23b27dc1f3f94d888ae31f48b"};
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
