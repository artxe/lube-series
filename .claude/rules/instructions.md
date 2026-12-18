---
paths:
  - "CLAUDE.md"
  - ".claude/**"
---

# Instruction files

`CLAUDE.md`, `.claude/rules/`, `.claude/skills/` and `.claude/api/` are read on every PC that opens this repository, so they name no drive, absolute path or folder layout of one PC: paths are relative to the repository, examples generic (`cd sub/folder`).

`.claude/api/` holds what only sessions billed to API credits follow: a client on the API or the Agent SDK, attended or not, appends its files to its system prompt; Claude Code never loads them.

What later sessions need goes briefly into these files, never into Claude's local memory (a `memory/` directory, `MEMORY.md`), which no other PC or cloud session sees. They state the rule as it stands, never how it was reached: no dates, tries, measurements or tuning results (a failed try lives in its `TODO.md` item, `verify.md`).

Knowledge learned from outside material or reasoning, the project's own measured findings too, lives in the shared knowledge store `CLAUDE.local.md` lists (in its own folders, each with a `README.md` index), never in instructions; a project keeps only the instructions its work follows, its decisions among them (a code library also its own features' specs). A knowledge file states the current understanding with each claim's source, never raw pasted text, a timeline or history. An instruction drawn from such knowledge states only the conclusion and never links the knowledge file; where `CLAUDE.local.md` lists the store, the same task adds the line `- <project>/<path>` under the knowledge file's closing `## 인용` section, committed in the store's repository.
