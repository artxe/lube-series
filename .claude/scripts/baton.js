// Usage: node .claude/scripts/baton.js [--self=<sessionId>] [--home=<dir>]
// Prints at most one name: the SendMessage address (the session's `name`) of the other live interactive
// local session that is idle, has had no message yet and has waited longest (earliest `startedAt`),
// running in this repository's folder or in a folder below it that no nested repository (a `.git`
// entry) separates from it. The calling session is `--self`, else the CLAUDE_CODE_SESSION_ID of the
// environment. Prints nothing when there is none.
import { existsSync, readFileSync, readdirSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
const NON_ALNUM = /[^A-Za-z0-9]/g
const TRAILING_SLASHES = /\/+$/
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
 * @param {string} root
 * @param {string | undefined} self
 * @returns {string | undefined}
 */
export function baton_address(home, root, self) {
	return candidates(home, root, self).toSorted((a, b) => a.started - b.started)[0]?.name
}
/**
 * @param {string} home
 * @param {string} root
 * @param {string | undefined} self
 * @returns {string[]}
 */
export function baton_addresses(home, root, self) {
	return candidates(home, root, self).map(candidate => candidate.name)
}
/**
 * @param {string} home
 * @param {string} root
 * @param {string | undefined} self
 * @returns {{ name: string, started: number }[]}
 */
function candidates(home, root, self) {
	const folder = join(home, ".claude", "sessions")
	if (!existsSync(folder)) {
		return []
	}
	const here = normal(root)
	return readdirSync(folder).filter(name => name.endsWith(".json"))
		.flatMap(
			file => {
				try {
					const { cwd, kind, name, pid, sessionId, startedAt, status } = JSON.parse(readFileSync(join(folder, file), "utf8"))
					const dir = typeof cwd == "string" ? normal(cwd) : ""
					return kind == "interactive" && status == "idle" && typeof name == "string" && name
						&& typeof pid == "number" && alive(pid) && typeof sessionId == "string"
						&& sessionId !== self && (dir == here || dir.startsWith(`${here}/`))
						&& !nested_repository(cwd, root) && !has_message(home, cwd, sessionId)
						? [ { name, started: typeof startedAt == "number" ? startedAt : Infinity } ]
						: []
				} catch {
					return []
				}
			}
		)
}
/**
 * @param {string} home
 * @param {string} cwd
 * @param {string} session_id
 * @returns {boolean}
 */
function has_message(home, cwd, session_id) {
	const file = join(home, ".claude", "projects", cwd.replaceAll(NON_ALNUM, "-"), `${session_id}.jsonl`)
	try {
		return readFileSync(file, "utf8").includes("\"type\":\"user\"")
	} catch {
		return false
	}
}
/**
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
	return path.replaceAll("\\", "/").replace(TRAILING_SLASHES, "")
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
	const name = baton_address(
		option("home") ?? homedir(),
		resolve(dirname(fileURLToPath(import.meta.url)), "..", ".."),
		option("self") ?? process.env["CLAUDE_CODE_SESSION_ID"]
	)
	if (name) {
		process.stdout.write(`${name}\n`)
	}
}