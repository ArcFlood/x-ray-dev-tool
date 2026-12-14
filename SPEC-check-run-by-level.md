# Spec Delta: Check run by level

Status: implemented

## Objective

Signing in for every role is the slow part. The run also feels like one item at a time. A tester wants to take one permission level, check everything on the page for it, then move to the next level with as little effort as possible.

## Current Behavior

See [SPEC-guided-walkthrough.md](SPEC-guided-walkthrough.md). A step is one (item, role) pair, and a run is grouped by role, then by route. Switching role is a **Sign in as** button that reloads the page.

## New Behavior

1. **Step = one level on one page.** The card lists every unfinished item for that level on that route. Each row shows the item id, its text, the expectation (**shows** / **hidden**) and its own pass / fail / note. The page's matching boxes flash together. **Next** moves on, and any rows left unmarked count as skipped.
2. **Levels, not roles.** Roles that expect the same thing for every item in the run are merged into one level, such as **lead + crew**. That level is checked once, as the first role's stand-in person, and each mark is saved for that person. No outcome differs, so nothing is lost.
3. **Cycle levels in one key press.** **Alt+]** moves to the next level and **Alt+[** to the previous one. This signs in that level's stand-in through `adapter.signInAs` and reloads the same page. The card also has **Next level ›**. This replaces the per-step sign-in button.
4. **Order.** Level, then route. There is still one sign-in per level, and now one card per page instead of one per item.
5. Progress is still kept across reloads, and the end summary stays.

## Why not one dev account with switchable perms

EV Pro decides what a page shows from `role` in about 149 places. It also chooses the data by who owns it in about 26 queries: whose events, whose shifts, whose tasks. An endpoint that gives a dev session another role's perms would show that role's buttons, but over the dev's own data. Crew Home would have no shifts, and a coordinator would have none of their events. That passes checks it shouldn't. It also adds a privilege switch to the auth code. So cycling stays as signing in as seeded stand-ins, made into one key press. If you still want a dev perm switch in EV Pro, that's a separate EV Pro change with its own spec.

## Changes after first use

- **The run moves itself.** When every row on a card is marked, it goes to the next card. When that card needs another stand-in or page, the run signs in and opens the page itself. This happens once per card, so a page the level can't open (the app redirects) doesn't loop, and the buttons stay as a fallback. This replaces "nothing signs in or navigates without a click" from SPEC-guided-walkthrough.md.
- **Marked rows stop flashing.** The next unmarked row scrolls into view.
- **The panel can be dragged** by its header anywhere on the page. Its position is kept in `localStorage` (`xray-pos`).

- **The run checks the rows itself.** See [SPEC-auto-run.md](SPEC-auto-run.md). Paused, the card works as described here.

## Success Criteria

- With items whose expectations are the same for `lead` and `crew`, `buildLevels` returns one level `['lead', 'crew']`. Changing one item so they differ returns two levels.
- With 3 levels and 2 routes, a run has at most 6 cards and 3 sign-ins.
- Alt+] on the last level goes to the summary. Alt+[ on the first level does nothing.
- Pass or fail on a row saves under the level's stand-in person, and the existing `/__xray/results` format is unchanged.
- `node --test` covers `buildLevels`, the card grouping and the order.

## Boundaries

- **Always:** the existing results format and endpoint. Tests for level merging.
- **Ask first:** any EV Pro server change.
- **Never:** change permissions or add an act-as endpoint, as part of this change.

## Out of Scope (Deferred)

- A dev perm switch inside EV Pro (see above).
- Opening menus automatically.
- Checking every person, not just one stand-in per level.

## Open Questions

1. **Alt+[ and Alt+]:** OK, or would you rather have number keys for each level?
2. **Next with rows unmarked:** should it count them as skipped (as written), or wait until every row is marked?
