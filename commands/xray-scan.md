---
description: Find role and permission checks in the UI, add X-ray markers, and add missing checklist items
argument-hint: "[folder or file, default: whole web app]"
---

Load the `x-ray` skill first. Scan $ARGUMENTS (default: the whole web app source) and:

1. Find every place the UI decides what to render from the user's role or permissions: role comparisons, permission lookups, guard components, route guards, nav lists filtered by permission.
2. For each element such a condition renders, add `xray({ id, gate })` if it has no marker. Derive `gate` from the condition. If the condition is something a gate cannot express (ownership, team membership, feature flags), still add the marker and put the real rule in the checklist text.
3. Add a checklist item under the right `## <route>` for every marker id not yet in `xray/checklist.md`. Never delete or change existing items.
4. Report, as a list:
   - markers added (file:line, id, gate)
   - checklist items added
   - markers whose `gate` differs from the checklist item's `gate:` (do not fix; ask)
   - role checks you could not mark, and why
   - `roleDefaults` in `xray/adapter.js` that no longer match the app's permission table
