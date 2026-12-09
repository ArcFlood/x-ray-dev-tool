# Spec Delta: Guided check run

Status: implemented

## Objective

The overlay lists every item for the current page and person. It does not say what is left to check, or which roles each item still needs. In the EV Pro demo this meant guessing: `nav.accounting` read "missing" for a manager because the link sat inside **More ▾**, and nothing said "now check it as crew".

A guided check run walks the tester through every unfinished (item, role) pair, one at a time: who to sign in as, which page to open, what to look for, and what to mark.

## Current Behavior

- The panel lists the checklist items for the current route, with pass / fail / unchecked buttons for the signed-in person.
- Results are saved per item per person id in `xray/results.json` (see `runtime/vite-plugin.js`).
- Expected visibility comes from `expectVisible(item, user)` in `runtime/gate.js`.
- Switching person is a manual pick in "Sign in as".

## New Behavior

1. **Start.** A **Check run** button in the panel header builds a queue: every checklist item × every role in `adapter.roles`, skipping pairs already marked pass or fail (stale passes are included again).
2. **One person per role.** Each role is checked as the first person of that role from `adapter.listPeople()`. Results save under that person, as today.
3. **Order.** Grouped by role (fewest sign-ins), then by route (fewest page changes), then in checklist order.
4. **One step at a time.** A step card replaces the checklist list while a run is on:
   - `Step 7 of 24 · as Manager (Timothy Ng) · /`
   - the item id and its checklist text
   - the expectation, worked out from the role's default perms: **"Should show. Find it and try it."** or **"Should NOT show here. Confirm it's gone."**
   - **Pass**, **Fail** (with the note field), **Skip**.
5. **Point at it.** When the element is on the page, it scrolls into view and its box flashes. When it should show but isn't found, the card says "Not found on this page. It may be inside a menu, or missing." The tester still decides pass or fail.
6. **Right person, right page.** When the step needs a different person, the card shows **Sign in as Crew (Production Crew)**. When it needs another page, it shows **Go to /calendar**. Routes with parameters (`/requests/:id`) say "Open any page matching /requests/:id". Nothing signs in or navigates without a click.
7. **Survives reloads.** The run (queue and position) is kept in `localStorage`, so signing in, which reloads the page, resumes at the same step.
8. **End.** A summary shows the pass, fail and skip counts, and lists the failures with their notes. **Stop** ends a run at any time, keeping everything already marked.

## Success Criteria

- With 6 items and 5 roles and no results, a run has 30 steps. Marking 2 pairs before starting makes it 28.
- The steps for one role are consecutive, so a run of 5 roles asks for at most 5 sign-ins.
- The expectation on each step matches `expectVisible(item, { role, perms: roleDefaults[role] })`.
- After **Sign in as**, the page reloads and the card shows the same step.
- Pass / Fail / Skip go to the next step. Pass and Fail write to `results.json` under that role's person.
- `node --test` covers the queue builder (count, skip done, include stale, order) and the expectation text.
- No new dependency. Nothing reaches the production build, and `check-build.js` still passes.

## Boundaries

- **Always:** reuse `expectVisible`, `rolesFor` and the `/__xray/results` endpoint. A queue-builder test lands with the code.
- **Ask first:** a change to the `results.json` format, or a new endpoint.
- **Never:** sign in or navigate without a click, or change permissions.

## Out of Scope (Deferred)

- Checking every person, not just one per role, to catch per-person overrides. That's a V2 item.
- Opening menus automatically (such as **More ▾**). The step tells the tester to look instead.
- Picking real ids for routes with parameters.
- Playwright export of a run. `/xray-report playwright` already covers failures.

## Open Questions

1. **Roles:** every role in `adapter.roles` on every item? Or skip roles that can't open the page at all? For example, clients have no Home in EV Pro. My recommendation: every role, with a role picker at the start to drop some.
2. **Order:** by role (fewer sign-ins) or by item (all roles for one item back to back)? My recommendation: by role.
3. **One person per role:** is the first seeded person of each role right, or should you pick who stands in for each role?
4. **Clicks:** sign-in and page changes stay one click each, never automatic. OK?
