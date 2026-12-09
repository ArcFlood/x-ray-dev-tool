---
description: Mark every interactive element in the UI with X-ray, gate the ones a role or permission hides, and add missing checklist items
argument-hint: "[folder or file, default: whole web app]"
---

Load the `x-ray` skill first. Scan $ARGUMENTS (default: the whole web app source) and:

1. Find every interactive element the UI renders: buttons, links, inputs, selects, textareas, `role="button"`, and components that render one. The goal is that the Unmarked layer finds nothing on any page.
2. Find every place the UI decides what to render from the user's role or permissions: role comparisons, permission lookups, guard components, route guards, nav lists filtered by permission.
3. Add `xray({ id, gate })` to each element from step 1 that has no marker. Derive `gate` from the step 2 condition that renders it; leave it out when everyone sees it. Repeated elements (one per row) share one id. If the condition is something a gate cannot express (ownership, team membership, feature flags), still add the marker and put the real rule in the checklist text.
4. Add a checklist item under the right `## <route>` for every marker id not yet in `xray/checklist.md`. Never delete or change existing items.
5. Report, as a list:
   - markers added (file:line, id, gate)
   - checklist items added
   - markers whose `gate` differs from the checklist item's `gate:` (do not fix; ask)
   - role checks you could not mark, and why
   - interactive elements left unmarked, and why (should be none)
   - routes in the router with no checklist items (should be none)
   - `roleDefaults` in `xray/adapter.js` that no longer match the app's permission table
