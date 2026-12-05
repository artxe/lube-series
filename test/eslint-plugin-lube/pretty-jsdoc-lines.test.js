import pretty_jsdoc_lines from "../../packages/eslint-plugin-lube/src/rules/pretty-jsdoc-lines.js"
import { RuleTester } from "eslint"
import { describe, it } from "vitest"
RuleTester.describe = describe
RuleTester.it = it
new RuleTester().run(
	"pretty-jsdoc-lines",
	pretty_jsdoc_lines,
	{
		invalid: [
			{
				code: "/**\n * @param {number} count\n */\nfunction f(count) {}",
				errors: [ { messageId: "one" } ],
				output: "/** @param {number} count */\nfunction f(count) {}"
			},
			{
				code: "/** @param {number} count @returns {void} */\nfunction f(count) {}",
				errors: [ { messageId: "many" } ],
				output: "/**\n * @param {number} count\n * @returns {void}\n */\nfunction f(count) {}"
			},
			{
				code: "function outer() {\n\t/** @param {A} a @returns {B} */\n\tfunction f(a) {}\n}",
				errors: [ { messageId: "many" } ],
				output: "function outer() {\n\t/**\n\t * @param {A} a\n\t * @returns {B}\n\t */\n\tfunction f(a) {}\n}"
			},
			{
				code: "/** Counts. @returns {number} @throws {Error} */\nfunction f() {}",
				errors: [ { messageId: "many" } ],
				output: "/**\n * Counts.\n * @returns {number}\n * @throws {Error}\n */\nfunction f() {}"
			},
			{
				code: "/** @returns {{ user: Awaited<ReturnType<typeof fetch_user>>, orders: Awaited<ReturnType<typeof fetch_orders>>, cart: Awaited<ReturnType<typeof fetch_cart>> }} */\nfunction f() {}",
				errors: [
					{
						message: "Write the members of this long JSDoc object type one a line"
					}
				],
				output: "/**\n * @returns {{\n *   user: Awaited<ReturnType<typeof fetch_user>>,\n *   orders: Awaited<ReturnType<typeof fetch_orders>>,\n *   cart: Awaited<ReturnType<typeof fetch_cart>>\n * }}\n */\nfunction f() {}"
			},
			{
				code: "/**\n * @param {number} a\n * @param {{ alpha: Array<string, number>, beta: Map<string, Set<number>>, gamma: { x: { y: number }, z: string }, delta: boolean; }} total\n */\nfunction f(a, total) {}",
				errors: [ { messageId: "wrap" } ],
				output: "/**\n * @param {number} a\n * @param {{\n *   alpha: Array<string, number>,\n *   beta: Map<string, Set<number>>,\n *   gamma: { x: { y: number }, z: string },\n *   delta: boolean\n * }} total\n */\nfunction f(a, total) {}"
			},
			{
				code: "function outer() {\n\t/** @type {{ first_member: Array<string, number>, second_member: Map<string, Set<number>>, third_member: (a: number, b: string) => void, fourth: boolean }} */\n\tconst a = 1\n}",
				errors: [ { messageId: "wrap" } ],
				output: "function outer() {\n\t/**\n\t * @type {{\n\t *   first_member: Array<string, number>,\n\t *   second_member: Map<string, Set<number>>,\n\t *   third_member: (a: number, b: string) => void,\n\t *   fourth: boolean\n\t * }}\n\t */\n\tconst a = 1\n}"
			},
			{
				code: "/**\n * @returns {{ user: Awaited<ReturnType<typeof fetch_user>>, orders: Awaited<ReturnType<typeof fetch_orders>>, cart: Awaited<ReturnType<typeof fetch_cart>> }}\n */\nfunction f() {}",
				errors: [ { messageId: "wrap" } ],
				output: "/**\n * @returns {{\n *   user: Awaited<ReturnType<typeof fetch_user>>,\n *   orders: Awaited<ReturnType<typeof fetch_orders>>,\n *   cart: Awaited<ReturnType<typeof fetch_cart>>\n * }}\n */\nfunction f() {}"
			},
			{
				code: "a(); /** @param {A} a @returns {B} */ function f(a) {}",
				errors: [ { messageId: "many" } ],
				output: null
			}
		],
		valid: [
			"/** @returns {void} */\nfunction f() {}",
			"/**\n * @param {number} count\n * @returns {void}\n */\nfunction f(count) {}",
			"/**\n * Counts.\n * @returns {number}\n */\nfunction f() {}",
			"/** Counts. */\nfunction f() {}",
			"/** @type {{ a: number, b: string }} */\nlet a",
			"/** {@link A} and @see B */\nlet a",
			"/**\n * @param {{\n * a: number\n * b: string\n * }} total\n */\nfunction f(total) {}",
			"/**\n * @returns {{\n *   user: Awaited<ReturnType<typeof fetch_user>>,\n *   orders: Awaited<ReturnType<typeof fetch_orders>>,\n *   cart: Awaited<ReturnType<typeof fetch_cart>>\n * }}\n */\nfunction f() {}",
			"/** @type {{ alpha: Array<string, number>, beta: Map<string, Set<number>> }} */\nlet a",
			"/**\n * @type {{\n *   plugins: A\n *   rules: B\n * }}\n */\nconst plugin = {}",
			"/**\n * @example\n * f()\n */\nfunction f() {}",
			"const a = /** @type {A} */(b)/**/",
			"const a = /** @type {const} */([\n\t\"a\",\n\t\"b\"\n])/**/"
		]
	}
)