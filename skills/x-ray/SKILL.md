---
name: x-ray
description: Set up and use the X-ray dev overlay in a web app with roles or permissions. Use when checking what each role can see, marking elements for review, writing or reading xray/checklist.md or xray/results.json, or when the user runs /xray-init, /xray-scan or /xray-report. Not for automated tests (use Playwright) or accessibility audits (use /a11y).
---

# X-ray

X-ray is a dev-only overlay. On the running app it outlines marked elements with their gate, shows checklist status per role, flags interactive elements with no marker, and lists the page's API calls. **Start run** signs in as one seeded person per permission level and checks each page itself: an element that shows when it should be hidden is failed, and rows it can't judge (inside a closed menu, redirected, `/x/:id` pages) are left for a person. It checks visibility only and never clicks the app. Results are saved to `xray/results.json` in the repo; automatic ones have a note starting `auto:`.

The runtime source is in this plugin's `runtime/` folder: two levels above this skill's base directory (`<base>/../../runtime`).

## Files in a project

| Path | Who writes it | What |
|---|---|---|
| `xray/runtime/*` | `/xray-init` copies it | Overlay, dev endpoint, report and build-check scripts. Do not edit; re-copy to update. |
| `xray/adapter.js` | `/xray-init`, adapted per project | How to list people, sign in as one, read the current user, and the role defaults. |
| `xray/checklist.md` | Claude adds, humans edit | What to check, per route. |
| `xray/results.json` | The overlay, through the dev server | Pass / fail / unchecked per item per person. Commit it. |
| `xray/stale.json` | `report.js` | Results whose code changed since they were checked. |

## Markers

Spread the helper onto the element. It returns `{}` in production builds.

```jsx
import { xray } from '../xray/runtime/xray.js';
<button {...xray({ id: 'requests.new-button', gate: 'perm:coordinate_events' })}>New request</button>
```

- `id`: required, `<page>.<thing>`, lowercase, dot-separated. Must match a checklist item.
- `gate`: what hides the element. `perm:<key>` or `role:<role>`, several joined by `|` (any one opens it). Omit when every signed-in person sees it. Copy it from the condition that renders the element.
- `note`: optional hover text.

Mark **every** interactive element the app renders (buttons, links, inputs, selects, textareas, `role="button"`), gated or not, so the Unmarked layer finds nothing. An element everyone sees gets no `gate`. Repeated elements (one per row of a list) share one id, such as `requests.row-open`.

Put the marker on the element the condition renders, not on a wrapper the condition does not control. A wrapper marker covers its element only when it holds exactly one; a marker on a nav or card covers none of the buttons inside. For components that do not pass props to the DOM, wrap in a `<span {...xray(...)}>` or pass the props through.

## Checklist format

```md
## /requests
- [requests.new-button] gate: perm:coordinate_events. Opens New Request.
- [requests.approve] gate: perm:coordinate_events. hide: client. API rejects others with 403.
## *
- [nav.accounting] gate: perm:accounting. Sidebar link.
```

- `## <route>` uses the router's pattern (`/events/:id`). `## *` is for items on every page (nav, header).
- `gate:` must equal the marker's `gate`.
- `hide: a, b.` and `show: a, b.` are role exceptions when the gate alone is not the rule.
- You may add items. Never delete items or change a gate, `hide:` or `show:` without being asked.

## Rules

- The overlay must load only behind `import.meta.env.DEV`. Never import `xray/runtime/index.js` anywhere else.
- Never add X-ray to a production build. CI runs `node xray/runtime/check-build.js <build dir>` after the build.
- Role switching uses the app's own dev login. If the app has none, stop and tell the user; do not build one.
- The dev endpoint answers localhost only. Do not weaken that.
