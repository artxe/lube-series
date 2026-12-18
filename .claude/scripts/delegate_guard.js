import {
	closeSync,
	existsSync,
	fstatSync,
	openSync,
	readFileSync,
	readSync
} from "node:fs"
import { basename, dirname, join } from "node:path"
import { pathToFileURL } from "node:url"
const FLOOR_MAIN = 70000
const ROOM_MAIN = 40000
const FLOOR_PARTS = 80000
const ROOM_PARTS = 50000
const PART_EXEMPT = /^(Full check|Notes for \.claude)/
const LIMIT_STOP = 120000
const LIMIT_HARD = 150000
const TAIL_BYTES = 262144
const EXPLORE = new Set(
	[
		"Read",
		"Grep",
		"Glob",
		"Agent",
		"Task",
		"WebFetch",
		"WebSearch"
	]
)
const GIT_COMMAND = /^(git |node \.tmp\/in\.js \S+ git )/
const MAX_LINES = 4
const TODO_FILE = /^TODO.*\.md$/i
const TMP_FOLDER = /(^|[\\/])\.tmp[\\/]/
/**
 * @param {string} input the hook's JSON from stdin
 * @returns {string} the hook's answer, empty when the call may go ahead
 */
export function answer(input) {
	/**
	 * @type {{
	 *   agent_id?: string,
	 *   session_id?: string,
	 *   tool_input?: {
	 *     command?: unknown,
	 *     content?: unknown,
	 *     description?: unknown,
	 *     file_path?: unknown,
	 *     model?: unknown,
	 *     new_source?: unknown,
	 *     new_string?: unknown,
	 *     notebook_path?: unknown,
	 *     run_in_background?: unknown,
	 *     subagent_type?: unknown
	 *   },
	 *   tool_name?: string,
	 *   transcript_path?: string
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
	if (hook.agent_id) {
		const stop = subagent_stop(hook)
		if (stop) {
			return stop
		}
	}
	if (name == "Agent" || name == "Task") {
		if (!tool.model && tool.subagent_type != "fork") {
			return deny(
				"Agent call without a model: name the cheapest model that does the part well (models.md)."
			)
		}
		if (tool.run_in_background === true) {
			return deny(
				"Subagents run in the foreground: set run_in_background to false (models.md)."
			)
		}
		if (!hook.agent_id && !PART_EXEMPT.test(String(tool.description ?? ""))) {
			const size = context_size(hook.transcript_path)
			const start = start_size(hook.transcript_path)
			const limit = Math.max(FLOOR_PARTS, start + ROOM_PARTS)
			if (size > limit) {
				return deny(
					`Context is ${size} tokens (past ${limit}: start ${start} + ${ROOM_PARTS}, ${FLOOR_PARTS} at least): the main session starts no new part, follow-ups included; commit what works, write what is left into TODO.md (edit it yourself: TODO*.md and .tmp/ edits stay open at any size) and end with the bold **new TODO** line; only a part described "Full check ..." or "Notes for .claude ..." still runs (models.md).`
				)
			}
		}
		return ""
	}
	if (hook.agent_id || (name != "Edit" && name != "Write" && name != "NotebookEdit")) {
		return ""
	}
	const path = name == "NotebookEdit" ? tool.notebook_path : tool.file_path
	if (typeof path == "string" && (TODO_FILE.test(basename(path)) || TMP_FOLDER.test(path))) {
		return ""
	}
	const size = context_size(hook.transcript_path)
	const limit = Math.max(
		FLOOR_MAIN,
		start_size(hook.transcript_path) + ROOM_MAIN
	)
	if (size > limit) {
		return deny(
			`Context is ${size} tokens (past ${limit}: start ${start_size(hook.transcript_path)} + ${ROOM_MAIN}, ${FLOOR_MAIN} at least): the main session edits nothing itself now; hand this edit to a haiku subagent with the exact file, old and new text (models.md).`
		)
	}
	const big = name == "Edit"
		? line_count(tool.new_string) > MAX_LINES
		: name == "NotebookEdit"
			? line_count(tool.new_source) > MAX_LINES
			: line_count(tool.content) > MAX_LINES || (typeof path == "string" && existsSync(path))
	if (big) {
		return deny(
			"The main session edits itself only a change of a line or two; hand this settled change to a subagent (haiku with exact text, sonnet when it needs choices) (models.md)."
		)
	}
	return ""
}
/**
 * @param {string | undefined} path
 * @returns {number} the prompt size of the transcript's last assistant turn, -1 when unknown
 */
function context_size(path) {
	if (!path) {
		return -1
	}
	try {
		const lines = read_tail(path).split("\n")
		for (let index = lines.length - 1; index >= 0; index--) {
			const text = lines[index] ?? ""
			if (!text.includes("\"usage\"")) {
				continue
			}
			try {
				const entry = JSON.parse(text)
				const usage = entry.type == "assistant" ? entry.message?.usage : null
				if (usage) {
					return (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0)
				}
			} catch {
				continue
			}
		}
	} catch {
		return -1
	}
	return -1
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
 * @param {unknown} text
 * @returns {number}
 */
function line_count(text) {
	return typeof text == "string" ? text.split("\n").length : 0
}
/**
 * @param {string} path
 * @returns {string} the last 256 KB of the file
 */
function read_tail(path) {
	const fd = openSync(path, "r")
	try {
		const length = fstatSync(fd).size
		const start = Math.max(0, length - TAIL_BYTES)
		const buffer = Buffer.alloc(length - start)
		readSync(fd, buffer, 0, buffer.length, start)
		return buffer.toString("utf8")
	} finally {
		closeSync(fd)
	}
}
/**
 * @param {string | undefined} path
 * @returns {number} the prompt size of the transcript's first assistant turn, -1 when unknown
 */
function start_size(path) {
	if (!path) {
		return -1
	}
	try {
		const fd = openSync(path, "r")
		let text
		try {
			const buffer = Buffer.alloc(
				Math.min(TAIL_BYTES, fstatSync(fd).size)
			)
			readSync(fd, buffer, 0, buffer.length, 0)
			text = buffer.toString("utf8")
		} finally {
			closeSync(fd)
		}
		for (const line of text.split("\n")) {
			if (!line.includes("\"usage\"")) {
				continue
			}
			try {
				const entry = JSON.parse(line)
				const usage = entry.type == "assistant" ? entry.message?.usage : null
				if (usage) {
					return (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0)
				}
			} catch {
				continue
			}
		}
	} catch {
		return -1
	}
	return -1
}
/**
 * @param {number} size
 * @param {string} rest
 * @returns {string}
 */
function stop_message(size, rest) {
	return `This part passed the stop line (context ${size} tokens, line ${LIMIT_STOP}): finish the step in hand, commit what works, write what is done and what comes next into its TODO.md item, report and stop; ${rest}.`
}
/**
 * @param {{
 *   agent_id?: string,
 *   session_id?: string,
 *   tool_input?: { command?: unknown, file_path?: unknown },
 *   tool_name?: string,
 *   transcript_path?: string
 * }} hook
 * @returns {string} a deny answer when the subagent is past a stop line, empty otherwise
 */
function subagent_stop(hook) {
	const path = hook.transcript_path
	if (!path || !hook.agent_id) {
		return ""
	}
	const file = basename(path).startsWith("agent-")
		? path
		: join(
			dirname(path),
			hook.session_id ?? basename(path, ".jsonl"),
			"subagents",
			`agent-${hook.agent_id}.jsonl`
		)
	if (!existsSync(file)) {
		return ""
	}
	const size = context_size(file)
	if (size <= LIMIT_STOP) {
		return ""
	}
	const name = hook.tool_name ?? ""
	const tool = hook.tool_input ?? {}
	if (size <= LIMIT_HARD) {
		return EXPLORE.has(name)
			? deny(
				stop_message(size, "no new reading")
			)
			: ""
	}
	if (name == "Bash" || name == "PowerShell") {
		if (typeof tool.command == "string" && GIT_COMMAND.test(tool.command)) {
			return ""
		}
	} else if (name == "Edit" || name == "Write") {
		if (typeof tool.file_path == "string" && basename(tool.file_path) == "TODO.md") {
			return ""
		}
	}
	return deny(
		stop_message(
			size,
			"only the git commit, the TODO.md note and the report are left"
		)
	)
}
if (process.argv[1] && import.meta.url == pathToFileURL(process.argv[1]).href) {
	const output = answer(readFileSync(0, "utf8"))
	if (output) {
		process.stdout.write(`${output}\n`)
	}
}