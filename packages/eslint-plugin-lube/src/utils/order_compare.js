/**
 * @param {Pick<import("../../private.js").OrderEntry, "name">} a
 * @param {Pick<import("../../private.js").OrderEntry, "name">} b
 * @returns {number}
 */
function compare(a, b) {
	return a.name < b.name
		? -1
		: a.name > b.name
			? 1
			: 0
}
export { compare }