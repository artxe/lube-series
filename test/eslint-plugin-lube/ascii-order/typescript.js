import ts_parser from "@typescript-eslint/parser"
/** @type {import("eslint").Linter.LanguageOptions} */
const language_options = {
	parser: ts_parser,
	parserOptions: { sourceType: "module" }
}
/**
 * @param {import("eslint").RuleTester.ValidTestCase[]} valid
 * @param {import("eslint").RuleTester.InvalidTestCase[]} invalid
 * @returns {void}
 */
export function cases(valid, invalid) {
	valid.push(
		{
			code: "type T = { b: 1, [k: string]: 1, a: 1 }",
			languageOptions: language_options
		},
		{
			code: "interface I { b(): void; (): void; a: 1 }",
			languageOptions: language_options
		},
		{
			code: "import { type B, a } from \"m\"",
			languageOptions: language_options
		},
		{
			code: "var o = { b: [ \"x\" ] as const, a: f() }",
			languageOptions: language_options,
			options: [ { checkKeys: false } ]
		},
		{
			code: "interface I { #b: 1; a: 2 }",
			languageOptions: language_options
		},
		{
			code: "type A = 1\ninterface B {}\nexport type C = 2\ndeclare interface D {}\nexport declare type E = 3",
			languageOptions: language_options
		},
		{
			code: "type B = 1\nvar x\ntype A = 2",
			languageOptions: language_options
		},
		{
			code: "function b(): void\ntype A = 1\nfunction a(): void",
			languageOptions: language_options
		},
		{
			code: "interface A { a: 1 }\ninterface A { b: 2 }\ninterface B {}",
			languageOptions: language_options
		},
		{
			code: "type B = 1\ntype A = 2",
			languageOptions: language_options,
			options: [ { checkTypes: false } ]
		},
		{
			code: "type B = 1\ntype A = 2",
			languageOptions: language_options,
			options: [
				{
					checkDeclarations: false,
					checkTypes: false
				}
			]
		}
	)
	invalid.push(
		{
			code: "var o = { b: new Map<string, number>(), a: new Set([ 1 ] as const) }",
			errors: [ { messageId: "keys" } ],
			languageOptions: language_options,
			output: "var o = { a: new Set([ 1 ] as const), b: new Map<string, number>() }"
		},
		{
			code: "declare class Map {}\nvar o = { b: new Map(), a: y }",
			errors: [ { messageId: "keys" } ],
			languageOptions: language_options,
			output: null
		},
		{
			code: "var o = { b: new RegExp(/a/gg), a: y }",
			errors: [ { messageId: "keys" } ],
			languageOptions: language_options,
			output: null
		},
		{
			code: "type T = { b: 1; a: 2 }",
			errors: [ { messageId: "keys" } ],
			languageOptions: language_options,
			output: "type T = { a: 2; b: 1 }"
		},
		{
			code: "interface I {\n\tb: string\n\ta(): void\n}",
			errors: [ { messageId: "keys" } ],
			languageOptions: language_options,
			output: "interface I {\n\ta(): void\n\tb: string\n}"
		},
		{
			code: "type T = { b: 1 /* b */; a: 2 }",
			errors: [ { messageId: "keys" } ],
			languageOptions: language_options,
			output: "type T = { a: 2; b: 1 /* b */ }"
		},
		{
			code: "var o = { b: [ \"x\" ] as const, a: y! }",
			errors: [ { messageId: "keys" } ],
			languageOptions: language_options,
			output: "var o = { a: y!, b: [ \"x\" ] as const }"
		},
		{
			code: "var o = { b: x as X, a: f() }",
			errors: [ { messageId: "keys" } ],
			languageOptions: language_options,
			output: null
		},
		{
			code: "const f = ({ b, a }: P) => a",
			errors: [ { messageId: "keys" } ],
			languageOptions: language_options,
			output: "const f = ({ a, b }: P) => a"
		},
		{
			code: "import { type b, a } from \"m\"",
			errors: [ { messageId: "names" } ],
			languageOptions: language_options,
			output: "import { a, type b } from \"m\""
		},
		{
			code: "import type { B } from \"b\"\nimport x = require(\"x\")\nimport type { C } from \"c\"\nimport { a } from \"a\"",
			errors: [ { messageId: "imports" } ],
			languageOptions: language_options,
			output: "import type { B } from \"b\"\nimport x = require(\"x\")\nimport { a } from \"a\"\nimport type { C } from \"c\""
		},
		{
			code: "declare module \"m\" {\n\timport b from \"b\"\n\timport a from \"a\"\n}",
			errors: [ { messageId: "imports" } ],
			languageOptions: language_options,
			output: "declare module \"m\" {\n\timport a from \"a\"\n\timport b from \"b\"\n}"
		},
		{
			code: "function b(x: string): void\nfunction b(x) {}\nfunction a() {}",
			errors: [ { messageId: "declarations" } ],
			languageOptions: language_options,
			output: "function a() {}\nfunction b(x: string): void\nfunction b(x) {}"
		},
		{
			code: "declare module \"m\" {\n\tfunction b(): void\n\tfunction a(): void\n}",
			errors: [ { messageId: "declarations" } ],
			languageOptions: language_options,
			output: "declare module \"m\" {\n\tfunction a(): void\n\tfunction b(): void\n}"
		},
		{
			code: "declare module \"m\" { function b(): void; function a(): void }",
			errors: [ { messageId: "declarations" } ],
			languageOptions: language_options,
			output: null
		},
		{
			code: "type B = 1\ntype A = 2",
			errors: [ { messageId: "types" } ],
			languageOptions: language_options,
			output: "type A = 2\ntype B = 1"
		},
		{
			code: "interface B {}\ninterface A {}",
			errors: [ { messageId: "types" } ],
			languageOptions: language_options,
			output: "interface A {}\ninterface B {}"
		},
		{
			code: "export type C = 1\nexport interface B {}\ndeclare type A = 2",
			errors: [ { messageId: "types" } ],
			languageOptions: language_options,
			output: "declare type A = 2\nexport interface B {}\nexport type C = 1"
		},
		{
			code: "export declare interface B {}\nexport declare type A = 1",
			errors: [ { messageId: "types" } ],
			languageOptions: language_options,
			output: "export declare type A = 1\nexport declare interface B {}"
		},
		{
			code: "type C = 1\ninterface B {}\ntype A = 2",
			errors: [ { messageId: "types" } ],
			languageOptions: language_options,
			output: "type A = 2\ninterface B {}\ntype C = 1"
		},
		{
			code: "type C = 1\ntype B = 2\nvar x\ntype A = 3\ntype Z = 4",
			errors: [ { messageId: "types" } ],
			languageOptions: language_options,
			output: "type B = 2\ntype C = 1\nvar x\ntype A = 3\ntype Z = 4"
		},
		{
			code: "interface B { x: 1 }\ninterface B { y: 2 }\ninterface A {}",
			errors: [ { messageId: "types" } ],
			languageOptions: language_options,
			output: "interface A {}\ninterface B { x: 1 }\ninterface B { y: 2 }"
		},
		{
			code: "var x\n/** b */\ntype B = 1\n/** a */\ntype A = 2",
			errors: [ { messageId: "types" } ],
			languageOptions: language_options,
			output: "var x\n/** a */\ntype A = 2\n/** b */\ntype B = 1"
		},
		{
			code: "type B = 1 // b\ntype A = 2 // a",
			errors: [ { messageId: "types" } ],
			languageOptions: language_options,
			output: "type A = 2 // a\ntype B = 1 // b"
		},
		{
			code: "declare module \"m\" {\n\ttype B = 1\n\tinterface A {}\n}",
			errors: [ { messageId: "types" } ],
			languageOptions: language_options,
			output: "declare module \"m\" {\n\tinterface A {}\n\ttype B = 1\n}"
		},
		{
			code: "namespace N {\n\texport type B = 1\n\texport type A = 2\n}",
			errors: [ { messageId: "types" } ],
			languageOptions: language_options,
			output: "namespace N {\n\texport type A = 2\n\texport type B = 1\n}"
		},
		{
			code: "type B = 1\ntype A = 2",
			errors: [ { messageId: "types" } ],
			languageOptions: language_options,
			options: [ { checkDeclarations: false } ],
			output: "type A = 2\ntype B = 1"
		},
		{
			code: "type B = 1; type A = 2",
			errors: [ { messageId: "types" } ],
			languageOptions: language_options,
			output: null
		},
		{
			code: "interface B {}\ntype A = 1;",
			errors: [ { messageId: "types" } ],
			languageOptions: language_options,
			output: "type A = 1;\ninterface B {}"
		},
		{
			code: "/** b */\ntype B = 1\n/** a */\ninterface A {}",
			errors: [ { messageId: "types" } ],
			languageOptions: language_options,
			output: "/** a */\ninterface A {}\n/** b */\ntype B = 1"
		}
	)
}