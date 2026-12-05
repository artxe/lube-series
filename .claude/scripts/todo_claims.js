import {
	existsSync,
	mkdirSync,
	readFileSync,
	readdirSync,
	rmSync,
	statSync,
	writeFileSync
} from "node:fs"
import { pathToFileURL } from "node:url"
const CLAIMS_DIR = ".tmp/claims"
const JSON_FILE = /\.json$/
export const APART = /apart\s+([^:;]*)/
export const WORD = /[^\s,;]+/g
export const ITEM = /^- (\[[^\]]+\])\s*((?:(?:after|apart)\s[^:]*:\s*)*)(.*)$/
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
const LOCK_STALE_MS = 10 * 1000
const LOCK_WAIT_MS = 5 * 1000
const CAPS_LINE = /^caps:\s*(.*)$/i
const CAP_PAIR = /(total|browser|comfy)\s+(\d+)/gi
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
 * @param {{ kind?: string, apart?: string[], caps?: { total?: number, browser?: number, comfy?: number }, dir?: string, now?: number }} options kind part, browser, comfy, alone or note; the ids the item is apart from; the caps (none when not named); the claims folder; the clock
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
 * @returns {{ id: string, result: ReturnType<typeof claim> }[]} each pair's outcome, a later pair counted against the earlier ones
 */
export function claim_pairs(pairs, todo_text, options = {}) {
	const caps = caps_of(todo_text)
	return pairs.map(
		({ id, kind, worktree }) => ({
			id,
			result: claim(
				id,
				worktree,
				{
					...options,
					apart: apart_of(todo_text, id),
					caps,
					kind
				}
			)
		})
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
 * @param {string} dir the claims folder
 * @param {number} now the clock
 * @returns {Map<string, { worktree: string, at: string, cut_off: boolean, kind: string, apart: string[] }>} each claimed id with its worktree, time, kind and whether it is cut off (worktree gone for an hour)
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
					cut_off: !existsSync(worktree) && now - Date.parse(at) > GRACE_MS,
					kind: String(data.kind ?? "part"),
					worktree
				}
			)
		}
	}
	return claims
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
 * @param {Map<string, { worktree: string, at: string, cut_off: boolean, kind: string, apart: string[] }>} claims the claims read
 * @param {{ total?: number, browser?: number, comfy?: number }} caps the caps named
 * @returns {string} one line with the live counts against the caps named
 */
export function summary(claims, caps = {}) {
	const counted = [ ...claims.values() ].filter(
		info => !info.cut_off && info.kind != "note"
	)
	return `live parts ${counted.length}${caps.total === undefined ? "" : `/${caps.total}`}, browser ${of("browser")}, comfy ${of("comfy")}, alone ${counted.filter(info => info.kind == "alone").length}`
	/**
	 * @param {"browser" | "comfy"} kind
	 * @returns {string}
	 */
	function of(kind) {
		return `${counted.filter(info => info.kind == kind).length}${caps[kind] === undefined ? "" : `/${caps[kind]}`}`
	}
}
if (process.argv[1] && import.meta.url == pathToFileURL(process.argv[1]).href) {
	const args = process.argv.slice(2)
	const flag = args.indexOf(TODO_FLAG)
	const todo = flag >= 0 ? args.splice(flag, 2)[1] ?? "TODO.md" : "TODO.md"
	const [ command, id, worktree, kind = "part" ] = args
	const text = existsSync(todo) ? readFileSync(todo, "utf8") : ""
	if (command == "claim" && id?.includes(":")) {
		const done = claim_pairs(parse_pairs(args.slice(1)), text)
		for (const each of done) {
			process.stdout.write(
				claim_line(each.id, each.result)
			)
		}
		process.exitCode = done.some(each => each.result.ok) ? 0 : 1
	} else if (command == "claim" && id && worktree && KINDS.includes(kind)) {
		const result = claim(
			id,
			worktree,
			{
				apart: apart_of(text, id),
				caps: caps_of(text),
				kind
			}
		)
		process.stdout.write(claim_line(id, result))
		process.exitCode = result.ok ? 0 : 1
	} else if (command == "release" && id) {
		const result = release(id, CLAIMS_DIR, { worktree })
		if (!result.ok) {
			process.stdout.write(
				`refused release: ${result.reason}\n`
			)
			process.exitCode = 1
		}
	} else if (command == "list") {
		const claims = read_claims()
		for (const [ each, info ] of claims) {
			process.stdout.write(
				`${each} ${info.worktree} ${info.kind} ${info.at} ${minutes_since(info.at)}min${info.cut_off ? " cut off" : ""}\n`
			)
		}
		process.stdout.write(
			`${summary(claims, caps_of(existsSync(todo) ? readFileSync(todo, "utf8") : ""))}\n`
		)
	} else {
		process.stdout.write(
			`usage: claim <id> <worktree> [${KINDS.join("|")}] [--todo <file>] | claim <id>:<worktree>[:kind]... [--todo <file>] | release <id> [worktree] | list\n`
		)
		process.exitCode = 1
	}
}