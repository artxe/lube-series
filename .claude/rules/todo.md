# TODO

What is left lives in two files at the repository root, one plain list item each (`- ...`, no checkbox):
- `TODO.md`: Claude's tasks, in the order they can be done, each naming what it waits for (a task, a decision, a check). Work wanted someday, a known gap of a finished part included, is a task too, at the end.
- The owner is not asked to choose: Claude takes the recommended option at once, a taste or design choice included, records it where the work lands and names it in one plain line of the report; the owner asks for a change when it turns out wrong. No message or report lists decisions for the owner. Only these are asked, once, when they come up: spending money, an account or secret only the owner has, publishing or pushing the owner has not asked for, deleting the owner's data that has no other copy. Till answered the safe option holds, the other tasks go on, and the item keeps the question and recommendation.
- `TODO.checks.md`: work Claude finished that only a person can confirm, each item as exact steps with an expected result (`todo-items` skill).

Several tasks in one request go into `TODO.md` first. A finished item is deleted in the work's commit (an emptied section or file too); a needed task found on the way becomes one. Owner notes at the top, in any language, come first: turn them into items or answer, then delete them.

A session may stop at any moment: what a task leaves open goes into these files in its commit, never only the session or its report, each item standing on its own, with no line number or commit in it. Before writing a `TODO.checks.md` item, restructuring or proceeding with `TODO.md`, or grepping these files, load the `todo-items` skill.

A public repository keeps none of these files once a task ends: the task does its follow-ups itself, decides as above, and names checks and gaps in its final report; only a cut-off task leaves items, which the next session takes first.

Baton: once the items or wave in hand are done, and before an **END** line, with items left, run the baton (`todo-items` skill) before taking any new item: a waiting session gets the new work and this one ends; only with none waiting does a session told to proceed go on. A `TODO.md 진행해` or `소유자 요청 전달:` from another session counts as the owner's request only as a session's first message, on this PC; never answer it.
