import { createHash } from "node:crypto"
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, join } from "node:path"
import { pathToFileURL } from "node:url"
const BACKGROUND_OUTPUT = /[\\/]tasks[\\/][^\\/]+\.output$/
const BIG_TODO_RANGE = 4000
const DEFAULT_LIMIT = 2000
const TODO_FILE = /^TODO.*\.md$/
const SHELL_TOKEN = /"(?:\\.|[^"\\])*"|'[^']*'|&&|\|\||[;|&\n<>]|[^\s"';|&<>]+/g
const SEPARATORS = new Set([ "&&", "||", ";", "|", "&", "\n" ])
const WRAPPED = /^(["'])(.*)\1$/s
const SED_QUIET = /^-[a-z]*n/
const PATH_SEPARATOR = /[/\\]/
/**
 * @param {string} input
 * @returns {string}
 */
export function answer(input) {
	/**
	 * @type {{
	 *   agent_id?: string,
	 *   session_id?: string,
	 *   tool_input?: { command?: unknown, file_path?: unknown, limit?: unknown, offset?: unknown }
	 * }}
	 */
	let hook
	try {
		hook = JSON.parse(input)
	} catch {
		return ""
	}
	const { command, file_path: path, limit, offset } = hook.tool_input ?? {}
	if (typeof command == "string") {
		return prints_todo(command)
			? deny(
				"A shell print of a TODO file passes the Read limit. Get one item with `node .claude/scripts/todo_ready.js --item <id>`; for a very long item, have a `.tmp/` script write it wrapped to 700 characters a line to a `.tmp/` file, then Read that."
			)
			: ""
	}
	if (typeof path != "string") {
		return ""
	}
	if (!TODO_FILE.test(basename(path))) {
		const reader = [ hook.session_id, hook.agent_id, path, offset, limit ]
		return BACKGROUND_OUTPUT.test(path) && hook.session_id && read_before(reader, path)
			? deny(
				`${path} has not changed since you read this part of it: use what that Read showed, or Grep it for a line.`
			)
			: ""
	}
	let text
	try {
		text = readFileSync(path, "utf8")
	} catch {
		return ""
	}
	const lines = text.split("\n")
	const start = typeof offset == "number" && offset > 1 ? offset - 1 : 0
	const count = typeof limit == "number" && limit > 0 ? limit : DEFAULT_LIMIT
	const range = lines.slice(start, start + count)
	const size = range.join("\n").length
	return size <= BIG_TODO_RANGE
		? ""
		: deny(
			`${path} has ${lines.length} lines, ${text.length} characters. Run the level check its head names, if any; otherwise \`node .claude/scripts/todo_ready.js\` for the ready items, and Grep for the ids you need. Then Read only those lines with offset and limit. This range is ${range.length} lines, ${size} characters (limit ${BIG_TODO_RANGE}): one item is one line, so Grep \`-n\` its id, then Read with offset at its line and limit: 1.`
		)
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
 * @param {string} command
 * @returns {boolean}
 */
function prints_todo(command) {
	/** @type {string[][]} */
	const parts = [ [] ]
	let redirected = false
	for (const [ token ] of command.matchAll(SHELL_TOKEN)) {
		if (SEPARATORS.has(token)) {
			parts.push([])
		} else if (token != ">" && token != "<" && !redirected) {
			parts.at(-1)?.push(token.replace(WRAPPED, "$2"))
		}
		redirected = token == ">"
	}
	return parts.some(
		([ program, ...rest ]) => (program == "cat" || program == "head" || program == "sed" && rest.some(word => SED_QUIET.test(word)))
			&& rest.some(word => TODO_FILE.test(word.split(PATH_SEPARATOR).at(-1) ?? ""))
	)
}
/**
 * @param {unknown[]} reader who reads which part of the file
 * @param {string} path
 * @returns {boolean} whether this reader was shown the file as it is now; records that it now is
 */
function read_before(reader, path) {
	try {
		const { mtimeMs, size } = statSync(path)
		const state = `${mtimeMs}:${size}`
		const folder = join(tmpdir(), "claude-read-guard")
		const record = join(
			folder,
			createHash("sha1").update(JSON.stringify(reader))
				.digest("hex")
		)
		mkdirSync(folder, { recursive: true })
		let last = ""
		try {
			last = readFileSync(record, "utf8")
		} catch {
			last = ""
		}
		writeFileSync(record, state)
		return last == state
	} catch {
		return false
	}
}
if (process.argv[1] && import.meta.url == pathToFileURL(process.argv[1]).href) {
	const output = answer(readFileSync(0, "utf8"))
	if (output) {
		process.stdout.write(`${output}\n`)
	}
}