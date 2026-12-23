# G80 Garage

Care, upgrades and audio install app for a G80 M3 Competition xDrive. React + Vite, installable to the home screen, works offline.

Live: https://andylambert05-ship-it.github.io/g80-wash-plan-react/

## Where things live

| What | Where | Public? |
|---|---|---|
| App code | This repo. Merging to `main` deploys to GitHub Pages | Yes |
| Wash plan, upgrades, chemicals, tools | Cloudflare D1, `/api/plan`. Weekly copy in `backups/` | Yes, anyone can read |
| Audio build: parts, tasks, documents, ticks, notes | Each device, synced to D1 at `/api/audio` | No, needs the plan token |

**Never commit audio backups or document packs.** This repo is public. `.gitignore` blocks the usual file names.

`public/wash-plan.json`, `wash-plan.json` and `public/audio-build.json` are old copies the app no longer reads.

## Automatic backups and guide updates

The audio data and packs live in a separate private repo, never here. Its hourly Action saves the newest synced data from `/api/audio`, and sends any library pack in its `outbox/` to `/api/pack`. The app then shows "Guide update ready" in Audio, and nothing changes until **Update now** is tapped. A pack needs a new `release` name each time and can carry a short `summary`. Import and Export stay as a manual fallback.

## Ask

The **Ask** button on every Audio page opens a window over the page. It answers from the synced audio build, knows which step or section is on screen, and opens guide sources inside the window. The Worker reads the newest copy from D1 and sends it to the Claude API with the question. It is read only, needs a connection and the plan token, and keeps the conversation only until the app is closed or reloaded.

Merging updates the app only. Deploy the Worker too: `cd worker && npx wrangler deploy`.

## Work on it

```bash
npm ci
npm run dev                       # local app
npm test                          # app tests
npm run build                     # production build
(cd worker && npm ci && npm test) # Worker tests
```

Open a pull request: both test suites run there and again before every deploy. The Worker is deployed separately. See `worker/README.md`.

## Audio documents

Audio > Overview > **Import backup** accepts these files:

- `garage-1`: a full backup. It replaces the audio records on that device.
- `garage-docs-3`: a library pack that can also correct, add or remove records. Each change names the note it was written against, so a record edited in the app is left alone. Every change is logged in History.
- `garage-docs-2`: a library pack. It adds or updates documents by title, and can retire old documents by title, set the library order and carry drawings. Ticks and notes are never removed.
- `garage-docs-1`: a document pack. It adds or updates reference documents by title and leaves tasks, stock, ticks and notes alone.

```json
{ "format": "garage-docs-1", "release": "Rev F2", "docs": [{ "title": "Parts list", "type": "text", "text": "# ..." }] }
```

`type` is `text` (Markdown) or `html`. In an HTML document, `<section class="step" id="step-1">` with an `<h2>` becomes a tracked step, each checkbox inside a `<label>` becomes a saved check, and a `<textarea>` becomes a saved notes box. If a step's title changes, its tick clears so you check it again.

A Markdown document can also carry `sessions`, which turns its numbered lists into a checklist per work session. Each part points at a list in the guide and can be used more than once, for example for the left and right side:

```json
"sessions": [{ "title": "Session 1 · Left front cabin", "parts": [{ "s": "3", "phase": "Remove", "as": "Left" }] }]
```

A document titled `Install plan` is the one checklist for the whole build. Its parts name the guide they come from with `doc`, so the steps live in one guide and the ticks live in the plan. While it is present, the older task list under Install is hidden, not deleted.

### Guide format

Every guide uses the same layout, so the app shows them all the same way:

```markdown
## 6. Section title

One line on what this section does.

| Need | Section title |
| --- | --- |
| Tools | ... |
| Parts | ... |

**Remove**

1. Step

![What the drawing shows](#figure-name)
```

List names are `Remove`, `Treat`, `Install`, `Steps` or `Checks`, in the order the work happens. Drawings are SVG text in the document's `figures`, using the color variables in `LibraryDocument.jsx`.


`s` is the section number, `sub` a `###` heading, `phase` the bold line above the list, and `nums` picks steps. Each part is one checkbox with its steps listed under it. If a step's wording changes, that part's tick clears.

More detail: `TECH_STACK.md`.
