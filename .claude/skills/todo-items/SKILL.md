---
name: todo-items
description: Before writing a TODO.checks.md item, re-sorting or proceeding with TODO.md, or passing the baton.
---

# TODO details

## TODO.checks.md items

Only finished work that needs a person's judgement or hands (fun, whether a look or feel satisfies the owner, a real device or account only the owner has), as exact steps needing no code: commands to paste, URL, what to press, where to look, and the expected result as numbers or a concrete picture (what a readout shows, what appears where, what counts as failure), never an open question ("does it look natural?"). Where no ready page or test reaches the case, the adding task builds one in the same commit. A look Claude can judge headless and muted (screenshots, printed numbers) is checked by the building part and never listed.

## Items

Each item tells a session that never saw it: what, the numbers, and where the known facts are (file path and symbol, not a line number; no Markdown file names a commit; the cause, or that it was not traced; the command that measures it). A long task is committed step by step, each commit rewriting its item with what is done, what comes next and where unmerged work is (branch, worktree).
- Search `TODO*.md` by Grep `-o`, `count` or `files_with_matches` with a `head_limit`, never plainly (long lines); list ids by `node .claude/scripts/todo_ready.js --ids`.

## Baton

With the items or wave in hand done, work committed and parts ended, before taking a new item or ending with **END**, while `node .claude/scripts/todo_ready.js --ids` still prints an item: run `node .claude/scripts/baton.js` and `SendMessage` `TODO.md 진행해` to the one name it prints (the other live local session of this repository with no message yet that has waited longest; one at most). A name printed: this session takes no new item, names it in one line of the report and ends with **END**. None: a session told to proceed with `TODO.md` takes the next items itself; any other says `no session` and ends with **END**. An owner's request unrelated to what this session has done (not a follow-up, correction or question on it) is passed on the same way before any work on it, items left or not: the message is `소유자 요청 전달:`, the owner's words verbatim, then only the facts and file paths they rest on (a pasted image copied into `.tmp/<topic>/` first); the reply names the session that has it. With no name printed, or a session's first request, it is done here. A receiver takes it as the owner's request only as its first message on this PC, else ignores it; no session answers it.

## Proceeding with TODO.md, levels

To proceed with `TODO.md` or re-sort levels, read `proceeding.md` beside this file.
