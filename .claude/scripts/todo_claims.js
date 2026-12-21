import { spawn, spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import {
	existsSync,
	mkdirSync,
	readFileSync,
	readdirSync,
	rmSync,
	statSync,
	writeFileSync
} from "node:fs"
import {
	availableParallelism,
	freemem,
	homedir,
	totalmem
} from "node:os"
import { basename, dirname, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
const WORKTREE_ROOT = /\/(?:\.tmp\/wt|\.claude\/worktrees)\/[^/]+$/
const WORKTREE_PATH = /(?:^|\/)(?:\.tmp\/wt|\.claude\/worktrees)\//
const BACKSLASH = /\\/g
const ROOT = repo_root()
const CLAIMS_DIR = `${ROOT}/.tmp/claims`
const UNTRACKED_IDS = [ "claude-notes", "full-check" ]
const JSON_FILE = /\.json$/
export const APART = /apart\s+([^:;]*)/
export const WORD = /[^\s,;]+/g
export const ITEM = /^- (\[[^\]]+\])\s*((?:(?:after|apart)\s[^:]*:\s*)*)(.*)$/
const DIR_FLAG = "--dir"
const TODO_FLAG = "--todo"
const KINDS = [
	"part",
	"browser",
	"comfy",
	"alone",
	"note"
]
const GRACE_MS = 60 * 60 * 1000
const YOUNG_MS = 30 * 60 * 1000
const NOTE_GRACE_MS = 2 * 60 * 60 * 1000
const IDLE_MS = 6 * 60 * 60 * 1000
const GITDIR_LINE = /^gitdir:\s*(.+?)\s*$/
const LOCK_STALE_MS = 10 * 1000
const LOCK_WAIT_MS = 5 * 1000
const CAPS_LINE = /^caps:\s*(.*)$/i
const CAP_PAIR = /(total|browser|comfy)\s+(\d+)/gi
const SLOTS_LINE = /^slots:\s*(.*)$/i
const SLOT_PAIR = /(cores|ram|igpu|dgpu)\s+(\d+(?:\.\d+)?)/gi
const SLOTS_HOME = resolve(homedir(), ".claude", "slots").replace(BACKSLASH, "/")
const WAIT_MS = 100 * 1000
const FAST_MS = 20 * 1000
const READY_MS = 90 * 1000
const WAITING_MS = 240 * 1000
const POLL_MS = 1000
const RESERVE_GB = 12
const CORE_SHARE = 0.75
const GB = 1024 ** 3
const EXIT_AGAIN = 75
const SLOT_PROGRAMS = [ "node", "npx", "npm", "pnpm", "cargo" ]
const SHELL_PROGRAMS = [ "npx", "npm", "pnpm" ]
/** @import { SlotFile, Ticket, Weight } from "./todo_claims_types.js" */
/** @type {(keyof Weight)[]} */
const SLOT_KEYS = [ "cores", "ram", "igpu", "dgpu" ]
/** What one run of a kind may use at its peak: logical cores, GB of RAM, a low-power GPU share, the high-performance GPU. */
export const SLOT_KINDS = /** @type {Record<string, Weight>} */({
	browser: { cores: 4, dgpu: 0, igpu: 1, ram: 4 },
	comfy: { cores: 2, dgpu: 1, igpu: 0, ram: 8 },
	tsc: { cores: 4, dgpu: 0, igpu: 0, ram: 9 },
	vitest: { cores: 4, dgpu: 0, igpu: 0, ram: 3 },
	wasm: { cores: 8, dgpu: 0, igpu: 0, ram: 6 }
})/**/
/**
 * @param {string} text the TODO file's text
 * @param {string} id an item's id without brackets
 * @returns {string[]} the ids the item says it is apart from
 */
export function apart_of(text, id) {
	const line = text.split(/\r?\n/).find(
		each => each.startsWith(`- [${id}]`)
	)
	const match = line ? ITEM.exec(line) : null
	return APART.exec(match?.[2] ?? "")?.[1]?.match(WORD) ?? []
}
/**
 * The caps a TODO file's head names, in a line `caps: total N, browser N, comfy N`.
 * @param {string} text the TODO file's text
 * @returns {{ total?: number, browser?: number, comfy?: number }} the caps named; a key not named has none
 */
export function caps_of(text) {
	/** @type {{ total?: number, browser?: number, comfy?: number }} */
	const caps = {}
	for (const line of text.split(/\r?\n/)) {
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
 * @param {string} id an item's id without brackets
 * @param {string} worktree the worktree path the part works in, or - for a main-session claim
 * @param {{
 *   kind?: string,
 *   apart?: string[],
 *   alive?: (pid: number) => boolean,
 *   caps?: { total?: number, browser?: number, comfy?: number },
 *   dir?: string,
 *   now?: number
 * }} options kind part, browser, comfy, alone or note; the ids the item is apart from; the caps (none when not named); the claims folder; the clock
 * @returns {{ ok: true, took_over?: string } | { ok: false, reason: string }} whether the claim was made, and why not
 */
export function claim(id, worktree, options = {}) {
	const {
		apart = [],
		caps = {},
		dir = CLAIMS_DIR,
		kind = "part",
		now = Date.now()
	} = options
	const unlock = lock(dir)
	try {
		const claims = read_claims(dir, now)
		const own = claims.get(id)
		if (own && !own.cut_off) {
			return {
				ok: false,
				reason: `taken by ${own.worktree} since ${own.at}`
			}
		}
		/** @type {[string, { worktree: string, at: string, cut_off: boolean, kind: string, apart: string[] }][]} */
		const live = [ ...claims ].filter(([ , info ]) => !info.cut_off)
		for (const [ other, info ] of live) {
			if (other != id && (apart.includes(other) || info.apart.includes(id))) {
				return {
					ok: false,
					reason: `apart from working ${other}`
				}
			}
		}
		const counted = live.filter(
			([ , info ]) => info.kind != "note"
		)
		if (kind != "note" && counted.some(
			([ , info ]) => info.kind == "alone"
		)) {
			return {
				ok: false,
				reason: "an alone claim is running"
			}
		}
		if (kind == "alone" && counted.length) {
			return {
				ok: false,
				reason: "alone needs nothing else running"
			}
		}
		if (kind == "alone" && read_slots(
			dir,
			now,
			options.alive ?? pid_alive
		).some(
			file => file.state != "waiting"
		)) {
			return {
				ok: false,
				reason: "a run slot is held"
			}
		}
		if (kind != "note" && caps.total !== undefined && counted.length >= caps.total) {
			return {
				ok: false,
				reason: `${caps.total} parts already run`
			}
		}
		if (kind == "browser" && caps.browser !== undefined && counted.filter(
			([ , info ]) => info.kind == "browser"
		).length >= caps.browser) {
			return {
				ok: false,
				reason: `${caps.browser} browser parts already run`
			}
		}
		if (kind == "comfy" && caps.comfy !== undefined && counted.filter(
			([ , info ]) => info.kind == "comfy"
		).length >= caps.comfy) {
			return {
				ok: false,
				reason: `${caps.comfy} comfy jobs already run`
			}
		}
		writeFileSync(
			`${dir}/${id}.json`,
			JSON.stringify(
				{
					apart,
					at: new Date(now).toISOString(),
					id,
					kind,
					worktree
				}
			)
		)
		return own
			? {
				ok: true,
				took_over: own.worktree
			}
			: { ok: true }
	} finally {
		unlock()
	}
}
/**
 * @param {string} id an item's id without brackets
 * @param {ReturnType<typeof claim>} result the claim's outcome
 * @returns {string} the line to print
 */
function claim_line(id, result) {
	if (!result.ok) {
		return `refused ${id}: ${result.reason}\n`
	}
	return result.took_over
		? `claimed ${id} (took over cut off ${result.took_over})\n`
		: `claimed ${id}\n`
}
/**
 * @param {{ id: string, worktree: string, kind: string }[]} pairs the pairs to claim in order
 * @param {string} todo_text the TODO file's text, for each item's apart ids and the caps
 * @param {{ dir?: string, now?: number }} options the claims folder; the clock
 * @returns {{
 *   id: string,
 *   result: ReturnType<typeof claim>
 * }[]} each pair's outcome, a later pair counted against the earlier ones
 */
export function claim_pairs(pairs, todo_text, options = {}) {
	const caps = caps_of(todo_text)
	return pairs.map(
		({ id, kind, worktree }) => {
			const why = claim_refusal(todo_text, id, worktree, kind)
			return {
				id,
				result: why
					? { ok: false, reason: why }
					: claim(
						id,
						worktree,
						{
							...options,
							apart: apart_of(todo_text, id),
							caps,
							kind
						}
					)
			}
		}
	)
}
/**
 * @param {string} todo_text the TODO file's text, empty when none was read
 * @param {string} id an item's id without brackets
 * @param {string} worktree the worktree the claim names
 * @param {string} kind the claim's kind
 * @returns {string | null} why the claim is refused before the claims folder is read, or null
 */
export function claim_refusal(todo_text, id, worktree, kind) {
	if (worktree != "-" && !is_worktree_path(worktree)) {
		return `worktree ${worktree} is neither - nor a path under .tmp/wt/ or .claude/worktrees/`
	}
	const own = basename(
		worktree.replace(BACKSLASH, "/")
	) == id
	const answers_item = kind == "note" || worktree == "-" || own || UNTRACKED_IDS.includes(id)
	if (todo_text && !answers_item && !todo_text.split(/\r?\n/).some(
		each => each.startsWith(`- [${id}]`)
	)) {
		return "done or gone"
	}
	return null
}
/**
 * @param {string} worktree a claim's worktree
 * @param {number} now the clock
 * @returns {boolean} whether the worktree stands but its git log (logs/HEAD) saw no commit or checkout for six hours
 */
function is_idle(worktree, now) {
	const dot_git = resolve(ROOT, worktree, ".git")
	try {
		const match = GITDIR_LINE.exec(readFileSync(dot_git, "utf8"))
		if (!match) {
			return false
		}
		return now - statSync(
			resolve(
				ROOT,
				worktree,
				match[1] ?? "",
				"logs/HEAD"
			)
		).mtimeMs > IDLE_MS
	} catch {
		return false
	}
}
/**
 * @param {string} worktree a claim's worktree
 * @returns {boolean} whether it is a path under .tmp/wt/ or .claude/worktrees/, the only kind whose absence marks a claim cut off
 */
function is_worktree_path(worktree) {
	return WORKTREE_PATH.test(
		worktree.replace(BACKSLASH, "/")
	)
}
/**
 * @param {string} dir the claims folder
 * @returns {() => void} releases the lock
 */
function lock(dir) {
	mkdirSync(dir, { recursive: true })
	const path = `${dir}/.lock`
	const start = Date.now()
	for (;;) {
		try {
			mkdirSync(path)
			return () => rmSync(
				path,
				{ force: true, recursive: true }
			)
		} catch (error) {
			if (/** @type {NodeJS.ErrnoException} */(error)/**/.code != "EEXIST") {
				throw error
			}
		}
		try {
			if (Date.now() - statSync(path).mtimeMs > LOCK_STALE_MS) {
				rmSync(
					path,
					{ force: true, recursive: true }
				)
				continue
			}
		} catch {
			continue
		}
		if (Date.now() - start > LOCK_WAIT_MS) {
			throw new Error(
				`claims lock ${path} stayed held`
			)
		}
		Atomics.wait(
			new Int32Array(new SharedArrayBuffer(4)),
			0,
			0,
			50
		)
	}
}
/**
 * @param {string} id an item's id without brackets
 * @param {string[]} apart the ids the item says it is apart from
 * @param {Map<string, { worktree: string, cut_off: boolean }>} claims the claims read
 * @returns {string} the mark to append to the item's listing line, or an empty string
 */
export function mark_for(id, apart, claims) {
	const own = claims.get(id)
	if (own) {
		return own.cut_off ? ` (cut off: ${own.worktree} gone)` : ` (working: ${own.worktree})`
	}
	const partner = apart.find(
		other => claims.get(other)?.cut_off === false
	)
	return partner ? ` (apart from working ${partner})` : ""
}
/**
 * @param {string} at a claim's ISO time
 * @param {number} now the clock
 * @returns {number} whole minutes since the claim
 */
export function minutes_since(at, now = Date.now()) {
	return Math.max(
		0,
		Math.floor((now - Date.parse(at)) / 60000)
	)
}
/**
 * @param {string[]} args the pair arguments, each id:worktree or id:worktree:kind
 * @returns {{ id: string, worktree: string, kind: string }[]} the pairs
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
				? {
					id,
					kind,
					worktree: rest.slice(0, last)
				}
				: { id, kind: "part", worktree: rest }
		}
	)
}
/**
 * @param {number} pid
 * @returns {boolean} whether a process with the id lives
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
 * @param {string} todo_text the TODO file's text; empty deletes nothing
 * @param {string} dir the claims folder
 * @returns {string[]} the ids whose claims were deleted because no item line of the text starts with their id
 */
export function prune_claims(todo_text, dir = CLAIMS_DIR) {
	/** @type {string[]} */
	const removed = []
	if (!todo_text) {
		return removed
	}
	const lines = todo_text.split(/\r?\n/)
	for (const [ id, info ] of read_claims(dir)) {
		const own = basename(
			info.worktree.replace(BACKSLASH, "/")
		) == id
		if (!own && !UNTRACKED_IDS.includes(id) && !lines.some(
			each => each.startsWith(`- [${id}]`)
		)) {
			rmSync(
				`${dir}/${id}.json`,
				{ force: true }
			)
			removed.push(id)
		}
	}
	return removed
}
/**
 * @param {string} dir the claims folder
 * @param {number} now the clock
 * @returns {Map<string, { worktree: string, at: string, cut_off: boolean, kind: string, apart: string[] }>} each claimed id with its worktree, time, kind and whether it is cut off (worktree gone for an hour or idle in git for six hours, or a - claim older than two hours)
 */
export function read_claims(
	dir = CLAIMS_DIR,
	now = Date.now()
) {
	/** @type {Map<string, { worktree: string, at: string, cut_off: boolean, kind: string, apart: string[] }>} */
	const claims = new Map()
	if (!existsSync(dir)) {
		return claims
	}
	for (const name of readdirSync(dir)) {
		if (JSON_FILE.test(name)) {
			const data = JSON.parse(
				readFileSync(`${dir}/${name}`, "utf8")
			)
			const worktree = String(data.worktree)
			const at = String(data.at)
			claims.set(
				String(data.id),
				{
					apart: Array.isArray(data.apart) ? data.apart.map(String) : [],
					at,
					cut_off: worktree == "-"
						? now - Date.parse(at) > NOTE_GRACE_MS
						: is_worktree_path(worktree) && !existsSync(resolve(ROOT, worktree)) && now - Date.parse(at) > GRACE_MS || is_idle(worktree, now),
					kind: String(data.kind ?? "part"),
					worktree
				}
			)
		}
	}
	return claims
}
/**
 * @param {string} folder the slots folder, machine-wide
 * @param {number} now the clock
 * @param {(pid: number) => boolean} alive whether a process lives
 * @returns {SlotFile[]} the tickets in the slots folder; a held one whose processes are dead, a ready one past 90 s and a waiting one not asked for in 240 s are deleted
 */
export function read_slots(
	folder = SLOTS_HOME,
	now = Date.now(),
	alive = pid_alive
) {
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
				const data = JSON.parse(
					readFileSync(`${folder}/${name}`, "utf8")
				)
				file = {
					at: Number(data.at),
					command: String(data.command ?? ""),
					id: String(data.id),
					kind: String(data.kind),
					program: Number(data.program) || 0,
					ready_at: Number(data.ready_at) || 0,
					seen: Number(data.seen),
					state: data.state == "held" || data.state == "ready" ? data.state : "waiting",
					wrapper: Number(data.wrapper) || 0
				}
			} catch {
				continue
			}
			const dead = file.state == "held"
				? !alive(file.wrapper) && !alive(file.program)
				: file.state == "ready"
					? now - file.ready_at > READY_MS
					: now - file.seen > WAITING_MS
			if (dead) {
				rmSync(
					`${folder}/${name}`,
					{ force: true }
				)
			} else {
				files.push(file)
			}
		}
	}
	return files
}
/**
 * @param {string} id an item's id without brackets
 * @param {string} dir the claims folder
 * @param {{ worktree?: string | undefined, now?: number }} options the worktree the caller works in; the clock
 * @returns {{ ok: true } | { ok: false, reason: string }} a claim younger than 30 minutes is kept unless the caller names its own worktree
 */
export function release(id, dir = CLAIMS_DIR, options = {}) {
	const { now = Date.now(), worktree } = options
	const own = read_claims(dir, now).get(id)
	if (own && worktree !== own.worktree && now - Date.parse(own.at) < YOUNG_MS) {
		return {
			ok: false,
			reason: `${id} is held by ${own.worktree}, claimed ${minutes_since(own.at, now)} minutes ago: name its worktree to release it`
		}
	}
	rmSync(
		`${dir}/${id}.json`,
		{ force: true }
	)
	return { ok: true }
}
/**
 * @param {string[]} args `<id>` or `<id>:<worktree>` each; or the old `<id> <worktree>` pair
 * @param {string} dir the claims folder
 * @returns {{ id: string, result: ReturnType<typeof release> }[]} each id released in turn
 */
export function release_all(args, dir = CLAIMS_DIR) {
	const [ first = "", second = "" ] = args
	const old_pair = args.length == 2 && !first.includes(":") && /[/\\]/.test(second)
	const pairs = old_pair
		? [
			{ id: first, worktree: second }
		]
		: args.map(
			each => {
				const at = each.indexOf(":")
				return at < 0
					? { id: each, worktree: undefined }
					: {
						id: each.slice(0, at),
						worktree: each.slice(at + 1)
					}
			}
		)
	return pairs.map(
		({ id, worktree }) => ({
			id,
			result: release(id, dir, { worktree })
		})
	)
}
/** @returns {string} the repository root with forward slashes, from the script's own place (a worktree copy resolves to the main tree) */
function repo_root() {
	const here = resolve(
		dirname(fileURLToPath(import.meta.url)),
		"../.."
	).replace(BACKSLASH, "/")
	const cut = here.search(WORKTREE_ROOT)
	return cut < 0 ? here : here.slice(0, cut)
}
/**
 * @param {number} logical the PC's logical cores
 * @param {number} total_gb its RAM
 * @returns {Weight} what all runs holding a slot may use together
 */
export function slot_budget(logical, total_gb) {
	return {
		cores: Math.max(
			4,
			Math.floor(logical * CORE_SHARE)
		),
		dgpu: 1,
		igpu: 3,
		ram: Math.max(
			6,
			Math.floor(total_gb - RESERVE_GB)
		)
	}
}
/**
 * @param {string} text the TODO file's text
 * @returns {Weight} the budget of this PC with the keys the head's line `slots: cores N, ram N, igpu N, dgpu N` names replaced
 */
export function slot_budget_of(text) {
	return {
		...slot_budget(
			availableParallelism(),
			totalmem() / GB
		),
		...slots_of(text)
	}
}
/**
 * The tickets that get their slot now: oldest first, each fitting in what the held ones leave and in the free RAM; the
 * oldest one that does not fit keeps its weight reserved, so a younger one passes it only beside it.
 * @param {Ticket[]} tickets the held and the waiting
 * @param {Weight} budget
 * @param {number} free_gb the PC's free RAM now
 * @returns {string[]} the ids granted
 */
export function slot_grants(tickets, budget, free_gb) {
	const left = { ...budget }
	let any_held = false
	let free = free_gb
	let reserved = false
	/** @type {string[]} */
	const granted = []
	for (const each of tickets) {
		if (each.held) {
			any_held = true
			take_weight(
				left,
				slot_weight(each.kind, budget)
			)
		}
	}
	const waiting = tickets.filter(each => !each.held).sort((a, b) => a.at - b.at)
	for (const each of waiting) {
		const weight = slot_weight(each.kind, budget)
		if (SLOT_KEYS.every(
			key => weight[key] <= left[key]
		) && (!any_held || weight.ram <= free)) {
			granted.push(each.id)
			take_weight(left, weight)
			free -= weight.ram
			any_held = true
		} else if (!reserved) {
			reserved = true
			take_weight(left, weight)
		}
	}
	return granted
}
/**
 * @param {string} kind a slot kind, or alone
 * @param {string} cwd
 * @param {string[]} argv the program and its arguments
 * @returns {string} an id the same command in the same folder gets again
 */
function slot_id(kind, cwd, argv) {
	return createHash("sha1").update(
		JSON.stringify([ kind, cwd, argv ])
	)
		.digest("hex")
		.slice(0, 12)
}
/**
 * @param {string} id a ticket's id, which names the command
 * @param {string} slots the slots folder
 * @param {Partial<SlotFile>} change the fields to set
 * @returns {void}
 */
function slot_patch(id, slots, change) {
	const unlock = lock(slots)
	try {
		const path = `${slots}/${id}.json`
		if (existsSync(path)) {
			writeFileSync(
				path,
				JSON.stringify(
					{
						...JSON.parse(readFileSync(path, "utf8")),
						...change
					}
				)
			)
		}
	} finally {
		unlock()
	}
}
/**
 * @param {string} id
 * @param {string} slots the slots folder
 * @returns {void}
 */
export function slot_release(id, slots = SLOTS_HOME) {
	const unlock = lock(slots)
	try {
		rmSync(
			`${slots}/${id}.json`,
			{ force: true }
		)
	} finally {
		unlock()
	}
}
/**
 * Takes a slot of the kind, runs the program with its output passed through, and frees the slot.
 * @param {string} kind a slot kind, or alone
 * @param {string[]} argv node, npx, npm, pnpm or cargo and its arguments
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
 *   write?: (text: string) => void
 * }} options the claims folder; the budget; the program's folder and environment; the clock and the sleep; whether a process lives; the free RAM; where messages go
 * @returns {Promise<number>} the program's exit code, or 75 when the same command is to be run again, 2 for a wrong call
 */
export async function slot_run(kind, argv, options = {}) {
	const {
		alive = pid_alive,
		cwd = process.cwd(),
		dir = CLAIMS_DIR,
		env = process.env,
		free_gb = () => freemem() / GB,
		now = Date.now,
		sleep = ms => new Promise(done => setTimeout(done, ms)),
		slots = SLOTS_HOME,
		write = text => process.stdout.write(text)
	} = options
	const budget = options.budget ?? slot_budget(
		availableParallelism(),
		totalmem() / GB
	)
	const [ program = "", ...args ] = argv
	if (kind != "alone" && !SLOT_KINDS[kind]) {
		write(
			`no slot kind ${kind}: ${Object.keys(SLOT_KINDS).join(", ")}, alone\n`
		)
		return 2
	}
	if (!SLOT_PROGRAMS.includes(program)) {
		write(
			`a slot runs ${SLOT_PROGRAMS.join(", ")} only, not ${program}\n`
		)
		return 2
	}
	const id = slot_id(kind, cwd, argv)
	const start = now()
	const command = argv.slice(0, 3).join(" ")
	/** @type {ReturnType<typeof slot_step>} */
	let step
	for (;;) {
		step = slot_step(
			id,
			kind,
			{
				alive,
				budget,
				command,
				dir,
				free_gb: free_gb(),
				now: now(),
				slots
			}
		)
		if (step.state != "waiting") {
			break
		}
		if (now() - start >= WAIT_MS) {
			write(
				`queued ${kind}: ${step.ahead} ahead, held ${step.held.join(", ") || "none"}: run the same command again\n`
			)
			return EXIT_AGAIN
		}
		await sleep(POLL_MS)
	}
	if (now() - start > FAST_MS) {
		slot_patch(
			id,
			slots,
			{ ready_at: now(), state: "ready" }
		)
		write(
			"slot ready: run the same command again\n"
		)
		return EXIT_AGAIN
	}
	const cores = String(
		slot_weight(kind, budget).cores
	)
	try {
		return await new Promise(
			done => {
				const child = spawn(
					program,
					args,
					{
						cwd,
						env: {
							...env,
							ARTXE_SLOT_CORES: cores,
							CARGO_BUILD_JOBS: cores
						},
						shell: SHELL_PROGRAMS.includes(program) && process.platform == "win32",
						stdio: "inherit"
					}
				)
				slot_patch(
					id,
					slots,
					{ program: child.pid ?? 0 }
				)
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
					code => {
						unhook()
						done(code ?? 1)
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
	} finally {
		slot_release(id, slots)
	}
}
const STOP_SIGNALS = [
	"SIGINT",
	"SIGTERM",
	"SIGHUP",
	"SIGBREAK"
]
/**
 * Ends a process and everything it started (on Windows npx's cmd.exe tree is not ended with it).
 * @param {number | undefined} pid the process
 * @returns {void}
 */
export function kill_tree(pid) {
	if (!pid) {
		return
	}
	if (process.platform == "win32") {
		spawnSync(
			"taskkill",
			[ "/pid", String(pid), "/T", "/F" ],
			{ stdio: "ignore" }
		)
		return
	}
	try {
		process.kill(pid, "SIGTERM")
	} catch {
		// already gone
	}
}
/**
 * Takes or keeps the place of one command in the queue, grants every ticket that now fits, and says where the own one is.
 * @param {string} id the ticket's id
 * @param {string} kind a slot kind, or alone
 * @param {{
 *   dir?: string,
 *   slots?: string,
 *   now?: number,
 *   alive?: (pid: number) => boolean,
 *   budget?: Weight,
 *   free_gb?: number,
 *   wrapper?: number,
 *   command?: string
 * }} options the claims folder; the clock; whether a process lives; the budget; the free RAM; the asking process; the command's first words
 * @returns {{
 *   state: "held" | "ready" | "waiting",
 *   ahead: number,
 *   held: string[]
 * }} held when the own ticket was granted now, ready when an earlier grant was kept for it; both are now held; the waiting ones older than the own; the kinds held
 */
export function slot_step(id, kind, options = {}) {
	const {
		alive = pid_alive,
		command = "",
		dir = CLAIMS_DIR,
		now = Date.now(),
		slots = SLOTS_HOME,
		wrapper = process.pid
	} = options
	const budget = options.budget ?? slot_budget(
		availableParallelism(),
		totalmem() / GB
	)
	const free_gb = options.free_gb ?? freemem() / GB
	slot_weight(kind, budget)
	const unlock = lock(slots)
	try {
		const files = read_slots(slots, now, alive)
		/** @type {SlotFile} */
		const own = files.find(each => each.id == id) ?? {
			at: now,
			command,
			id,
			kind,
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
		/** @type {Ticket[]} */
		const claimed = []
		for (const [ name, info ] of read_claims(dir, now)) {
			if (!info.cut_off && (info.kind == "comfy" || info.kind == "alone")) {
				claimed.push(
					{
						at: Date.parse(info.at),
						held: true,
						id: `claim:${name}`,
						kind: info.kind
					}
				)
			}
		}
		const granted = slot_grants(
			[
				...files.map(
					each => ({
						at: each.at,
						held: each.state != "waiting",
						id: each.id,
						kind: each.kind
					})
				),
				...claimed
			],
			budget,
			free_gb
		)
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
				writeFileSync(
					`${slots}/${each.id}.json`,
					JSON.stringify(each)
				)
			}
		}
		return {
			ahead: files.filter(
				each => each.state == "waiting" && each.at < own.at
			).length,
			held: [
				...files.filter(
					each => each.state != "waiting" && each != own
				),
				...claimed
			].map(each => each.kind),
			state: /** @type {"held" | "ready" | "waiting"} */(state)/**/
		}
	} finally {
		unlock()
	}
}
/**
 * @param {string} kind a slot kind, or alone
 * @param {Weight} budget
 * @returns {Weight} the kind's weight, never more than the budget (alone: all of it)
 */
export function slot_weight(kind, budget) {
	const weight = kind == "alone" ? budget : SLOT_KINDS[kind]
	if (!weight) {
		throw Error(
			`no slot kind ${kind}: ${Object.keys(SLOT_KINDS).join(", ")}, alone`
		)
	}
	return {
		cores: Math.min(weight.cores, budget.cores),
		dgpu: Math.min(weight.dgpu, budget.dgpu),
		igpu: Math.min(weight.igpu, budget.igpu),
		ram: Math.min(weight.ram, budget.ram)
	}
}
/**
 * @param {Ticket[]} tickets the held and the waiting
 * @param {Weight} budget
 * @returns {string} the line `slots cores a/b, ram a/b GB, igpu a/b, dgpu a/b` of what the held ones use
 */
export function slots_line(tickets, budget) {
	const left = { ...budget }
	for (const each of tickets) {
		if (each.held) {
			take_weight(
				left,
				slot_weight(each.kind, budget)
			)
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
 * @param {string} text the TODO file's text
 * @returns {Partial<Weight>} the keys the head's line `slots: cores N, ram N, igpu N, dgpu N` names
 */
export function slots_of(text) {
	/** @type {Partial<Weight>} */
	const slots = {}
	for (const line of text.split(/\r?\n/)) {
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
 * @param {Map<string, { worktree: string, at: string, cut_off: boolean, kind: string, apart: string[] }>} claims the claims read
 * @param {{ total?: number, browser?: number, comfy?: number }} caps the caps named
 * @param {{ tickets: Ticket[], budget: Weight } | undefined} slots the run slots held and waiting, when listed
 * @returns {string} one line with the live counts against the caps named, and a slots line after it when slots are given
 */
export function summary(
	claims,
	caps = {},
	slots = undefined
) {
	const counted = [ ...claims.values() ].filter(
		info => !info.cut_off && info.kind != "note"
	)
	const line = `live parts ${counted.length}${caps.total === undefined ? "" : `/${caps.total}`}, browser ${of("browser")}, comfy ${of("comfy")}, alone ${counted.filter(info => info.kind == "alone").length}`
	return slots ? `${line}\n${slots_line(slots.tickets, slots.budget)}` : line
	/**
	 * @param {"browser" | "comfy"} kind
	 * @returns {string}
	 */
	function of(kind) {
		return `${counted.filter(info => info.kind == kind).length}${caps[kind] === undefined ? "" : `/${caps[kind]}`}`
	}
}
/**
 * @param {string[]} args the arguments; the flag and its value are removed
 * @param {string} flag the flag's name
 * @returns {string | undefined} the flag's value, if given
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
		slot_run(
			id,
			args.slice(2),
			{
				budget: slot_budget_of(text),
				dir
			}
		).then(
			code => {
				process.exitCode = code
			}
		)
	} else if (command == "claim" && id?.includes(":")) {
		const done = claim_pairs(
			parse_pairs(args.slice(1)),
			text,
			{ dir }
		)
		for (const each of done) {
			process.stdout.write(
				claim_line(each.id, each.result)
			)
		}
		process.exitCode = done.some(each => each.result.ok) ? 0 : 1
	} else if (command == "claim" && id && worktree && KINDS.includes(kind)) {
		const [ done ] = claim_pairs(
			[ { id, kind, worktree } ],
			text,
			{ dir }
		)
		const result = done?.result ?? {
			ok: false,
			reason: "nothing claimed"
		}
		process.stdout.write(claim_line(id, result))
		process.exitCode = result.ok ? 0 : 1
	} else if (command == "release" && id) {
		for (const each of release_all(args.slice(1), dir)) {
			if (!each.result.ok) {
				process.stdout.write(
					`refused release: ${each.result.reason}\n`
				)
				process.exitCode = 1
			}
		}
	} else if (command == "list") {
		const claims = read_claims(dir)
		for (const [ each, info ] of claims) {
			process.stdout.write(
				`${each} ${info.worktree} ${info.kind} ${info.at} ${minutes_since(info.at)}min${info.cut_off ? " cut off" : ""}\n`
			)
		}
		const files = read_slots()
		/** @type {Ticket[]} */
		const tickets = files.map(
			each => ({
				at: each.at,
				held: each.state != "waiting",
				id: each.id,
				kind: each.kind
			})
		)
		for (const each of files) {
			process.stdout.write(
				`slot ${each.kind} ${each.state} ${Math.floor((Date.now() - each.at) / 60000)}min ${each.command}\n`
			)
		}
		for (const [ each, info ] of claims) {
			if (!info.cut_off && (info.kind == "comfy" || info.kind == "alone")) {
				tickets.push(
					{
						at: Date.parse(info.at),
						held: true,
						id: `claim:${each}`,
						kind: info.kind
					}
				)
			}
		}
		process.stdout.write(
			`${summary(claims, caps_of(text), { budget: slot_budget_of(text), tickets })}\n`
		)
	} else {
		process.stdout.write(
			`usage: claim <id> <worktree> [${KINDS.join("|")}] | claim <id>:<worktree>[:kind]... | release <id>[:<worktree>]... | list | run <kind> <node|npx|npm|pnpm|cargo> [args...]; each with [--todo <file>] [--dir <claims folder>]\n`
		)
		process.exitCode = 1
	}
}