import { existsSync, readFileSync, statSync } from "node:fs"
import { basename, dirname, join, resolve } from "node:path"
import { pathToFileURL } from "node:url"
const WORKTREE_COPY = /^(.*[\\/])\.tmp[\\/]wt[\\/][^\\/]+[\\/](.+)$/
const COPIES = "**/.tmp/wt/*/CLAUDE.md"
const TMP_FOLDER = /(^|[\\/])\.tmp[\\/]/
const PICTURE = /\.(?:gif|jpe?g|pdf|png|webp)$/i
const PYTHON_FILE = /\.py$/i
const STDLIB_MODULES = new Set(
	("abc array ast bisect calendar code codecs collections configparser copy copyreg csv dataclasses decimal dis email enum "
		+ "fractions functools gettext glob hashlib heapq html http inspect io itertools json locale logging math numbers "
		+ "operator parser pathlib pickle platform pprint profile queue random re secrets select shlex shutil signal site "
		+ "socket stat statistics string struct subprocess symbol tempfile test textwrap threading time timeit token tokenize "
		+ "trace traceback types typing unittest uuid warnings wave xml zipfile").split(" ")
)
/**
 * @param {string} input
 * @param {string} [project] the project folder, whose `.claude/agents/part.md` makes an Agent call name its type
 * @returns {string}
 */
export function answer(input, project) {
	/**
	 * @type {{
	 *   agent_id?: string,
	 *   cwd?: string,
	 *   tool_input?: { file_path?: unknown, model?: unknown, path?: unknown, run_in_background?: unknown, subagent_type?: unknown },
	 *   tool_name?: string
	 * }}
	 */
	let hook
	try {
		hook = JSON.parse(input)
	} catch {
		return ""
	}
	const tool = hook.tool_input ?? {}
	const name = hook.tool_name
	if (hook.agent_id && (name == "Read" || name == "Grep")) {
		return worktree_copy(
			name == "Read" ? tool.file_path : tool.path,
			hook.cwd ?? project,
			leaves_out_copies(project)
		)
	}
	if (name == "Agent" || name == "Task") {
		if (!tool.model && tool.subagent_type != "fork") {
			return deny(
				"Agent call without a model: name the cheapest model that does the unit well (models.md)."
			)
		}
		if (!tool.subagent_type && project && existsSync(join(project, ".claude", "agents", "part.md"))) {
			return deny(
				"Agent call without subagent_type: name subagent_type \"part\" (general-purpose only for a tool part lacks) (models.md)."
			)
		}
		return tool.run_in_background === true
			? deny("Subagents run in the foreground: set run_in_background to false (models.md).")
			: ""
	}
	return name == "Write" && typeof tool.file_path == "string" && shadows_module(tool.file_path)
		? deny(
			"A scratch script named like a Python standard library module is refused: Python puts the script's folder first on the path, so the next script there imports it and fails. Pick another name."
		)
		: ""
}
/**
 * @param {string} reason
 * @returns {string}
 */
function deny(reason) {
	return JSON.stringify(
		{
			hookSpecificOutput: {
				hookEventName: "PreToolUse",
				permissionDecision: "deny",
				permissionDecisionReason: reason
			}
		}
	)
}
/**
 * @param {string} path
 * @returns {boolean} whether writing it creates a `.tmp/` Python file that hides a standard module
 */
function shadows_module(path) {
	return TMP_FOLDER.test(path) && PYTHON_FILE.test(path)
		&& STDLIB_MODULES.has(
			basename(path).replace(PYTHON_FILE, "")
				.toLowerCase()
		)
		&& !existsSync(path)
}
/**
 * @param {string | undefined} project
 * @returns {boolean}
 */
function leaves_out_copies(project) {
	try {
		/** @type {{ claudeMdExcludes?: string[] }} */
		const settings = JSON.parse(readFileSync(join(project ?? ".", ".claude", "settings.json"), "utf8"))
		return settings.claudeMdExcludes?.includes(COPIES) ?? false
	} catch {
		return false
	}
}
/**
 * @param {unknown} path
 * @param {string | undefined} folder
 * @param {boolean} readable whether the settings leave a worktree's own `CLAUDE.md` and rules out
 * @returns {string}
 */
function worktree_copy(path, folder, readable) {
	if (readable || typeof path != "string" || !path) {
		return ""
	}
	const full = resolve(folder ?? ".", path)
	const match = WORKTREE_COPY.exec(full)
	if (!match) {
		return ""
	}
	const main = `${match[1]}${match[2]}`
	if (!existsSync(full) || !existsSync(main)) {
		return ""
	}
	if (statSync(full).isDirectory() || !readFileSync(full).equals(readFileSync(main))) {
		return PICTURE.test(full)
			? ""
			: deny(
				"A Read or Grep under .tmp/wt/ loads every rule a second time: take this worktree's own text by `git diff` or `git grep -n` run in it, and edit it by `node .claude/scripts/edit_files.js --in .tmp/wt/<name>`."
			)
	}
	return deny(
		`This worktree file is identical to the main tree's: use ${main.replaceAll("\\", "/")} instead (a path under .tmp/wt/ loads its rules a second time).`
	)
}
if (process.argv[1] && import.meta.url == pathToFileURL(process.argv[1]).href) {
	// this script runs as <project>/.claude/scripts/delegate_guard.js
	const output = answer(readFileSync(0, "utf8"), join(dirname(process.argv[1]), "..", ".."))
	if (output) {
		process.stdout.write(`${output}\n`)
	}
}