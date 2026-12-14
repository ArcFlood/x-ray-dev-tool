# x-ray-dev-tool

<p align="center"><img src="docs/title.svg" alt="X-ray" width="360"></p>

A dev-only overlay for web apps with roles and permissions. On the running app it shows:

- **perms**: which permission or role each marked element needs, and which roles that opens for
- **checklist**: pass / fail / unchecked per element for the person you are signed in as, and a red flag when an element shows for someone who should not see it
- **unmarked**: buttons, links and inputs that have no marker yet (the ones nobody has checked)
- **network**: every API call the current page made, with its status

Start a run and X-ray signs in as each permission level and checks every page itself while you watch; you mark only what it can't judge. The results save to `xray/results.json` in your repo. None of it reaches a production build.

## Example

A run on Shelf, a small library app. It's on level 2 of 4 (member, as Sam Ortiz). Members should not see **Waive fee**, but the button is there, so X-ray outlines it in red and the card says to fail it.

<p align="center"><img src="docs/demo.jpg" alt="X-ray panel mid-run on a library app: the Waive fee button outlined in red, the card saying it should be hidden for member" width="800"></p>

## Install (Claude Code)

```
/plugin marketplace add ArcFlood/x-ray-dev-tool
/plugin install x-ray-vision@x-ray-dev-tool
```

Then, in your project:

- `/xray-init` adds the overlay, adapter, checklist, Vite plugin and CI check.
- `/xray-scan` finds role and permission checks in the UI, adds markers, and adds checklist items.
- `/xray-report` lists failed, stale and unchecked items per role. `/xray-report playwright` also writes tests for the failures.

Run your dev server and press **Alt+X**. **Alt+1** to **Alt+4** toggle each layer.

## Requirements

- Vite (v1).
- A dev-only sign-in that can sign in as any seeded person. X-ray uses it; it never changes permissions.
- Node 20.12 or newer for the scripts.

## Manual setup

1. Copy `runtime/` to `xray/runtime/` next to your Vite config.
2. Write `xray/adapter.js`:

   ```js
   export const roles = ['leadership', 'manager', 'crew', 'client']; // most access first; a run starts from the last
   export const roleDefaults = { leadership: ['accounting', 'coordinate_events'], manager: ['coordinate_events'], crew: [], client: [] };
   export const listPeople = () => fetch('/api/dev/people').then((r) => r.json()); // [{ id, name, role }]
   export const signInAs = (id) => fetch('/api/dev/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ person_id: Number(id) }) });
   export const currentUser = () => fetch('/api/me').then((r) => r.json()); // { id, name, role, perms }
   // Optional: a run's "File bug" button sends its text report here. Return a short suffix like " as bug #12", or throw.
   export const fileBug = (text) => fetch('/api/bugs', { method: 'POST', body: text });
   ```

3. `vite.config`: `plugins: [react(), xrayPlugin()]`, with `import { xrayPlugin } from './xray/runtime/vite-plugin.js'`.
4. App entry: `if (import.meta.env.DEV) Promise.all([import('../xray/adapter.js'), import('../xray/runtime/index.js')]).then(([a, m]) => m.mount(a));`
5. Mark elements: `<button {...xray({ id: 'requests.new-button', gate: 'perm:coordinate_events' })}>`.
6. List them in `xray/checklist.md`:

   ```md
   ## /requests
   - [requests.new-button] gate: perm:coordinate_events. Opens New Request.
   - [requests.approve] gate: perm:coordinate_events. hide: client. API rejects others with 403.
   ```

7. CI, after the build: `node xray/runtime/check-build.js dist` fails if any X-ray string reached the build, or if `dist` has nothing to scan.

## Using it

- **Start run** signs in as each permission level, least access first, and checks one card per level per page by itself. It takes the rows one at a time: the element flashes, the verdict shows, and it moves on. Shown when it should be, or hidden when it should be, is a pass. Shown when it should be hidden is a fail.
- **Needs you**: rows the run can't judge. The element should show but isn't on the page (it may be inside a menu), the app redirected the level away, the page needs an id (`/events/:id`), or the page never stopped loading. The run doesn't wait for these; the summary lists them, and **Open** takes you to the card to mark them yourself.
- **Pause** (**Alt+P**) stops the run on the current card so you can mark rows yourself; your mark always wins. **Resume** carries on. Going back a level (**Alt+[**) pauses too, and so does hiding X-ray.
- The run checks only whether an element shows. It never clicks or types into your app, so "does it work" is still yours to check. An automatic result has a note that starts `auto:`. It judges a card once the page has gone still (500 ms with no changes and no open fetch or XHR calls). If the page is still busy after 5 s, nothing passes as hidden; those rows go to **Needs you**. An element that appears after the page went still can be missed.
- **Unmarked** outlines what the checklist is missing here (elements with no marker, and markers with no checklist item), with the count on the button; after setup it should be zero. **Perms / Checklist** outline elements on the page; **Network** lists the page's API calls, with failures counted on the button.
- **Menu**: sign in as anyone by hand, and change keyboard shortcuts. Click a key, then press the new one (Esc cancels). Alt is Option on a Mac.
- **Copy as text** and **File bug** (when the adapter has `fileBug`) appear when a run is done.

## Safety

- The overlay loads only behind `import.meta.env.DEV`; `xray()` returns `{}` in builds.
- `/__xray/*` exists only in the Vite dev server. It answers only requests from the same machine addressed to `localhost`, `127.0.0.1` or `[::1]`, and refuses other sites' pages (including DNS rebinding).
- `results.json` holds seeded person ids, roles, statuses and your notes. X-ray sends nothing anywhere, except **File bug**, which hands the report text to your adapter's `fileBug` (your app's own bug system). The report lists failed calls by method, path and status, with query strings.
- The backend sign-in your adapter calls (`/api/dev/login` above) lets anyone become anyone. Register it only in development, and test that it is gone in production: `check-build.js` scans the web build, not the backend.

## License

MIT
