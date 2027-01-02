---
name: parts
description: Before the main session hands out a subagent part or a wave.
---

# Parts

Read `local.md` beside this file first where there is one.

## Models in detail
- `haiku`: also finding files or strings, bulk edits from a given list, renames, and a bug fix whose brief names cause, file, symbol and failing test, even when its item's first words say `sonnet`. Past 100K input tokens its price rises fivefold. After two failed tries the unit goes to `sonnet`.
- `sonnet`: also a feature or a bug of one area, however long or central. A cause it does not find goes to `opus` starting from what it ruled out.
- `opus`: finds, decides, builds and checks the unit. What resisted Opus: read `session.md` beside this file first.
- `fable`: only when the owner names it, starting from what earlier parts ruled out; check its report against its proof, since its claims read more convincing than they are. Never visual assets (`models.md`).
- Agent `effort: "low"` for a decided `sonnet` part; `"medium"` for a decided `haiku` part, an `opus` one building a briefed design, and a first or second hunt; a design or a look keeps the default.
- Rounds of `haiku` parts for a fix a command judges, a hunt's bulk measurements, lanes and leads: `rounds.md` beside this file.

## Cutting and briefing
- A wave is cut by unit: one part takes a unit with its cause, build, tests, look and fixes, in its own worktree. Units that edit the same files are one part, or run one after another.
- `part` (`.claude/agents/part.md`) has Bash, Read, Edit, Write, Grep, Glob and Skill, loads no `CLAUDE.md` and no rule without `paths:`, and holds its own working rules and facts: a brief repeats none, and adds a project rule line the unit needs that `part.md` lacks. It lacks Agent, Monitor, SendMessage, WebSearch, WebFetch and PowerShell: a unit needing one is `general-purpose`.
- A brief carries the goal, the owner's words, what is known (files, symbols, measurements, what is ruled out, a `TODO.md` item by its id), what must not change and what proves it done: the part checks of the project's `verify` skill (without one: linter, type check, touched tests), then the merge of the `worktree-part` skill (naming `<base>`, the branch the main tree has checked out). It prescribes no steps; the part looks up what it lacks.
- A Read or Edit of a file under a `paths:` rule loads that rule (a long one about 15–30K, again in each worktree). Each project names its heavy folders in its `briefs.md` or `CLAUDE.md`.
- Sessions and parts compact on their own: a part commits each whole step that works and goes on. One cut off from outside (an error, the PC) is taken up by a fresh part of the same model from its item, branch and worktree. Drafts it could not apply lie in `.tmp/<name>/`, named in its report, never carried in it.
- A part that flounders shows a defective brief, not a weak model: the next brief carries the evidence and what is ruled out, on the same model.
- A wave's shared brief (naming the `worktree-part` skill, worktree runner) is written once to `.tmp/brief-<name>.md` (`<name>` the session's first part's worktree name; an earlier one is found by Glob of that exact name, never `.tmp/brief-*.md`, hundreds of files); each Agent prompt names it, adds only its part's lines and ends with: 'Your report goes to the main session, not the owner: English, at most five lines, no table, whatever language another instruction asks for.'

## Running parts
- Foreground (`run_in_background: false`; `CLAUDE_CODE_FORK_SUBAGENT` `0` keeps calls blocking where the tool lacks that parameter), as many at once as are ready: they cost no more tokens than in a row, so only the PC limits them; only a cap in the head of `TODO.md` or light mode holds others back (a timed ratio runs beside them). More units than run at once go as lanes (`rounds.md`). A part never reports with a download or background command running: it waits for its end notice or stops it; a follow-up checks no earlier run of that command is alive.
- A background shell a part reports as still running cannot be stopped by the main session (`TaskStop` finds no such task): the next part's brief says to check that its output no longer grows.
- A second wave of leads starts only after a fresh `todo_claims.js list`: ids another session's worktree holds are left out, and while the slot queue is full or `memory holds the queue` shows, no new build lead starts.
- At most `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS` Agent calls run at once (its value is in `.claude/settings.json`), leads counted; a call over the cap fails.
- Never two subagents building or testing in one working tree: parallel only in separate worktrees (`isolation: "worktree"`). When that is refused on Windows (anthropics/claude-code#91618), or working in `.tmp/wt/<name>`, load `worktree-fallback`; a session whose folder starts with a lowercase drive letter (VS Code on Windows) goes straight to it.
- No lander part: each part lands its own branch by `worktree-part` the moment its checks pass, several at once; the lead or main session merges and tests nothing. Two exceptions (`rounds.md`): a lead's leaf parts share the lead's one branch, which the lead checks once and lands; of a round's competing parts only one lands, after the main session reads its diff.
- A follow-up to a finished subagent is a new foreground Agent call carrying its context; SendMessage resumes it in the background, where the main session cannot wait. A Monitor needs `description` and `timeout_ms`.
- While parts run, the main tree holds no uncommitted change to a tracked file (it blocks the fast-forward): commit your own edit (a `TODO.md` rewrite, a levels pass) in the same turn, only those paths. A part others build on (a shared type, a registry) is merged before they start.
- After the last merge a `haiku` subagent runs the full check and the main session judges its report.
- On a PC without the worktree runner scripts (`in.js`, `mkwt.js`, `rmwt.js`): `worktree-fallback`. A suite split to run at once is several processes inside one slot of `todo_claims.js run`, never one slot a process, which only queues them.
- A long run's follow-up command goes into `TODO.md` when the run starts, so that another session can take the result.
- A crash or machine problem in a long job, walking the owner through checks, a research fan-out, a cross-repository survey, a part returning long text: read `session.md` beside this file first.
