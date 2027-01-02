---
name: shell-quirks
description: Before running a program by path, a PowerShell argument with `@` or commas, a junction, a CRLF file, huge output; when a search fails or the allow rules seem not to apply.
---

# Shell quirks

- PowerShell splits a bare comma (`click:640,360`) into an array and reads a bare `@` (`npm view @scope/name`, `pnpm up @scope/name`) as an operator: quote the argument or use the Bash tool. A multi-line commit message is a `.tmp/` file for `git commit -F .tmp/<file>` (`-a` beside `-F` is its own flag, never `-am`).
- A junction or symlink is removed by a `.tmp/` script calling Node's `fs.unlinkSync(<path>)`, which leaves its target; never `cmd /c`, `unlink`, `.Delete()` or `Remove-Item -Recurse`.
- A program outside the project runs by its quoted absolute path (`"C:/Program Files/<app>/<app>.exe"` in Bash, `& '<path>'` in PowerShell); another project's `gradlew.bat` or tool that works on its current folder runs as `(cd <that folder> && ...)`.
- A program run by path: `dir/prog` with forward slashes (`.venv/Scripts/python.exe -m app`, `./scripts/build.ps1`), or in PowerShell `.\dir\prog`; never `dir\prog.exe` in Bash, which drops the backslash. A `spawnSync` with `shell: true` on Windows splits every argument at spaces, so a commit there passes `-F <file>`, never `-m "<text>"`.
- A CRLF file is edited one line per Edit, or by `node .claude/scripts/edit_files.js`, which keeps the line ends.
- Never run a CLI's `--help` bare (up to 20K characters): Grep the tool's docs for a flag, or run it and read the error.
- A Grep `-o` with `-C` cuts a line at the match: use `-n` without `-o`. A dumped page or minified file (megabyte lines) is a count first, then a `.tmp/` script writes only the needed fields to a file.
- A linter with no compact format (ESLint 9) writes `--format json --output-file .tmp/<name>.json` for a `.tmp/` script to summarise; a tool given an output file prints one summary line, never the report too.
- Earlier parts' scratch files of a long item (`.tmp/<name>/`, hundreds) are found by a `.tmp/` script scanning named top-level folders (skipping `wt`, `claims`), never a Grep over `.tmp/` with a `glob` excluding `wt/` (it does not hold).
- `git show <rev>:<file>` prints the whole blob, even with `--no-patch` or `--output=<f>` (which writes no file): for what changed, `git diff` of the range; to search old text, `git show <rev>:<file> | grep -n <text>`.
- A diff of long-line rule files is `git diff --no-index --word-diff=porcelain` or `--stat` first.
- When every vitest suite fails from the Bash tool with "Vitest failed to find the current suite" (drive letter case differs), run vitest and what spawns it from the PowerShell tool.
- A venv Python re-runs the real interpreter as a child: killing it alone leaves the program running, so stop the whole process tree. On Korean Windows, Python children get UTF-8 stdio, or printing a symbol raises.
- Headless Edge lays out no narrower than 492 px: shoot a mobile view at 520.
- In a subagent, `cd` to a folder outside the project does not carry to the next call. Test a sibling project from here with `node .claude/scripts/todo_claims.js run vitest npx vitest run <files> --root <dir> --reporter=dot` (the delegate guard refuses plain `npx vitest run <one file> --root <dir>`), and lint it with `npx --prefix <dir> eslint --fix <absolute files>`.
- `ffmpeg` and `ffprobe` are on no PATH here (never probed for): images are shrunk or joined by a `.tmp/` node script (or at most four Read directly), audio is decoded in a headless browser (`decodeAudioData`), an ogg's length read by a node script.

## Details

Read `details.md` beside this file for: counting and searching (`wc`, `TODO.md` item lines, Glob depth, a failed Grep or Glob), scripts and environment variables, the fixer before `tsc`, `gh` read commands, the project's Python, a `cd` outside the folder, and workspace trust (the allow rules seem not to apply).
