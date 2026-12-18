import { tag_name, tag_starts } from "../utils/jsdoc_tags.js"
const array_close_regex = /^\s*((?:\[\])*)\s*\}/
const blank_line_regex = /\n\s*\n/
const line_join_regex = /\s*\n\s*/g
const line_mark_regex = /^\s*\*?\s?/
const line_terminator_regex = /\r\n|[\n\r\p{Zl}\p{Zp}]/u
const max_columns = 120
const quote_chars = "\"'`"
const space_regex = /^\s*$/
const tag_line_regex = /^(\s*)\* ?(@[A-Za-z]+)\s+(\{\{.*)$/
const tag_start_regex = /^\s*(?:\/\*\*|\*)\s*@([A-Za-z]+)/
const tag_type_regex = /^(@[A-Za-z]+)\s+(\{\{.*)$/
const cast_regex = /^\s*\(/
/**
 * @param {string} line
 * @returns {boolean}
 */
function is_long(line) {
	return line.replaceAll("\t", "    ").length > max_columns
}
/**
 * @param {string} body
 * @returns {boolean}
 */
function is_open_first_line(body) {
	const first_line = body.split("\n", 1).join("")
	return first_line.split("{").length != first_line.split("}").length
}
/**
 * @param {string} prefix
 * @param {string} tag
 * @param {string} content
 * @param {string} eol
 * @returns {string | null}
 */
function wrap_rows(prefix, tag, content, eol) {
	const wrapped = wrap_type(content)
	if (wrapped == null) {
		return null
	}
	const { close, members, rest } = wrapped
	return [
		`${prefix}* ${tag} {{`,
		...members.map(
			(member, i) => `${prefix}*   ${member}${i < members.length - 1 ? "," : ""}`
		),
		`${prefix}* }${close}}${rest}`
	].join(eol)
}
/**
 * @param {string} content
 * @returns {{ close: string, members: string[], rest: string } | null}
 */
function wrap_type(content) {
	const members = []
	let start = 2
	let depth = 0
	let i = 2
	for (; i < content.length; i++) {
		const char = content.charAt(i)
		if (quote_chars.includes(char)) {
			for (i++; i < content.length && content.charAt(i) != char; i++) {
				if (content.charAt(i) == "\\") {
					i++
				}
			}
		} else if (char == "=" && content.charAt(i + 1) == ">") {
			i++
		} else if (char == "}" && depth == 0) {
			break
		} else if ("([{<".includes(char)) {
			depth++
		} else if (")]}>".includes(char)) {
			depth--
		} else if ((char == "," || char == ";") && depth == 0) {
			members.push(content.slice(start, i))
			start = i + 1
		}
	}
	if (i >= content.length) {
		return null
	}
	members.push(content.slice(start, i))
	const after = content.slice(i + 1)
	const trimmed = members.map(member => member.trim()).filter(Boolean)
	const closing = array_close_regex.exec(after)
	if (trimmed.length == 0 || !closing) {
		return null
	}
	return {
		close: closing[1] ?? "",
		members: trimmed,
		rest: after.slice(closing[0].length)
	}
}
/** @type {import("eslint").Rule.RuleModule} */
export default {
	create(context) {
		const text = context.sourceCode.text
		return {
			Program() {
				for (const comment of context.sourceCode.getAllComments()) {
					if (comment.type != "Block" || !comment.value.startsWith("*") || comment.value.length < 2) {
						continue
					}
					const range = /** @type {import("eslint").AST.Range} */(comment.range)/**/
					const loc = /** @type {import("estree").SourceLocation} */(comment.loc)/**/
					const raw = comment.value.slice(1)
					const eol = text.includes("\r\n") ? "\r\n" : "\n"
					if (line_terminator_regex.test(raw)) {
						{
							const pieces = text.slice(range[0], range[1]).split(/(\r\n|\n|\r)/)
							let offset = range[0]
							let wrapped = false
							let in_example = false
							for (const [ i, piece ] of pieces.entries()) {
								const named = i % 2 == 0 ? tag_start_regex.exec(piece) : null
								if (named) {
									in_example = named[1] == "example"
								}
								const found = i % 2 == 0 && !in_example && is_long(piece) ? tag_line_regex.exec(piece) : null
								const replacement = found
									? wrap_rows(
										found[1] ?? "",
										found[2] ?? "",
										found[3] ?? "",
										eol
									)
									: null
								if (replacement != null) {
									const start = offset
									const end = offset + piece.length
									wrapped = true
									context.report(
										{
											fix: fixer => fixer.replaceTextRange([ start, end ], replacement),
											loc,
											messageId: "wrap"
										}
									)
								}
								offset += piece.length
							}
							if (wrapped) {
								continue
							}
						}
						const body = raw.split(line_terminator_regex)
							.map(
								row => row.replace(line_mark_regex, "").trimEnd()
							)
							.join("\n")
							.trim()
						const starts = tag_starts(body)
						const [ first ] = starts
						if (
							starts.length != 1
								|| first != 0
								|| tag_name(body) == "example"
								|| blank_line_regex.test(body)
								|| is_open_first_line(body)
						) {
							continue
						}
						context.report(
							{
								fix: fixer => fixer.replaceTextRange(
									range,
									`/** ${body.replace(line_join_regex, " ")} */`
								),
								loc,
								messageId: "one"
							}
						)
					} else {
						const body = raw.trim()
						const starts = tag_starts(body)
						const line_start = text.lastIndexOf("\n", range[0] - 1) + 1
						const indent = text.slice(line_start, range[0])
						if (starts.length < 2) {
							const found = starts.length == 1 && starts[0] == 0 && !cast_regex.test(
								text.slice(range[1], range[1] + 2)
							)
								? tag_type_regex.exec(body)
								: null
							const line_end = text.slice(range[1]).search(/[\r\n]|$/) + range[1]
							const replacement = found && space_regex.test(indent) && is_long(
								text.slice(line_start, line_end)
							)
								? wrap_rows(
									`${indent} `,
									found[1] ?? "",
									found[2] ?? "",
									eol
								)
								: null
							if (replacement != null) {
								context.report(
									{
										fix: fixer => fixer.replaceTextRange(
											range,
											`/**${eol}${replacement}${eol}${indent} */`
										),
										loc,
										messageId: "wrap"
									}
								)
							}
							continue
						}
						if (!space_regex.test(indent)) {
							context.report({ loc, messageId: "many" })
							continue
						}
						const parts = [
							body.slice(0, starts[0]).trim(),
							...starts.map(
								(start, i) => body.slice(start, starts[i + 1]).trim()
							)
						].filter(Boolean)
						context.report(
							{
								fix: fixer => fixer.replaceTextRange(
									range,
									`/**${eol}${parts.map(part => `${indent} * ${part}${eol}`).join("")}${indent} */`
								),
								loc,
								messageId: "many"
							}
						)
					}
				}
			}
		}
	},
	meta: {
		docs: {
			description: "Enforces a JSDoc block of one tag on one line, a block of two or more tags with one tag a line and a long object type with one member a line.",
			recommended: false,
			url: "https://github.com/artxe/lube-series/blob/master/packages/eslint-plugin-lube/docs/pretty-jsdoc-lines.md"
		},
		fixable: "code",
		messages: {
			many: "Write each tag of this JSDoc block on a line of its own",
			one: "Write this JSDoc block, which holds one tag and no description, on one line",
			wrap: "Write the members of this long JSDoc object type one a line"
		},
		schema: [],
		type: "layout"
	}
}