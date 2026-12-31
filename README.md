# Orrery

A local-first second brain. Plain HTML, CSS and JavaScript: no build step, no libraries, no server.
Your notes are never in this repository.

New here? Open `setup-guide.html`.

## For whoever changes the code next

| File | Job |
| --- | --- |
| `core.js` | Utilities, icons, default vocabulary, `SCHEMA` |
| `store.js` | All records, saved on the device (IndexedDB). Migrations, safety copies, merging, several windows |
| `sync-github.js` | Optional copy to a private GitHub repository. A different service would be another provider with `start`, `nudge`, `push`, `pull` |
| `model.js` | What records mean: links, mentions, search, history, mastery, scheduling |
| `ui.js`, `dialogs.js`, `editor.js` | Shared pieces, sheets and the finder, writing |
| `connect.js`, `capture.js` | Relationships; catching a thought and turning any text into any record (`MAKE`) |
| `panzoom.js`, `map.js` | Gestures and the star atlas |
| `desk.js`, `encyclopedia.js`, `mastery.js`, `recall.js`, `arguments.js`, `journal.js`, `reading.js`, `inbox.js`, `archive.js` | One file per screen, registered in `VIEWS`. `files.js` is backup and import |
| `viewport.js`, `pwa.js`, `sw.js` | Screen and keyboard, installing and updates, the offline copy |
| `app.js` | Navigation (the browser's history is the only history) and start |

Format with `prettier --write "*.js" "*.css"`. `sw.js` is excluded on purpose.

Rules that protect the library:

1. Never remove or rename a stored field. To change the shape of records, raise `SCHEMA` and add a step to `MIGRATIONS` in `store.js`.
2. Never change the database name `orrery`, the function `hash`, or `GitHubSync.shard`. Existing data depends on them.
3. After any change run `python3 stamp.py`. Without it, installed copies will not notice the update.
4. Upload every file together. A partial upload is detected and ignored until it is complete.
