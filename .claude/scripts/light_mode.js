// Usage: node .claude/scripts/light_mode.js
// Prints "light: <games>; cores <c>; memory <m> MB" when a game from .claude/light_games.txt
// in the home folder is running, else "full". Cores and memory are the budget for local runs:
// a quarter of the cores, and the smaller of a quarter of total and half of free memory.
// Always exits 0.
import { spawnSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { availableParallelism, freemem, homedir, totalmem } from "node:os"
import { basename, join } from "node:path"
const LINE_BREAK = /\r?\n/
const CSV_FIRST_FIELD = /^"?([^",]*)"?/
/**
 * @param {Uint8Array} bytes
 * @returns {string} tasklist writes the OEM code page, 949 on Korean Windows
 */
function decode(bytes) {
	try {
		return new TextDecoder("utf-8", { fatal: true }).decode(bytes)
	} catch {
		return new TextDecoder("euc-kr").decode(bytes)
	}
}
/** @returns {string} */
function report() {
	const list_path = join(homedir(), ".claude", "light_games.txt")
	if (!existsSync(list_path)) {
		return "full"
	}
	const listed = readFileSync(list_path, "utf8")
		.split(LINE_BREAK)
		.map(line => line.trim())
		.filter(line => line !== "" && !line.startsWith("#"))
	const names = running_names()
	const running = new Set(names?.map(name => name.toLowerCase()))
	const active = listed.filter(name => running.has(name.toLowerCase()))
	if (active.length === 0 && (names || listed.length === 0)) {
		return "full"
	}
	const cores = Math.max(1, Math.floor(availableParallelism() / 4))
	const memory = Math.floor(Math.min(totalmem() / 4, freemem() / 2) / 2 ** 20)
	return `light: ${names ? active.join(", ") : "unknown (no process list)"}; cores ${cores}; memory ${memory} MB`
}
/** @returns {string[] | null} null when the process list cannot be read */
function running_names() {
	const windows = process.platform === "win32"
	const result = windows
		? spawnSync("tasklist", [ "/fo", "csv", "/nh" ], { windowsHide: true })
		: spawnSync("ps", [ "-A", "-o", "comm=" ], { windowsHide: true })
	if (result.error || result.status !== 0) {
		return null
	}
	return decode(result.stdout).split(LINE_BREAK)
		.map(line => windows ? CSV_FIRST_FIELD.exec(line)?.[1] ?? "" : basename(line.trim()))
}
process.stdout.write(`${report()}\n`)