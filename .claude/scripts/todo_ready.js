import { APART, ITEM, WORD, items_in_now, mark_for, prune_claims, read_claims } from "./todo_claims.js"
import { existsSync, readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
const BRACKET_ID = /^\[([^\]]*)\]/
const INDENTED = /^\s+\S/
const LINE_BREAK = /\r?\n/
const NOW_LINE = /^now:\s*/i
const CUT = 160
const LATER = /^\+\d+ later /
const PLAIN_CUT = 200
const HEAD_CUT = 300
/**
 * @param {string[]} lines
 * @param {(line: string) => string} cut
 * @param {boolean} named whether the tail names its ids
 * @returns {string}
 */
function capped(lines, cut, named) {
	const out = lines.slice(0, 40).map(cut)
	const rest = lines.slice(40).map(line => BRACKET_ID.exec(line)?.[1] ?? line)
	if (rest.length) {
		out.push(named ? `+${rest.length} more: ${rest.join(" ")}` : `+${rest.length} more`)
	}
	return out.join("\n")
}
/**
 * @param {string} text
 * @returns {string}
 */
export function head(text) {
	const lines = text.split(LINE_BREAK)
	const end = lines.findIndex(line => line.startsWith("## "))
	const top = lines.slice(0, end < 0 ? lines.length : end)
	const plain = !lines.some(line => line.trim() == "## Level 0")
	const out = top.map(line => line.slice(0, plain ? PLAIN_CUT : HEAD_CUT))
	while (out.length && out[out.length - 1]?.trim() == "") {
		out.pop()
	}
	return out.join("\n")
}
/**
 * @param {string} text
 * @param {string} id
 * @returns {string}
 */
export function item(text, id) {
	const lines = text.split(LINE_BREAK)
	const at = lines.findIndex(each => each.startsWith(`- [${id}]`))
	if (at < 0) {
		return `no item [${id}]`
	}
	const end = lines.findIndex((each, index) => index > at && !INDENTED.test(each))
	return lines.slice(at, end < 0 ? lines.length : end).join("\n")
}
/**
 * @param {string} line
 * @returns {boolean}
 */
function listable(line) {
	return line.startsWith("[") || line.startsWith("line ") || line == "no ## Level 0 section"
}
/**
 * @param {string[]} listed
 * @param {(line: string) => boolean} wanted
 * @param {(line: string) => string} cut
 * @param {boolean} [named]
 * @returns {string}
 */
function listing(listed, wanted, cut, named = true) {
	const body = capped(listed.filter(line => listable(line) && wanted(line)), cut, named)
	return [ body, ...listed.filter(line => LATER.test(line)) ].filter(Boolean).join("\n")
}
/**
 * @param {string} text
 * @returns {(id: string) => number} the place of the first `now:` name an item matches, lower first
 */
export function now_ranks(text) {
	const lines = text.split(LINE_BREAK)
	const top = lines.findIndex(line => line.startsWith("- ") || line.startsWith("##"))
	const now = lines.slice(0, top < 0 ? lines.length : top).find(line => NOW_LINE.test(line))
	const names = (now?.replace(NOW_LINE, "") ?? "").split(",").map(name => name.trim())
		.filter(Boolean)
	/** @type {Map<string, number>} */
	const ranks = new Map()
	for (const line of lines) {
		const match = ITEM.exec(line)
		if (match) {
			const id = String(match[1]).slice(1, -1)
			const at = names.findIndex(
				name => id == name || id.startsWith(`${name}-`) || (name == "fix" || name == "perf") && match[3]?.startsWith(`${name}:`)
			)
			ranks.set(id, at < 0 ? names.length : at)
		}
	}
	return id => ranks.get(id) ?? names.length
}
/**
 * @param {string} text
 * @param {Map<string, { worktree: string, at: string, cut_off: boolean }>} claims
 * @param {boolean} [all]
 * @returns {string}
 */
export function ready(text, claims = new Map(), all = false) {
	const lines = text.split(LINE_BREAK)
	const start = lines.findIndex(line => line.trim() == "## Level 0")
	if (start < 0) {
		/** @type {string[]} */
		const items = []
		lines.forEach(
			(line, index) => {
				if (line.startsWith("- ")) {
					const over = line.length > 4000
						? " [over 4000: print wrapped, not Read]"
						: ""
					items.push(`line ${index + 1}, ${line.length} chars: ${line.slice(0, 60)}${over}`)
				}
			}
		)
		return [ "no ## Level 0 section", ...items ].join("\n")
	}
	const out = []
	/** @type {{ id: string, line: string }[]} */
	const found = []
	const inside = all ? null : items_in_now(text)
	const rank = now_ranks(text)
	let later = 0
	for (const line of lines.slice(start + 1)) {
		if (line.startsWith("## ")) {
			break
		}
		const match = ITEM.exec(line)
		if (match) {
			const lead = match[2] ? `${match[1]} ${match[2].trim()} ` : `${match[1]} `
			const rest = (match[3] ?? "").trim()
			const room = Math.max(CUT - lead.length, 0)
			const id = (match[1] ?? "").slice(1, -1)
			if (inside && !inside.has(id)) {
				later++
				continue
			}
			const apart = APART.exec(match[2] ?? "")?.[1]?.match(WORD) ?? []
			const cut = rest.length > room
				? `${lead}${rest.slice(0, room).trimEnd()}...`
				: `${lead}${rest}`.trimEnd()
			found.push({ id, line: cut + mark_for(id, apart, claims) })
		} else if (line.includes("apart")) {
			out.push(line)
		}
	}
	found.sort((a, b) => rank(a.id) - rank(b.id))
	out.unshift(...found.map(each => each.line))
	if (later) {
		out.push(`+${later} later (--all lists them)`)
	}
	return out.join("\n")
}
/**
 * @param {string} path
 * @returns {string}
 */
function todo(path = "TODO.md") {
	if (!existsSync(path)) {
		process.stdout.write(`no ${path}: there are no items\n`)
		process.exit(0)
	}
	return readFileSync(path, "utf8")
}
/**
 * @param {string} text
 * @returns {string}
 */
export function waiting(text) {
	const lines = text.split(LINE_BREAK)
	const start = lines.findIndex(line => line.trim() == "## Waiting")
	if (start < 0) {
		return "no ## Waiting section"
	}
	const out = [ "## Waiting" ]
	for (const line of lines.slice(start + 1)) {
		if (line.startsWith("## ")) {
			break
		}
		if (line.startsWith("- ")) {
			out.push(line.length > CUT ? `${line.slice(0, CUT).trimEnd()}...` : line)
		}
	}
	return out.join("\n")
}
if (process.argv[1] && import.meta.url == pathToFileURL(process.argv[1]).href) {
	const at = process.argv.indexOf("--all")
	const all = at > 1
	if (all) {
		process.argv.splice(at, 1)
	}
	if (process.argv[2] == "--item") {
		process.stdout.write(`${item(todo(process.argv[4]), process.argv[3] ?? "")}\n`)
	} else if (process.argv[2] == "--ids") {
		const text = todo(process.argv[3])
		prune_claims(text, ".tmp/claims")
		const listed = ready(text, read_claims(".tmp/claims"), all).split("\n")
		process.stdout.write(`${listing(listed, () => true, line => line, false)}\n`)
	} else if (process.argv[2] == "--grep") {
		const pattern = new RegExp(process.argv[3] ?? "", "i")
		const text = todo(process.argv[4])
		prune_claims(text, ".tmp/claims")
		const listed = ready(text, read_claims(".tmp/claims"), all).split("\n")
		process.stdout.write(`${listing(listed, line => pattern.test(line), line => line.slice(0, 120))}\n`)
	} else if (process.argv[2] == "--head") {
		process.stdout.write(`${head(todo(process.argv[3]))}\n`)
	} else if (process.argv[2] == "--waiting") {
		process.stdout.write(`${waiting(todo(process.argv[3]))}\n`)
	} else {
		const text = todo(process.argv[2])
		prune_claims(text, ".tmp/claims")
		process.stdout.write(`${ready(text, read_claims(".tmp/claims"), all)}\n`)
	}
}