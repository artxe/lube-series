# pretty-jsdoc-lines
Enforces a JSDoc block of one tag on one line, and a block of two or more tags with one tag a line.

- A block of several lines that holds one tag and no description is joined into one line: `/** @returns {void} */`. A tag whose type spans lines, such as `@param {{\n * a: number\n * }} total`, is left alone, because the line breaks separate the members of a type literal. A block with a description, a blank line or an `@example` is left alone.
- A one-line block that holds two or more tags is split, one tag a line, a description first. A block that does not start its line is reported without a fix.
- A tag whose type is an object type literal written on one line longer than 120 columns (a tab counts as 4) is wrapped: `{{` ends the tag line, each top-level member goes on its own ` *   ` line ending in `,` except the last, and `}}` with the rest of the tag (a `@param` name) closes it. Only top-level members split, nested literals and generics stay inline, `;` separators become `,` and a trailing separator is dropped. A type that already spans lines and a short one are left alone. An array of object types, `{{ ... }[]}`, wraps the same way and closes with `}[]}`. Tag lines of a block that holds an `@example` wrap too, except the lines of the example itself (from `@example` to the next tag). A one-line `/** @type {{ ... }} */` over the limit on a declaration becomes a multi-line block; the cast form `/** @type {{ ... }} */(value)/**/` is left alone, since `pretty-jsdoc-casting` takes casts on one line only.
- Braces keep `{@link A}` and the types of the tags from being read as tags.

## options
None.

## Valid
```js
/** @returns {void} */
function f() {}
/**
 * @param {number} count
 * @returns {void}
 */
function g(count) {}
```

## Invalid
```js
/**
 * @returns {void}
 */
function f() {}
/** @param {number} count @returns {void} */
function g(count) {}
/** @returns {{ user: Awaited<ReturnType<typeof fetch_user>>, orders: Awaited<ReturnType<typeof fetch_orders>>, cart: Awaited<ReturnType<typeof fetch_cart>> }} */
function h() {}
```

The last one is fixed to:

```js
/**
 * @returns {{
 *   user: Awaited<ReturnType<typeof fetch_user>>,
 *   orders: Awaited<ReturnType<typeof fetch_orders>>,
 *   cart: Awaited<ReturnType<typeof fetch_cart>>
 * }}
 */
function h() {}
```
