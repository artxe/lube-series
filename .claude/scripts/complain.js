import { spawnSync } from "node:child_process"
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
/** @import { Complaint } from "./complain_types.js" */
const USAGE = "node .claude/scripts/complain.js <file, rule, command or tool> <what it cost, what would have spared it> | --done <the same name> | (nothing: the list)"
const LINE = /\r?\n/
const MANY = 3
/**
 * @param {string} line
 * @returns {void}
 */
function say(line) {
	process.stdout.write(`${line}\n`)
}
/** @returns {string} */
function main_tree() {
	const { status, stdout } = spawnSync(
		"git",
		[ "rev-parse", "--path-format=absolute", "--git-common-dir" ],
		{ encoding: "utf8", windowsHide: true }
	)
	return status == 0 ? dirname(stdout.trim()) : process.cwd()
}
/**
 * @param {string} root
 * @returns {string[]}
 */
function logs(root) {
	const games = join(root, "workspace")
	const roots = existsSync(games) ? readdirSync(games).map(name => join(games, name)) : []
	return [ root, ...roots ].map(each => join(each, ".tmp", "complaints.jsonl"))
		.filter(file => existsSync(file))
}
/**
 * @param {string} file
 * @returns {Complaint[]}
 */
function read(file) {
	return readFileSync(file, "utf8").split(LINE)
		.filter(Boolean)
		.map(line => JSON.parse(line))
}
/**
 * @param {string} where
 * @returns {string}
 */
function key_of(where) {
	return where.trim().replaceAll("\\", "/")
		.toLowerCase()
}
/**
 * @param {string[]} files
 * @returns {void}
 */
function list(files) {
	const groups = Object.groupBy(files.flatMap(read), ({ where }) => key_of(where))
	const ranked = Object.values(groups).map(group => group ?? [])
		.sort((a, b) => b.length - a.length)
	for (const group of ranked) {
		say(`${group.length} ${group[0]?.where}`)
		for (const { text } of group) {
			say(`  - ${text}`)
		}
	}
	if (ranked.length == 0) {
		say("no complaints")
	}
}
/** @returns {number} */
function run() {
	const [ where = "", ...words ] = process.argv.slice(2)
	const root = main_tree()
	const files = logs(root)
	if (!where) {
		list(files)
		return 0
	}
	const text = words.join(" ").trim()
	if (!text) {
		say(USAGE)
		return 1
	}
	if (where == "--done") {
		for (const file of files) {
			const kept = read(file).filter(each => key_of(each.where) != key_of(text))
			writeFileSync(file, kept.map(each => `${JSON.stringify(each)}\n`).join(""))
		}
		return 0
	}
	mkdirSync(join(root, ".tmp"), { recursive: true })
	const file = join(root, ".tmp", "complaints.jsonl")
	appendFileSync(file, `${JSON.stringify({ text, time: new Date().toISOString(), where })}\n`)
	const same = logs(root).flatMap(read)
		.filter(each => key_of(each.where) == key_of(where))
	if (same.length >= MANY) {
		say(`${same.length} complaints on ${where}:`)
		for (const each of same) {
			say(`  - ${each.text}`)
		}
		say(
			`Take its cause away now if that is a few lines (cut, correct or move it, never one more rule), else write it as a TODO.md item; then: complain.js --done "${where}"`
		)
	}
	return 0
}
process.exitCode = run()