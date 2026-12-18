import { mkdirSync, writeFileSync } from "node:fs"
import { join, relative } from "node:path"
const LISTED = 5
const EVERY = 1000
/**
 * A vitest reporter: rewrites `.tmp/test-progress.txt` while a run goes and
 * writes `.tmp/test-durations.txt` at its end.
 * Use: `--reporter=dot --reporter=./.claude/scripts/test_progress.js`.
 */
export default class TestProgress {
	/** @param {{ now?: () => number }} [options] a clock to replace in tests */
	constructor(options = {}) {
		this.now = options.now ?? Date.now
		this.root = process.cwd()
		/** @type {number} */
		this.total = 0
		/** @type {Map<string, number>} running file -> start time */
		this.running = new Map()
		/** @type {Map<string, { seconds: number, state: string }>} */
		this.done = new Map()
		this.failed = 0
		this.started = this.now()
		/** @type {ReturnType<typeof setInterval> | undefined} */
		this.timer = undefined
	}
	/** @param {{ config?: { root?: string } }} vitest the vitest context */
	onInit(vitest) {
		this.root = vitest?.config?.root ?? this.root
	}
	/** @param {ReadonlyArray<unknown>} specifications the files of the run */
	onTestRunStart(specifications) {
		this.total = specifications.length
		this.started = this.now()
		this.timer = setInterval(() => this.tick(), EVERY)
		this.timer.unref()
		this.tick()
	}
	/**
	 * @param {{ moduleId: string, relativeModuleId?: string }} module a file
	 * @returns {string} its path relative to the root, with slashes
	 */
	name(module) {
		return (
			module.relativeModuleId
				?? relative(this.root, module.moduleId)
		).replaceAll("\\", "/")
	}
	/** @param {{ moduleId: string, relativeModuleId?: string }} module a file */
	onTestModuleStart(module) {
		this.running.set(this.name(module), this.now())
	}
	/** @param {{ moduleId: string, relativeModuleId?: string, state: () => string }} module a file */
	onTestModuleEnd(module) {
		const name = this.name(module)
		const start = this.running.get(name) ?? this.now()
		this.running.delete(name)
		const state = module.state()
		if (state === "failed") {
			this.failed++
		}
		this.done.set(
			name,
			{
				seconds: (this.now() - start) / 1000,
				state
			}
		)
		this.tick()
	}
	/** @param {string} text the new content of the progress file */
	write(text) {
		const dir = join(this.root, ".tmp")
		mkdirSync(dir, { recursive: true })
		writeFileSync(
			join(dir, "test-progress.txt"),
			`${text}\n`
		)
	}
	/**
	 * @param {string} [tail] extra text for the end of the line
	 * @returns {string} the progress line
	 */
	line(tail = "") {
		const now = this.now()
		const running = [ ...this.running ]
			.sort((a, b) => a[1] - b[1])
			.slice(0, LISTED)
			.map(
				([ name, start ]) => `${name} ${Math.round((now - start) / 1000)}s`
			)
		return (
			`${this.done.size}/${this.total} files, ${this.failed} failed`
				+ (running.length ? `, running: ${running.join(", ")}` : "")
				+ tail
		)
	}
	/** Rewrites the progress file. */
	tick() {
		this.write(this.line())
	}
	/** @param {ReadonlyArray<{ moduleId: string, relativeModuleId?: string, state: () => string }>} modules the files of the run */
	onTestRunEnd(modules) {
		clearInterval(this.timer)
		for (const module of modules) {
			const name = this.name(module)
			if (!this.done.has(name)) {
				this.done.set(
					name,
					{
						seconds: 0,
						state: module.state()
					}
				)
			}
		}
		const label = { failed: "fail", passed: "pass" }
		const rows = [ ...this.done ]
			.sort(
				(a, b) => b[1].seconds - a[1].seconds
			)
			.map(
				([ name, { seconds, state } ]) =>
					`${seconds.toFixed(1)} ${name} ${label[/** @type {"passed"} */(state)/**/] ?? "skip"}`
			)
		mkdirSync(
			join(this.root, ".tmp"),
			{ recursive: true }
		)
		writeFileSync(
			join(
				this.root,
				".tmp",
				"test-durations.txt"
			),
			`${rows.join("\n")}\n`
		)
		this.write(
			this.line(
				`, ended after ${((this.now() - this.started) / 1000).toFixed(0)}s`
			)
		)
	}
}