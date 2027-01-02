# Worktree setup and cleanup

## A refused or leftover worktree
After a refusal: `git worktree unlock <path>`, `git worktree remove --force <path>`, and delete its `worktree-agent-*` branch.
- `git worktree remove --force` fails with "Filename too long" on `node_modules`: unlink its junctions, delete the folder by a `.tmp/` script (`fs.rmSync(path, { recursive: true, force: true })`), then remove.

## `mkwt.js`, `rmwt.js` and a PC without them
A project may keep `.tmp/mkwt.js <name>` (runs that `git worktree add`; refuses a name whose `.tmp/wt/<name>` or `.tmp/<name>/` exists, so a design or hunt part makes its worktree before writing in `.tmp/<name>/`; check `git worktree list` first, the harness may have made it; where `node_modules` is needed, a real folder of junctions to each main-tree entry) and `.tmp/rmwt.js <name>` (unlinks the junctions, `git worktree remove --force .tmp/wt/<name>`, deletes branch `wt-<name>`, with `-D` when `git cherry <base> wt-<name>` (`<base>`: the branch the main tree has checked out) shows only `-`: no `git branch` call after it). On a PC with no `.tmp/` the session first writes `in.js`, `mkwt.js`, `rmwt.js`: ES modules run from the repository root, `spawnSync`ing with `windowsHide` and printing the error text.

## A hunt or design delivering new files
A hunt or design whose deliverable is new files (a test, module, design note) writes and runs them in the main tree's `.tmp/<name>/` against the worktree's code, copying them in by one `.tmp/` script just before the commit.

## Landing when the base moved
- When `<base>` moved since the worktree was made, land by `git cherry-pick wt-<name>` in the main tree instead of fast-forward; if the main tree holds another session's uncommitted edits the pick would overwrite, never stash them (commit through a private `GIT_INDEX_FILE`, or wait). While the main tree has a staged change, `git cherry-pick` refuses: take each file the branch changed (and `<base>` did not) with `git checkout wt-<name> -- <path>` and commit with `-- <path>`.

## A long `TODO.md` item
- A Read of a TODO item over 4000 characters is refused: a `.tmp/` script splits the line into a file.
