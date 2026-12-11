import { existsSync, readFileSync } from "node:fs"
import { basename } from "node:path"
import { pathToFileURL } from "node:url"
const LIMIT_MAIN = 70000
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
	 *   tool_input?: {
	 *     content?: unknown,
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
	if (size > LIMIT_MAIN) {
		return deny(
			`Context is ${size} tokens (past ${LIMIT_MAIN}): the main session edits nothing itself now; hand this edit to a haiku subagent with the exact file, old and new text (models.md).`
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
		const lines = readFileSync(path, "utf8").split("\n")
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
if (process.argv[1] && import.meta.url == pathToFileURL(process.argv[1]).href) {
	const output = answer(readFileSync(0, "utf8"))
	if (output) {
		process.stdout.write(`${output}\n`)
	}
}