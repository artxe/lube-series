import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
const COMMAND_START = String.raw`(?:^|[;&|({\n]|\b(?:do|then|else)\b)\s*`
const WAIT = new RegExp(
	`${COMMAND_START}(?:until|while|sleep|Start-Sleep|Wait-Process)(?![\\w./\\\\-])|(?<![\\w./\\\\-])timeout(?:\\.exe)?\\s+/t\\b`,
	"im"
)
const SEPARATOR = /[;&|(){}\n]+/
const EXTENSION = /\.(?:cmd|exe|js|ps1)$/
const TEST_FILE = /\.(?:test|spec)\.[\w]+$/
const HEAVY_CARGO = [
	"build",
	"test",
	"check",
	"clippy",
	"run",
	"bench"
]
const QUOTED = /"(?:[^"\\]|\\.)*"|'[^']*'/g
/**
 * @param {string} input the hook's JSON from stdin
 * @param {string | undefined} [project] the project's folder, `CLAUDE_PROJECT_DIR` by default
 * @returns {string} the hook's answer, empty when the call may go ahead
 */
export function answer(
	input,
	project = process.env["CLAUDE_PROJECT_DIR"]
) {
	/** @type {{ tool_input?: { command?: unknown }, tool_name?: string }} */
	let hook
	try {
		hook = JSON.parse(input)
	} catch {
		return ""
	}
	const command = hook.tool_input?.command
	if (hook.tool_name != "Bash" && hook.tool_name != "PowerShell" || typeof command != "string") {
		return ""
	}
	if (WAIT.test(
		command.replace(QUOTED, "\"\"")
	)) {
		return deny(
			"A command that waits in the shell (until, while, sleep, Start-Sleep, Wait-Process, timeout /t) is refused: a Monitor waits for a condition and a background run notifies when it ends; load the `long-runs` skill (shell.md)."
		)
	}
	if (heavy(
		command.replace(QUOTED, "\"\"")
	)) {
		return deny(
			"A project-wide type check, a test run past one file, a browser test or a native build runs through a slot shared by every session on the PC: `node .claude/scripts/todo_claims.js run <tsc|vitest|browser|wasm> <npx|npm|pnpm|node|cargo> [args...]`, and the same command again on exit 75 (verify.md, `long-runs` skill)."
		)
	}
	if (project) {
		const folder = normal(project).replace(/\/+$/, "")
		const text = normal(command)
		for (let at = text.indexOf(folder); at >= 0; at = text.indexOf(folder, at + 1)) {
			const before = text[at - 1] ?? ""
			const after = text[at + folder.length] ?? ""
			if (!/[\w.:-]/.test(before) && !/[\w.-]/.test(after)) {
				return deny(
					"The command names the project's own absolute path: use a path relative to the project (shell.md)."
				)
			}
		}
	}
	return ""
}
/**
 * @param {string} reason
 * @returns {string} the hook's deny answer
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
 * @param {string} command a command line with its quoted text emptied
 * @returns {boolean} whether any of its commands is a heavy local run outside a slot
 */
function heavy(command) {
	return command.split(SEPARATOR).some(
		part => heavy_words(
			part.trim().split(/\s+/)
				.filter(Boolean)
		)
	)
}
/**
 * @param {string[]} words a command's words, the program first
 * @returns {boolean} whether the command is a heavy local run
 */
function heavy_words(words) {
	const [ first = "", ...rest ] = words
	const program = program_of(first)
	const positional = rest.filter(each => !each.startsWith("-"))
	if (program == "npx") {
		return rest.length > 0 && heavy_words(
			positional.length
				? rest.slice(
					rest.indexOf(positional[0] ?? "")
				)
				: []
		)
	}
	if (program == "tsc" || program == "tsgo" || program == "vue-tsc") {
		return true
	}
	if (program == "vitest" || program == "jest") {
		const given = positional.filter(
			each => each != "run" && each != "watch"
		)
		return given.length != 1 || given[0] == "related" || !TEST_FILE.test(given[0] ?? "")
	}
	if (program == "playwright") {
		return positional[0] == "test"
	}
	if (program == "npm" || program == "pnpm") {
		if (positional[0] == "exec" || positional[0] == "dlx") {
			const after = rest.slice(
				rest.indexOf(positional[0]) + 1
			)
			const tool = after.findIndex(each => !each.startsWith("-"))
			return tool >= 0 && heavy_words(after.slice(tool))
		}
		return positional[0] == "test" || positional[0] == "t" || positional[0] == "run" && /^test/.test(positional[1] ?? "")
	}
	if (program == "cargo") {
		return HEAVY_CARGO.includes(
			positional.find(each => !each.startsWith("+")) ?? ""
		)
	}
	return false
}
/**
 * @param {string} text
 * @returns {string} lower case, forward slashes only, doubled ones joined, `/d/` read as `d:/`
 */
function normal(text) {
	return text.toLowerCase().replace(/\\/g, "/")
		.replace(/\/{2,}/g, "/")
		.replace(
			/(^|[^\w])\/([a-z])\//g,
			"$1$2:/"
		)
}
/**
 * @param {string} token a command word
 * @returns {string} its program name: no folder, lower case, no `.cmd`, `.exe`, `.js` or `.ps1`
 */
function program_of(token) {
	return (token.split(/[\\/]/).pop() ?? "").toLowerCase()
		.replace(EXTENSION, "")
}
if (process.argv[1] && import.meta.url == pathToFileURL(process.argv[1]).href) {
	const output = answer(readFileSync(0, "utf8"))
	if (output) {
		process.stdout.write(`${output}\n`)
	}
}