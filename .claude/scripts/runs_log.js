import { spawn } from "node:child_process"
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs"
const LINE_BREAK = /\r?\n/
const SAMPLE_END = /^end\r?$/m
const COLUMNS = /\s+/
const RUNS_FILE = "runs.log"
const DAY_MS = 24 * 60 * 60 * 1000
const KEEP_DAYS = 30
const SAMPLE_MS = 5000
const START_MS = 3000
/**
 * one shell lives as long as the run and lists every process each sample, as `pid parent KB`
 * @param {number} root
 * @param {number} sample_ms
 * @returns {[string, string[]]}
 */
function lister(root, sample_ms) {
	if (process.platform == "win32") {
		const script = [
			`while (Get-Process -Id ${root} -ErrorAction SilentlyContinue) {`,
			"foreach ($p in Get-CimInstance -Query 'SELECT ProcessId,ParentProcessId,WorkingSetSize FROM Win32_Process') {",
			"'{0} {1} {2}' -f $p.ProcessId, $p.ParentProcessId, [long]($p.WorkingSetSize / 1KB)",
			"}",
			"'end'",
			`Start-Sleep -Milliseconds ${sample_ms}`,
			"}"
		].join("\n")
		return [ "powershell", [ "-NoProfile", "-NonInteractive", "-Command", script ] ]
	}
	return [
		"sh",
		[
			"-c",
			`while kill -0 ${root} 2>/dev/null; do ps -A -o pid=,ppid=,rss=; echo end; sleep ${sample_ms / 1000}; done`
		]
	]
}
/**
 * @param {string} slots
 * @param {Record<string, unknown>} entry
 * @returns {void} the caller holds the slots folder's lock
 */
export function log_run(slots, entry) {
	const path = `${slots}/${RUNS_FILE}`
	const oldest = Date.now() - KEEP_DAYS * DAY_MS
	const text = existsSync(path) ? readFileSync(path, "utf8") : ""
	// trimmed once a day at most: only when the first line is a day past the limit
	if (text && !(logged_at(text.slice(0, text.indexOf("\n"))) >= oldest - DAY_MS)) {
		writeFileSync(
			path,
			text.split(LINE_BREAK).filter(line => logged_at(line) >= oldest)
				.map(line => `${line}\n`)
				.join("")
		)
	}
	appendFileSync(path, `${JSON.stringify(entry)}\n`)
}
/**
 * @param {string} line
 * @returns {number} NaN for a line that is no entry
 */
function logged_at(line) {
	try {
		const entry = JSON.parse(line)
		// an exit-75 line has gave_up in place of at, so that an older script counts no run for it
		return Number(entry.at ?? entry.gave_up)
	} catch {
		return Number.NaN
	}
}
/**
 * @param {string} slots
 * @returns {{
 *   at: number,
 *   command: string,
 *   kind: string,
 *   peak_mb?: number,
 *   run: number
 * }[]} the finished runs, oldest first
 */
export function read_runs(slots) {
	const path = `${slots}/${RUNS_FILE}`
	return (existsSync(path) ? readFileSync(path, "utf8").split(LINE_BREAK) : []).flatMap(
		line => {
			try {
				const entry = JSON.parse(line)
				return entry.at ? [ entry ] : []
			} catch {
				return []
			}
		}
	)
}
/**
 * @param {string} slots
 * @param {number} now
 * @returns {string[]}
 */
export function runs_lines(slots, now) {
	const path = `${slots}/${RUNS_FILE}`
	/** @type {Map<string, { run: number[], wait: number[] }>} */
	const kinds = new Map()
	for (const line of existsSync(path) ? readFileSync(path, "utf8").split(LINE_BREAK) : []) {
		/** @type {{ at: number, kind: string, run: number, wait: number }} */
		let entry
		try {
			entry = JSON.parse(line)
		} catch {
			continue
		}
		if (now - entry.at <= DAY_MS) {
			const seen = kinds.get(entry.kind) ?? { run: [], wait: [] }
			seen.run.push(entry.run)
			seen.wait.push(entry.wait)
			kinds.set(entry.kind, seen)
		}
	}
	return [ ...kinds ].sort(([ a ], [ b ]) => a.localeCompare(b)).map(
		([ kind, { run, wait } ]) => `last day ${kind}: ${run.length} runs, wait ${spread(wait)}, run ${spread(run)}`
	)
	/**
	 * @param {number[]} seconds
	 * @returns {string}
	 */
	function spread(seconds) {
		const sorted = seconds.sort((a, b) => a - b)
		return `median ${at(0.5)} s p90 ${at(0.9)} s`
		/**
		 * @param {number} share
		 * @returns {number}
		 */
		function at(share) {
			return Math.round(sorted[Math.ceil(share * sorted.length) - 1] ?? 0)
		}
	}
}
/**
 * @param {string} sample
 * @param {number} root
 * @returns {number} KB held by root and every process under it
 */
function tree_kb(sample, root) {
	const rows = sample.split(LINE_BREAK).map(
		line => line.trim().split(COLUMNS)
			.map(Number)
	)
	const tree = new Set([ root ])
	let size = 0
	while (size < tree.size) {
		size = tree.size
		for (const [ pid = 0, parent = 0 ] of rows) {
			if (tree.has(parent) && pid > 0) {
				tree.add(pid)
			}
		}
	}
	return rows.reduce((sum, [ pid = 0, , kb = 0 ]) => tree.has(pid) ? sum + kb : sum, 0)
}
/**
 * @param {number | undefined} root
 * @param {number} [sample_ms]
 * @param {number} [after_ms] a shorter run starts no sampler, which costs about 100 MB
 * @returns {() => number | undefined} ends the watch: the highest sample in MB, none when the run ended before the first
 */
export function watch_peak(root, sample_ms = SAMPLE_MS, after_ms = START_MS) {
	if (!root) {
		return () => undefined
	}
	/** @type {ReturnType<typeof spawn> | undefined} */
	let sampler
	let peak = 0
	let text = ""
	const timer = setTimeout(
		() => {
			const [ program, args ] = lister(root, sample_ms)
			sampler = spawn(program, args, { stdio: [ "ignore", "pipe", "ignore" ], windowsHide: true })
			sampler.on("error", () => {})
			sampler.stdout?.on(
				"data",
				data => {
					const samples = `${text}${data}`.split(SAMPLE_END)
					text = samples.pop() ?? ""
					for (const sample of samples) {
						peak = Math.max(peak, tree_kb(sample, root))
					}
				}
			)
		},
		after_ms
	)
	return () => {
		clearTimeout(timer)
		sampler?.stdout?.destroy()
		sampler?.kill()
		sampler?.unref()
		return peak ? Math.round(peak / 1024) : undefined
	}
}