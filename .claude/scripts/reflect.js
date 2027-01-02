import { readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
/** @import { Entry } from "./reflect_types.js" */
const TMP_PATH = /[\\/]\.tmp[\\/]/
/**
 * @param {string} path
 * @param {number} since
 * @returns {boolean}
 */
function changed_since(path, since) {
	try {
		return statSync(path).mtimeMs > since
	} catch {
		return false
	}
}
const BACKSLASH = /\\/g
const FAILED_FIXES = 3
const MANY_FAILURES = 5
const TSC_RUN = /\btsc\b/
const TEST_RUN = /\bvitest\b/
const TEST_OUTPUT = /AssertionError|Test Files|\bFAIL\b|expected .* to /
const CARGO_RUN = /\bcargo\s+test\b|\brustfmt\b.*--check/
const CARGO_OUTPUT = /panicked at|test result: FAILED|Diff in /
const LINT_RUN = /\beslint\b/
const UNITTEST_RUN = /\s-m\s+unittest\b/
const UNITTEST_OUTPUT = /Ran \d+ tests? in /
const EXIT_ONE = /^Exit code 1\b/
const EXIT_SEVEN = /^Exit code 7\b/
const CHERRY_PICK = /\bgit\s+(?:-C\s+(?:"[^"]*"|\S+)\s+)?cherry-pick\b/
const PICK_CONFLICT = /\bCONFLICT \(|\bcould not apply [0-9a-f]+/
const LOCAL_CURL = /\bcurl\b.*(?<![\w.-])(?:localhost|127\.0\.0\.1)(?![\w.-])/
const ANSWERS_NO = /\bartxe\s+engine_has\b|\bmerge-base\s+(?:\S+\s+)*?--is-ancestor\b/
const CHECK_RUN = /\btools[\\/]check[\\/][\w.-]+\.js\b/
const NODE_CRASH = /\bNode\.js v\d/
const FAILED_TESTS = /\bFailed Tests \d/
const HOOK_REFUSAL = /^PreToolUse:\w+ hook error:/
const CAP_REFUSAL = /^(?:<tool_use_error>)?Concurrent subagent limit reached/
const FEEDBACK = /^Stop hook feedback:/
const CLAIM_RUN = /todo_claims\.js\s+claim\b/
const SLOT_RUN = /todo_claims\.js\s+(?:\S+\s+)*?run\b/
const EXIT_AGAIN = /^Exit code 75\b/
const LOCK_HELD = /claims lock \S+ stayed held/
const SPIKE_RUN = /(?:^|[\s"'\\/._-])spike[\w.-]*\.js\b/i
const PROBE_RUN = /(?:^|[\s"'\\/._-])probe[\w.-]*\.(?:test\.)?js\b/i
const LINE_BREAK = /\r?\n/
const MAX_LISTED = 10
const EDITS = new Set([ "Edit", "NotebookEdit", "Write" ])
const READ_ONLY_TYPES = new Set([ "Explore", "Plan", "claude-code-guide", "web-fetch" ])
const TOOLS_LINE = /^tools:(.*)$/m
const WRITING_TOOL = /\b(?:Edit|Write)\b/
/**
 * @param {string} input
 * @param {string} [project]
 * @returns {string}
 */
export function answer(input, project) {
	/** @type {Entry} */
	let hook
	try {
		hook = JSON.parse(input)
	} catch {
		return ""
	}
	if (hook["stop_hook_active"]) {
		return ""
	}
	const subagent = hook["hook_event_name"] == "SubagentStop"
	if (subagent && read_only(hook["agent_type"], project ?? process.env["CLAUDE_PROJECT_DIR"] ?? hook["cwd"])) {
		return ""
	}
	const path = (subagent ? hook["agent_transcript_path"] : hook["transcript_path"]) ?? ""
	let text
	try {
		text = readFileSync(path, "utf8")
	} catch {
		return ""
	}
	const all = findings(parse(text))
	if (all.length == 0) {
		return ""
	}
	const listed = all.slice(0, MAX_LISTED).map(line => `- ${line}`)
	if (all.length > MAX_LISTED) {
		listed.push(`- and ${all.length - MAX_LISTED} more`)
	}
	const notes = "complain of it (`node .claude/scripts/complain.js <file, rule, command or tool> <what it cost, what would have spared it>`), adding no rule. Do not redo or undo work for this, and read nothing for it."
	const reason = subagent
		? `Token waste in this turn:\n${listed.join("\n")}\nBefore you stop, repeat your whole report unchanged as your final message, since only your last message reaches the main session, and add no reflection to it. Only when the set-up led you into this waste, ${notes}`
		: `Token waste in this turn:\n${listed.join("\n")}\nBefore you stop, in your reply to the owner, at most one sentence: the rule this broke (models.md, shell.md, verify.md, todo.md). A reflection is lost when the session ends, so when you did it by following a rule, or no rule covers it, ${notes}`
	return JSON.stringify({ decision: "block", reason })
}
/**
 * @param {Entry[]} entries
 * @returns {string[]}
 */
export function findings(entries) {
	let from = 0
	entries.forEach(
		(entry, index) => {
			if (entry["type"] == "system" && entry["subtype"] == "compact_boundary") {
				from = index + 1
			}
		}
	)
	const segment = entries.slice(from)
	let turn = 0
	segment.forEach(
		(entry, index) => {
			if (is_prompt(entry) || is_feedback(entry)) {
				turn = index
			}
		}
	)
	/** @type {Map<string, { entry: Entry, part: Entry }>} */
	const results = new Map()
	for (const entry of segment) {
		if (entry["type"] == "user") {
			for (const part of parts(entry)) {
				if (part["type"] == "tool_result") {
					results.set(part["tool_use_id"] ?? "", { entry, part })
				}
			}
		}
	}
	/** @type {string[]} */
	const found = []
	/** @type {Map<string, Map<string, number>>} */
	const reads = new Map()
	/** @type {Map<string, { count: number, edits: number, first: number }>} */
	const errored = new Map()
	/** @type {Map<string, Entry[]>} */
	const edited = new Map()
	let test_fails = 0
	/** @type {Set<string>} */
	const changed = new Set()
	let edit_count = 0
	let failures = 0
	/** @type {Set<string>} */
	const reported = new Set()
	segment.forEach(
		(entry, index) => {
			if (entry["type"] != "assistant") {
				return
			}
			const in_turn = index >= turn
			for (const part of parts(entry)) {
				if (part["type"] != "tool_use") {
					continue
				}
				const { id = "", input = {}, name = "" } = part
				const result = results.get(id)
				const refusal = result?.part["is_error"] ? result_text(result.part).trimStart() : ""
				const refused = HOOK_REFUSAL.test(refusal) || CAP_REFUSAL.test(refusal)
				if (name == "Agent" || name == "Task") {
					reads.clear()
				}
				if (EDITS.has(name)) {
					const edited_path = normal(input.file_path ?? input.notebook_path)
					reads.delete(edited_path)
					changed.add(edited_path)
				}
				if (name == "Read") {
					const path = normal(input.file_path)
					const range = `${input.offset ?? ""}:${input.limit ?? ""}`
					const file = result?.entry["toolUseResult"]?.type == "text"
						? result.entry["toolUseResult"].file
						: null
					const project = normal(entry["cwd"])
					const outside = project != "" && path != project && !path.startsWith(`${project}/`)
					if (file && !outside) {
						const seen = reads.get(path) ?? new Map()
						const earlier = seen.get(range)
						if (in_turn && earlier !== undefined && !changed_since(path, earlier)) {
							found.push(
								`Read of ${input.file_path} (${range == ":" ? "whole file" : `offset:limit ${range}`}) repeats an earlier read with no change in between: keep what you read in mind, or Grep then read with offset and limit.`
							)
						}
						seen.set(range, Date.parse(entry["timestamp"] ?? ""))
						reads.set(path, seen)
					}
				}
				if (in_turn && EDITS.has(name)) {
					edit_count += 1
				}
				if (in_turn && name == "Edit" && typeof input.old_string == "string" && typeof input.new_string == "string") {
					const path = normal(input.file_path)
					const earlier = edited.get(path) ?? []
					if (
						!reported.has(`undo ${path}`) && !TMP_PATH.test(path) && earlier.some(
							before => before["new_string"] == input.old_string && before["old_string"] == input.new_string && before["fails"] == test_fails
						)
					) {
						reported.add(`undo ${path}`)
						found.push(
							`Edit of ${input.file_path} undid an earlier edit this turn: that change was a guess (verify.md).`
						)
					}
					earlier.push({ ...input, fails: test_fails })
					edited.set(path, earlier)
				}
				if (in_turn && (name == "Bash" || name == "PowerShell") && result?.part["is_error"] && !refused && TEST_RUN.test(String(input.command)) && !slot_again(String(input.command), result.part["content"])) {
					test_fails += 1
				}
				if (in_turn && result?.part["is_error"] && !refused && !((name == "Bash" || name == "PowerShell") && by_design(String(input.command), result.part["content"], changed))) {
					failures += 1
					const key = `${name} ${JSON.stringify(input)}`
					const last = errored.get(key)
					if (last != null && last.edits == edit_count && !reported.has(key)) {
						reported.add(key)
						found.push(
							`${name} failed again with the same input (${JSON.stringify(input).slice(0, 120)}): change the approach instead of retrying.`
						)
					}
					const count = (last?.count ?? 0) + 1
					errored.set(key, { count, edits: edit_count, first: last?.first ?? edit_count })
					if (
						count >= FAILED_FIXES && (name == "Bash" || name == "PowerShell") && edit_count > (last?.first ?? edit_count) && !reported.has(`fix ${key}`)
					) {
						reported.add(`fix ${key}`)
						found.push(
							`${name} \`${String(input.command).slice(0, 120)}\` failed ${count} times with edits between: two failed fixes; measure the cause before the next try (verify.md).`
						)
					}
				}
			}
		}
	)
	if (failures >= MANY_FAILURES) {
		found.push(
			`${failures} tool calls failed this turn: stop trying variants and find the cause first (verify.md).`
		)
	}
	return found
}
/**
 * @param {Entry} entry
 * @returns {boolean}
 */
function is_feedback(entry) {
	return entry["type"] == "user" && Boolean(entry["isMeta"]) && FEEDBACK.test(text_of(entry))
}
/**
 * @param {Entry} entry
 * @returns {boolean}
 */
function is_prompt(entry) {
	if (entry["type"] != "user" || entry["isMeta"]) {
		return false
	}
	const content = entry["message"]?.content
	if (typeof content == "string") {
		return true
	}
	const all = parts(entry)
	return all.some(part => part["type"] == "text") && !all.some(part => part["type"] == "tool_result")
}
/**
 * @param {unknown} path
 * @returns {string}
 */
function normal(path) {
	return String(path ?? "").replace(BACKSLASH, "/")
		.toLowerCase()
}
/**
 * @param {string} text
 * @returns {Entry[]}
 */
function parse(text) {
	/** @type {Entry[]} */
	const entries = []
	for (const line of text.split(LINE_BREAK)) {
		try {
			const entry = JSON.parse(line)
			if (entry && typeof entry == "object") {
				entries.push(entry)
			}
		} catch {
			// a bad line is skipped
		}
	}
	return entries
}
/**
 * @param {Entry} entry
 * @returns {Entry[]}
 */
function parts(entry) {
	const content = entry["message"]?.content
	return Array.isArray(content) ? content : []
}
/**
 * @param {string | undefined} agent_type
 * @param {string | undefined} project
 * @returns {boolean}
 */
function read_only(agent_type, project) {
	if (!agent_type) {
		return false
	}
	if (READ_ONLY_TYPES.has(agent_type)) {
		return true
	}
	if (!project) {
		return false
	}
	try {
		const file = readFileSync(join(project, ".claude", "agents", `${agent_type}.md`), "utf8")
		const tools = TOOLS_LINE.exec(file)
		return tools != null && !WRITING_TOOL.test(tools[1] ?? "")
	} catch {
		return false
	}
}
/**
 * @param {Entry} part
 * @returns {string}
 */
function result_text(part) {
	const { content } = part
	if (typeof content == "string") {
		return content
	}
	return Array.isArray(content)
		? content.map(item => typeof item?.text == "string" ? item.text : "").join("")
		: ""
}
/**
 * @param {Entry} entry
 * @returns {string}
 */
function text_of(entry) {
	const content = entry["message"]?.content
	return typeof content == "string"
		? content
		: parts(entry).map(part => String(part["text"] ?? ""))
			.join("")
}
if (process.argv[1] && import.meta.url == pathToFileURL(process.argv[1]).href) {
	const output = answer(readFileSync(0, "utf8"))
	if (output) {
		process.stdout.write(`${output}\n`)
	}
}
/**
 * @param {string} command
 * @param {unknown} content
 * @param {Set<string>} changed
 * @returns {boolean}
 */
function by_design(command, content, changed) {
	if (slot_again(command, content) || PROBE_RUN.test(command) || CLAIM_RUN.test(command) || SPIKE_RUN.test(command)) {
		return true
	}
	const text = typeof content == "string" ? content : JSON.stringify(content ?? "")
	if (CHERRY_PICK.test(command) && PICK_CONFLICT.test(text)) {
		return true
	}
	if (LOCAL_CURL.test(command) && EXIT_SEVEN.test(text.trimStart())) {
		return true
	}
	if ((LINT_RUN.test(command) || ANSWERS_NO.test(command)) && EXIT_ONE.test(text.trimStart())) {
		return true
	}
	if (FAILED_TESTS.test(text) || (CHECK_RUN.test(command) && EXIT_ONE.test(text.trimStart()) && !NODE_CRASH.test(text))) {
		return true
	}
	if (TSC_RUN.test(command)) {
		const lowered = text.replace(BACKSLASH, "/").toLowerCase()
		return ![ ...changed ].some(
			path => lowered.includes(
				path.split("/").slice(-2)
					.join("/")
			)
		)
	}
	if (CARGO_RUN.test(command) && CARGO_OUTPUT.test(text)) {
		return true
	}
	if (UNITTEST_RUN.test(command) && UNITTEST_OUTPUT.test(text)) {
		return true
	}
	return TEST_RUN.test(command) && TEST_OUTPUT.test(text)
}
/**
 * @param {string} command
 * @param {unknown} content
 * @returns {boolean}
 */
function slot_again(command, content) {
	const text = typeof content == "string" ? content : JSON.stringify(content ?? "")
	return EXIT_AGAIN.test(text.trimStart()) || SLOT_RUN.test(command) && LOCK_HELD.test(text)
}