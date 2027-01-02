---
name: worktree-part
description: Before working in a .claude/worktrees/ worktree or merging its branch, or when a brief names it.
---

# Worktree part

Read `local.md` beside this file first where there is one.

A worktree starts from the local `HEAD`'s commit (`worktree.baseRef` is `head`), without uncommitted work or `node_modules`: Node finds the main tree's up the folders, so tools run by `npx` and `node`, never `pnpm`, which installs first; a package of the repository imported by name resolves to the main tree's copy, so a change to one is checked there after the merge. The part runs `cd .claude/worktrees/<name>` first and every command from there (`./gradlew.bat ...`; a tool started by its path from the main tree works on the main tree), checks with `git log -n 1` that it holds that commit, and commits on its branch. A subagent's working folder is reset between Bash calls, so its `cd` does not carry: each call is `cd .tmp/wt/<name> && <command>`, git also by `git -C .tmp/wt/<name>`.

Where `claudeMdExcludes` of `.claude/settings.json` names `.tmp/wt/*/CLAUDE.md`, a worktree's files are read and edited like any other. Elsewhere: a Read or Grep of a file under `.tmp/wt/<name>/` loads a second copy of every rule, as Write and Edit do, so none of the four is used there: a part searches such a worktree by `git grep -n` through `node .tmp/in.js <name>`, reads an unchanged file by the main tree's copy, reads code its branch holds newer than main by one `.tmp/<id>/` script copying the files to `.tmp/<id>/src/`, and edits by patch script. A part that only rewrites `TODO*.md` items finds them by Grep `-n` in the main tree.

Each subagent merges its own part:
1. Checks passing and work committed, it runs `git merge --no-stat <base>` in its worktree (`<base>` the branch the main tree has checked out, named in the brief). `TODO*.md` merge item by item through the `todo` driver (`.claude/scripts/todo_merge.js`; where `git config merge.todo.driver` prints nothing, `node .claude/scripts/todo_merge.js --install` first); other conflicts it resolves keeping both sides' intent. After the merge it reruns what the project's `verify` skill says; without that skill, linter, type check and area tests if the merge brought changes. A line `todo merge: dropped a note of deleted item <id>: <text>` goes into the report as printed: it may hold work still open.
2. From the main tree (`cd` back by a relative path; a `.tmp/wt/` worktree without the runner: `worktree-fallback`) it runs `git merge --ff-only --no-stat <its branch>`, only right after a merge-in that brought no new commit. When another part landed first, one `.tmp/` script loops step 1's merge-in and the `--ff-only` until it lands (a few tries), retrying a git lock error, printing each failed try's error, ending at once on any other ff-only error and looping only on "Not possible to fast-forward". Checks for what the loop merged in run after it lands.
3. It removes its worktree (`git worktree remove <path>`), deletes its branch (`git branch -d <branch>`), releases its claim where the project claims items (`claims.md`) by `node .claude/scripts/todo_claims.js release <id>:<worktree>` (a bare id is refused while a worktree holds it), and reports: merged or not, and what is left. A part stopping unmerged keeps its worktree, releases its claim, and then rewrites its item on main itself (one patch script over the main tree's `TODO.md`, where kept, naming its branch and what is left, committed with only that path).

A merged worktree is never left for later: whoever lands a branch (the part, or the main session by merge or cherry-pick) removes its worktree and branch in the same turn.

A `--ff-only` refusal's error is read before any rerun; no bare ff-only call is repeated unchanged. On "Local changes would be overwritten" (another session's uncommitted main-tree `TODO*.md`, or an untracked copy of a file the branch adds: diff and remove it): if `git status --short` shows only `TODO.md` modified, skip the retry and report the branch at once; if other modified files, retry once after a merge-in and stop unmerged if it repeats (no third ff-only call); if clean, run the merge-in and merge loop script. "Not possible to fast-forward" is followed by a merge-in and the loop script.

A conflict needing a decision (two parts changing one behaviour differently) is never guessed: the part stops unmerged, naming branch and conflict, and the main session decides.
