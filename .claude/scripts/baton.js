// Usage: node .claude/scripts/baton.js [--self=<sessionId>] [--home=<dir>]
// Prints, one per line, the SendMessage address (the session's `name`) of every other live interactive
// local session that is idle and has had no message yet, running in this repository's folder or in a
// folder below it that no nested repository (a `.git` entry) separates from it. The calling session is
// `--self`, else the CLAUDE_CODE_SESSION_ID of the environment. Prints nothing when there is none.
import { existsSync, readFileSync, readdirSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
/**
 * @param {number} pid
 * @returns {boolean}
 */
function alive(pid) {
	if (!pid) {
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
 * @param {string} home
 * @param {string} root the repository's folder
 * @param {string | undefined} self the calling session's id
 * @returns {string[]}
 */
export function baton_addresses(home, root, self) {
	const folder = join(home, ".claude", "sessions")
	if (!existsSync(folder)) {
		return []
	}
	const here = normal(root)
	return readdirSync(folder).filter(name => name.endsWith(".json"))
		.flatMap(
			file => {
				try {
					const { cwd, kind, name, pid, sessionId, status } = JSON.parse(readFileSync(join(folder, file), "utf8"))
					const dir = typeof cwd == "string" ? normal(cwd) : ""
					return kind == "interactive" && status == "idle" && typeof name == "string" && name
						&& typeof pid == "number" && alive(pid) && typeof sessionId == "string"
						&& sessionId !== self && (dir == here || dir.startsWith(`${here}/`))
						&& !nested_repository(cwd, root) && !has_message(home, cwd, sessionId)
						? [ name ]
						: []
				} catch {
					return []
				}
			}
		)
}
/**
 * A session has had a message when its transcript holds a user line.
 * @param {string} home
 * @param {string} cwd
 * @param {string} session_id
 * @returns {boolean}
 */
function has_message(home, cwd, session_id) {
	const file = join(home, ".claude", "projects", cwd.replaceAll(/[^A-Za-z0-9]/g, "-"), `${session_id}.jsonl`)
	try {
		return readFileSync(file, "utf8").includes("\"type\":\"user\"")
	} catch {
		return false
	}
}
/**
 * Whether a nested repository lies between `cwd` (inclusive) and `root` (exclusive).
 * @param {string} cwd
 * @param {string} root
 * @returns {boolean}
 */
function nested_repository(cwd, root) {
	const top = normal(root)
	let dir = resolve(cwd)
	while (normal(dir) != top && normal(dir).startsWith(`${top}/`)) {
		if (existsSync(join(dir, ".git"))) {
			return true
		}
		dir = dirname(dir)
	}
	return false
}
/**
 * @param {string} path
 * @returns {string}
 */
function normal(path) {
	return path.replaceAll("\\", "/").replace(/\/+$/, "")
		.toLowerCase()
}
if (process.argv[1] && resolve(process.argv[1]) == fileURLToPath(import.meta.url)) {
	/**
	 * @param {string} key
	 * @returns {string | undefined}
	 */
	function option(key) {
		return process.argv.find(arg => arg.startsWith(`--${key}=`))?.slice(key.length + 3)
	}
	const lines = baton_addresses(
		option("home") ?? homedir(),
		resolve(dirname(fileURLToPath(import.meta.url)), "..", ".."),
		option("self") ?? process.env["CLAUDE_CODE_SESSION_ID"]
	)
	if (lines.length) {
		process.stdout.write(`${lines.join("\n")}\n`)
	}
}