import { spawnSync } from "node:child_process"
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
const LINE_BREAK = /\r?\n/
const OLD_COUNT_FILE = "landed"
const LOG_FILE = "landings.log"
const PASSED = "passed"
const PROOF_STEPS = /** @type {const} */([ "tests", "tsc", "types", "lint" ])/**/
const STATE_FILE = "checked"
// without the batch runner nothing writes a step's proof, so none is asked for
const HAS_BATCH = existsSync(new URL("../../tools/check/test_batch.js", import.meta.url))
/**
 * @param {string} dir
 * @param {string} commit
 * @returns {string | null}
 */
function full_id(dir, commit) {
	return commit.startsWith("-")
		? null
		: git(dir, "rev-parse", "--verify", "--quiet", `${commit}^{commit}`)
}
/**
 * @param {string} dir
 * @param {string[]} args
 * @returns {string | null}
 */
function git(dir, ...args) {
	const done = spawnSync("git", [ "-C", dir, ...args ], { encoding: "utf8", windowsHide: true })
	return done.status === 0 ? done.stdout.trim() : null
}
/**
 * @param {string} dir
 * @param {string} commit
 * @param {string} of
 * @returns {boolean} whether `of` holds `commit`, itself included
 */
function is_ancestor(dir, commit, of) {
	return git(dir, "merge-base", "--is-ancestor", commit, of) !== null
}
/**
 * @param {string} dir
 * @param {{ id: string, from?: string, to?: string | null, files?: string[] }} landing
 * @returns {void}
 */
export function log_landing(dir, landing) {
	const to = landing.to ?? git(dir, "rev-parse", "HEAD")
	appendFileSync(
		`${dir}/${LOG_FILE}`,
		`${JSON.stringify({ ...landing, at: new Date().toISOString(), to })}\n`
	)
}
/**
 * @param {string} dir
 * @param {string} full
 * @param {string} step
 * @returns {string}
 */
function proof_path(dir, full, step) {
	return join(dir, "..", "batch", "proof", `${full}-${step}`)
}
/**
 * @param {string} dir
 * @returns {{
 *   commit?: string,
 *   quick?: string,
 *   red?: string,
 *   red_level?: "quick"
 * }} commit the last full green, quick the last quick one; a red without a level is a full one
 */
export function read_check(dir) {
	const path = `${dir}/${STATE_FILE}`
	return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {}
}
/**
 * @param {string} dir
 * @returns {{ due: number, full: number }} landings since the last green of either level, and since the last full one
 */
export function read_unchecked(dir) {
	const old_path = `${dir}/${OLD_COUNT_FILE}`
	const old = existsSync(old_path) ? Number(readFileSync(old_path, "utf8")) || 0 : 0
	const path = `${dir}/${LOG_FILE}`
	const lines = existsSync(path)
		? readFileSync(path, "utf8").split(LINE_BREAK)
			.filter(Boolean)
		: []
	const { commit, quick } = read_check(dir)
	const full = old + count(commit)
	return { due: quick ? Math.min(full, count(quick)) : full, full }
	/**
	 * @param {string | undefined} from
	 * @returns {number} the logged landings after it
	 */
	function count(from) {
		const after = from && lines.length ? git(dir, "rev-list", `${from}..HEAD`) : null
		if (after === null) {
			return lines.length
		}
		const since = new Set(after.split(LINE_BREAK))
		return lines.filter(line => since.has(JSON.parse(line).to)).length
	}
}
/**
 * @param {string} dir
 * @param {string} commit
 * @returns {string[]} the steps of a full green with no passing run of this commit; none when git knows no such commit
 */
export function unproven(dir, commit) {
	const full = HAS_BATCH && full_id(dir, commit)
	if (!full) {
		return []
	}
	return PROOF_STEPS.flatMap(
		step => {
			const path = proof_path(dir, full, step)
			if (!existsSync(path)) {
				return [ `${step} (not run)` ]
			}
			return readFileSync(path, "utf8") == PASSED ? [] : [ `${step} (failed)` ]
		}
	)
}
/**
 * @param {string} dir
 * @param {string} commit the commit the check started on
 * @param {boolean} red
 * @param {boolean} quick a type check and lint only
 * @returns {string | null} the full id, null when git knows no such commit or a full green has no proof
 */
export function write_check(dir, commit, red, quick) {
	const full = full_id(dir, commit)
	if (!full || !red && !quick && unproven(dir, full).length) {
		return null
	}
	const state = read_check(dir)
	const quick_red = state.red_level == "quick"
	// a red is past once git lost it or the green commit holds it
	const clears = !state.red || !full_id(dir, state.red) || is_ancestor(dir, state.red, full)
	const kept_red = clears ? {} : { red: state.red, red_level: state.red_level }
	writeFileSync(
		`${dir}/${STATE_FILE}`,
		JSON.stringify(
			red
				? {
					...state,
					red: full,
					red_level: quick && (!state.red || quick_red) ? "quick" : undefined
				}
				: quick
					? {
						...state,
						quick: newer(state.quick),
						...quick_red && clears && { red: undefined, red_level: undefined }
					}
					: { ...kept_red, commit: newer(state.commit), quick: state.quick }
		)
	)
	if (!red && !quick) {
		writeFileSync(`${dir}/${OLD_COUNT_FILE}`, "0")
	}
	return full
	/**
	 * @param {string | undefined} recorded
	 * @returns {string} the recorded commit when it holds this one, else this one
	 */
	function newer(recorded) {
		return recorded && is_ancestor(dir, String(full), recorded) ? recorded : String(full)
	}
}
/**
 * @param {string} dir the claims folder
 * @param {string} full the full id of the commit the step ran on
 * @param {typeof PROOF_STEPS[number]} step
 * @param {boolean} passed
 * @returns {void}
 */
export function write_proof(dir, full, step, passed) {
	const path = proof_path(dir, full, step)
	mkdirSync(dirname(path), { recursive: true })
	writeFileSync(path, passed ? PASSED : "failed")
}