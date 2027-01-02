import { execFileSync, spawnSync } from "node:child_process"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"
import { pathToFileURL } from "node:url"
const BARE = /^- /
const BLANK = /^\s*$/
const CLAUSE = /^(after|apart) (.*)$/
const CLAUSES = /^(?:after|apart) [^:]*: /
const CRLF = /\r\n/
const EMPTY_HEAD = /^: /
const ENTRY_BREAK = /, (?![^()]*\))/
const ENTRY_PATH = /`[^`]+`/
const FULL_STOP = /\.$/
const HEADING = /^#{2,3} (.+)$/
const ITEM = /^- \[([^\]]+)\] ?(.*)$/
const LEVEL_HEADING = /^h:## Level \d+$/
const LINE_BREAK = /\r?\n/
const LINE_BREAKS = /\s*\n\s*/g
const LIST = /^(now: |caps: |slots: |Flaky [^:]*: )(.*)$/
const NEW_CLAUSE = /^(?:[.;](?:\s|$)|\n)/
const NEXT_WORD = /^\s/
const NOTES = /^#{2,3} Notes for /
const NOTE_LEAD = /^[.;]?\s+/
const SENTENCE_END = /[.!?]$/
const DRIVER = "node .claude/scripts/todo_merge.js %O %A %B"
/** @type {[string, string][]} */
const SETTINGS = [
	[ "merge.todo.name", "TODO files by item" ],
	[ "merge.todo.driver", DRIVER ],
	[ "merge.generated.name", "built files, one side whole" ],
	[ "merge.generated.driver", "true" ]
]
const USAGE = "usage: node .claude/scripts/todo_merge.js <base> <ours> <theirs> (writes the merge into <ours>, exit 1 on a conflict) | --install"
/**
 * @param {string} longer
 * @param {string} shorter
 * @returns {boolean}
 */
function appends(longer, shorter) {
	if (!shorter || !longer.startsWith(shorter)) {
		return false
	}
	const rest = longer.slice(shorter.length)
	return NEW_CLAUSE.test(rest) || SENTENCE_END.test(shorter) && NEXT_WORD.test(rest)
}
/**
 * @param {string} text
 * @returns {{ after: string[], apart: string[], body: string }}
 */
function clauses(text) {
	/** @type {{ after: string[], apart: string[], body: string }} */
	const found = { after: [], apart: [], body: text }
	for (;;) {
		const head = CLAUSES.exec(found.body)?.[0]
		if (!head) {
			return found
		}
		const parts = head.slice(0, -2).split("; ")
			.map(part => CLAUSE.exec(part))
		if (parts.some(part => !part)) {
			return found
		}
		for (const part of parts) {
			const list = part?.[1] === "after" ? found.after : found.apart
			list.push(...(part?.[2] ?? "").split(ENTRY_BREAK))
		}
		found.body = found.body.slice(head.length)
	}
}
/**
 * @param {{ key: string, lines: string[] } | null} ours
 * @param {{ key: string, lines: string[] } | null} theirs
 * @param {string} key
 * @returns {{ key: string, lines: string[] }}
 */
function conflict(ours, theirs, key) {
	return {
		key,
		lines: [
			"<<<<<<< ours",
			...ours ? trimmed(ours.lines) : [],
			"=======",
			...theirs ? trimmed(theirs.lines) : [],
			">>>>>>> theirs"
		]
	}
}
/**
 * @param {{ key: string, lines: string[] }} unit
 * @returns {string}
 */
function flat(unit) {
	return trimmed(unit.lines).join("\n")
}
/**
 * @param {string} text
 * @returns {Map<string, { key: string, lines: string[] }>}
 */
function index(text) {
	return new Map(parse_units(text).map(unit => [ unit.key, unit ]))
}
/**
 * @param {string} folder
 * @returns {void}
 */
export function install(folder) {
	const root = resolve(folder)
	/** @type {string} */
	let top = ""
	try {
		top = execFileSync(
			"git",
			[ "rev-parse", "--show-toplevel" ],
			{ cwd: root, encoding: "utf8", stdio: [ "ignore", "pipe", "ignore" ] }
		).trim()
	} catch {
		return
	}
	if (resolve(top).toLowerCase() !== root.toLowerCase()) {
		return
	}
	for (const [ key, value ] of SETTINGS) {
		const held = spawnSync(
			"git",
			[ "config", "--local", key ],
			{ cwd: root, encoding: "utf8", windowsHide: true }
		)
		// worktrees made at once would clash on the lock of .git/config
		if (held.stdout.trim() != value) {
			execFileSync("git", [ "config", key, value ], { cwd: root })
		}
	}
}
/**
 * @param {string[]} args
 * @returns {Promise<void>}
 */
async function main(args) {
	if (args.includes("--help")) {
		process.stdout.write(`${USAGE}\n`)
		return
	}
	if (args.includes("--install")) {
		install(process.cwd())
		return
	}
	const [ base, ours, theirs ] = args
	if (!base || !ours || !theirs) {
		process.stderr.write(`${USAGE}\n`)
		process.exitCode = 2
		return
	}
	const result = merge_todo(readFileSync(base, "utf8"), readFileSync(ours, "utf8"), readFileSync(theirs, "utf8"))
	writeFileSync(ours, result.conflicts > 0 ? result.text : await with_levels(result.text))
	for (const note of result.dropped) {
		process.stderr.write(`todo merge: dropped a note of deleted item ${note}\n`)
	}
	if (result.conflicts > 0) {
		process.exitCode = 1
	}
}
/**
 * @param {string} key
 * @param {{ key: string, lines: string[] } | undefined} old
 * @param {{ key: string, lines: string[] }} ours
 * @param {{ key: string, lines: string[] }} theirs
 * @returns {{ unit: { key: string, lines: string[] }, clash: boolean }}
 */
function merge_item(key, old, ours, theirs) {
	const base = old ? split_item(old) : { after: [], apart: [], body: "", id: "" }
	const mine = split_item(ours)
	const other = split_item(theirs)
	const after = merge_set(base.after, mine.after, other.after)
	const apart = merge_set(base.apart, mine.apart, other.apart)
	const head = [ [ "after", after ], [ "apart", apart ] ]
		.flatMap(
			([ kind, list ]) => {
				const ids = list?.length && Array.isArray(list)
					? list.filter(id => id !== "none" || list.length === 1)
					: []
				return ids.length ? [ `${String(kind)} ${ids.join(", ")}` ] : []
			}
		)
		.join("; ")
	if (mine.body === other.body || other.body === base.body || continues(mine.body, other.body)) {
		return { clash: false, unit: written(mine.body) }
	}
	return mine.body === base.body || continues(other.body, mine.body)
		? { clash: false, unit: written(other.body) }
		: { clash: true, unit: conflict(written(mine.body), written(other.body), key) }
	/**
	 * @param {string} longer
	 * @param {string} shorter
	 * @returns {boolean}
	 */
	function continues(longer, shorter) {
		return appends(longer, shorter) && !base.body.startsWith(shorter)
	}
	/**
	 * @param {string} body
	 * @returns {{ key: string, lines: string[] }}
	 */
	function written(body) {
		return { key, lines: `- [${mine.id}] ${head ? `${head}: ` : ""}${body}`.split("\n") }
	}
}
/**
 * @param {{ key: string, lines: string[] }} old
 * @param {{ key: string, lines: string[] }} ours
 * @param {{ key: string, lines: string[] }} theirs
 * @returns {{ key: string, lines: string[] } | null}
 */
function merge_list(old, ours, theirs) {
	const [ base, mine, other ] = [ old, ours, theirs ].map(unit => LIST.exec(unit.lines[0] ?? ""))
	if (!base || !mine || !other) {
		return null
	}
	const prefix = mine[1] ?? ""
	const stop = FULL_STOP.test(mine[2] ?? "") ? "." : ""
	const before = entries(base)
	const left = entries(mine)
	const right = entries(other)
	/** @type {string[]} */
	const names = [ ...left.keys() ]
	let previous = -1
	for (const name of right.keys()) {
		if (!names.includes(name)) {
			names.splice(previous + 1, 0, name)
		}
		previous = names.indexOf(name)
	}
	/** @type {string[]} */
	const merged = []
	for (const name of names) {
		const was = before.get(name)
		const a = left.get(name)
		const b = right.get(name)
		if (was !== undefined && (a === undefined || b === undefined)) {
			continue
		}
		if (a !== undefined && b !== undefined && a !== b && a !== was && b !== was) {
			return null
		}
		merged.push((a === undefined || a === was ? b ?? a : a) ?? "")
	}
	return {
		key: ours.key,
		lines: [ `${prefix}${merged.join(", ")}${stop}`, ...ours.lines.slice(1) ]
	}
	/**
	 * @param {RegExpExecArray} found
	 * @returns {Map<string, string>}
	 */
	function entries(found) {
		return new Map(
			(found[2] ?? "").replace(FULL_STOP, "")
				.split(ENTRY_BREAK)
				.map(
					entry => {
						if (prefix.startsWith("Flaky")) {
							return [ ENTRY_PATH.exec(entry)?.[0] ?? entry, entry ]
						}
						return [ prefix === "now: " ? entry : entry.split(" ")[0] ?? entry, entry ]
					}
				)
		)
	}
}
/**
 * @param {string[]} base
 * @param {string[]} ours
 * @param {string[]} theirs
 * @returns {string[]}
 */
function merge_set(base, ours, theirs) {
	return [ ...new Set([ ...ours, ...theirs ]) ]
		.filter(entry => !base.includes(entry) || ours.includes(entry) && theirs.includes(entry))
}
/**
 * @param {string} base
 * @param {string} ours_text
 * @param {string} theirs_text
 * @returns {{ text: string, conflicts: number, dropped: string[] }}
 */
export function merge_todo(base, ours_text, theirs_text) {
	const from_base = index(base)
	const from_ours = parse_units(ours_text)
	const from_theirs = parse_units(theirs_text)
	const ours_by_key = new Map(from_ours.map(unit => [ unit.key, unit ]))
	const theirs_by_key = new Map(from_theirs.map(unit => [ unit.key, unit ]))
	const base_sections = sections(parse_units(base))
	const ours_sections = sections(from_ours)
	const theirs_sections = sections(from_theirs)
	/** @type {Map<string, { key: string, lines: string[] }>} */
	const merged = new Map()
	/** @type {Set<string>} */
	const dropped_headings = new Set()
	let conflicts = 0
	/** @type {string[]} */
	const dropped = []
	for (const key of new Set([ ...ours_by_key.keys(), ...theirs_by_key.keys() ])) {
		const old = from_base.get(key)
		const ours = ours_by_key.get(key)
		const theirs = theirs_by_key.get(key)
		const { clash, dropped: note, unit } = merge_unit(key, old, ours, theirs)
		if (note) {
			dropped.push(note)
		}
		if (clash) {
			conflicts++
		}
		if (unit) {
			merged.set(key, unit)
		} else if (LEVEL_HEADING.test(key)) {
			dropped_headings.add(key)
			merged.set(key, ours ?? theirs ?? { key, lines: [] })
		}
	}
	const result = from_ours.flatMap(
		unit => {
			const entry = merged.get(unit.key)
			return entry && !moved(unit.key) ? [ entry ] : []
		}
	)
	/** @type {string} */
	let previous = ""
	for (const { key } of from_theirs) {
		const entry = merged.get(key)
		if (!entry) {
			continue
		}
		if (!result.some(other => other.key === key)) {
			const found = sections(result)
			const section = key.startsWith("h:") ? found.get(previous) : theirs_sections.get(key)
			let at = result.findIndex(other => other.key === previous) + 1
			if (key.startsWith("h:") || found.get(previous) !== section) {
				const last = result.findLastIndex(other => found.get(other.key) === section)
				at = last < 0 ? at : last + 1
			}
			result.splice(at, 0, entry)
		}
		previous = key
	}
	const found = sections(result)
	const used = new Set(
		result.filter(unit => !unit.key.startsWith("h:")).map(unit => found.get(unit.key))
	)
	const eol = CRLF.test(ours_text) ? "\r\n" : "\n"
	const lines = result
		.filter(unit => !dropped_headings.has(unit.key) || used.has(unit.key))
		.flatMap(entry => entry.lines)
	return { conflicts, dropped, text: lines.length ? `${lines.join(eol)}${eol}` : "" }
	/**
	 * @param {string} key
	 * @returns {boolean}
	 */
	function moved(key) {
		return from_base.has(key) && !key.startsWith("h:")
			&& ours_sections.get(key) === base_sections.get(key)
			&& theirs_sections.has(key)
			&& theirs_sections.get(key) !== base_sections.get(key)
	}
}
/**
 * @param {string} key
 * @param {{ key: string, lines: string[] } | undefined} old
 * @param {{ key: string, lines: string[] } | undefined} ours
 * @param {{ key: string, lines: string[] } | undefined} theirs
 * @returns {{ unit: { key: string, lines: string[] } | null, clash: boolean, dropped?: string }}
 */
function merge_unit(key, old, ours, theirs) {
	const item = key.startsWith("id:")
	if (ours && theirs) {
		if (flat(ours) === flat(theirs) || old && flat(theirs) === flat(old)) {
			return { clash: false, unit: ours }
		}
		if (old && flat(ours) === flat(old)) {
			return { clash: false, unit: theirs }
		}
		if (item) {
			return merge_item(key, old, ours, theirs)
		}
		const listed = old ? merge_list(old, ours, theirs) : null
		return listed
			? { clash: false, unit: listed }
			: { clash: true, unit: conflict(ours, theirs, key) }
	}
	const kept = ours ?? theirs
	if (!kept || !old) {
		return { clash: false, unit: kept ?? null }
	}
	if (!item) {
		return flat(kept) === flat(old) || key.startsWith("h:")
			? { clash: false, unit: null }
			: { clash: true, unit: conflict(ours ?? null, theirs ?? null, key) }
	}
	const { body: now, id } = split_item(kept)
	const was = split_item(old).body
	if (now === was) {
		return { clash: false, unit: null }
	}
	const note = (appends(now, was) ? now.slice(was.length) : now).replace(NOTE_LEAD, "")
		.replace(LINE_BREAKS, " ")
	return { clash: false, dropped: `${id}: ${note}`, unit: null }
}
/**
 * @param {string} text
 * @returns {{ key: string, lines: string[] }[]}
 */
export function parse_units(text) {
	const lines = text.split(LINE_BREAK)
	if (lines.at(-1) === "") {
		lines.pop()
	}
	/** @type {{ key: string, lines: string[] }[]} */
	const units = []
	/** @type {Map<string, number>} */
	const seen = new Map()
	let notes = false
	let gap = false
	for (const line of lines) {
		const last = units.at(-1)
		const heading = HEADING.test(line)
		const starts = heading
			|| ITEM.test(line)
			|| BARE.test(line)
			|| !last
			|| !BLANK.test(line) && (notes || gap || LIST.test(line))
		gap = BLANK.test(line)
		if (!starts) {
			last?.lines.push(line)
			continue
		}
		if (heading) {
			notes = NOTES.test(line)
		}
		const found = ITEM.exec(line)
		const list = LIST.exec(line)
		let key = `p:${line.slice(0, 24)}`
		if (heading) {
			key = `h:${line.trim()}`
		} else if (!notes && found) {
			key = `id:${found[1]}`
		} else if (!notes && BARE.test(line)) {
			key = `i:${line.split(":")[0]}`
		} else if (list) {
			key = `list:${list[1]}`
		} else if (notes) {
			key = `l:${line}`
		}
		const count = (seen.get(key) ?? 0) + 1
		seen.set(key, count)
		units.push({ key: count > 1 ? `${key}#${count}` : key, lines: [ line ] })
	}
	return units
}
/**
 * @param {{ key: string, lines: string[] }[]} units
 * @returns {Map<string, string>}
 */
function sections(units) {
	/** @type {Map<string, string>} */
	const found = new Map()
	let heading = ""
	for (const unit of units) {
		if (unit.key.startsWith("h:")) {
			heading = unit.key
		}
		found.set(unit.key, heading)
	}
	return found
}
/**
 * @param {{ key: string, lines: string[] }} unit
 * @returns {{ after: string[], apart: string[], body: string, id: string }}
 */
export function split_item(unit) {
	const [ first = "", ...rest ] = trimmed(unit.lines)
	const [ , id = "", text = "" ] = ITEM.exec(first) ?? []
	const head = clauses(text.replace(EMPTY_HEAD, ""))
	return { ...head, body: [ head.body, ...rest ].join("\n"), id }
}
/**
 * @param {string[]} lines
 * @returns {string[]}
 */
function trimmed(lines) {
	let end = lines.length
	while (end > 1 && BLANK.test(lines[end - 1] ?? "")) {
		end--
	}
	return lines.slice(0, end)
}
/**
 * @param {string} text
 * @returns {Promise<string>}
 */
async function with_levels(text) {
	const checker = new URL("../../tools/check/todo.js", import.meta.url)
	if (!existsSync(checker)) {
		return text
	}
	const { fix_todo_levels } = await import(checker.href)
	const fixed = fix_todo_levels(text)
	return CRLF.test(text) ? fixed.split(LINE_BREAK).join("\r\n") : fixed
}
if (
	process.argv[1]
		&& import.meta.url === pathToFileURL(process.argv[1]).href
) {
	await main(process.argv.slice(2))
}