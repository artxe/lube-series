---
paths:
  - ".claude/**"
  - "CLAUDE.md"
---

# Edits under .claude/

Edits under `.claude/` ask every time (Claude Code's safety check, which no allow rule turns off; its prompt offers only answers for the session). Make them together, so the owner answers once: in a request of one task, in that task's commit; in a request of several, once after the last task. Until then each task writes the notes it owes under `## Notes for .claude/` in `TODO.md` in its own commit (the file and what to add or change there), and the last step makes them all in one batch of edits, deletes the applied lines (the section once empty) and commits both. A section of more than ten items (a Grep `-c` of its lines) goes to a `sonnet` part, the main session keeping none of the edits, which deletes only the lines it applied, matched by their text.
