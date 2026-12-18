import {
	APART,
	ITEM,
	WORD,
	mark_for,
	prune_claims,
	read_claims
} from "./todo_claims.js"
import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
const CUT = 160
/**
 * @param {string[]} lines the ready item lines
 * @param {(line: string) => string} cut how each kept line is printed
 * @returns {string} the first 40 lines, then one line naming the ids of the rest
 */
function capped(lines, cut) {
	const out = lines.slice(0, 40).map(cut)
	const rest = lines.slice(40).map(
		line => /^\[([^\]]*)\]/.exec(line)?.[1] ?? line
	)
	if (rest.length) {
		out.push(
			`+${rest.length} more: ${rest.join(" ")}`
		)
	}
	return out.join("\n")
}
/**
 * @param {string} text the TODO file's text
 * @returns {string} the lines before the first section, then each Waiting item cut to its first words
 */
export function head(text) {
	const lines = text.split(/\r?\n/)
	const end = lines.findIndex(line => line.startsWith("## "))
	const out = lines.slice(0, end < 0 ? lines.length : end)
	while (out.length && out[out.length - 1]?.trim() == "") {
		out.pop()
	}
	const waiting = lines.findIndex(
		line => line.trim() == "## Waiting"
	)
	if (waiting >= 0) {
		out.push("", "## Waiting")
		for (const line of lines.slice(waiting + 1)) {
			if (line.startsWith("## ")) {
				break
			}
			if (line.startsWith("- ")) {
				out.push(
					line.length > CUT ? `${line.slice(0, CUT).trimEnd()}...` : line
				)
			}
		}
	}
	return out.join("\n")
}
/**
 * @param {string} text the TODO file's text
 * @param {string} id an item's id without brackets
 * @returns {string} the item's whole line, or one line saying it is missing
 */
export function item(text, id) {
	const line = text.split(/\r?\n/).find(
		each => each.startsWith(`- [${id}]`)
	)
	return line ?? `no item [${id}]`
}
/**
 * @param {string} line one line of ready's output
 * @returns {boolean} whether the line is an item, an unlevelled item listing, or the missing-section line
 */
function listable(line) {
	return line.startsWith("[") || line.startsWith("line ") || line == "no ## Level 0 section"
}
/**
 * @param {string} text the TODO file's text
 * @param {Map<string, { worktree: string, at: string, cut_off: boolean }>} claims the claims read
 * @returns {string} one line per Level 0 item; without a Level 0 section, that line then one line per top-level item of the whole text
 */
export function ready(text, claims = new Map()) {
	const lines = text.split(/\r?\n/)
	const start = lines.findIndex(
		line => line.trim() == "## Level 0"
	)
	if (start < 0) {
		/** @type {string[]} */
		const items = []
		lines.forEach(
			(line, index) => {
				if (line.startsWith("- ")) {
					const over = line.length > 4000
						? " [over 4000: print wrapped, not Read]"
						: ""
					items.push(
						`line ${index + 1}, ${line.length} chars: ${line.slice(0, 60)}${over}`
					)
				}
			}
		)
		return [
			"no ## Level 0 section",
			...items
		].join("\n")
	}
	const out = []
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
			const apart = APART.exec(match[2] ?? "")?.[1]?.match(WORD) ?? []
			const cut = rest.length > room
				? `${lead}${rest.slice(0, room).trimEnd()}...`
				: `${lead}${rest}`.trimEnd()
			out.push(
				cut + mark_for(id, apart, claims)
			)
		} else if (line.includes("apart")) {
			out.push(line)
		}
	}
	return out.join("\n")
}
if (process.argv[1] && import.meta.url == pathToFileURL(process.argv[1]).href) {
	if (process.argv[2] == "--item") {
		process.stdout.write(
			`${item(readFileSync(process.argv[4] ?? "TODO.md", "utf8"), process.argv[3] ?? "")}\n`
		)
	} else if (process.argv[2] == "--ids") {
		const text = readFileSync(
			process.argv[3] ?? "TODO.md",
			"utf8"
		)
		prune_claims(text, ".tmp/claims")
		const listed = ready(text, read_claims(".tmp/claims")).split("\n")
		process.stdout.write(
			`${capped(listed.filter(listable), line => line)}\n`
		)
	} else if (process.argv[2] == "--grep") {
		const pattern = new RegExp(process.argv[3] ?? "", "i")
		const text = readFileSync(
			process.argv[4] ?? "TODO.md",
			"utf8"
		)
		prune_claims(text, ".tmp/claims")
		const listed = ready(text, read_claims(".tmp/claims")).split("\n")
		process.stdout.write(
			`${capped(listed.filter(line => listable(line) && pattern.test(line)), line => line.slice(0, 120))}\n`
		)
	} else if (process.argv[2] == "--head") {
		process.stdout.write(
			`${head(readFileSync(process.argv[3] ?? "TODO.md", "utf8"))}\n`
		)
	} else {
		const text = readFileSync(
			process.argv[2] ?? "TODO.md",
			"utf8"
		)
		prune_claims(text, ".tmp/claims")
		process.stdout.write(
			`${ready(text, read_claims(".tmp/claims"))}\n`
		)
	}
}