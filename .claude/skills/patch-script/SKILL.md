---
name: patch-script
description: Before changing many files or a data file by a script, or after a multi-line Edit failed.
---

# Patch script

- Text swaps and new files, one or many, in a worktree or not, need no script: `node .claude/scripts/edit_files.js --in <folder> <<'EDITS'` (`--help` shows the form). It checks that each old text stands exactly once, fits indentation and CRLF, writes nothing when one misses and runs twice without harm. Write a script only for a change that is computed (a rename by pattern, a table, a data file): it matches every anchor before writing any file, prints all misses at once, and replaces by `text.replace(from, () => to)`, never a `to` string, whose `$'`, `` $` `` and `$&` expand. Run `eslint` on the files right after.
- A multi-line Edit that fails once goes through `edit_files.js`.
- The fixer reorders top-level declarations: never cut a file by the index of text appended earlier.
- Before a bulk rename that merges two types, `npx tsc -p . --pretty false` on a one-file probe.
- Before bulk-transforming a committed data file, run the tests reading it against a scratch copy; a transform they fail is reported, never applied and undone.
