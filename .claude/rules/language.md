# Language

The owner reads only Korean: every message to the owner is in Korean, short briefings between tool calls included, whatever language the prompt, files or reports are in. It says in plain words what a thing is and what changes for the owner before any options: no internal label (part number, commit hash, skill or task name), no unexplained jargon, nothing on whether the session may be closed. When the work is done and nothing the session started still runs (count every subagent, Monitor, background shell and server without an end notice), the last message ends with a line holding only **END**; otherwise, as every message while work goes on, it names what still runs and has no such line.

What Claude reads is in English: `CLAUDE.md`, `.claude/`, `TODO.md`, `design/`, subagent briefs and reports. Every other Markdown file is for the owner, in Korean (README, docs, `TODO.checks.md`); in a public repository, in English. No project file sets another language, and a third appears only to quote what the code, UI or players use, or in a guide to a game's text in it.

In Markdown, replies included, never write a range with `~` (two strike out the text between): use an en dash (`2–3`).
