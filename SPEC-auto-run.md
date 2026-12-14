# Spec Delta: Automatic run

Status: implemented

## Objective

A run already signs in as each level and opens each page by itself. The developer still has to read every row, look for the element, and click pass or fail. That is the slow part, and X-ray already knows the answer for most rows: it knows what the level should see (`expectVisible`) and whether the marked element is on the page.

Make the run check the rows itself, at a pace a developer can watch, and stop only for the rows it cannot judge.

## Current Behavior

See [SPEC-check-run-by-level.md](SPEC-check-run-by-level.md). One card per level per page. The run signs in and navigates once per card. Each row waits for a human pass or fail; unmarked rows flash; a card that is fully marked moves on.

## New Behavior

1. **Start run checks by itself.** After the level picker, the run goes card by card as today. On each card it takes the rows in order, one at a time.
2. **One row at a time, visibly.** The row opens in the panel, its element scrolls into view and its box flashes, then the verdict shows on the row and the run moves to the next row. About 0.7 s per row, so the developer can follow it.
3. **Verdict per row**, from what the level should see and what is on the page:

   | Expected | On the page | Verdict |
   |---|---|---|
   | shows | found and visible | pass |
   | hidden | not found | pass |
   | hidden | found and visible | **fail** (a leak), note `auto: shows for <level>, should be hidden` |
   | shows | not found | **needs you** (it may be inside a menu, or missing) |

   "Visible" means the marked element is in the DOM and has a size (`getClientRects().length > 0`).
4. **Needs you.** The run does not guess. It also leaves a whole card to the developer when:
   - the app redirected the level away from the card's page, or
   - the route has a parameter (`/events/:id`) and the current page does not match it.

   Rows left to the developer keep today's pass / fail / note buttons. By default the run does not wait for them: it moves on and lists them at the end.
5. **Pause / Resume** in the card header, and on a key (**Alt+P**, changeable in the menu like the others). While paused the card works exactly as the manual run does today. A human mark on a row always wins over an automatic one.
6. **Wait for the page.** A card starts checking once the page has been still for 500 ms (no DOM changes), or after 5 s at most, so late-loading buttons are not marked missing.
7. **Results.** Automatic marks save through the same `/__xray/results` endpoint, under the level's stand-in person, with a note that starts `auto:`. The format does not change.
8. **End.** The summary gains one count and one list: **needs you**, with each row's level and page. Clicking a row opens its card in the manual run (signs in and navigates as today). **Copy as text** and **File bug** include the list.

## Changes after review

- **Page still busy at the 5 s cap:** rows that would pass as "hidden, not found" go to needs you instead. "Not found" may only mean "not yet".
- **Open XHR calls** count as the page not being still, as open fetch calls do.
- **Marks are kept per card.** Going back a level and resuming never re-judges a row a person or the run already marked.
- **A stored run is dropped on load** unless every row id is in the current checklist, because a resumed run now acts without a click.
- **The run waits while a note is being typed.**

## What it does not check

Only whether the element shows. "Pass if it's there **and works**" stays a human check: X-ray does not click buttons or submit forms, because that would change data in the app. An automatic pass means "visibility is right for this level".

## Success Criteria

- `verdict({ expect, found })` returns `pass`, `fail` or `null` (needs you) for the four cases in the table. `node --test` covers it.
- A run over the Shelf example (4 levels) finishes with no click after the level picker, and fails **Waive fee** for member with the leak note.
- A row whose element sits in a closed menu ends as **needs you**, not as pass or fail.
- A redirected card and an unmatched `/x/:id` card end as **needs you** for every row; the run does not loop or stall.
- Pause stops the run before the next row; Resume continues from that row. A reload mid-run resumes on the same card.
- A human mark made on a row is not overwritten by the run.
- `results.json` entries written by the run pass the existing `validate()`.
- No new dependency. `check-build.js` still passes.

## Boundaries

- **Always:** reuse `buildLevels`, `buildCards`, `expectVisible`, the marker lookup and the results endpoint. The verdict function is pure and lands with its test.
- **Ask first:** a change to the `results.json` format, a new endpoint, opening menus or clicking anything in the app.
- **Never:** click or type into the app under test, change permissions, or mark a row pass when its element was not judged.

## Out of Scope (Deferred)

- Opening menus so hidden-in-menu rows can be judged. Needs clicking the app.
- Checking that an element works (clicking it, checking the API answer). The Network layer already shows failed calls.
- Picking real ids for routes with parameters.
- A headless or CI run. This is the watched, in-browser run; `/xray-report playwright` covers CI.
- A speed setting.

## Open Questions

1. **Shows but not found:** leave it as **needs you** (as written), or mark it fail? Fail is stricter but gives false fails for anything inside a closed menu.
2. **Keep the manual run?** As written, the automatic run replaces it and Pause gives the manual card back. The alternative is two buttons, **Auto run** and **Manual run**.
3. **Pace:** is about 0.7 s per row right for watching, or do you want it faster?
4. **Automatic passes in `results.json`:** save them like human passes with an `auto:` note (as written), so `/xray-report` counts them as checked? Or keep them out, so the report only counts what a person confirmed?
