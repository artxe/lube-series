# Special cases of a session

## What resisted Opus
- It goes to a fresh `opus` part starting from what was ruled out; after two failed `opus` parts, a new measurement that explains both failures comes first, then an `opus` part at `effort: "xhigh"`; each further failure needs a new measurement the same way.

## Research, surveys and long text
- A fan-out of research parts (one per candidate) asks each for at most 3 lines: verdict and the one or two deciding facts, with URLs; full facts come from a follow-up part for the picked candidates.
- A comparison or survey across repositories or areas is one `opus` unit that runs the read-only surveys, picks the work and writes the items into each repository's `TODO.md` (a public one: its report); the items are then handed out by id.
- A review or research wave whose result is one document: each part writes its full findings to its own `.tmp/` file (input to the document, not a report file) and returns its verdict; whoever writes the document merges the files, places it and commits.

## The main session
- A session asked to wrap up the other sessions sends each one message naming what to report back in one final line, subscribes to no idle notice (each notice and reply is a turn), and hands the check of main to the session whose branches land last.
- A crash or machine problem in long jobs (a run exiting with no output, a page crash, low memory): process listings and system logs are bulky, so a `sonnet` part reads them and reports the cause in five lines.
- Walking the owner through checks, hand each failure to a part, hunt and fix together, while the walk goes on.
- Pasted images another session will need (they lie only in this session's temp folder) are copied by one `.tmp/` script into `.tmp/<topic>/` and named in their `TODO.md` item (where kept).
