import { claimed_refusal } from "./claimed_items.js"
import { existsSync, readFileSync, statSync } from "node:fs"
import { resolve } from "node:path"
import { pathToFileURL } from "node:url"
// a project with a batch runner takes a slot for every vitest run and runs no tests on dev
const HAS_BATCH = existsSync(new URL("../../tools/check/test_batch.js", import.meta.url))
const ADDS_TODO = /^(?:\.|-A|--all|-u)$|(?:^|[\\/])TODO\.md$/
const PIPE_OR_REDIRECT = /[|>]/
const PATH_SEPARATOR = /[\\/]/
const TEST_PREFIX = /^test/
const TRAILING_SLASHES = /\/+$/
const WHITESPACE = /\s+/
const COMMAND_START = String.raw`(?:^|[;&|({\n]|\b(?:do|then|else)\b)\s*`
const WAIT = new RegExp(
	`${COMMAND_START}(?:until|while(?!\\s+(?:IFS=\\S*\\s+)?read\\b)|sleep|Start-Sleep|Wait-Process)(?![\\w./\\\\-])|(?<![\\w./\\\\-])timeout(?:\\.exe)?\\s+/t\\b`,
	"im"
)
const SEPARATOR = /[;&|(){}\n]+/
// `a/{b,c}.js` is one word, not a block
const BRACE_LIST = /\{[^{}\s;&|()]*,[^{}\s;&|()]*\}/g
const SCRATCH = /^(?:[^$`]*\/)?\.tmp\/(?!.*\.\.)[^$`]*$/
const GLOB_OPENER = /^[{*]/
const GLOB_MAGIC = /[*{?[]/
const EXTENSION = /\.(?:cjs|cmd|exe|js|mjs|ps1)$/
const TEST_FILE = /\.(?:test|spec)\.[\w]+$/
const HEAVY_CARGO = [ "build", "b", "test", "t", "check", "c", "clippy", "run", "r", "bench" ]
const HEAVY_TOOLS = [ "vitest", "tsc", "tsgo", "vue-tsc", "jest", "eslint", "playwright" ]
const PACKAGE_VALUE_FLAGS = [ "-C", "--dir", "--prefix", "--filter", "-F" ]
const NODE_MODULES = /(?:^|[\\/])node_modules[\\/]/
// a here-document's body is data, not commands
const HERE_DOCUMENT = /(<<-?\s*(["']?)(\w+)\2[^\n]*)\n(?:[\s\S]*?\n)??[ \t]*\3(?=\n|$)/g
const REDIRECTION = /(?:\d|&)?>{1,2}(?:&\d|\s*[^\s;&|()<>]+)/g
const QUOTED = /"(?:[^"\\]|\\.)*"|'[^']*'/g
// a shorter tool timeout moves a queued run to the background, where a part cannot wait for it
const RUN_TIMEOUT_MS = 600000
const LINT_VALUE_FLAGS = [
	"-c",
	"--config",
	"-f",
	"--format",
	"--max-warnings",
	"--rule",
	"--ext",
	"--cache-location",
	"--cache-file",
	"-o",
	"--output-file",
	"--ignore-pattern",
	"--plugin",
	"--parser",
	"--global"
]
const LINT_INFO_FLAGS = [
	"--version",
	"-v",
	"--help",
	"-h",
	"--init",
	"--env-info",
	"--stdin",
	"--print-config",
	"--inspect-config"
]
const LINT_SCRIPTS = [ "lint", "lint:fix" ]
const FILE_NAME = /[^\\/]\.\w+$/
const SHELL_WORD = /(?:"(?:[^"\\]|\\.)*"|'[^']*'|\\[\s\S]|[^\s;&|()\n"'\\])+|[;&|()\n]+/g
const COMMAND_END = /^[;&|()\n]/
const WRAPPED = /^(["'])(.*)\1$/s
const PLACEHOLDER = /\uE000(\d+)\uE001/g
const FIND_RUNS = [ "-exec", "-execdir", "-ok", "-okdir" ]
const FIND_ENDS = [ "+", "\\;", "';'", "\";\"" ]
const XARGS_TAKES_NEXT = [ "-I", "-n", "-P", "-L", "-d", "-s", "-a" ]
const BEFORE_PROGRAM = [ "{", "do", "then", "else" ]
const SED_IN_PLACE = /^(?:-[nrEsuz]*i|--in-place(?:=|$))/
const SED_TAKES_NEXT = /^(?:-[nrEsuz]*[efl]|--expression|--file)$/
const PERL_IN_PLACE = /^-[acnpsStTwWX0-9l]*i/
const PERL_TAKES_NEXT = /^-[acnpsStTwWX0-9l]*[eE]$/
const MERGE_QUIET = [ "--no-stat", "-n", "-q", "--quiet", "--abort", "--continue", "--quit" ]
const LOG_FILES = /^--(?:name-only|stat)(?:=|$)/
const LOG_LIMIT = /^(?:-n\d*|-\d+|--max-count(?:=.*)?)$/
const GREP_SHORT = /^(?:-[a-zA-Z]*[lLc]|--(?:count|files-with-matches|files-without-match|name-only)$)/
const GREP_TAKES_NEXT = [ "-e", "-f", "-A", "-B", "-C", "--max-depth" ]
const LS_NARROWS = [ "-o", "--others", "-m", "--modified", "-d", "--deleted", "-u", "--unmerged" ]
const CARGO_QUIET = [ "-q", "--quiet" ]
// the forms of a cargo test that the verify and brief skills give without -q
const CARGO_TEST_NAMED = [ "--workspace", "--no-run", "--lib", "--config" ]
/**
 * @param {string[]} words
 * @returns {boolean} whether the words stage TODO.md
 */
function adds_todo(words) {
	const call = git_call(words, ".")
	return call?.sub == "add" && call.args.some(each => ADDS_TODO.test(each))
}
/**
 * @param {string} input
 * @param {string | undefined} [project]
 * @returns {string}
 */
export function answer(input, project = process.env["CLAUDE_PROJECT_DIR"]) {
	/**
	 * @type {{
	 *   agent_id?: string,
	 *   cwd?: string,
	 *   tool_input?: { command?: unknown, path?: unknown, pattern?: unknown, timeout?: unknown },
	 *   tool_name?: string
	 * }}
	 */
	let hook
	try {
		hook = JSON.parse(input)
	} catch {
		return ""
	}
	if (hook.tool_name == "Glob" && !hook.tool_input?.path && lists_everything(String(hook.tool_input?.pattern ?? ""))) {
		return deny(
			"This lists node_modules/ and every copy under .tmp/: give a folder in the pattern, or a `path`."
		)
	}
	const given = hook.tool_input?.command
	if (hook.tool_name != "Bash" && hook.tool_name != "PowerShell" || typeof given != "string") {
		return ""
	}
	const command = given.replace(HERE_DOCUMENT, "$1")
	const unquoted = command.replace(QUOTED, "\"\"")
	if (WAIT.test(unquoted)) {
		return deny(
			"A command that waits in the shell (until, while, sleep, Start-Sleep, Wait-Process, timeout /t) is refused: a Monitor waits for a condition and a background run notifies when it ends; load the `long-runs` skill (shell.md)."
		)
	}
	const segments = segments_of(command)
	const filtered = PIPE_OR_REDIRECT.test(unquoted)
	for (const words of segments) {
		const reason = tool_refusal(tool_words(words), Boolean(hook.agent_id) && !filtered)
		if (reason) {
			return deny(reason)
		}
	}
	if (segments.some(heavy_words)) {
		return deny(
			`A project-wide type check or lint, ${HAS_BATCH ? "a vitest run, another" : "a"} test run past one file, a browser test or a native build runs through a slot shared by every session on the PC: \`node .claude/scripts/todo_claims.js run <tsc|lint|vitest|browser|wasm> <npx|npm|pnpm|node|cargo> [args...]\` (\`cargo\` for a cargo test of one filter), and the same command again on exit 75 (verify.md, \`long-runs\` skill).${HAS_BATCH ? " `dev` runs no tests: the slot refuses test files off a test tree, but one Node test file with --repro to reproduce a bug." : ""}`
		)
	}
	const timeout = Number(hook.tool_input?.timeout) || 0
	if (hook.agent_id && timeout < RUN_TIMEOUT_MS && segments.some(queues)) {
		return deny(
			`A subagent's todo_claims.js run takes the tool's timeout ${RUN_TIMEOUT_MS}: a queued run moves to the background at a shorter one (and none counts as shorter). Repeat the call with timeout ${RUN_TIMEOUT_MS}.`
		)
	}
	const started = hook.cwd || project || process.cwd()
	const added = segments.some(adds_todo)
	for (const words of segments) {
		const reason = git_refusal(words)
			|| commit_refusal(words, started, added)
			|| (filtered ? "" : output_refusal(words, started))
		if (reason) {
			return deny(reason)
		}
	}
	if (words_of(command).some(edits_in_place)) {
		return deny(
			"An in-place edit by sed -i or perl -pi is refused: change the file with Edit, or many files by a script after loading the `patch-script` skill (shell.md)."
		)
	}
	return ""
}
/**
 * @param {string[]} words
 * @param {string} folder
 * @param {boolean} added
 * @returns {string} why a commit rewriting a claimed item is refused, or nothing
 */
function commit_refusal(words, folder, added) {
	const call = git_call(words, folder)
	return call?.sub == "commit" ? claimed_refusal(call.args, call.cwd, added) : ""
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
 * @param {string[]} words
 * @returns {boolean}
 */
function edits_in_place(words) {
	const start = words.findIndex(each => !BEFORE_PROGRAM.includes(each))
	const [ first = "", ...rest ] = words.slice(Math.max(start, 0))
	const program = program_of(first)
	if (program == "node" && program_of(rest[0] ?? "") == "in") {
		return edits_in_place(rest.slice(2))
	}
	if (program == "find") {
		return rest.some(
			(each, at) => {
				if (!FIND_RUNS.includes(each)) {
					return false
				}
				const inner = rest.slice(at + 1)
				const end = inner.findIndex(word => FIND_ENDS.includes(word))
				return edits_in_place(end < 0 ? inner : inner.slice(0, end))
			}
		)
	}
	if (program == "xargs") {
		let at = 0
		while (rest[at]?.startsWith("-")) {
			at += XARGS_TAKES_NEXT.includes(rest[at] ?? "") ? 2 : 1
		}
		return edits_in_place(rest.slice(at))
	}
	if (program != "sed" && program != "perl") {
		return false
	}
	const sed = program == "sed"
	/** @type {string[]} */
	const operands = []
	let in_place = false
	let given_script = false
	for (let at = 0; at < rest.length; at += 1) {
		const word = (rest[at] ?? "").replace(WRAPPED, "$2")
		if (word == "--" || !sed && !word.startsWith("-")) {
			operands.push(
				...rest.slice(word == "--" ? at + 1 : at).map(each => each.replace(WRAPPED, "$2"))
			)
			break
		}
		if (!word.startsWith("-")) {
			operands.push(word)
		}
		in_place ||= (sed ? SED_IN_PLACE : PERL_IN_PLACE).test(word)
		if ((sed ? SED_TAKES_NEXT : PERL_TAKES_NEXT).test(word)) {
			given_script = true
			at += 1
		}
	}
	const files = sed && !given_script ? operands.slice(1) : operands
	return in_place && !(files.length && files.every(each => SCRATCH.test(each)))
}
/**
 * @param {string[]} words
 * @param {string} folder
 * @returns {{ args: string[], cwd: string, sub: string } | null} the git call's subcommand, its arguments and folder
 */
function git_call(words, folder) {
	const runner = program_of(words[0] ?? "") == "node" && program_of(words[1] ?? "") == "in"
	const [ program = "", ...args ] = runner ? words.slice(3) : words
	if (program_of(program) != "git") {
		return null
	}
	let cwd = runner ? resolve(folder, ".tmp/wt", words[2] ?? "") : folder
	let at = 0
	while (args[at]?.startsWith("-")) {
		if (args[at] == "-C") {
			cwd = resolve(cwd, args[at + 1] ?? "")
		}
		at += args[at] == "-C" || args[at] == "-c" ? 2 : 1
	}
	return { args: args.slice(at + 1), cwd, sub: args[at] ?? "" }
}
/**
 * @param {string[]} words
 * @returns {string} why the git call is refused, or nothing
 */
function git_refusal(words) {
	// the worktree runner: node <path>/in.js <name> git ...
	const runner = program_of(words[0] ?? "") == "node" && program_of(words[1] ?? "") == "in"
	const [ program = "", ...args ] = runner ? words.slice(3) : words
	if (program_of(program) != "git") {
		return ""
	}
	const dashes = args.indexOf("--")
	if (dashes >= 0 && args.slice(dashes + 1).some(each => each.startsWith("-"))) {
		return "git reads an option after -- as a path and prints the whole result: put options before `--`."
	}
	if (runner && args[0] == "status" && args.slice(1).every(each => each.startsWith("-"))) {
		return "git status without a path prints hundreds of files during a merge: `git diff --name-only --diff-filter=U` for conflicts, `git diff main...HEAD --stat` for the branch's changes."
	}
	return ""
}
/**
 * @param {string[]} args the words after `git grep`
 * @returns {string[]} the paths among them
 */
function grep_paths(args) {
	const dashes = args.indexOf("--")
	if (dashes >= 0) {
		return args.slice(dashes + 1)
	}
	const found = args.filter(
		(each, at) => !each.startsWith("-") && !GREP_TAKES_NEXT.includes(args[at - 1] ?? "")
	)
	return args.includes("-e") || args.includes("-f") ? found : found.slice(1)
}
/**
 * @param {string[]} words
 * @returns {boolean}
 */
function heavy_words(words) {
	const [ first = "", ...given_args ] = words
	const program = program_of(first)
	const rest = program == "npm" || program == "npx" || program == "pnpm"
		? given_args.filter(
			(each, index) => !PACKAGE_VALUE_FLAGS.includes(each) && !PACKAGE_VALUE_FLAGS.includes(given_args[index - 1] ?? "")
		)
		: given_args
	const positional = rest.filter(each => !each.startsWith("-"))
	if (program == "node") {
		const script = positional[0] ?? ""
		const after = rest.slice(rest.indexOf(script) + 1)
		if (program_of(script) == "in") {
			return heavy_words(after.slice(1))
		}
		return NODE_MODULES.test(script) && heavy_words([ program_of(script), ...after ])
	}
	if (program == "npx") {
		return rest.length > 0 && heavy_words(
			positional.length
				? rest.slice(rest.indexOf(positional[0] ?? ""))
				: []
		)
	}
	if (program == "tsc" || program == "tsgo" || program == "vue-tsc") {
		return true
	}
	if (program == "vitest" && HAS_BATCH) {
		return true
	}
	if (program == "vitest" || program == "jest") {
		const given = positional.filter(each => each != "run" && each != "watch")
		return given.length != 1 || given[0] == "related" || !TEST_FILE.test(given[0] ?? "")
	}
	if (program == "eslint") {
		return lints_a_folder(rest)
	}
	if (program == "playwright") {
		return positional[0] == "test"
	}
	if (program == "npm" || program == "pnpm") {
		if (program == "pnpm" && HEAVY_TOOLS.includes(positional[0] ?? "")) {
			return heavy_words(rest.slice(rest.indexOf(positional[0] ?? "")))
		}
		if (positional[0] == "exec" || positional[0] == "dlx") {
			const after = rest.slice(rest.indexOf(positional[0]) + 1)
			const tool = after.findIndex(each => !each.startsWith("-"))
			return tool >= 0 && heavy_words(after.slice(tool))
		}
		const script = positional[0] == "run" ? positional[1] ?? "" : positional[0] ?? ""
		return script == "t" || LINT_SCRIPTS.includes(script) || TEST_PREFIX.test(script) && (positional[0] == "run" || script == "test")
	}
	if (program == "cargo") {
		return HEAVY_CARGO.includes(positional.find(each => !each.startsWith("+")) ?? "")
	}
	return false
}
/**
 * @param {string} cwd
 * @param {string} path
 * @returns {boolean}
 */
function is_folder(cwd, path) {
	try {
		return statSync(resolve(cwd, path)).isDirectory()
	} catch {
		return false
	}
}
/**
 * @param {string[]} args
 * @returns {boolean} whether eslint is given the project or a folder
 */
function lints_a_folder(args) {
	const targets = args.filter(
		(each, index) => !each.startsWith("-") && !LINT_VALUE_FLAGS.includes(args[index - 1] ?? "")
	)
	if (targets.length > 0) {
		return targets.some(each => each.includes("*") || !FILE_NAME.test(each))
	}
	return !args.some(each => LINT_INFO_FLAGS.includes(each.split("=")[0] ?? ""))
}
/**
 * @param {string} pattern
 * @returns {boolean} whether a Glob pattern opens with a wildcard and names no folder
 */
function lists_everything(pattern) {
	return GLOB_OPENER.test(pattern) && !pattern.split("/").slice(0, -1)
		.some(each => !GLOB_MAGIC.test(each))
}
/**
 * @param {string[]} words
 * @param {string} folder
 * @returns {string} why a git call that would print thousands of characters is refused, or nothing
 */
function output_refusal(words, folder) {
	const call = git_call(words, folder)
	if (!call) {
		return ""
	}
	const { args, cwd, sub } = call
	if (sub == "merge" && !args.some(each => MERGE_QUIET.includes(each))) {
		return "git merge prints the whole diffstat: add --no-stat."
	}
	if (sub == "log" && args.some(each => LOG_FILES.test(each)) && !args.some(each => LOG_LIMIT.test(each))) {
		return "git log with --name-only or --stat and no limit prints thousands of lines: add -n 20 or a narrower path."
	}
	if (sub == "ls-files" && !args.some(each => LS_NARROWS.includes(each))) {
		const paths = args.filter(each => !each.startsWith("-"))
		if (paths.length && paths.every(each => is_folder(cwd, each))) {
			return "git ls-files of a whole folder prints every file in it: use Glob with a narrow pattern."
		}
	}
	if (sub == "grep" && args.includes("") && !args.some(each => GREP_SHORT.test(each))) {
		return "git grep with an empty pattern prints whole files: search for a name, then print the lines round it (-A, -B)."
	}
	const runner = program_of(words[1] ?? "") == "in"
	if (runner && sub == "grep" && !args.some(each => GREP_SHORT.test(each))) {
		const whole = grep_paths(args).find(
			each => !PATH_SEPARATOR.test(each.replace(TRAILING_SLASHES, "")) && is_folder(cwd, each)
		)
		if (whole) {
			return `git grep over the whole folder ${whole} prints thousands of characters: use the Grep tool with head_limit, or git grep -l or -c.`
		}
	}
	return ""
}
/**
 * @param {string} token
 * @returns {string}
 */
function program_of(token) {
	return (token.split(PATH_SEPARATOR).pop() ?? "").toLowerCase()
		.replace(EXTENSION, "")
}
/**
 * @param {string[]} words
 * @returns {boolean} whether the words wait in the slot queue
 */
function queues(words) {
	const at = words.findIndex(each => program_of(each) == "todo_claims")
	if (at < 1 || program_of(words[0] ?? "") != "node") {
		return false
	}
	let next = at + 1
	while (words[next] == "--dir" || words[next] == "--todo") {
		next += 2
	}
	return words[next] == "run"
}
/**
 * @param {string} command
 * @returns {string[][]} each command's words, a quoted span unquoted inside its word
 */
function segments_of(command) {
	/** @type {string[]} */
	const spans = []
	const held = command.replace(QUOTED, span => hold(span.slice(1, -1))).replace(BRACE_LIST, hold)
	return held.replace(REDIRECTION, " ").split(SEPARATOR)
		.map(
			part => part.trim().split(WHITESPACE)
				.filter(Boolean)
				.map(word => word.replace(PLACEHOLDER, (_, at) => spans[Number(at)] ?? ""))
		)
	/**
	 * @param {string} text
	 * @returns {string} a placeholder the split leaves whole
	 */
	function hold(text) {
		return `\uE000${spans.push(text) - 1}\uE001`
	}
}
/**
 * @param {string[]} words
 * @param {boolean} shown whether a subagent reads the whole output
 * @returns {string} why the vitest or cargo call is refused, or nothing
 */
function tool_refusal(words, shown) {
	const [ program = "", ...args ] = words
	if (program == "vitest") {
		if (args.includes("--help") || args.includes("-h")) {
			return "vitest help is about 22K characters: write it to a `.tmp/` file and Grep the option."
		}
		if (args.some(
			(each, at) => each == "--reporter=verbose" || each == "verbose" && args[at - 1] == "--reporter"
		)) {
			return "use --reporter=dot; a case's time is read by running its file alone."
		}
	}
	if (program == "cargo" && shown && !args.some(each => CARGO_QUIET.includes(each))) {
		const sub = args.find(each => !each.startsWith("+") && !each.startsWith("-"))
		const test = (sub == "test" || sub == "t") && !args.some(each => CARGO_TEST_NAMED.includes(each))
		if (test || sub == "clippy") {
			return "A bare cargo clippy or test prints thousands of characters of warnings: run it by a .tmp/ script that writes the output to a file, then Grep `^error|test result|FAILED|panicked` (or add -q)."
		}
	}
	return ""
}
/**
 * @param {string[]} words
 * @returns {string[]} the program run and its arguments, past node, the runners and package managers
 */
function tool_words(words) {
	const [ first = "", ...rest ] = words
	const program = program_of(first)
	if (program == "node") {
		const script = program_of(rest[0] ?? "")
		if (script == "in") {
			return tool_words(rest.slice(2))
		}
		if (script == "todo_claims") {
			const at = rest.indexOf("run")
			return at < 0 ? [] : tool_words(rest.slice(at + 2))
		}
		return NODE_MODULES.test(rest[0] ?? "")
			? [ script, ...rest.slice(1) ]
			: [ program, ...rest ]
	}
	if (program == "npm" || program == "npx" || program == "pnpm") {
		const at = rest.findIndex(each => !each.startsWith("-") && each != "exec" && each != "dlx")
		return at < 0 ? [] : tool_words(rest.slice(at))
	}
	return [ program, ...rest ]
}
/**
 * @param {string} command
 * @returns {string[][]} each command's words, quotes kept
 */
function words_of(command) {
	/** @type {string[][]} */
	const found = [ [] ]
	for (const [ word ] of command.matchAll(SHELL_WORD)) {
		if (COMMAND_END.test(word)) {
			found.push([])
		} else {
			found.at(-1)?.push(word)
		}
	}
	return found
}
if (process.argv[1] && import.meta.url == pathToFileURL(process.argv[1]).href) {
	const output = answer(readFileSync(0, "utf8"))
	if (output) {
		process.stdout.write(`${output}\n`)
	}
}