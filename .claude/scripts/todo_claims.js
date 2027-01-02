import { log_landing, read_check, read_unchecked, unproven, write_check } from "./landings.js"
import { log_run, read_runs, runs_lines, watch_peak } from "./runs_log.js"
import { spawn, spawnSync } from "node:child_process"
import { createHash, randomUUID } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs"
import { availableParallelism, freemem, homedir, totalmem } from "node:os"
import { basename, dirname, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
const LINE_BREAK = /\r?\n/
const PATH_SEPARATOR = /[/\\]/
const WORKTREE_ROOT = /\/(?:\.tmp\/wt|\.claude\/worktrees)\/[^/]+$/
const WORKTREE_PATH = /(?:^|\/)(?:\.tmp\/wt|\.claude\/worktrees)\//
const BACKSLASH = /\\/g
const ROOT = repo_root()
export const CLAIMS_DIR = `${ROOT}/.tmp/claims`
const UNTRACKED_IDS = [ "claude-notes", "full-check", "main-check" ]
const JSON_FILE = /\.json$/
export const APART = /apart\s+([^:;]*)/
export const WORD = /[^\s,;]+/g
export const ITEM = /^- (\[[^\]]+\])\s*((?:(?:after|apart)\s[^:]*:\s*)*)(.*)$/
const AFTER = /after\s+([^:;]*)/
const NOW_LINE = /^now:\s*(.*)$/i
const PART_KINDS = [ "part", "browser" ]
const WAVE_PREFIX = "wave-"
const DIR_FLAG = "--dir"
const TODO_FLAG = "--todo"
const KINDS = [ "part", "browser", "comfy", "alone", "note" ]
const GRACE_MS = 60 * 60 * 1000
const YOUNG_MS = 30 * 60 * 1000
const NOTE_GRACE_MS = 2 * 60 * 60 * 1000
const IDLE_MS = 60 * 60 * 1000
const IN_SCRIPT = /(?:^|[\\/])in\.js$/
const GITDIR_LINE = /^gitdir:\s*(.+?)\s*$/
const LOCK_STALE_MS = 10 * 1000
const LOCK_MARGIN_MS = 20 * 1000
const LOCK_OLD_MS = 2 * 60 * 1000
const CLAIMS_TAIL = /[/\\]\.tmp[/\\]claims[/\\]?$/
const SHELL_PLAIN = /^[A-Za-z0-9_\-./\\:=,@+]+$/
const SHELL_REFUSED = /["%]/
const TRAILING_SLASHES = /\\+$/
const CAPS_LINE = /^caps:\s*(.*)$/i
const CAP_PAIR = /(total|browser|comfy)\s+(\d+)/gi
const BEAT_MS = 60000
const BEAT_STALE_MS = 600000
const SLOTS_LINE = /^slots:\s*(.*)$/i
const SLOT_PAIR = /(cores|ram|igpu|dgpu)\s+(\d+(?:\.\d+)?)/gi
const SLOTS_HOME = resolve(homedir(), ".claude", "slots").replace(BACKSLASH, "/")
// a part's call has 600 s: the queue leaves a run granted late three minutes of it
const WAIT_MS = 420 * 1000
const BUSY_CODES = [ "EACCES", "EBUSY", "EPERM" ]
const READ_RETRY_MS = 5 * 1000
const READY_MS = 90 * 1000
const WAITING_MS = 240 * 1000
const STARVED_MS = 8 * 60 * 1000
const POLL_MS = 1000
const PROMOTE = "tools/wt/promote.js"
const RESERVE_GB = 12
const CORE_SHARE = 0.75
const GB = 1024 ** 3
const EXIT_AGAIN = 75
const COMPILE_ERROR = /error TS\d+/
const SHOWN_LINES = 20
const SLOT_PROGRAMS = [ "node", "npx", "npm", "pnpm", "cargo" ]
const SHELL_PROGRAMS = [ "npx", "npm", "pnpm" ]
const VENV_PYTHON = /(^|[\\/])\.venv[\\/]Scripts[\\/]python\.exe$/i
const PYTHON_KINDS = [ "tsc", "vitest" ]
const TMP_SCRIPT = /^\.tmp[\\/](?:(?!\.\.[\\/])[\w.-]+[\\/])+[\w.-]+\.py$/
const PYTHON_MODULES = [ "ty", "unittest", "ruff" ]
/** @import { ClaimFile, SlotFile, Ticket, Weight } from "./todo_claims_types.js" */
/** @type {(keyof Weight)[]} */
const SLOT_KEYS = [ "cores", "ram", "igpu", "dgpu" ]
export const SLOT_KINDS = /** @type {Record<string, Weight>} */({
	browser: { cores: 2, dgpu: 0, igpu: 1, ram: 4 },
	// a cargo test of one filter; a build is wasm
	cargo: { cores: 4, dgpu: 0, igpu: 0, ram: 3 },
	comfy: { cores: 2, dgpu: 1, igpu: 0, ram: 8 },
	lint: { cores: 4, dgpu: 0, igpu: 0, ram: 6.5 },
	tsc: { cores: 4, dgpu: 0, igpu: 0, ram: 3 },
	vitest: { cores: 4, dgpu: 0, igpu: 0, ram: 3 },
	wasm: { cores: 4, dgpu: 0, igpu: 0, ram: 6 }
})/**/
// a vitest run that names at most FEW_FILES test files
const FEW_WEIGHTS = /** @type {Record<string, Weight>} */({
	browser: { cores: 2, dgpu: 0, igpu: 1, ram: 4 },
	vitest: { cores: 2, dgpu: 0, igpu: 0, ram: 3 }
})/**/
const FEW_FILES = 3
// an eslint run of at most LINT_FILES named files holds one core
const LINT_FILES = 20
const ESLINT_PROGRAM = /(?:^|[\\/])eslint(?:\.js)?$/
const LINTED_FILE = /\.(?:[cm]?[jt]sx?|jsonc?|md|css|html|ya?ml|svelte|vue)$/
const GLOB = /[*?{}[\]]/
const ESLINT_VALUE_FLAGS = new Set(
	[
		"-c",
		"--config",
		"-f",
		"--format",
		"-o",
		"--output-file",
		"--cache-location",
		"--cache-strategy",
		"--concurrency",
		"--env",
		"--ext",
		"--fix-type",
		"--global",
		"--ignore-path",
		"--ignore-pattern",
		"--max-warnings",
		"--parser",
		"--parser-options",
		"--plugin",
		"--resolve-plugins-relative-to",
		"--rule",
		"--stdin-filename"
	]
)
// one vitest test file, unless it is known to need more; ram until the log has seen enough of it
const LIGHT_WEIGHT = /** @type {Weight} */({ cores: 1, dgpu: 0, igpu: 0, ram: 2 })/**/
const HEAVY_FILE = /(?:^|\/)(?:balance|browser|human)[/_.]|\.browser\./
const BROWSER_PROJECT = /^(?:--browser|(?:--project=)?(?:browser|shell|webgpu))/
const LIGHT_PEAK_MB = 2048
const LIGHT_SECONDS = 60
const SAMPLER_GB = 0.1
const SEEN_RUNS = 3
const RECENT_RUNS = 5
// a short run goes before a long one that was asked for less than this earlier
const SHORT_AHEAD_MS = 2 * 60 * 1000
const VITEST_PROGRAM = /(?:^|[\\/])vitest(?:\.mjs)?$/
const TEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx?$/
const VALUE_FLAGS = new Set(
	[
		"-c",
		"--config",
		"--dir",
		"--environment",
		"--project",
		"--reporter",
		"-r",
		"--root",
		"-t",
		"--testNamePattern"
	]
)
const WORKERS_FLAG = "--maxWorkers"
const TIMEOUT_FLAG = "--testTimeout"
const TEST_TIMEOUT_MS = 300000
const BROAD_FILES = 12
const TEST_REFUSAL = "dev runs no tests: they run on a test tree (a wt-main-fix- tree, a round fix tree .tmp/wt/round-fix-<name>, or .tmp/wt/main-check of node tools/wt/round.js, where node tools/check/test_batch.js runs the set), or reproduce a bug by one Node test file named on the command line with --repro"
const REPRO_FLAG = "--repro"
const BROWSER_FILE = /(?:^|\/)browser\/|\.browser\./
const BROAD_ARGUMENT = /^(?:related$|--changed|--shard)/
const CONFIG_FLAG = /(?:^|\s)(?:-c|--config)[\s=]/
const SPEED_CONFIG = /speed/
const LINE_SUFFIX = /:\d+$/
const GAME_FOLDER = /(?:^|\/)workspace\/[^/]+(?:\/|$)/
const MORE_VALUE_FLAGS = new Set(
	[ "--bail", "--hookTimeout", "--maxWorkers", "--outputFile", "--retry", "--testTimeout" ]
)
const LINT_HEAP = "--max-old-space-size=8192"
// an older copy of this script throws on a kind it does not know, so the file names one it does
const FILE_KINDS = /** @type {Record<string, string>} */({ cargo: "tsc", lint: "tsc" })/**/
/**
 * @param {string} id
 * @returns {boolean}
 */
function answers_no_area(id) {
	return id.startsWith(WAVE_PREFIX) || UNTRACKED_IDS.includes(id)
}
/**
 * @param {string} text
 * @param {string} id
 * @returns {string[]}
 */
export function apart_of(text, id) {
	const line = text.split(LINE_BREAK).find(each => each.startsWith(`- [${id}]`))
	const match = line ? ITEM.exec(line) : null
	return APART.exec(match?.[2] ?? "")?.[1]?.match(WORD) ?? []
}
/**
 * @param {string} cwd
 * @returns {string} the project of a folder that has a batch runner, or nothing; a game's folder has none
 */
function batch_root(cwd) {
	if (GAME_FOLDER.test(cwd.replace(BACKSLASH, "/"))) {
		return ""
	}
	for (let folder = resolve(cwd); ; folder = dirname(folder)) {
		if (existsSync(`${folder}/tools/check/test_batch.js`)) {
			return folder
		}
		if (existsSync(`${folder}/.git`) || existsSync(`${folder}/package.json`) || dirname(folder) == folder) {
			return ""
		}
	}
}
/**
 * @param {string} text
 * @returns {{ total?: number, browser?: number, comfy?: number }}
 */
export function caps_of(text) {
	/** @type {{ total?: number, browser?: number, comfy?: number }} */
	const caps = {}
	for (const line of text.split(LINE_BREAK)) {
		if (line.startsWith("- ") || line.startsWith("##")) {
			break
		}
		const match = CAPS_LINE.exec(line)
		if (match) {
			for (const [ , key, count ] of String(match[1]).matchAll(CAP_PAIR)) {
				caps[/** @type {"total" | "browser" | "comfy"} */(String(key).toLowerCase())/**/] = Number(count)
			}
			break
		}
	}
	return caps
}
/**
 * @param {string} commit the commit the check started on
 * @param {string} dir
 * @param {boolean} red
 * @param {boolean} quick
 * @returns {string | null}
 */
export function checked(commit, dir = CLAIMS_DIR, red = false, quick = false) {
	const unlock = lock(dir)
	try {
		return write_check(dir, commit, red, quick)
	} finally {
		unlock()
	}
}
/**
 * @param {string} id
 * @param {string} worktree
 * @param {{
 *   kind?: string,
 *   apart?: string[],
 *   alive?: (pid: number) => boolean,
 *   caps?: { total?: number, browser?: number, comfy?: number },
 *   dir?: string,
 *   slots?: string,
 *   listed?: boolean,
 *   now?: number
 * }} options
 * @returns {{ ok: true, took_over?: string, idle?: number } | { ok: false, reason: string }}
 */
export function claim(id, worktree, options = {}) {
	const { apart = [], caps = {}, dir = CLAIMS_DIR, kind = "part", listed = true, now = Date.now() } = options
	const unlock = lock(dir)
	try {
		const claims = read_claims(dir, now, options)
		const own = claims.get(id)
		if (own && !own.cut_off) {
			return { ok: false, reason: `taken by ${own.worktree} since ${own.at}` }
		}
		/** @type {[string, { worktree: string, at: string, cut_off: boolean, kind: string, apart: string[], session?: string }][]} */
		const live = [ ...claims ].filter(([ , info ]) => !info.cut_off)
		for (const [ other, info ] of live) {
			if (other != id && (apart.includes(other) || info.apart.includes(id))) {
				return { ok: false, reason: `apart from working ${other}` }
			}
		}
		const counted = live.filter(([ , info ]) => info.kind != "note")
		if (kind != "note" && counted.some(([ , info ]) => info.kind == "alone")) {
			return { ok: false, reason: "an alone claim is running" }
		}
		if (kind == "alone" && counted.length) {
			return { ok: false, reason: "alone needs nothing else running" }
		}
		if (kind == "alone" && read_slots(options.slots ?? SLOTS_HOME, now, options.alive ?? pid_alive).some(file => file.state != "waiting")) {
			return { ok: false, reason: "a run slot is held" }
		}
		const seats = seats_of(counted)
		if (kind != "note" && caps.total !== undefined && !seats.has(seat_of(id, worktree)) && seats.size >= caps.total) {
			return { ok: false, reason: `${caps.total} parts already run` }
		}
		if (kind == "browser" && caps.browser !== undefined && counted.filter(([ , info ]) => info.kind == "browser").length >= caps.browser) {
			return { ok: false, reason: `${caps.browser} browser parts already run` }
		}
		if (kind == "comfy" && caps.comfy !== undefined && counted.filter(([ , info ]) => info.kind == "comfy").length >= caps.comfy) {
			return { ok: false, reason: `${caps.comfy} comfy jobs already run` }
		}
		const idle = own?.idle_ms
		writeFileSync(
			`${dir}/${id}.json`,
			JSON.stringify(
				{
					apart,
					at: new Date(now).toISOString(),
					id,
					kind,
					...!listed && { listed },
					session: process.env["CLAUDE_CODE_SESSION_ID"],
					worktree
				}
			)
		)
		return own
			? {
				ok: true,
				took_over: own.worktree,
				...idle !== undefined && idle > IDLE_MS && { idle: Math.floor(idle / 60000) }
			}
			: { ok: true }
	} finally {
		unlock()
	}
}
/**
 * @param {string} id
 * @param {ReturnType<typeof claim>} result
 * @returns {string}
 */
function claim_line(id, result) {
	if (!result.ok) {
		return `refused ${id}: ${result.reason}\n`
	}
	if (result.idle !== undefined) {
		return `claimed ${id} (took over ${result.took_over}, idle ${result.idle}min)\n`
	}
	return result.took_over
		? `claimed ${id} (took over cut off ${result.took_over})\n`
		: `claimed ${id}\n`
}
/**
 * @param {{ id: string, worktree: string, kind: string }[]} pairs
 * @param {string} todo_text
 * @param {{ dir?: string, slots?: string, alive?: (pid: number) => boolean, now?: number }} options
 * @returns {{ id: string, result: ReturnType<typeof claim> }[]}
 */
export function claim_pairs(pairs, todo_text, options = {}) {
	const caps = caps_of(todo_text)
	return pairs.map(
		({ id, kind, worktree }) => {
			const cut_off = read_claims(options.dir ?? CLAIMS_DIR, options.now, options).get(id)?.cut_off === true
			const why = claim_refusal(todo_text, id, worktree, kind, { cut_off })
			const listed = !todo_text || todo_text.split(LINE_BREAK).some(each => each.startsWith(`- [${id}]`))
			return {
				id,
				result: why
					? { ok: false, reason: why }
					: claim(id, worktree, { ...options, apart: apart_of(todo_text, id), caps, kind, listed })
			}
		}
	)
}
/**
 * @param {string} todo_text
 * @param {string} id
 * @param {string} worktree
 * @param {string} kind
 * @param {{ cut_off?: boolean, root?: string }} options
 * @returns {string | null}
 */
export function claim_refusal(todo_text, id, worktree, kind, options = {}) {
	if (worktree != "-" && !is_worktree_path(worktree)) {
		return `worktree ${worktree} is neither - nor a path under .tmp/wt/ or .claude/worktrees/`
	}
	const own = basename(worktree.replace(BACKSLASH, "/")) == id
	const answers_item = kind == "note" || worktree == "-" || own || UNTRACKED_IDS.includes(id)
	if (todo_text && !answers_item && !todo_text.split(LINE_BREAK).some(each => each.startsWith(`- [${id}]`))) {
		return "done or gone"
	}
	const inside = items_in_now(todo_text)
	const exempt = kind == "note" || options.cut_off || answers_no_area(id)
	if (inside && !exempt && !inside.has(id) && !existsSync(`${options.root ?? ROOT}/.tmp/wt/${id}`)) {
		return "later: its area is not in the now: line"
	}
	return null
}
/**
 * @param {string} dir
 * @param {string} id
 * @param {string} kind
 * @returns {void}
 */
function count_landed(dir, id, kind) {
	if (PART_KINDS.includes(kind) && !answers_no_area(id)) {
		log_landing(dir, { id })
	}
}
/**
 * @param {string} dir
 * @param {string} name
 * @returns {{ release: () => void, restore: () => void }}
 */
export function hold_for_landing(dir, name) {
	/** @type {[string, string][]} */
	const held = []
	const unlock = lock(dir)
	try {
		for (const [ id, info ] of read_claims(dir)) {
			if (id == name || basename(info.worktree.replace(BACKSLASH, "/")) == name) {
				const path = `${dir}/${id}.json`
				const text = readFileSync(path, "utf8")
				held.push([ path, text ])
				writeFileSync(path, JSON.stringify({ ...JSON.parse(text), kind: "note" }))
			}
		}
	} finally {
		unlock()
	}
	return {
		release: () => change(path => rmSync(path, { force: true })),
		restore: () => change(writeFileSync)
	}
	/**
	 * @param {(path: string, text: string) => void} apply
	 * @returns {void}
	 */
	function change(apply) {
		const unlock_again = lock(dir)
		try {
			for (const [ path, text ] of held) {
				apply(path, text)
			}
		} finally {
			unlock_again()
		}
	}
}
/**
 * @param {string} dir
 * @returns {string} the folder a claim's relative worktree starts from
 */
function home_of(dir) {
	return CLAIMS_TAIL.test(dir) ? resolve(dir, "../..") : process.cwd()
}
/**
 * @param {string} worktree
 * @param {number} since
 * @param {number} now
 * @param {{ slots?: string, alive?: (pid: number) => boolean }} options
 * @param {string} home
 * @returns {number | undefined} undefined without a git worktree
 */
function idle_of(worktree, since, now, options, home) {
	const tree = resolve(home, worktree)
	let git_dir
	try {
		const match = GITDIR_LINE.exec(readFileSync(`${tree}/.git`, "utf8"))
		if (!match) {
			return undefined
		}
		git_dir = resolve(tree, match[1] ?? "")
	} catch {
		return undefined
	}
	if (runs_for(tree, now, options)) {
		return 0
	}
	let last = Math.max(since, modified_ms(`${git_dir}/index`), modified_ms(`${git_dir}/logs/HEAD`))
	if (now - last > IDLE_MS) {
		const log = spawnSync(
			"git",
			[ "-C", tree, "log", "-1", "--format=%ct" ],
			{ encoding: "utf8", windowsHide: true }
		)
		last = Math.max(last, Number(log.stdout) * 1000 || 0)
	}
	if (now - last > IDLE_MS) {
		last = Math.max(last, uncommitted_ms(tree))
	}
	return Math.max(0, now - last)
}
/**
 * @param {string} kind
 * @param {string[]} argv
 * @param {boolean} repro
 * @returns {boolean} a run of test files a tree that runs no tests refuses
 */
function is_barred(kind, argv, repro) {
	const at = argv.findIndex(each => VITEST_PROGRAM.test(each))
	const rest = argv.slice(at + 1)
	if (at < 0 || rest[0] == "list" || rest.some(
		(each, index) => SPEED_CONFIG.test(each) && CONFIG_FLAG.test(`${rest[index - 1]} ${each}`)
	)) {
		return false
	}
	if (!repro || kind != "vitest" || is_broad(argv) || rest.some(each => BROWSER_PROJECT.test(each))) {
		return true
	}
	const files = rest.filter(each => TEST_FILE.test(each.replace(LINE_SUFFIX, "")))
	return files.length != 1 || BROWSER_FILE.test((files[0] ?? "").replace(BACKSLASH, "/"))
}
/**
 * @param {string[]} argv
 * @returns {boolean} a vitest run of more than the few test files a part names
 */
function is_broad(argv) {
	const at = argv.findIndex(each => VITEST_PROGRAM.test(each))
	if (at < 0) {
		return false
	}
	const rest = argv.slice(at + 1)
	if (rest[0] == "list" || rest.some(
		(each, index) => SPEED_CONFIG.test(each) && CONFIG_FLAG.test(`${rest[index - 1]} ${each}`)
	)) {
		return false
	}
	if (rest.some(each => BROAD_ARGUMENT.test(each))) {
		return true
	}
	const named = rest.filter(
		(each, index) => !each.startsWith("-") && !VALUE_FLAGS.has(rest[index - 1] ?? "") && !MORE_VALUE_FLAGS.has(rest[index - 1] ?? "") && each != "run" && each != "watch"
	)
	return !named.length || named.length > BROAD_FILES || !named.every(each => TEST_FILE.test(each.replace(LINE_SUFFIX, "")))
}
/**
 * @param {string[]} argv
 * @returns {boolean} an eslint run of a few named files, wrapped by in.js or not
 */
function is_file_lint(argv) {
	const at = argv.findIndex(each => ESLINT_PROGRAM.test(each))
	const files = at < 0
		? []
		: argv.slice(at + 1).filter(
			(each, index, rest) => !each.startsWith("-") && !ESLINT_VALUE_FLAGS.has(rest[index - 1] ?? "")
		)
	return files.length > 0 && files.length <= LINT_FILES && files.every(each => LINTED_FILE.test(each) && !GLOB.test(each))
}
/**
 * @param {string} worktree
 * @returns {boolean}
 */
function is_worktree_path(worktree) {
	return WORKTREE_PATH.test(worktree.replace(BACKSLASH, "/"))
}
/**
 * @param {string} text
 * @returns {Set<string> | null}
 */
export function items_in_now(text) {
	const names = now_of(text)
	if (!names) {
		return null
	}
	/** @type {Map<string, string[]>} */
	const waits = new Map()
	/** @type {string[]} */
	const found = []
	for (const line of text.split(LINE_BREAK)) {
		const match = ITEM.exec(line)
		if (match) {
			const id = String(match[1]).slice(1, -1)
			waits.set(id, AFTER.exec(match[2] ?? "")?.[1]?.match(WORD) ?? [])
			if ([ "fix", "perf" ].some(kind => names.includes(kind) && match[3]?.startsWith(`${kind}:`)) || names.some(name => id == name || id.startsWith(`${name}-`))) {
				found.push(id)
			}
		}
	}
	const inside = new Set(found)
	for (const id of found) {
		for (const waited of waits.get(id) ?? []) {
			if (!inside.has(waited)) {
				inside.add(waited)
				found.push(waited)
			}
		}
	}
	return inside
}
/**
 * @param {string} dir
 * @param {number} [stale_ms]
 * @returns {() => void}
 */
export function lock(dir, stale_ms = LOCK_STALE_MS) {
	mkdirSync(dir, { recursive: true })
	const path = `${dir}/.lock`
	const token = `${process.pid} ${randomUUID()}`
	const start = Date.now()
	for (;;) {
		try {
			mkdirSync(path)
			writeFileSync(`${path}/owner`, token)
			return () => {
				if (owner_of(path) == token) {
					rmSync(path, { force: true, recursive: true })
				}
			}
		} catch (error) {
			const code = /** @type {NodeJS.ErrnoException} */(error)/**/.code
			if (code != "EEXIST" && code != "EPERM") {
				throw error
			}
		}
		if (take_over(path, stale_ms)) {
			continue
		}
		if (Date.now() - start > Math.max(stale_ms, LOCK_OLD_MS) + LOCK_MARGIN_MS) {
			throw new Error(`claims lock ${path} stayed held`)
		}
		Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25 + Math.random() * 50)
	}
}
/**
 * @param {string} path
 * @param {number} stale_ms
 * @returns {boolean}
 */
function lock_stale(path, stale_ms) {
	const age = Date.now() - statSync(path).mtimeMs
	return age > stale_ms && (age > LOCK_OLD_MS || !pid_alive(Number(owner_of(path).split(" ")[0])))
}
/**
 * @param {string} slots
 * @param {Record<string, unknown>} entry
 * @returns {void}
 */
function log_locked(slots, entry) {
	const unlock = lock(slots)
	try {
		log_run(slots, entry)
	} finally {
		unlock()
	}
}
/**
 * @param {string} slots
 * @param {string} kind
 * @param {(argv: string[]) => boolean} [alike]
 * @returns {number} the GB the p95 of the logged peaks asks for, 0 while the log has seen too few
 */
function logged_ram(slots, kind, alike = () => true) {
	const peaks = read_runs(slots)
		.filter(
			each => each.kind == kind && each.peak_mb && alike(String(each.command).split(" "))
		)
		.map(each => Number(each.peak_mb))
		.sort((a, b) => a - b)
	return peaks.length < SEEN_RUNS
		? 0
		: ram_of(peaks[Math.ceil(peaks.length * 0.95) - 1] ?? 0)
}
/**
 * @param {string} id
 * @param {string[]} apart
 * @param {Map<string, { worktree: string, cut_off: boolean, idle_ms?: number | undefined }>} claims
 * @returns {string}
 */
export function mark_for(id, apart, claims) {
	const own = claims.get(id)
	if (own) {
		if (!own.cut_off) {
			return ` (working: ${own.worktree})`
		}
		return own.idle_ms === undefined
			? ` (cut off: ${own.worktree} gone)`
			: ` (free to take: ${own.worktree} idle ${Math.floor(own.idle_ms / 60000)}min)`
	}
	const partner = apart.find(other => claims.get(other)?.cut_off === false)
	return partner ? ` (apart from working ${partner})` : ""
}
/**
 * @param {string} at
 * @param {number} now
 * @returns {number}
 */
export function minutes_since(at, now = Date.now()) {
	return Math.max(0, Math.floor((now - Date.parse(at)) / 60000))
}
/**
 * @param {string} path
 * @returns {number}
 */
function modified_ms(path) {
	return statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? 0
}
/**
 * @param {string[]} argv
 * @returns {string[] | null} the test files a vitest run of a few files names
 */
function named_files(argv) {
	const at = argv.findIndex(each => VITEST_PROGRAM.test(each))
	const named = at < 0
		? []
		: argv.slice(at + 1).filter(
			(each, index, rest) => !each.startsWith("-") && !VALUE_FLAGS.has(rest[index - 1] ?? "") && each != "run" && each != "watch"
		)
	return named.length > 0 && named.length <= FEW_FILES && named.every(each => TEST_FILE.test(each))
		? named.map(each => each.replace(BACKSLASH, "/"))
		: null
}
/**
 * @param {string} text
 * @returns {string[] | null}
 */
function now_of(text) {
	for (const line of text.split(LINE_BREAK)) {
		if (line.startsWith("- ") || line.startsWith("##")) {
			break
		}
		const match = NOW_LINE.exec(line)
		if (match) {
			return String(match[1]).split(",")
				.map(name => name.trim())
				.filter(Boolean)
		}
	}
	return null
}
/**
 * @param {string} root
 * @param {string} cwd
 * @param {string[]} argv
 * @returns {Promise<boolean>} whether the tree the run is in, or the one its in.js names, runs tests
 */
async function on_test_tree(root, cwd, argv) {
	const path = `${root}/tools/wt/round.js`
	if (!existsSync(path)) {
		return false
	}
	const round = /** @type {{ is_test_tree: (folder: string) => boolean }} */(await import(pathToFileURL(path).href))/**/
	const at = argv.findIndex(each => IN_SCRIPT.test(each))
	return round.is_test_tree(at < 0 ? cwd : resolve(root, ".tmp/wt", argv[at + 1] ?? ""))
}
/**
 * @param {string} path
 * @returns {string} empty without an owner file
 */
function owner_of(path) {
	try {
		return readFileSync(`${path}/owner`, "utf8")
	} catch {
		return ""
	}
}
/**
 * @param {string[]} args
 * @returns {{ id: string, worktree: string, kind: string }[]}
 */
export function parse_pairs(args) {
	return args.map(
		each => {
			const split = each.indexOf(":")
			const id = split < 0 ? each : each.slice(0, split)
			const rest = split < 0 ? "" : each.slice(split + 1)
			const last = rest.lastIndexOf(":")
			const kind = last >= 0 ? rest.slice(last + 1) : "part"
			return KINDS.includes(kind) && last >= 0
				? { id, kind, worktree: rest.slice(0, last) }
				: { id, kind: "part", worktree: rest }
		}
	)
}
/**
 * @param {number} pid
 * @returns {boolean}
 */
function pid_alive(pid) {
	if (!(pid > 0)) {
		return false
	}
	try {
		process.kill(pid, 0)
		return true
	} catch (error) {
		return /** @type {NodeJS.ErrnoException} */(error)/**/.code == "EPERM"
	}
}
/**
 * @param {string} todo_text
 * @param {string} dir
 * @returns {string[]}
 */
export function prune_claims(todo_text, dir = CLAIMS_DIR) {
	/** @type {string[]} */
	const removed = []
	if (!todo_text) {
		return removed
	}
	const lines = todo_text.split(LINE_BREAK)
	const unlock = lock(dir)
	try {
		for (const [ id, info ] of read_claims(dir)) {
			const own = basename(info.worktree.replace(BACKSLASH, "/")) == id
			if (info.listed === false) {
				if (info.cut_off) {
					rmSync(`${dir}/${id}.json`, { force: true })
					removed.push(id)
				}
			} else if (!own && !UNTRACKED_IDS.includes(id) && !lines.some(each => each.startsWith(`- [${id}]`))) {
				rmSync(`${dir}/${id}.json`, { force: true })
				count_landed(dir, id, info.kind)
				removed.push(id)
			}
		}
	} finally {
		unlock()
	}
	return removed
}
/**
 * @param {number} peak_mb
 * @returns {number} the GB to ask for, the memory sampler's counted, in half GB
 */
function ram_of(peak_mb) {
	return peak_mb ? Math.ceil((peak_mb / 1024 + SAMPLER_GB) * 2) / 2 : 0
}
/**
 * @param {string} dir
 * @param {number} now
 * @param {{ slots?: string, alive?: (pid: number) => boolean }} [options]
 * @returns {Map<string, { worktree: string, at: string, cut_off: boolean, idle_ms?: number | undefined, kind: string, apart: string[], session?: string, listed?: boolean }>}
 */
export function read_claims(dir = CLAIMS_DIR, now = Date.now(), options = {}) {
	/** @type {Map<string, { worktree: string, at: string, cut_off: boolean, idle_ms?: number | undefined, kind: string, apart: string[], session?: string, listed?: boolean }>} */
	const claims = new Map()
	if (!existsSync(dir)) {
		return claims
	}
	for (const name of readdirSync(dir)) {
		if (JSON_FILE.test(name)) {
			/** @type {ClaimFile} */
			let data
			try {
				data = read_json(`${dir}/${name}`)
			} catch (error) {
				if (/** @type {NodeJS.ErrnoException} */(error)/**/.code == "ENOENT") {
					continue
				}
				throw error
			}
			const worktree = String(data.worktree)
			const at = String(data.at)
			/** @type {{ ms: number | undefined } | undefined} */
			let seen
			claims.set(
				String(data.id),
				{
					apart: Array.isArray(data.apart) ? data.apart.map(String) : [],
					at,
					get cut_off() {
						return worktree == "-"
							? now - Date.parse(at) > NOTE_GRACE_MS
							: is_worktree_path(worktree) && !existsSync(resolve(home_of(dir), worktree)) && now - Date.parse(at) > GRACE_MS || (this.idle_ms ?? 0) > IDLE_MS
					},
					get idle_ms() {
						seen ??= {
							ms: worktree == "-"
								? undefined
								: idle_of(worktree, Date.parse(at), now, options, home_of(dir))
						}
						return seen.ms
					},
					kind: String(data.kind ?? "part"),
					...data.listed === false && { listed: false },
					...typeof data.session == "string" && { session: data.session },
					worktree
				}
			)
		}
	}
	return claims
}
/**
 * another session may be writing the file: a busy or half-written one is read again
 * @param {string} path
 * @returns {ClaimFile}
 */
function read_json(path) {
	const end = Date.now() + READ_RETRY_MS
	for (;;) {
		try {
			return JSON.parse(readFileSync(path, "utf8"))
		} catch (error) {
			const { code = "" } = /** @type {NodeJS.ErrnoException} */(error)/**/
			if (!(error instanceof SyntaxError) && !BUSY_CODES.includes(code) || Date.now() > end) {
				throw error
			}
		}
		Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25)
	}
}
/**
 * @param {string} folder
 * @param {number} now
 * @param {(pid: number) => boolean} alive
 * @returns {SlotFile[]}
 */
export function read_slots(folder = SLOTS_HOME, now = Date.now(), alive = pid_alive) {
	/** @type {SlotFile[]} */
	const files = []
	if (!existsSync(folder)) {
		return files
	}
	for (const name of readdirSync(folder)) {
		if (JSON_FILE.test(name)) {
			/** @type {SlotFile} */
			let file
			try {
				const data = JSON.parse(readFileSync(`${folder}/${name}`, "utf8"))
				// an older copy writes no weight, and ran the lint as tsc
				const weight = data.weight ?? (data.kind == "tsc" ? SLOT_KINDS["lint"] : undefined)
				file = {
					...data.as && { as: String(data.as) },
					...weight && { weight },
					at: Number(data.at),
					...data.beat && { beat: Number(data.beat) },
					command: String(data.command ?? ""),
					id: String(data.id),
					kind: String(data.kind),
					program: Number(data.program) || 0,
					ready_at: Number(data.ready_at) || 0,
					...data.short && { short: true },
					...data.from && { from: String(data.from) },
					seen: Number(data.seen),
					state: data.state == "held" || data.state == "ready" ? data.state : "waiting",
					wrapper: Number(data.wrapper) || 0
				}
			} catch {
				continue
			}
			const dead = file.state == "held"
				// a PID may be another program's by now; a file of an older copy has no beat
				? !alive(file.wrapper) && !alive(file.program) || file.beat !== undefined && now - file.beat > BEAT_STALE_MS
				: file.state == "ready"
					? now - file.ready_at > READY_MS
					: now - file.seen > WAITING_MS
			if (dead) {
				rmSync(`${folder}/${name}`, { force: true })
			} else {
				files.push(file)
			}
		}
	}
	return files
}
/**
 * @param {string} commit
 * @param {string} dir
 * @param {string[]} marks what follows the commit: quick, red, both or none
 * @returns {boolean} false when git knows no such commit or a mark is neither
 */
function record_check(commit, dir, marks) {
	const quick = marks[0] == "quick"
	const rest = quick ? marks.slice(1) : marks
	const red = rest[0] == "red"
	if (rest.length > (red ? 1 : 0)) {
		return false
	}
	const full = checked(commit, dir, red, quick)
	if (!full) {
		return false
	}
	const count = read_unchecked(dir)
	process.stdout.write(
		red
			? `red at ${full.slice(0, 9)}: its fix comes first while landings go on, until a green ${quick ? "check" : "full check"}\n`
			: quick
				? `checked ${full.slice(0, 9)} quick: ${count.due} parts landed since, ${count.full} since the last full green\n`
				: `checked ${full.slice(0, 9)}: ${count.full} parts landed since\n`
	)
	const home = resolve(dir, "..", "..")
	const full_green = !red && !quick
	if (full_green && resolve(dir) == resolve(home, ".tmp", "claims") && existsSync(resolve(home, PROMOTE))) {
		spawnSync(process.execPath, [ PROMOTE ], { cwd: home, stdio: "inherit", windowsHide: true })
	}
	return true
}
/**
 * @param {string} commit
 * @param {string} dir
 * @param {string[]} marks
 * @returns {boolean} whether a full green was asked for a commit a step has not passed, then told
 */
function refuse_unproven(commit, dir, marks) {
	const missing = marks.length ? [] : unproven(dir, commit)
	if (!missing.length) {
		return false
	}
	process.stdout.write(
		`not recorded, nothing moved: ${commit} lacks ${missing.join(", ")}; tests come from node tools/check/test_batch.js --commit ${commit}, the rest from node .claude/scripts/todo_claims.js run lint node .tmp/wt/main-check/tools/check/check_static.js\n`
	)
	return true
}
/**
 * @param {string} id
 * @param {string} dir
 * @param {{ worktree?: string | undefined, now?: number }} options
 * @returns {{ ok: true } | { ok: false, reason: string }}
 */
export function release(id, dir = CLAIMS_DIR, options = {}) {
	const { now = Date.now(), worktree } = options
	const unlock = lock(dir)
	try {
		const own = read_claims(dir, now).get(id)
		if (own && worktree !== own.worktree && now - Date.parse(own.at) < YOUNG_MS) {
			return {
				ok: false,
				reason: `${id} is held by ${own.worktree}, claimed ${minutes_since(own.at, now)} minutes ago: name its worktree to release it: node .claude/scripts/todo_claims.js release ${id}:${own.worktree}`
			}
		}
		rmSync(`${dir}/${id}.json`, { force: true })
		// a part that stops unmerged keeps its worktree
		if (own && !existsSync(resolve(home_of(dir), own.worktree))) {
			count_landed(dir, id, own.kind)
		}
		return { ok: true }
	} finally {
		unlock()
	}
}
/**
 * @param {string[]} args
 * @param {string} dir
 * @returns {{ id: string, result: ReturnType<typeof release> }[]}
 */
export function release_all(args, dir = CLAIMS_DIR) {
	const [ first = "", second = "" ] = args
	const old_pair = args.length == 2 && !first.includes(":") && (second == "-" || PATH_SEPARATOR.test(second))
	const pairs = old_pair
		? [ { id: first, worktree: second } ]
		: args.map(
			each => {
				const at = each.indexOf(":")
				return at < 0
					? { id: each, worktree: undefined }
					: { id: each.slice(0, at), worktree: each.slice(at + 1) }
			}
		)
	return pairs.map(({ id, worktree }) => ({ id, result: release(id, dir, { worktree }) }))
}
/** @returns {string} */
function repo_root() {
	const here = resolve(dirname(fileURLToPath(import.meta.url)), "../..").replace(BACKSLASH, "/")
	const cut = here.search(WORKTREE_ROOT)
	return cut < 0 ? here : here.slice(0, cut)
}
/**
 * @param {string} kind
 * @param {string[]} argv
 * @param {string} slots
 * @returns {{
 *   weight: Weight | undefined,
 *   named: boolean,
 *   short: boolean
 * }} named: a few files, as many workers as cores
 */
function run_weight(kind, argv, slots) {
	if (kind == "lint" && is_file_lint(argv)) {
		const ram = logged_ram(slots, kind, is_file_lint) || LIGHT_WEIGHT.ram
		return { named: false, short: true, weight: { ...LIGHT_WEIGHT, ram } }
	}
	if (kind == "tsc") {
		const ram = logged_ram(slots, kind) || 3
		return { named: false, short: true, weight: { cores: 2, dgpu: 0, igpu: 0, ram } }
	}
	if (kind == "wasm") {
		const ram = logged_ram(slots, kind) || 6
		return { named: false, short: false, weight: { cores: 4, dgpu: 0, igpu: 0, ram } }
	}
	if (kind == "vitest" && !argv.some(each => VITEST_PROGRAM.test(each))) {
		return { named: false, short: false, weight: { cores: 2, dgpu: 0, igpu: 0, ram: 3 } }
	}
	const few = FEW_WEIGHTS[kind]
	const files = few && named_files(argv)
	if (!few || !files) {
		return { named: false, short: false, weight: SLOT_KINDS[kind] }
	}
	const [ file = "" ] = files
	if (kind != "vitest" || files.length > 1) {
		return { named: true, short: false, weight: few }
	}
	const own = read_runs(slots).filter(
		each => {
			const logged = each.kind == kind ? named_files(String(each.command).split(" ")) : null
			return logged?.length == 1 && logged[0] == file
		}
	)
		.slice(-RECENT_RUNS)
	const peaks = own.flatMap(each => each.peak_mb ? [ Number(each.peak_mb) ] : [])
	const peak = Math.max(0, ...peaks)
	const heavy = HEAVY_FILE.test(file)
		|| argv.some(each => BROWSER_PROJECT.test(each))
		|| peak > LIGHT_PEAK_MB
		|| own.some(each => Number(each.run) > LIGHT_SECONDS)
	if (heavy) {
		return { named: true, short: false, weight: { ...few, ram: Math.max(few.ram, ram_of(peak)) } }
	}
	const ram = peaks.length < SEEN_RUNS
		? Math.max(LIGHT_WEIGHT.ram, ram_of(peak))
		: ram_of(peak)
	return { named: true, short: true, weight: { ...LIGHT_WEIGHT, ram } }
}
/**
 * @param {string} tree
 * @param {number} now
 * @param {{ slots?: string, alive?: (pid: number) => boolean }} options
 * @returns {boolean}
 */
function runs_for(tree, now, options) {
	const own = tree.replace(BACKSLASH, "/")
	return read_slots(options.slots ?? SLOTS_HOME, now, options.alive ?? pid_alive).some(
		file => {
			const from = file.from?.replace(BACKSLASH, "/")
			const [ , script = "", name ] = file.command.split(" ")
			return from == own || from?.startsWith(`${own}/`) === true || IN_SCRIPT.test(script) && name == basename(own)
		}
	)
}
/**
 * the parts of one worktree are one seat of the total cap
 * @param {string} id
 * @param {string} worktree
 * @returns {string}
 */
function seat_of(id, worktree) {
	return worktree == "-" ? `-${id}` : worktree
}
/**
 * @param {[string, { worktree: string }][]} claims
 * @returns {Set<string>}
 */
function seats_of(claims) {
	return new Set(claims.map(([ id, info ]) => seat_of(id, info.worktree)))
}
/**
 * @param {string} argument
 * @returns {string} the argument as cmd passes it on whole
 */
function shell_word(argument) {
	return SHELL_PLAIN.test(argument)
		? argument
		: `"${argument.replace(TRAILING_SLASHES, "$&$&")}"`
}
/**
 * @param {string} output
 * @param {string} cwd
 * @returns {string} a long output's first lines, its error count and the file holding all of it
 */
function shortened(output, cwd) {
	const lines = output.trimEnd().split(LINE_BREAK)
	if (lines.length <= SHOWN_LINES) {
		return output
	}
	const path = `.tmp/tsc-${Date.now()}-${process.pid}.log`
	mkdirSync(`${cwd}/.tmp`, { recursive: true })
	writeFileSync(`${cwd}/${path}`, output)
	const errors = lines.filter(line => COMPILE_ERROR.test(line)).length
	return `${lines.slice(0, SHOWN_LINES).join("\n")}\n${errors} errors, ${lines.length} lines: all in ${path}\n`
}
/**
 * @param {number} logical
 * @param {number} total_gb
 * @returns {Weight}
 */
export function slot_budget(logical, total_gb) {
	return {
		cores: Math.max(4, Math.floor(logical * CORE_SHARE)),
		dgpu: 1,
		igpu: 3,
		ram: Math.max(6, Math.floor(total_gb - RESERVE_GB))
	}
}
/**
 * @param {string} text
 * @returns {Weight}
 */
export function slot_budget_of(text) {
	return { ...slot_budget(availableParallelism(), totalmem() / GB), ...slots_of(text) }
}
/**
 * @param {Ticket[]} tickets
 * @param {Weight} budget
 * @param {number} free_gb
 * @param {number} now
 * @param {Map<string, string[]>} [blocked] filled with what keeps each waiting ticket from starting
 * @returns {string[]}
 */
export function slot_grants(tickets, budget, free_gb, now, blocked = new Map()) {
	const run_held = tickets.some(each => each.held && !each.id.startsWith("claim:"))
	const left = { ...budget }
	// left less what waiting runs reserve: what running ones leave
	const open = { ...budget }
	let any_held = false
	let free = free_gb
	let reachable = free_gb
	let reserved = false
	/** @type {string[]} */
	const granted = []
	for (const each of tickets) {
		if (each.held) {
			any_held = true
			const weight = weight_of(each, budget)
			take_weight(left, weight)
			take_weight(open, weight)
			reachable += weight.ram
		}
	}
	const waiting = tickets.filter(each => !each.held).sort((a, b) => turn(a) - turn(b))
	for (const [ at, each ] of waiting.entries()) {
		const weight = weight_of(each, budget)
		const fits = SLOT_KEYS.every(key => weight[key] <= left[key])
		if (fits && (!any_held || weight.ram <= free)) {
			granted.push(each.id)
			take_weight(left, weight)
			take_weight(open, weight)
			free -= weight.ram
			any_held = true
		} else {
			const short = SLOT_KEYS.filter(key => weight[key] > open[key])
			blocked.set(
				each.id,
				fits
					? [ "free_ram" ]
					: short.length
						? short
						: [ "reserve" ]
			)
			if (!reserved && now - each.at >= STARVED_MS && (!fits || weight.ram <= reachable)) {
				reserved = true
				take_weight(left, weight)
			}
		}
		if (run_held && weight.ram > free && now - each.at >= STARVED_MS && !granted.includes(each.id)) {
			for (const behind of waiting.slice(at + 1)) {
				blocked.set(behind.id, [ "reserve" ])
			}
			break
		}
	}
	return granted
}
/**
 * @param {string} kind
 * @param {string} cwd
 * @param {string[]} argv
 * @returns {string}
 */
function slot_id(kind, cwd, argv) {
	return createHash("sha1").update(JSON.stringify([ kind, cwd, argv ]))
		.digest("hex")
		.slice(0, 12)
}
/**
 * @param {string} id
 * @param {string} slots
 * @param {Partial<SlotFile>} change
 * @returns {number | undefined} when the ticket was first asked for
 */
function slot_patch(id, slots, change = {}) {
	const unlock = lock(slots)
	try {
		const path = `${slots}/${id}.json`
		if (existsSync(path)) {
			const file = JSON.parse(readFileSync(path, "utf8"))
			writeFileSync(path, JSON.stringify({ ...file, ...change }))
			return Number(file.at)
		}
		return undefined
	} finally {
		unlock()
	}
}
/**
 * @param {string} id
 * @param {string} slots
 * @returns {void}
 */
export function slot_release(id, slots = SLOTS_HOME) {
	const unlock = lock(slots)
	try {
		rmSync(`${slots}/${id}.json`, { force: true })
	} finally {
		unlock()
	}
}
/**
 * @param {string} kind
 * @param {string[]} given
 * @param {{
 *   dir?: string,
 *   slots?: string,
 *   budget?: Weight,
 *   cwd?: string,
 *   env?: NodeJS.ProcessEnv,
 *   now?: () => number,
 *   sleep?: (ms: number) => Promise<void>,
 *   alive?: (pid: number) => boolean,
 *   free_gb?: () => number,
 *   wait_ms?: number,
 *   sample_ms?: number,
 *   sample_after_ms?: number,
 *   write?: (text: string) => void
 * }} options
 * @returns {Promise<number>}
 */
export async function slot_run(kind, given, options = {}) {
	const repro = given.includes(REPRO_FLAG)
	const argv = given.filter(each => each != REPRO_FLAG)
		.map((each, at) => at == 0 && each == process.execPath ? "node" : each)
	const {
		alive = pid_alive,
		cwd = process.cwd(),
		dir = CLAIMS_DIR,
		env = process.env,
		free_gb = () => freemem() / GB,
		now = Date.now,
		sleep = ms => new Promise(done => setTimeout(done, ms)),
		slots = SLOTS_HOME,
		wait_ms = WAIT_MS,
		write = text => process.stdout.write(text)
	} = options
	const budget = options.budget ?? slot_budget(availableParallelism(), totalmem() / GB)
	const [ program = "", ...args ] = argv
	if (kind != "alone" && !SLOT_KINDS[kind]) {
		write(`no slot kind ${kind}: ${Object.keys(SLOT_KINDS).join(", ")}, alone\n`)
		return 2
	}
	const python_check = PYTHON_KINDS.includes(kind) && VENV_PYTHON.test(program)
		&& args[0] == "-m" && PYTHON_MODULES.includes(args[1] ?? "")
	const python_script = kind == "vitest" && VENV_PYTHON.test(program)
		&& args[0] == "-u" && TMP_SCRIPT.test(args[1] ?? "")
	if (!SLOT_PROGRAMS.includes(program) && !python_check && !python_script) {
		write(
			`a slot runs ${SLOT_PROGRAMS.join(", ")} only (${PYTHON_KINDS.join("|")} also .venv/Scripts/python.exe -m ${PYTHON_MODULES.join("|")}, vitest also -u .tmp/<dir>/<script>.py), not ${program}\n`
		)
		return 2
	}
	if ((kind == "vitest" || kind == "browser") && !env["ARTXE_BATCH"]) {
		const root = batch_root(cwd)
		if (root && is_barred(kind, argv, repro) && !await on_test_tree(root, cwd, argv)) {
			write(`${TEST_REFUSAL}\n`)
			return 2
		}
	}
	const local = program == "npx" && args[0] == "vitest" ? vitest_script(cwd) : ""
	const starts = local ? "node" : program
	const passed = local ? [ local, ...args.slice(1) ] : args
	const shell = SHELL_PROGRAMS.includes(starts) && process.platform == "win32"
	const refused = shell && args.find(each => SHELL_REFUSED.test(each))
	if (refused) {
		write(
			`cmd would rewrite the argument ${refused} of ${program}: run it by node <script> instead\n`
		)
		return 2
	}
	const base_id = slot_id(kind, cwd, argv)
	let id = base_id
	const { named, short, weight } = run_weight(kind, argv, slots)
	const start = now()
	const command = argv.slice(0, 3).join(" ")
	const asked = weight ? cap_weight(weight, budget) : budget
	const logged = { command: argv.join(" "), cores: asked.cores, kind, ram: asked.ram }
	/** @type {Set<string>} */
	const blocked = new Set()
	/** @type {ReturnType<typeof slot_step>} */
	let step
	let told = false
	let lowest_gb = Number.POSITIVE_INFINITY
	for (;;) {
		const free = free_gb()
		lowest_gb = Math.min(lowest_gb, free)
		step = slot_step(
			base_id,
			kind,
			{
				alive,
				blocked,
				budget,
				command,
				dir,
				free_gb: free,
				from: cwd,
				now: now(),
				short,
				slots,
				...weight && { weight }
			}
		)
		id = step.id ?? base_id
		if (step.state != "waiting") {
			break
		}
		if (!told) {
			told = true
			write(`waiting for a ${kind} slot, ${step.ahead} ahead\n`)
		}
		if (now() - start >= wait_ms) {
			const at = now()
			const wait = (at - (slot_patch(id, slots) ?? start)) / 1000
			log_locked(
				slots,
				{
					...logged,
					blocked: [ ...blocked ],
					code: EXIT_AGAIN,
					free_gb: tenths(lowest_gb),
					gave_up: at,
					wait
				}
			)
			write(
				`queued ${kind}: ${step.ahead} ahead, held ${step.held.join(", ") || "none"}: run the same command again (a run of yours moved to the background still holds its slot until its notice comes: start none before)\n`
			)
			return EXIT_AGAIN
		}
		await sleep(POLL_MS)
	}
	const cores = String(weight ? cap_weight(weight, budget).cores : budget.cores)
	const workers = named && !args.some(each => each.startsWith(WORKERS_FLAG))
		? [ `${WORKERS_FLAG}=${cores}` ]
		: []
	const limit = kind == "vitest" && argv.some(each => VITEST_PROGRAM.test(each)) && !args.some(each => each.startsWith(TIMEOUT_FLAG))
		? [ `${TIMEOUT_FLAG}=${TEST_TIMEOUT_MS}` ]
		: []
	const heap = kind == "lint" && { NODE_OPTIONS: `${env["NODE_OPTIONS"] ?? ""} ${LINT_HEAP}`.trim() }
	const spawned = now()
	/** @type {number | undefined} */
	let since
	let code = 127
	/** @type {ReturnType<typeof watch_peak> | undefined} */
	let peak
	/** @type {ReturnType<typeof setInterval> | undefined} */
	let beating
	try {
		code = await new Promise(
			done => {
				const child = spawn(
					starts,
					[ ...shell ? passed.map(shell_word) : passed, ...workers, ...limit ],
					{
						cwd,
						env: { ...env, ...heap, ARTXE_SLOT_CORES: cores, CARGO_BUILD_JOBS: cores },
						shell,
						stdio: kind == "tsc" ? [ "inherit", "pipe", "pipe" ] : "inherit"
					}
				)
				/** @type {Buffer[]} */
				const output = []
				for (const stream of [ child.stdout, child.stderr ]) {
					stream?.on("data", chunk => output.push(chunk))
				}
				since = slot_patch(id, slots, { beat: now(), program: child.pid ?? 0 })
				beating = setInterval(
					() => {
						try {
							slot_patch(id, slots, { beat: now() })
						} catch (error) {
							write(`slot beat not written: ${String(error)}\n`)
						}
					},
					BEAT_MS
				)
				beating.unref()
				peak = watch_peak(child.pid, options.sample_ms, options.sample_after_ms)
				for (const signal of STOP_SIGNALS) {
					process.on(signal, stop)
				}
				process.on("exit", stop)
				child.on(
					"error",
					error => {
						unhook()
						write(`${error.message}\n`)
						done(127)
					}
				)
				child.on(
					"close",
					status => {
						unhook()
						if (output.length) {
							write(shortened(Buffer.concat(output).toString(), cwd))
						}
						done(status ?? 1)
					}
				)
				/** @returns {void} */
				function stop() {
					kill_tree(child.pid)
				}
				/** @returns {void} */
				function unhook() {
					for (const signal of STOP_SIGNALS) {
						process.off(signal, stop)
					}
					process.off("exit", stop)
				}
			}
		)
		return code
	} finally {
		clearInterval(beating)
		const at = now()
		const peak_mb = peak?.()
		log_locked(
			slots,
			{
				...logged,
				at,
				blocked: [ ...blocked ],
				code,
				free_gb: tenths(lowest_gb),
				run: (at - spawned) / 1000,
				wait: (spawned - (since ?? spawned)) / 1000,
				...peak_mb && { peak_mb }
			}
		)
		slot_release(id, slots)
	}
}
/**
 * only the holder of the steal folder removes a stale lock, so none removes a fresh one
 * @param {string} path
 * @param {number} stale_ms
 * @returns {boolean} whether the stale lock was removed
 */
function take_over(path, stale_ms) {
	const steal = `${path}.steal`
	try {
		if (!lock_stale(path, stale_ms)) {
			return false
		}
		mkdirSync(steal)
	} catch {
		try {
			if (Date.now() - statSync(steal).mtimeMs > stale_ms) {
				rmSync(steal, { force: true, recursive: true })
			}
		} catch {
		}
		return false
	}
	try {
		if (!lock_stale(path, stale_ms)) {
			return false
		}
		rmSync(path, { force: true, recursive: true })
		return true
	} catch {
		return false
	} finally {
		rmSync(steal, { force: true, recursive: true })
	}
}
/**
 * @param {number} value
 * @returns {number}
 */
function tenths(value) {
	return Math.round(value * 10) / 10
}
/**
 * @param {{ at: number, short?: boolean }} ticket
 * @returns {number} its place in the queue
 */
function turn(ticket) {
	return ticket.at - (ticket.short ? SHORT_AHEAD_MS : 0)
}
/**
 * @param {string} dir
 * @returns {string}
 */
function unchecked_line(dir) {
	const { due, full } = read_unchecked(dir)
	const { red, red_level = "full" } = read_check(dir)
	return `unchecked ${due} since the last green, ${full} since the last full green${red ? `, red (${red_level}) at ${red.slice(0, 9)}` : ""}\n`
}
/**
 * ls-files never writes the index, whose time counts as activity
 * @param {string} tree
 * @returns {number}
 */
function uncommitted_ms(tree) {
	const listed = spawnSync(
		"git",
		[ "-C", tree, "ls-files", "-z", "--modified", "--others", "--exclude-standard" ],
		{ encoding: "utf8", maxBuffer: 64 * 1024 * 1024, windowsHide: true }
	)
	return (listed.stdout ?? "").split("\0").reduce((last, name) => name ? Math.max(last, modified_ms(`${tree}/${name}`)) : last, 0)
}
/**
 * @param {string} cwd
 * @returns {string} the vitest.mjs a run in the folder resolves to, or nothing
 */
function vitest_script(cwd) {
	for (let folder = resolve(cwd); ; folder = dirname(folder)) {
		const path = `${folder}/node_modules/vitest/vitest.mjs`
		if (existsSync(path)) {
			return path
		}
		if (dirname(folder) == folder) {
			return ""
		}
	}
}
const STOP_SIGNALS = [ "SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK" ]
/**
 * @param {Weight} weight
 * @param {Weight} budget
 * @returns {Weight}
 */
function cap_weight(weight, budget) {
	return {
		cores: Math.min(weight.cores, budget.cores),
		dgpu: Math.min(weight.dgpu, budget.dgpu),
		igpu: Math.min(weight.igpu, budget.igpu),
		ram: Math.min(weight.ram, budget.ram)
	}
}
/**
 * @param {number | undefined} pid
 * @returns {void}
 */
export function kill_tree(pid) {
	if (!pid) {
		return
	}
	if (process.platform == "win32") {
		spawnSync("taskkill", [ "/pid", String(pid), "/T", "/F" ], { stdio: "ignore" })
		return
	}
	try {
		process.kill(pid, "SIGTERM")
	} catch {
		// already gone
	}
}
/**
 * @param {string} id
 * @param {string} kind
 * @param {{
 *   dir?: string,
 *   slots?: string,
 *   lock_stale_ms?: number,
 *   now?: number,
 *   alive?: (pid: number) => boolean,
 *   budget?: Weight,
 *   free_gb?: number,
 *   from?: string,
 *   wrapper?: number,
 *   command?: string,
 *   weight?: Weight,
 *   short?: boolean,
 *   blocked?: Set<string>,
 *   session?: string | undefined
 * }} options
 * @returns {{
 *   state: "held" | "ready" | "waiting",
 *   ahead: number,
 *   held: string[],
 *   id?: string
 * }} id: the ticket used, when not the one asked for
 */
export function slot_step(id, kind, options = {}) {
	const {
		alive = pid_alive,
		command = "",
		dir = CLAIMS_DIR,
		lock_stale_ms = LOCK_STALE_MS,
		now = Date.now(),
		session = process.env["CLAUDE_CODE_SESSION_ID"],
		slots = SLOTS_HOME,
		wrapper = process.pid
	} = options
	const budget = options.budget ?? slot_budget(availableParallelism(), totalmem() / GB)
	const free_gb = options.free_gb ?? freemem() / GB
	slot_weight(kind, budget)
	const unlock = lock(slots, lock_stale_ms)
	try {
		const files = read_slots(slots, now, alive)
		const same = files.filter(each => each.id == id || each.id.startsWith(`${id}-`))
		let used = id
		for (let count = 2; same.some(each => each.id == used && taken(each)); count++) {
			used = `${id}-${count}`
		}
		/** @type {SlotFile} */
		const own = same.find(each => each.wrapper == wrapper) ?? same.find(each => each.id == used) ?? {
			at: now,
			command,
			id: used,
			kind: FILE_KINDS[kind] ?? kind,
			program: 0,
			ready_at: 0,
			seen: now,
			state: "waiting",
			wrapper
		}
		if (!files.includes(own)) {
			files.push(own)
		}
		const was_ready = own.state == "ready"
		own.seen = now
		own.wrapper = wrapper
		if (options.from) {
			own.from = options.from
		}
		const weight = options.weight ?? SLOT_KINDS[kind]
		if (weight) {
			own.weight = weight
		}
		if (options.short) {
			own.short = true
		}
		if (FILE_KINDS[kind]) {
			own.as = kind
		}
		/** @type {Ticket[]} */
		const claimed = []
		for (const [ name, info ] of read_claims(dir, now, { alive, slots })) {
			// the caller's own claim must not block the runs it was taken for
			const own_claim = session && info.session == session && (info.kind == "alone" || kind == "comfy")
			if ((info.kind == "comfy" || info.kind == "alone") && !info.cut_off && !own_claim) {
				claimed.push({ at: Date.parse(info.at), held: true, id: `claim:${name}`, kind: info.kind })
			}
		}
		/** @type {Map<string, string[]>} */
		const reasons = new Map()
		const granted = slot_grants(
			[
				...files.filter(each => each == own || each.state != "waiting" || alive(each.wrapper)).map(
					each => ({
						at: each.at,
						held: each.state != "waiting",
						id: each.id,
						kind: each.kind,
						...each.short && { short: true },
						...each.weight && { weight: each.weight }
					})
				),
				...claimed
			],
			budget,
			free_gb,
			now,
			reasons
		)
		for (const each of own.state == "waiting" ? reasons.get(own.id) ?? [] : []) {
			options.blocked?.add(each)
		}
		let state = was_ready
			? "ready"
			: own.state == "held"
				? "held"
				: "waiting"
		for (const each of files) {
			if (granted.includes(each.id)) {
				if (each == own) {
					state = "held"
					each.state = "held"
				} else {
					each.state = "ready"
					each.ready_at = now
				}
			}
		}
		if (was_ready) {
			own.state = "held"
		}
		for (const each of files) {
			if (each == own || granted.includes(each.id)) {
				writeFileSync(`${slots}/${each.id}.json`, JSON.stringify(each))
			}
		}
		return {
			ahead: files.filter(each => each.state == "waiting" && turn(each) < turn(own)).length,
			held: [
				...files.filter(each => each.state != "waiting" && each != own).map(each => each.as ?? each.kind),
				...claimed.map(each => each.kind)
			],
			state: /** @type {"held" | "ready" | "waiting"} */(state)/**/,
			...own.id != id && { id: own.id }
		}
	} finally {
		unlock()
	}
	/**
	 * @param {SlotFile} file
	 * @returns {boolean} whether another run of the same command still owns the ticket
	 */
	function taken(file) {
		return file.wrapper != wrapper && (alive(file.wrapper) || file.state == "held" && file.program > 0 && alive(file.program))
	}
}
/**
 * @param {string} kind
 * @param {Weight} budget
 * @returns {Weight}
 */
export function slot_weight(kind, budget) {
	const weight = kind == "alone" ? budget : SLOT_KINDS[kind]
	if (!weight) {
		throw Error(`no slot kind ${kind}: ${Object.keys(SLOT_KINDS).join(", ")}, alone`)
	}
	return cap_weight(weight, budget)
}
/**
 * @param {Ticket[]} tickets
 * @param {Weight} budget
 * @returns {string}
 */
export function slots_line(tickets, budget) {
	const left = { ...budget }
	for (const each of tickets) {
		if (each.held) {
			take_weight(left, weight_of(each, budget))
		}
	}
	return `slots cores ${used("cores")}, ram ${used("ram")} GB, igpu ${used("igpu")}, dgpu ${used("dgpu")}`
	/**
	 * @param {keyof Weight} key
	 * @returns {string}
	 */
	function used(key) {
		return `${budget[key] - left[key]}/${budget[key]}`
	}
}
/**
 * @param {string} text
 * @returns {Partial<Weight>}
 */
export function slots_of(text) {
	/** @type {Partial<Weight>} */
	const slots = {}
	for (const line of text.split(LINE_BREAK)) {
		if (line.startsWith("- ") || line.startsWith("##")) {
			break
		}
		const match = SLOTS_LINE.exec(line)
		if (match) {
			for (const [ , key, count ] of String(match[1]).matchAll(SLOT_PAIR)) {
				slots[/** @type {keyof Weight} */(String(key).toLowerCase())/**/] = Number(count)
			}
			break
		}
	}
	return slots
}
/**
 * @param {Map<string, { worktree: string, at: string, cut_off: boolean, kind: string, apart: string[] }>} claims
 * @param {{ total?: number, browser?: number, comfy?: number }} caps
 * @param {{ tickets: Ticket[], budget: Weight, free_gb?: number, now?: number } | undefined} slots
 * @returns {string}
 */
export function summary(claims, caps = {}, slots = undefined) {
	const counted = [ ...claims.values() ].filter(info => !info.cut_off && info.kind != "note")
	const seats = seats_of([ ...claims ].filter(([ , info ]) => !info.cut_off && info.kind != "note"))
	const line = `live parts ${seats.size}${caps.total === undefined ? "" : `/${caps.total}`}, browser ${of("browser")}, comfy ${of("comfy")}, alone ${counted.filter(info => info.kind == "alone").length}`
	if (!slots) {
		return line
	}
	const { budget, free_gb = freemem() / GB, now = Date.now(), tickets } = slots
	const granted = slot_grants(tickets, budget, free_gb, now)
	// whatever would start with endless memory but does not now waits for memory
	const starts = slot_grants(tickets, budget, Infinity, now)
	const first = starts.find(id => !granted.includes(id))
	const held_back = tickets.find(each => each.id == first)
	const memory = held_back
		? `\nmemory holds the queue: ${free_gb.toFixed(1)} GB free, ${held_back.kind} ${held_back.command ?? held_back.id} needs ${weight_of(held_back, budget).ram} GB`
		: ""
	return `${line}\n${slots_line(tickets, budget)}${memory}`
	/**
	 * @param {"browser" | "comfy"} kind
	 * @returns {string}
	 */
	function of(kind) {
		return `${counted.filter(info => info.kind == kind).length}${caps[kind] === undefined ? "" : `/${caps[kind]}`}`
	}
}
/**
 * @param {string[]} args
 * @param {string} flag
 * @returns {string | undefined}
 */
function take_flag(args, flag) {
	const at = args.indexOf(flag)
	return at < 0 ? undefined : args.splice(at, 2)[1]
}
/**
 * @param {Weight} left
 * @param {Weight} weight
 * @returns {void}
 */
function take_weight(left, weight) {
	for (const key of SLOT_KEYS) {
		left[key] = Math.max(0, left[key] - weight[key])
	}
}
/**
 * @param {Ticket} ticket
 * @param {Weight} budget
 * @returns {Weight}
 */
function weight_of(ticket, budget) {
	return ticket.weight
		? cap_weight(ticket.weight, budget)
		: slot_weight(ticket.kind, budget)
}
if (process.argv[1] && import.meta.url == pathToFileURL(process.argv[1]).href) {
	const args = process.argv.slice(2)
	// after run, the program's own flags are left alone: only flags before the kind are ours
	const own_flags = args[0] == "run"
		? args.splice(
			1,
			args.findIndex(
				(each, at) => at > 0 && each != DIR_FLAG && each != TODO_FLAG && args[at - 1] != DIR_FLAG && args[at - 1] != TODO_FLAG
			) - 1
		)
		: args
	const todo = take_flag(own_flags, TODO_FLAG) ?? `${ROOT}/TODO.md`
	const dir = take_flag(own_flags, DIR_FLAG) ?? CLAIMS_DIR
	const [ command, id, worktree, kind = "part" ] = args
	const text = existsSync(todo) ? readFileSync(todo, "utf8") : ""
	if (command == "claim" || command == "list") {
		prune_claims(text, dir)
	}
	if (command == "run" && id) {
		slot_run(id, args.slice(2), { budget: slot_budget_of(text), dir }).then(
			code => {
				process.exitCode = code
			}
		)
	} else if (command == "claim" && id?.includes(":")) {
		const done = claim_pairs(parse_pairs(args.slice(1)), text, { dir })
		for (const each of done) {
			process.stdout.write(claim_line(each.id, each.result))
		}
		process.exitCode = done.some(each => each.result.ok) ? 0 : 1
	} else if (command == "claim" && id && worktree && KINDS.includes(kind)) {
		const [ done ] = claim_pairs([ { id, kind, worktree } ], text, { dir })
		const result = done?.result ?? { ok: false, reason: "nothing claimed" }
		process.stdout.write(claim_line(id, result))
		process.exitCode = result.ok ? 0 : 1
	} else if (command == "release" && id) {
		for (const each of release_all(args.slice(1), dir)) {
			if (!each.result.ok) {
				process.stdout.write(`refused release: ${each.result.reason}\n`)
				process.exitCode = 1
			}
		}
	} else if (command == "checked" && id && refuse_unproven(id, dir, args.slice(2))) {
		process.exitCode = 1
	} else if (command == "checked" && id && record_check(id, dir, args.slice(2))) {
		process.exitCode = 0
	} else if (command == "list") {
		// --brief is what a session repeats: its own claims and the counts
		const brief = args.includes("--brief")
		const session = process.env["CLAUDE_CODE_SESSION_ID"]
		const claims = read_claims(dir)
		for (const [ each, info ] of claims) {
			if (brief && (!session || info.session != session)) {
				continue
			}
			const idle = info.idle_ms
			const mark = info.cut_off
				? idle === undefined
					? " cut off"
					: " free to take"
				: ""
			process.stdout.write(
				`${each} ${info.worktree} ${info.kind} ${info.at} ${minutes_since(info.at)}min${idle === undefined ? "" : ` idle ${Math.floor(idle / 60000)}min`}${mark}\n`
			)
		}
		const files = read_slots()
		/** @type {Ticket[]} */
		const tickets = files.map(
			each => ({
				at: each.at,
				command: each.command,
				held: each.state != "waiting",
				id: each.id,
				kind: each.kind,
				...each.short && { short: true },
				...each.weight && { weight: each.weight }
			})
		)
		for (const each of brief ? [] : files) {
			process.stdout.write(
				`slot ${each.as ?? each.kind} ${each.state} ${Math.floor((Date.now() - each.at) / 60000)}min ${each.command}\n`
			)
		}
		for (const [ each, info ] of claims) {
			if (!info.cut_off && (info.kind == "comfy" || info.kind == "alone")) {
				tickets.push({ at: Date.parse(info.at), held: true, id: `claim:${each}`, kind: info.kind })
			}
		}
		process.stdout.write(`${summary(claims, caps_of(text), { budget: slot_budget_of(text), tickets })}\n`)
		process.stdout.write(unchecked_line(dir))
		for (const line of brief ? [] : runs_lines(SLOTS_HOME, Date.now())) {
			process.stdout.write(`${line}\n`)
		}
	} else {
		process.stdout.write(
			`usage: claim <id> <worktree> [${KINDS.join("|")}] | claim <id>:<worktree>[:kind]... | release <id>[:<worktree>]... | checked <commit> [quick] [red] | list [--brief] | run <kind> <node|npx|npm|pnpm|cargo> [args...]; each with [--todo <file>] [--dir <claims folder>]\n`
		)
		process.exitCode = 1
	}
}