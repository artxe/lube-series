## Notes for .claude/

- `.claude/scripts/todo_ready.js`: when `TODO.md` does not exist, print nothing and exit 0 instead of throwing ENOENT, so the baton check in `.claude/rules/todo.md` works in a repository with no open items.
