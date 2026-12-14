# Implementation Plan: Automatic run

Source spec: [SPEC-auto-run.md](../SPEC-auto-run.md)

## Overview

The run already signs in and opens each page. This plan makes it judge each row itself, one row at a time at a watchable pace, and leave to the developer only the rows it cannot judge. Almost all of the change is in `runtime/index.js` (the run loop and the card), with one pure function and the report text in `runtime/run.js`.

## Architecture Decisions

- **`verdict({ expect, found })` in `run.js`**, pure: `'pass'`, `'fail'` or `null` (needs you). The only new logic that can be unit-tested without a browser, so it carries the test.
- **One timer drives the run.** A `tick()` in `index.js` judges the top unmarked row of the current card, then calls itself after 700 ms. It reuses `focusIds()` (which row is next), `mark()` (save), `leave()` and `goNext()` (move on). No second state machine.
- **A row needing a person is a third mark, `needs`.** It is kept in `run.marks` like pass and fail, so "card done" and reload-resume work unchanged. `leave()` tallies it into `run.tally.needs` and `run.needs[]`. It is never sent to `/__xray/results`.
- **`mark(id, status, note)` takes the note as an argument.** Today it reads the note from the panel input; the automatic run has no input to read.
- **Page settled = no DOM change outside the overlay for 500 ms, 5 s cap.** One `MutationObserver` on `document.body`, started per card. The overlay's own host is ignored so its redraws don't reset the wait.
- **Pause is one flag, `run.paused`, saved with the run.** While set, `tick()` does nothing and the card is today's manual card.
- **Opening a needs-you row from the summary** reuses the "go back" path in `jumpLevel` (`run.i = card index`, tallies left alone), with `paused: true`. Marking the row there moves it out of `run.needs`.

## Dependency order

```
verdict() ──> tick() judges rows ──> settle wait + needs-you cards ──> pause ──> summary list ──> docs
```

## Task List

See [todo.md](todo.md).

### Phase 1: It checks by itself
- Task 1: `verdict()` and its test
- Task 2: the run judges and saves rows, and moves on

### Checkpoint 1
- `node --test` passes. In a browser, a run finishes with no click after the picker.

### Phase 2: It knows what it can't judge, and can be stopped
- Task 3: wait for the page; needs-you rows and cards
- Task 4: Pause / Resume

### Checkpoint 2
- A closed-menu row, a redirected card and a `/x/:id` card all end as needs you. Pause and reload both resume on the right row.

### Phase 3: Report it
- Task 5: summary and report text list needs-you rows; a row reopens its card
- Task 6: docs

### Checkpoint 3
- Every success criterion in the spec is met. `/review` next.

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| A page that never goes still (polling, animations that touch the DOM) | Med | The 5 s cap starts the card anyway. |
| An element that loads after the 500 ms quiet gap gets "needs you" | Low | It is not marked fail; the developer sees it in the list. |
| A leak that loads late is passed as "hidden, not found" | Med | Same settle wait applies before any verdict. Named in the README as a limit. |
| `index.js` has no DOM tests; the loop is checked by hand | Med | Keep the judgement in `verdict()`; browser check at each checkpoint. |
| A save fails mid-run (`s.problem`) | Low | The run pauses on that row and shows the problem, as the manual run stays put today. |

## Open Questions

- Browser check: this repo has no demo app. I plan to use EV Pro's dev server (`Documents/Claude/evpro`) if it has X-ray set up, otherwise a small fixture page in the scratchpad. Say if you want a specific one.
