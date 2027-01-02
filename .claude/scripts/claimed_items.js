import { read_claims } from "./todo_claims.js"
import { parse_units, split_item } from "./todo_merge.js"
import { spawnSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { basename, dirname, join, resolve } from "node:path"
const CHECKER = new URL("../../tools/check/todo.js", import.meta.url)
/** @type {{ new_todo_errors?: (after: string, parents: string[]) => string[] } | null} */
const checker = existsSync(CHECKER) ? await import(CHECKER.href) : null
const LEVEL_HEADING = /^## Level \d/m
const WHOLE_TREE = /^\.\/?$/
const ALL_FLAG = /^(?:--all|-[a-zA-Z]*a[a-zA-Z]*)$/
const VALUE_FLAG = /^(?:-[a-zA-Z]*[mFCc]|--(?:file|message|author|date|reuse-message|reedit-message))$/
const TODO_PATH = /(?:^|[\\/])TODO\.md$/
/**
 * @param {string[]} args the words after `git commit`
 * @param {string} cwd
 * @param {boolean} added whether the same command adds TODO.md first
 * @returns {string} why the commit is refused, or nothing
 */
export function claimed_refusal(args, cwd, added) {
	const paths = []
	let all = added
	for (let at = 0; at < args.length; at++) {
		const word = args[at] ?? ""
		if (VALUE_FLAG.test(word)) {
			all ||= ALL_FLAG.test(word.slice(0, -1))
			at++
		} else if (ALL_FLAG.test(word)) {
			all = true
		} else if (!word.startsWith("-")) {
			paths.push(word)
		}
	}
	const named = paths.some(each => TODO_PATH.test(each) || WHOLE_TREE.test(each))
	if (paths.length && !named) {
		return ""
	}
	const top = git(cwd, "rev-parse", "--show-toplevel")?.trim()
	const before = top && git(top, "show", "HEAD:TODO.md")
	if (!top || !before) {
		return ""
	}
	const after = all || named
		? readFileSync(join(top, "TODO.md"), "utf8")
		: git(top, "show", ":TODO.md")
	if (!after || after == before) {
		return ""
	}
	const main = dirname(
		git(top, "rev-parse", "--path-format=absolute", "--git-common-dir")?.trim() ?? ""
	)
	const merged = git(top, "show", "MERGE_HEAD:TODO.md")
	const parents = [ before, ...merged ? [ merged ] : [] ].map(items)
	const rewritten = items(after)
	for (const [ id, { worktree } ] of read_claims(`${main}/.tmp/claims`)) {
		const item = rewritten.get(id)
		if (worktree == "-" || !item || basename(resolve(main, worktree)) == basename(top)) {
			continue
		}
		const old = parents.flatMap(each => each.get(id) ?? [])
		const kept = old.some(each => each.body == item.body)
			&& [ "after", "apart" ].every(
				clause => item[/** @type {"after" | "apart"} */(clause)/**/]/**/.every(
					entry => old.some(each => each[/** @type {"after" | "apart"} */(clause)/**/]/**/.includes(entry))
				)
			)
		if (old.length && !kept) {
			return `This commit rewrites TODO.md item [${id}], which ${worktree} holds: only the holder's worktree edits a claimed item. Undo that edit; open work goes into a new item or to the part by SendMessage (a holder stopping unmerged releases its claim first).`
		}
	}
	const added_errors = checker && LEVEL_HEADING.test(before)
		&& checker.new_todo_errors?.(after, [ before, ...merged ? [ merged ] : [] ])
	return added_errors && added_errors.length
		? `This commit adds an error to TODO.md: ${added_errors.join("; ")}. Fix all, then commit (\`node tools/check/todo.js --fix --quiet\` moves items to their levels).`
		: ""
}
/**
 * @param {string} cwd
 * @param {string[]} args
 * @returns {string | null}
 */
function git(cwd, ...args) {
	const done = spawnSync("git", args, { cwd, encoding: "utf8", maxBuffer: 1 << 26, windowsHide: true })
	return done.status == 0 ? done.stdout : null
}
/**
 * @param {string} text
 * @returns {Map<string, ReturnType<typeof split_item>>}
 */
function items(text) {
	return new Map(
		parse_units(text).filter(unit => unit.key.startsWith("id:"))
			.map(split_item)
			.map(item => [ item.id, item ])
	)
}