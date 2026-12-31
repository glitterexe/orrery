# Orrery

A local-first second brain. Plain HTML, CSS and JavaScript: no build step, no libraries, no server.
Your notes are never in this repository.

New here? Open `setup-guide.html`.

## For whoever changes the code next

| File | Job |
| --- | --- |
| `core.js` | Utilities, icons, default vocabulary, `SCHEMA` |
| `store.js` | All records, saved on the device (IndexedDB). Migrations, safety copies, merging |
| `sync-github.js` | Optional copy to a private GitHub repository. A different service would be another provider with `start`, `nudge`, `push`, `pull` |
| `model.js` | What records mean: links, mentions, history, mastery, scheduling |
| `ui.js`, `panzoom.js` | Shared interface pieces and gestures |
| `map.js`, `views-study.js`, `views-work.js` | Screens, each registered in `VIEWS` |
| `pwa.js`, `sw.js` | Install, offline copy, updates |
| `app.js` | Navigation and start |

Rules that protect the library:

1. Never remove or rename a stored field. To change the shape of records, raise `SCHEMA` and add a step to `MIGRATIONS` in `store.js`.
2. Never change the database name `orrery`, the function `hash`, or `GitHubSync.shard`. Existing data depends on them.
3. After any change run `python3 stamp.py`. Without it, installed copies will not notice the update.
4. Upload every file together. A partial upload is detected and ignored until it is complete.
