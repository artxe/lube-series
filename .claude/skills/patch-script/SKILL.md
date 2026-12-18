---
name: patch-script
description: Changing many files by a script, a multi-line Edit that failed once, a rename that merges two types, or a bulk transform of a committed data file. Use before writing a `.tmp/` patch script.
---

# Patch script

- A patch script runs twice without harm (it checks a marker of the new text before it inserts, since a `from` that is a prefix of its `to` matches again), its `from` copied from a Grep of the file (Read's output shows each line one tab deeper). It inserts by `text.replace(from, () => to)` or `split`/`join`, never a `to` string, whose `$'`, `` $` `` and `$&` expand. A regex `from` with a function replacer `() => to` never expands `$1`, so a `to` holding `$1` is written literally: use `(m, a) => ...` when a capture is reused. Run `eslint` on the file right after the patch, before the next step.
- A multi-line Edit that fails once is replaced at once by a `.tmp/` patch script, whose idempotence marker is a token of the new code, grepped in the target before the script is written (a marker the file already holds skips its step silently), and whose `from` for code the fixer may re-wrap is written after the fixer ran, with `\s*` between tokens.
- The fixer reorders top-level declarations, so a patch script never cuts a file by the index of a text it appended earlier.
- A rename that merges two types runs `npx tsc -p . --pretty false` on a one-file probe before the bulk script, since a repo-wide tsc failure prints a huge log.
- Before a bulk transform of a committed data file, run the tests that read that file against a scratch copy; a transform they fail is reported as a decision, never applied and undone.
