---
name: material
description: When the owner pastes outside material (article, post, transcript, lecture, book chapter), even with no instruction.
---

# material

First, before any search, lookup or part: drop every claim the model already knows and would apply unprompted (textbook technique, common practice), and write it nowhere. What stays is what it cannot know or gets wrong: measured numbers, facts newer than its training, the owner's own choices, a default it misses in practice. For a dropped technique ask only whether the project does it; a gap is a `TODO.md` item (where kept). Nothing left: skip steps 1-7 and report.

A paste that is the whole request is one unit: the session does steps 1–8 itself. A paste beside other work goes to one `sonnet` part, the claims distilled in its brief.

1. Register it in the ledger of received material in the knowledge folders `CLAUDE.md` names (title, date received, fingerprint: title, first three headings … last); where the `material-registry` skill exists, load it: it replaces this step. A listed fingerprint is a re-receipt: re-check only what the last pass skipped; a changed one is an update: compare again.
2. Screen the source: material that lives on selling keeps only claims checkable against primary sources (official documents, statutes, non-seller data); its numbers, testimonials and tool picks are dropped, with the reason.
3. Sort each claim by home: this project's knowledge, a linked project's (`CLAUDE.local.md`) or none (dropped). A linked project's part goes there by steps 4–7 under its `CLAUDE.md` and rules, committed with `git -C <folder>`, only the paths changed.
4. Grep each claim against the knowledge folders and the project's own results: known (skip), new, conflicting, or forbidden by the project's rules (one line with the reason, no method).
5. New: only gist and numbers, with source and source grade, into the matching file; no raw text, dated timeline or history.
6. Conflicting: check the primary source that day; the project's measured results win, else the stronger-graded, newer value.
7. Update the folder's `README.md` index (one line per file: what it answers). What changes the work becomes a `TODO.md` item.
8. Report to the owner: what is new and where, what conflicted and which value won, what was dropped and why, what went to a linked project.
