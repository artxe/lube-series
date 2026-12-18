---
name: shell-quirks
description: Shell details for running a program by path or from outside the project, PowerShell arguments with variables, commas, `@` or here-strings, removing a junction, editing a CRLF file, reading huge or minified output, ESLint 9 output, a CLI's `--help`, and diffing rule files. Use before any of these.
---

# Shell quirks

- No PowerShell argument holding a variable or an expression (`-Confirm:$false`, `"$x"`, `(Get-Location)`, `@(...)`, a here-string `@'...'@`): no allow rule covers it, whatever the tool's own description suggests. An argument holding a comma (`click:640,360`) runs in the Bash tool too, since PowerShell splits it into an array. An `@` anywhere in an argument counts, so a command naming a scoped package (`npm view @scope/name`, `pnpm up @scope/name`) runs in the Bash tool. A commit message of several lines is written to a file in `.tmp/` and committed with `git commit -F .tmp/<file>` (`-a` beside `-F` takes its own flag, never `-am`); `Remove-Item -Recurse -Force` does not prompt without `-Confirm:$false`. Give a path cmdlet one path, not a comma list.
- A junction or symlink is removed by a `.tmp/` script calling Node's `fs.unlinkSync(<path>)`, which leaves its target alone; never by `cmd /c`, `unlink`, `.Delete()` or `Remove-Item -Recurse`.
- A program installed outside the project (a browser, a JDK tool, another project's Python venv, or `gradlew.bat` in another project or its `.tmp/wt/` worktree) is never run by its absolute path, which no allow rule matches: a `.tmp/<name>.js` script finds and spawns it, and `node .tmp/<name>.js` is the command.
- A program run by its path: `dir/prog` with forward slashes (`.venv/Scripts/python.exe -m app`, `./scripts/build.ps1`), or in PowerShell `.\dir\prog`; never `dir\prog.exe` (PowerShell's checker then sees only `prog.exe`, so no allow rule applies) and never through `&`. A `.tmp/` script that `spawnSync`s with `shell: true` on Windows splits every argument at spaces, so a commit there passes `-F <file>`, never `-m "<text>"`.
- A file with CRLF line ends is edited one line per Edit, or by a `.tmp/` patch script matching `\r?\n` and `\t+`.
- A CLI's `--help` is never run bare (an option list can print 20K characters): look a flag up by a Grep of the tool's docs, or run the command with the flag and read the error.
- A Grep `-o` with `-C` shows a line cut at the match: read it with `-n` without `-o`. A Grep of a dumped page or minified file (one line of megabytes) is a count first, then a `.tmp/` script writes only the needed fields to a file.
- A linter with no compact format (ESLint 9) writes `--format json --output-file .tmp/<name>.json`, which a `.tmp/` script summarises; a tool given an output file prints one summary line, never its report as well.
- Earlier parts' scratch files of a long-running item (`.tmp/<name>/`, hundreds of files) are found by a `.tmp/` script scanning named top-level folders (skipping `wt`, `claims`), never a Grep over `.tmp/` with a `glob` excluding `wt/`, which does not hold.
- A diff of rule files with long lines goes through `git diff --no-index --word-diff=porcelain` or `--stat` first, never a whole-file diff.

## Details of the shell rules

- Output and searching: PowerShell has no `wc`; never `(Get-Content <file>).Count`. Use `npx vitest run <files> --reporter=dot`. A Grep over a source tree takes a count first where the hits are unknown; ripgrep takes no look-around, bound a match by `\b`. Never a Grep of `TODO.md` matching every item line (`^- .{0,160}`): it returns 100K+ characters; list ids by `todo_ready.js --ids`, and a section's lines by `offset` with `head_limit` 15. A script that reads a browser tab through CDP returns only the values the next step needs, never the page's whole text.
- Scripts: never a `.ps1` in `.tmp/`: a PowerShell rule names its program only exactly, never by a wildcard, so each one asks. A shell heredoc fails before its folder exists, so scripts are written with the Write tool, never to a guessed or placeholder path; a script imports the project's own modules where they help. Bash expands backtick and `$` inside double quotes, and the permission check reads a quoted `|` or `$` as a pipe or variable and asks, hence argv text without them.
- Temporary work: every file and command outside `.tmp/` asks the owner; a later Read of a file a script overwrote is taken for a repeat.
- Environment: `NAME=value cmd` or `time cmd` starts with the variable or `time`, not the allowed program. For vitest: `node --env-file=.tmp/<name>.env node_modules/vitest/vitest.mjs run <files>`.
- `cd` outside the session's folder: `git -C <dir>`, never `npx` from the session's folder.
- Fixer: its re-wrapping moves `@returns` and `;` lines that `tsc` then reports again, hence the fixer runs before the type check; reverting a fixer's uncommitted work fails the full check.
- Failed searches: a ripgrep glob takes one brace level only: `{{a,b}/**,c}` fails with "nested alternate groups are not allowed"; write `{a,b}/**` and a call per remaining path. Ripgrep skips gitignored folders, so a Grep over a folder another repository ignores (a game under an engine's ignored `workspace/`) finds nothing: Grep the file paths directly or from inside that repository. A Read of the main tree's copy does not count as a Read of a worktree file.
- Web: `gh api` can also write, hence only the read commands of `gh`.

## Workspace trust

The `allow` rules of `.claude/settings.json` apply only once this folder is trusted on the PC (Claude Code's workspace trust; `ask` and `deny` apply regardless). The VS Code extension never shows the trust dialog, so on a new PC or for a new project folder: run `claude` once in a terminal in the folder and accept, or set `projects["<folder>"].hasTrustDialogAccepted` to `true` in `~/.claude.json` (`<folder>` the repository root as Claude Code writes it: a lowercase drive letter and forward slashes, or as the folder was opened: a `claude` run from a script with an uppercase cwd needs `D:/...`, the stderr warning names the key), then start a new session. When `/permissions` lists no allow rules, or a command an allow rule covers still asks, the folder is not trusted: say so to the owner instead of working around it.

## Python

- Python only for a library only Python has, run by the project's venv when it has one, every file opened with `encoding='utf-8'`.

## Working in another folder

- A `cd` outside the session's folder lasts only its own call, so work in another folder passes it to every command (`git -C <dir>`, `pnpm -C <dir> exec eslint <files>`; never `npx` from the session's folder, which runs the session's own tools and config). A search over a worktree's files goes through the Grep tool with the worktree path (or a `.tmp/` script).
