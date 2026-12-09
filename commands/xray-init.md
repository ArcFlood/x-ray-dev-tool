---
description: Add the X-ray dev overlay to this project (runtime, adapter, checklist, Vite plugin, CI check)
---

Load the `x-ray` skill first. Then set up X-ray in this project:

1. Find the web app: its Vite config, its router, and how it reads the signed-in user. X-ray v1 supports Vite only; if the app does not use Vite, stop and say so.
2. Find the roles, the permission table (role defaults), and the dev sign-in (an endpoint or page that signs in as any seeded person, on only in development). If there is no dev sign-in, stop and say so.
3. Copy the plugin's `runtime/` folder to `xray/runtime/` next to the Vite config. Skip the `.d.ts` files if the app is plain JS.
4. Write `xray/adapter.js` exporting:
   - `roles`: string[]
   - `roleDefaults`: `{ [role]: string[] }` copied from the permission table
   - `listPeople()`: `Promise<{ id, name, role }[]>`
   - `signInAs(id)`: signs in through the dev sign-in
   - `currentUser()`: `Promise<{ id, name, role, perms }>`, where `perms` are the person's effective permissions
   Use plain `fetch`; import nothing from the app.
5. Add `xrayPlugin()` from `./xray/runtime/vite-plugin.js` to the Vite `plugins`.
6. In the app entry, after the app mounts:
   `if (import.meta.env.DEV) Promise.all([import('../xray/adapter.js'), import('../xray/runtime/index.js')]).then(([a, m]) => m.mount(a));` (fix the paths).
7. Create `xray/checklist.md` with one `## <route>` heading per route in the router, then do every step of `/xray-scan` over the whole app, so every interactive element is marked and listed.
8. Add a CI step after the production build: `node <path>/xray/runtime/check-build.js <build dir>`.
9. Build once and run the check to prove nothing leaks. Report what you changed and how to open the overlay (run the dev server, then Alt+X).
