---
paths:
  - ".claude/**"
  - "CLAUDE.md"
---

# Edits under .claude/

In auto mode an edit under `.claude/` is judged by the classifier and not put to the owner: it is made with the task that needs it, in that task's commit, never saved up. One it refuses becomes a line under `## Notes for .claude/` in `TODO.md` (create the section at its end if missing; the line starts with the file, never with an item's `[id]`, and says what to add or change there) and is named in the report.

A session that finds that section applies its lines with its own task, deletes them (the section once empty) and commits both.
