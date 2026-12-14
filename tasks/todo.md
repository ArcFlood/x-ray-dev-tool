# Tasks: Automatic run

Plan: [plan.md](plan.md) · Spec: [SPEC-auto-run.md](../SPEC-auto-run.md)

## Task 1: `verdict()` and its test

Pure function in `run.js` that turns "what the level should see" and "is it on the page" into pass, fail or needs you.

- [x] `verdict({ expect, found })` returns `pass` (shows+found, hidden+not found), `fail` (hidden+found), `null` (shows+not found)
- [x] Test written first and failing, then passing

Verify: `node --test test/run.test.js`
Dependencies: none · Files: `runtime/run.js`, `test/run.test.js` · Size: XS

## Task 2: The run judges and saves rows, and moves on

`tick()` in `index.js`: for the current card, signed in and on its page, take the top unmarked row, flash and scroll to it, save its verdict, wait 700 ms, repeat. Card done: next card.

- [x] `mark(id, status, note)` takes the note; the manual buttons still pass the input's text
- [x] Automatic marks save with a note starting `auto:`; a leak's note is `auto: shows for <level>, should be hidden`
- [x] "Visible" = marked element with `getClientRects().length > 0`
- [x] A row that already has a mark is never overwritten
- [x] A failed save stops the run on that row with the problem shown

Verify: `node --test`; browser: a run finishes with no click after the picker, and a leak is failed
Dependencies: 1 · Files: `runtime/index.js` · Size: S

## Checkpoint 1
- [x] `node --test` passes
- [x] Browser run completes hands-off

## Task 3: Wait for the page; needs-you rows and cards

- [x] A card starts after 500 ms with no DOM change outside the overlay, or 5 s at most
- [x] `verdict` of `null` marks the row `needs` (not saved to results) and the run moves on
- [x] A redirected card, or a `/x/:id` card the page doesn't match, marks every row `needs`; no loop, no stall
- [x] `leave()` tallies `needs` into `run.tally.needs` and `run.needs` (id, level, route, text, card index)

Verify: `node --test`; browser: closed-menu row, redirected card, param route
Dependencies: 2 · Files: `runtime/index.js` · Size: S

## Task 4: Pause / Resume

- [x] **Pause** / **Resume** button in the card header; `run-pause` action, default `Alt+KeyP`, in `keys.js`
- [x] Paused: no automatic marks; pass / fail / note buttons work as today
- [x] `run.paused` survives a reload; Resume continues from the top unmarked row
- [x] The button's text says what it does (Pause / Resume); a status line says whether the run is checking or paused

Verify: `node --test test/keys.test.js`; browser: pause mid-card, mark one by hand, resume, reload
Dependencies: 2 · Files: `runtime/index.js`, `runtime/keys.js`, `test/keys.test.js` · Size: S

## Checkpoint 2
- [x] `node --test` passes
- [x] Needs-you cases and pause/reload behave as the spec says

## Task 5: Summary and report list needs-you rows

- [x] Summary shows `N needs you` and lists each row with its level and page
- [x] Clicking a row opens its card, paused, signed in and on its page; marking it there removes it from the list and fixes the tally
- [x] `reportText` includes a "Needs you" section (test first)

Verify: `node --test test/run.test.js`; browser: open a needs-you row from the summary and pass it
Dependencies: 3, 4 · Files: `runtime/run.js`, `runtime/index.js`, `test/run.test.js` · Size: S

## Task 6: Docs

- [x] README "Using it": the run checks by itself, what "needs you" means, Pause, and that it checks visibility only
- [x] `skills/x-ray/SKILL.md`: "by hand" wording updated
- [x] `SPEC-auto-run.md` status set to implemented; `SPEC-check-run-by-level.md` notes the change

Verify: read-through; `node --test`
Dependencies: 5 · Files: `README.md`, `skills/x-ray/SKILL.md`, the two specs · Size: S

## Checkpoint 3
- [x] Every success criterion in the spec is met
- [x] `node runtime/check-build.js` behaviour unchanged (its tests pass)
