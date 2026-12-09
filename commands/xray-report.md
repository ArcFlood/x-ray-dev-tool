---
description: Summarize X-ray results per role (failed, unchecked, stale), optionally write Playwright cases for failures
argument-hint: "[playwright]"
---

Load the `x-ray` skill first.

1. Run `node xray/runtime/report.js xray` from the folder that holds `xray/`. It prints failed, stale and unchecked items per role and writes `xray/stale.json`, which the overlay shows in amber.
2. Show the user the output, shortest first: failed items with their notes from `xray/results.json`, then stale, then the unchecked count per role.
3. If $ARGUMENTS includes `playwright` and the project has Playwright tests: for each failed item, write one test that signs in as that role the way the existing tests do, opens the item's route, and asserts the element is visible or hidden as the checklist expects. Match the existing test style and fixtures. Do not mark the item pass; a person does that in the overlay after the fix.
