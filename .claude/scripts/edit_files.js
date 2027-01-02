import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, isAbsolute, relative, resolve } from "node:path"
import { pathToFileURL } from "node:url"
const USAGE = `usage: node .claude/scripts/edit_files.js [--in <folder>] [--check] [<edits file>] (no file: the edits come by stdin, a heredoc <<'EDITS')
@@ <path from the folder>
<<<<
old text, standing exactly once (its indentation may be off as a whole); none at all makes a new file
====
new text
>>>>
More blocks follow for the same file, more @@ for others. Nothing is written when any block misses.`
const CRLF = /\r\n/g
const INDENT = /^[\t ]*/
const FILE_LINE = /^@@ (.+?)\s*$/
const SHOWN = 90
/** @type {Record<string, string>} */
const NEXT = { new: ">>>>", old: "====", out: "<<<<" }
/**
 * @param {string} text
 * @returns {{ from: string, line: number, path: string, to: string }[]}
 */
export function read_edits(text) {
	/** @type {{ from: string, line: number, path: string, to: string }[]} */
	const edits = []
	/** @type {Record<string, string[]>} */
	let parts = { new: [], old: [] }
	let path = ""
	let state = "out"
	let start = 0
	for (const [ at, line ] of text.replace(CRLF, "\n").split("\n")
		.entries()) {
		const file = state == "out" ? FILE_LINE.exec(line) : null
		if (file) {
			path = file[1] ?? ""
		} else if (line == NEXT[state]) {
			if (state == "out") {
				if (!path) {
					throw new Error(`line ${at + 1}: a block before any "@@ <path>"`)
				}
				parts = { new: [], old: [] }
				start = at + 1
				state = "old"
			} else if (state == "old") {
				state = "new"
			} else {
				edits.push(
					{
						from: (parts["old"] ?? []).join("\n"),
						line: start,
						path,
						to: (parts["new"] ?? []).join("\n")
					}
				)
				state = "out"
			}
		} else if (state != "out") {
			parts[state]?.push(line)
		} else if (line.trim()) {
			throw new Error(`line ${at + 1}: outside a block: ${line.slice(0, SHOWN)}`)
		}
	}
	if (state != "out") {
		throw new Error(`line ${start}: the block has no "${NEXT[state]}" line`)
	}
	return edits
}
/**
 * @param {string} text
 * @param {string} part
 * @returns {number[]}
 */
function places(text, part) {
	/** @type {number[]} */
	const found = []
	for (let at = text.indexOf(part); at >= 0; at = text.indexOf(part, at + part.length)) {
		found.push(at)
	}
	return found
}
/**
 * @param {string} line
 * @param {string} base
 * @param {string} indent
 * @returns {string}
 */
function reindent(line, base, indent) {
	if (!line.trim()) {
		return line
	}
	return indent + (line.startsWith(base) ? line.slice(base.length) : line.trimStart())
}
/**
 * @param {string} text
 * @param {string} from
 * @param {string} to
 * @returns {{ from: string, to: string }[]}
 */
function shifted(text, from, to) {
	const lines = text.split("\n")
	const old = from.split("\n")
	const first = old.findIndex(line => line.trim())
	if (first < 0) {
		return []
	}
	const base = INDENT.exec(old[first] ?? "")?.[0] ?? ""
	if (old.some(line => line.trim() && !line.startsWith(base))) {
		return []
	}
	/** @type {{ from: string, to: string }[]} */
	const found = []
	for (let at = 0; at + old.length <= lines.length; at++) {
		const indent = INDENT.exec(lines[at + first] ?? "")?.[0] ?? ""
		const moved = old.map(line => reindent(line, base, indent))
		if (moved.every((line, index) => line == lines[at + index])) {
			found.push(
				{
					from: moved.join("\n"),
					to: to.split("\n").map(line => reindent(line, base, indent))
						.join("\n")
				}
			)
		}
	}
	return found
}
/**
 * @param {string} text
 * @param {string} from
 * @param {string} to
 * @returns {{ note: string, text: string } | { fault: string }}
 */
export function swap(text, from, to) {
	if (to.includes(from) && text.includes(to)) {
		return { note: "already there", text }
	}
	const exact = places(text, from)
	if (exact.length > 1) {
		const lines = exact.map(at => text.slice(0, at).split("\n").length)
		return { fault: `stands ${exact.length} times, at lines ${lines.join(", ")}` }
	}
	const [ at ] = exact
	if (at !== undefined) {
		return { note: "changed", text: text.slice(0, at) + to + text.slice(at + from.length) }
	}
	const moved = shifted(text, from, to)
	if (moved.length > 1) {
		return { fault: `stands ${moved.length} times but for its indentation` }
	}
	const [ one ] = moved
	if (one) {
		const lines = text.split("\n")
		const old = one.from.split("\n")
		const start = lines.findIndex((_line, index) => old.every((line, n) => line == lines[index + n]))
		lines.splice(start, old.length, ...one.to.split("\n"))
		return { note: "changed, indentation fitted", text: lines.join("\n") }
	}
	if (to.trim() && text.includes(to)) {
		return { note: "already there", text }
	}
	const head = from.split("\n").find(line => line.trim())
		?.trim() ?? ""
	const near = text.split("\n").flatMap((line, index) => line.includes(head) ? [ index + 1 ] : [])
	return {
		fault: near.length
			? `not found; its first line stands at ${near.join(", ")}`
			: "not found, nor its first line"
	}
}
/**
 * @param {string} folder
 * @param {ReturnType<typeof read_edits>} edits
 * @returns {{ faults: string[], files: Map<string, string>, notes: string[] }}
 */
export function apply_edits(folder, edits) {
	/** @type {Map<string, { crlf: boolean, is_new: boolean, text: string, was: string }>} */
	const open = new Map()
	/** @type {string[]} */
	const faults = []
	/** @type {string[]} */
	const notes = []
	for (const { from, line, path, to } of edits) {
		const full = resolve(folder, path)
		const inside = relative(folder, full)
		const name = `${path} (block at line ${line})`
		if (inside.startsWith("..") || isAbsolute(inside)) {
			faults.push(`${name}: outside ${folder}`)
			continue
		}
		let file = open.get(full)
		if (!file) {
			const is_new = !existsSync(full)
			const was = is_new ? "" : readFileSync(full, "utf8")
			file = { crlf: was.includes("\r\n"), is_new, text: was.replace(CRLF, "\n"), was }
			open.set(full, file)
		}
		if (!from) {
			const text = to.endsWith("\n") ? to : `${to}\n`
			if (file.text == text) {
				notes.push(`${name}: already there`)
			} else if (file.text || !file.is_new) {
				faults.push(`${name}: no old text, but the file exists`)
			} else {
				file.text = text
				notes.push(`${name}: new file`)
			}
			continue
		}
		const done = swap(file.text, from, to)
		if ("fault" in done) {
			faults.push(
				`${name}: ${file.is_new && !file.text ? "no such file" : done.fault}: ${from.trim().split("\n")[0]?.slice(0, SHOWN)}`
			)
		} else {
			file.text = done.text
			notes.push(`${name}: ${done.note}`)
		}
	}
	/** @type {Map<string, string>} */
	const files = new Map()
	for (const [ full, { crlf, text, was } ] of open) {
		const out = crlf ? text.replaceAll("\n", "\r\n") : text
		if (out != was && text != was.replace(CRLF, "\n")) {
			files.set(full, out)
		}
	}
	return { faults, files, notes }
}
/**
 * @param {string[]} args
 * @returns {number}
 */
function main(args) {
	if (args.includes("--help")) {
		process.stdout.write(`${USAGE}\n`)
		return 0
	}
	const at = args.indexOf("--in")
	const folder = resolve(at < 0 ? "." : args[at + 1] ?? ".")
	const file = args.find((arg, index) => !arg.startsWith("--") && (at < 0 || index != at + 1))
	if (!existsSync(folder)) {
		process.stderr.write(`no folder ${folder}\n`)
		return 2
	}
	/** @type {ReturnType<typeof read_edits>} */
	let edits = []
	try {
		edits = read_edits(readFileSync(file ?? 0, "utf8"))
	} catch (error) {
		process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
		return 2
	}
	if (!edits.length) {
		process.stderr.write(`no edits\n${USAGE}\n`)
		return 2
	}
	const { faults, files, notes } = apply_edits(folder, edits)
	if (faults.length) {
		process.stderr.write(`nothing written in ${folder}:\n${faults.join("\n")}\n`)
		return 1
	}
	if (!args.includes("--check")) {
		for (const [ full, text ] of files) {
			mkdirSync(dirname(full), { recursive: true })
			writeFileSync(full, text)
		}
	}
	process.stdout.write(
		`${notes.join("\n")}\n${files.size} files ${args.includes("--check") ? "would change" : "written"} in ${folder}\n`
	)
	return 0
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	process.exitCode = main(process.argv.slice(2))
}