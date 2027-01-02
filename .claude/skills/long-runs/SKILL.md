---
name: long-runs
description: Before a run that may pass 2 minutes, a background run, a server, a Monitor, any wait, or many network calls; when a game on the owner's list runs or the owner wants the PC kept free (light mode).
---

# Long runs

Read `local.md` beside this file first where there is one.

- Builds and tests run in the foreground with the tool's timeout (up to 10 minutes a call). Only a server, or a command that cannot finish in 10 minutes, runs in the background (the tool's `run_in_background`); the session waits for the notice of its end before ending its turn, never by a wait of its own (`until grep`, `sleep`, `Start-Sleep`, `Wait-Process`, `ping -n`), whatever the tool's own description suggests: a wait for a condition (a server ready, a line in its log) is a script in `.tmp/` run in the background, whose end is the notice.
- A run the tool moves to the background is waited for the same way, by its notice or one Monitor on its end, with no other tool call meanwhile (no reads of its output, no side lookups to pass the time), since each call re-reads the whole context. Stop a command with TaskStop, never by its process id (`Stop-Process`, `taskkill`). The turn ends at once on a background run's notice: no dummy Monitor, no TaskStop on a finished task, no poll.
- A heavy run (type check, tests past one file, browser, native build) goes through `node .claude/scripts/todo_claims.js run <kind> <npx|npm|pnpm|node|cargo> [args...]`, one slot table for every session on the PC; on exit 75 run the same command again (`shell_guard` refuses it otherwise).
- A main session's foreground run that may pass 10 minutes starts with `run_in_background` at once, and the session waits for its notice alone. Never `pgrep`, which cannot see Windows processes; a second copy of a timed round script never starts while one runs.
- A deferred tool (Monitor) is loaded with ToolSearch before its first call; a Monitor on a `.tmp/` wait script is armed only after the script exists, and never a second one for the same run.
- A dev server's port is checked free before it starts, and a failed start's output (`EADDRINUSE`) is read before another port is tried. A part with TaskStop stops its dev server before `git worktree remove`, which fails while the server holds the worktree. A session that ends leaves no process it started running.
- A script making many network calls gives each `fetch` an `AbortSignal.timeout`, appends each result to its output file as it goes and caps its list so a run ends under 3 minutes; its output is never read while it runs.
- A cloud session started by hand is read by `list_events` with `limit` 5; one a RemoteTrigger started is not found there (neither its `cse_` nor its `session_` id): its state comes from `list_runs`, its log from `get_run_log`. RemoteTrigger `get_run_log` has no size option (a page was 45K characters): only for a run `list_events` does not find, then by a `general-purpose` `haiku` part returning only the final message.

## The PC's load

- A session uses the whole PC: every core, either GPU (the high-performance one included) and as many local runs at once as the caps in the project's `TODO.md` head allow. Slots are shared by every session: `todo_claims.js run` waits for its slot itself (up to 4 minutes); only an exit 75 after that wait is run again; a `.tmp/` script starting a browser is `run browser node .tmp/<file>.js`.
- A run over 10 minutes that calls a network (`.onnx`, torch) goes on the high-performance GPU when it is free (`todo_claims.js list`, `dgpu`), its output first compared with the CPU's on one block; independent inputs run at once. A part handing over such a run names its device.
- Light mode (a game on the owner's list runs, or the owner asked to keep the PC free; until lifted): every part's brief says so; nothing loads the high-performance GPU, and local CPU and GPU work (native builds, test runs past one file, a project-wide type check, browser runs, asset generation) runs one at a time across the session and its parts, each with at most half the cores (`--maxWorkers`, `-j`, `jobs`).
- The list is `~/.claude/light_games.txt` (home folder, not the repo), one process name a line. `node .claude/scripts/light_mode.js`, run at a session's start and before each local heavy run, prints `light: <games>; cores <c>; memory <m> MB` or `full`. When it prints `light:`, that is each run's budget, not half the cores: at most `cores` workers and process memory within `memory` (`--max-old-space-size` times workers, one browser page at a time); a run that cannot fit is not started.

## A subagent's runs

- A call ends within 3 minutes, except a `node .claude/scripts/todo_claims.js run ...` call: it takes the tool's `timeout` 600000, since it includes the wait for a slot. It runs in the foreground, never `run_in_background` (`shell_guard` refuses a shorter `timeout`). One moved to the background anyway is never polled (no output reads, no `list`): the part commits on its branch and reports the command.
- A subagent never waits on a background run's notice or a Monitor (its turn ends and the notice never wakes it): a run that cannot fit one foreground call (a timed run is rounds, a test run is split by file, `-t` filter or folder) is the main session's, run in the background before or after the part, its result file named in the brief. The one exception is a server a part needs: it runs in the background with an idle exit (the `part` agent has no TaskStop), the part never waits for its notice and checks readiness with a foreground `.tmp/` script polling the port (under 3 minutes); a part with TaskStop stops it.
- A server left running survives a session that dies and stops only by TaskStop or its own idle exit, where it has one; a check part's brief keeps each run under 3 minutes by naming split test files.
