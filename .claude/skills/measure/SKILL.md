---
name: measure
description: Writing a test that guards a fix (ablation), speed tests and timed measurements (ratio in turns), and running the whole suite with the progress reporter. Use before writing such a test or when a change can move a speed.
---

# Measure

- A test that guards a fix is shown to fail with the fix removed before it is trusted: the ablation runs once, with a probe in the code (a thrown value) printing the quantity the test depends on, never by repeated edit-and-rerun.
- Speed tests (how the time grows with the work) live apart from the bug tests, in their own files, which the default test run and the full check leave out; a change that can move a speed runs them. Deterministic work counts (calls, bytes, nodes visited) stay with the bug tests. A slow measurement (a duel, a benchmark, a long fuzz run) runs only when the change can move it.
- A number a test checks is bounded on the side a regression moves it (work, time, bytes, a count of compiles or calls at most what it is; accuracy, a share hit at least), never pinned exact where doing better would also change it; exact only where it is the behaviour itself (a result, a state hash, pixels matching). A loaded PC runs several times slower than a quiet one.
- A speed is stated by how the time grows with the work, both sizes timed in turns; a test bounds no wall-clock time (a loaded PC runs several times slower). A speed change is shown by a ratio measured on one PC in turns against a base (the commit before, or a reference library's same scene): that it helps and nothing regresses, never that a target was reached, never an absolute time, which follows the PC. Both sides of a ratio share the PC's load, so it needs no quiet PC and runs beside other work: interleaved rounds, medians, more rounds or an A/A run when the spread is wide.
- A whole-suite run that may pass a few minutes adds `--reporter=dot --reporter=./.claude/scripts/test_progress.js`, its progress one line of `.tmp/test-progress.txt` (`.tmp/test-durations.txt` names the slowest files once it ends).
- A check of a `TODO.md` edit is `git diff --stat` or `git diff -U0 -- TODO.md` only where the changed lines are short; one touching long item lines or the notes section is `git diff --shortstat` and a Grep `-c` of its marker.
