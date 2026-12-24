# G80 Garage: technical notes

Garage release series 26.2.x

The production app release label is generated from the major/minor series in package.json and the GitHub Pages workflow run number. The commit remains the service-worker cache key and is available in the footer tooltip. Audio sync revisions and install document releases are independent data versions; changing the app does not change them. Set the next series in package.json and its lockfile when ready.

## Stack

React 18, Vite 5, plain JavaScript and CSS. `react-markdown` renders text documents. No state library. Backend: one Cloudflare Worker with a D1 database.

## Layout

```
index.html            page, splash, service worker registration and auto-update
vite.config.js        base path, build id, list of assets for offline use
public/sw.js          service worker
src/App.jsx           tabs and shell
src/components/       one file per tab
  TabAudio.jsx        audio workspace
  ReferenceFrame.jsx  HTML documents: step bar, checks, notes, print
  SessionGuide.jsx    session checklists for a Markdown guide
  LibraryDocument.jsx Markdown documents, jump to section
  AskBuild.jsx        Questions about the build, answers with source links
  NotesBox.jsx        text box that saves itself
src/utils/audio.js    audio data rules, ticks, document packs, sync
src/utils/sessions.js splits a Markdown guide into session checklists
src/utils/outline.js  finds steps, checks and notes in an HTML document
src/utils/PlanStore.js  plan reads, writes and offline queue
tests/                app tests
worker/               Worker, D1 schema and tests
```

## Data

**Plan.** Read and written whole through `/api/plan`. Edits made offline queue in `gwp_plan_pending` and are sent when back online.

**Audio.** Kept in `localStorage` under `g80.private.audio.v1` as `{ data, dirty, rev, base }`. Each save sends the revision it started from. If another device saved first, the server answers 409 and nothing is overwritten. The app then fetches the cloud copy, uses `base` (a fingerprint of the last shared version) to see which side changed what, combines both and saves again. Notes typed in the same box on both devices are kept one after the other. If both changed the same record, documents or paths, it stops and asks. The Worker keeps every revision.

`data.checks` holds `{ [document title]: { done: { [key]: label }, notes } }`.

## Service worker

- Install downloads the page and every built asset. If one is missing, install fails and the previous complete version stays.
- Pages: network first, saved copy when offline. Other files: saved copy first.
- The deploy workflow puts the commit id in the cache name, so each deploy replaces the last.

## Reference documents

Imported HTML has scripts, forms and outside links removed and is shown in a sandboxed frame under a policy that blocks everything but inline styles and embedded images. Step buttons, ticks and notes sit outside the frame because Safari does not deliver events from a sandboxed frame with scripts turned off.

## Known limits

- Two devices editing audio at the same time: the second gets a conflict and must choose a copy. There is no merge.
- Wash history, reminder dates and step photos stay on the device they were made on.
- iPhone has no vibration support.
