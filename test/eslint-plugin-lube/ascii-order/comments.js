/**
 * @param {import("eslint").RuleTester.ValidTestCase[]} valid
 * @param {import("eslint").RuleTester.InvalidTestCase[]} invalid
 * @returns {void}
 */
export function cases(valid, invalid) {
	valid.push(
		{
			code: "var o = {\n\t// a\n\ta: 1,\n\tb: 2 // b\n}"
		}
	)
	invalid.push(
		{
			code: "var o = {\n\t// b\n\tb: 1,\n\t/* a */\n\ta: 2\n}",
			errors: [ { messageId: "keys" } ],
			output: "var o = {\n\t/* a */\n\ta: 2,\n\t// b\n\tb: 1\n}"
		},
		{
			code: "var o = {\n\tb: 1, // b\n\ta: 2 // a\n}",
			errors: [ { messageId: "keys" } ],
			output: "var o = {\n\ta: 2, // a\n\tb: 1 // b\n}"
		},
		{
			code: "var o = {\n\tc: 1, /* c */ // c\n\tb: 2,\n\ta: 3, // a\n}",
			errors: [ { messageId: "keys" } ],
			output: "var o = {\n\ta: 3, // a\n\tb: 2,\n\tc: 1, /* c */ // c\n}"
		},
		{
			code: "var o = {\n\t/**\n\t * @returns {number}\n\t */\n\tb() {\n\t\treturn 1\n\t},\n\t/**\n\t * @returns {number}\n\t */\n\ta() {\n\t\treturn 2\n\t}\n}",
			errors: [ { messageId: "keys" } ],
			output: "var o = {\n\t/**\n\t * @returns {number}\n\t */\n\ta() {\n\t\treturn 2\n\t},\n\t/**\n\t * @returns {number}\n\t */\n\tb() {\n\t\treturn 1\n\t}\n}"
		},
		{
			code: "var o = { b: /** @type {B} */(x)/**/, a: 1 }",
			errors: [ { messageId: "keys" } ],
			output: "var o = { a: 1, b: /** @type {B} */(x)/**/ }"
		},
		{
			code: "var o = {\n\tb: 1, // b\n\ta: 2 }",
			errors: [ { messageId: "keys" } ],
			output: null
		},
		{
			code: "var o = { b: 1 /* b */, a: 2/**/ }",
			errors: [ { messageId: "keys" } ],
			output: "var o = { a: 2/**/, b: 1 /* b */ }"
		},
		{
			code: "var o = { b: 1 // b\n, a: 2 }",
			errors: [ { messageId: "keys" } ],
			output: null
		},
		{
			code: "var o = { b: 1, /* a */ a: 2 }",
			errors: [ { messageId: "keys" } ],
			output: null
		},
		{
			code: "var o = { /* b */ b: 1, a: 2 }",
			errors: [ { messageId: "keys" } ],
			output: null
		},
		{
			code: "var o = { b: 1, a: 2 /* a */ }",
			errors: [ { messageId: "keys" } ],
			output: null
		},
		{
			code: "var o = {\n\tb: 1,\n\t// a\n\ta: 2 }",
			errors: [ { messageId: "keys" } ],
			output: "var o = {\n\t// a\n\ta: 2,\n\tb: 1 }"
		},
		{
			code: "var o = { b: 1,\n\t// a\n\ta: 2 }",
			errors: [ { messageId: "keys" } ],
			output: null
		},
		{
			code: "\"use strict\"\n/**\n * @returns {void}\n */\nfunction b() {}\n/**\n * @returns {void}\n */\nfunction a() {} // a",
			errors: [ { messageId: "declarations" } ],
			output: "\"use strict\"\n/**\n * @returns {void}\n */\nfunction a() {} // a\n/**\n * @returns {void}\n */\nfunction b() {}"
		},
		{
			code: "// @ts-check\nfunction b() {}\nfunction a() {}",
			errors: [ { messageId: "declarations" } ],
			output: "// @ts-check\nfunction a() {}\nfunction b() {}"
		},
		{
			code: "/** b */\nfunction b() {}\n/** a */\nfunction a() {}",
			errors: [ { messageId: "declarations" } ],
			output: "/** a */\nfunction a() {}\n/** b */\nfunction b() {}"
		},
		{
			code: "/*! license */\n\n/** b */\nfunction b() {}\n/** a */\nfunction a() {}",
			errors: [ { messageId: "declarations" } ],
			output: "/*! license */\n\n/** a */\nfunction a() {}\n/** b */\nfunction b() {}"
		},
		{
			code: "// @ts-check\n/** b */\nfunction b() {}\nfunction a() {}",
			errors: [ { messageId: "declarations" } ],
			output: "// @ts-check\nfunction a() {}\n/** b */\nfunction b() {}"
		},
		{
			code: "/** @module x */\n/** b */\nfunction b() {}\nfunction a() {}",
			errors: [ { messageId: "declarations" } ],
			output: "/** @module x */\nfunction a() {}\n/** b */\nfunction b() {}"
		},
		{
			code: "/** @module x */\nfunction b() {}\nfunction a() {}",
			errors: [ { messageId: "declarations" } ],
			output: "/** @module x */\nfunction a() {}\nfunction b() {}"
		},
		{
			code: "/** @import { T } from \"t\" */\n/** b */\nfunction b() {}\nfunction a() {}",
			errors: [ { messageId: "declarations" } ],
			output: "/** @import { T } from \"t\" */\nfunction a() {}\n/** b */\nfunction b() {}"
		},
		{
			code: "/* head */\n\n/** b */\nfunction b() {}\n/** a */\nfunction a() {}",
			errors: [ { messageId: "declarations" } ],
			output: "/* head */\n\n/** a */\nfunction a() {}\n/** b */\nfunction b() {}"
		},
		{
			code: "// @ts-check\r\n/** b */\r\nfunction b() {}\r\n/** a */\r\nfunction a() {}",
			errors: [ { messageId: "declarations" } ],
			output: "// @ts-check\r\n/** a */\r\nfunction a() {}\r\n/** b */\r\nfunction b() {}"
		},
		{
			code: "// b\nfunction b() {}\n// a\nfunction a() {}",
			errors: [ { messageId: "declarations" } ],
			output: "// a\nfunction a() {}\n// b\nfunction b() {}"
		},
		{
			code: "// @ts-check\n// b\nfunction b() {}\nfunction a() {}",
			errors: [ { messageId: "declarations" } ],
			output: "// @ts-check\nfunction a() {}\n// b\nfunction b() {}"
		},
		{
			code: "/// <reference types=\"x\" />\nfunction b() {}\nfunction a() {}",
			errors: [ { messageId: "declarations" } ],
			output: "/// <reference types=\"x\" />\nfunction a() {}\nfunction b() {}"
		},
		{
			code: "/* global x */\nfunction b() {}\nfunction a() {}",
			errors: [ { messageId: "declarations" } ],
			output: "/* global x */\nfunction a() {}\nfunction b() {}"
		},
		{
			code: "// eslint-disable-next-line no-undef\nfunction b() {}\nfunction a() {}",
			errors: [ { messageId: "declarations" } ],
			output: "function a() {}\n// eslint-disable-next-line no-undef\nfunction b() {}"
		},
		{
			code: "// a\n\nfunction b() {}\nfunction a() {}",
			errors: [ { messageId: "declarations" } ],
			output: "// a\n\nfunction a() {}\nfunction b() {}"
		},
		{
			code: "/*! license */\nfunction b() {}\nfunction a() {}",
			errors: [ { messageId: "declarations" } ],
			output: "/*! license */\nfunction a() {}\nfunction b() {}"
		},
		{
			code: "// @ts-check\r\n// b\r\nfunction b() {}\r\n// a\r\nfunction a() {}",
			errors: [ { messageId: "declarations" } ],
			output: "// @ts-check\r\n// a\r\nfunction a() {}\r\n// b\r\nfunction b() {}"
		},
		{
			code: "function b() {} // b\n// a\nfunction a() {}",
			errors: [ { messageId: "declarations" } ],
			output: "// a\nfunction a() {}\nfunction b() {} // b"
		},
		{
			code: "/** x */ /** b */\nfunction b() {}\nfunction a() {}",
			errors: [ { messageId: "declarations" } ],
			output: null
		},
		{
			code: "/** b */ function b() {}\nfunction a() {}",
			errors: [ { messageId: "declarations" } ],
			output: null
		},
		{
			code: "// @ts-check\nfunction a() {}\nfunction c() {}\nfunction b() {}",
			errors: [ { messageId: "declarations" } ],
			output: "// @ts-check\nfunction a() {}\nfunction b() {}\nfunction c() {}"
		},
		{
			code: "function b() {}\nfunction a() {} /* a */ function c() {}",
			errors: [ { messageId: "declarations" } ],
			output: null
		}
	)
}