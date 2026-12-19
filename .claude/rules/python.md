---
paths: "**/*.py"
---

# Python

Run Python through the project's venv, as modules (`<venv>/Scripts/python.exe -m ruff ...`), never the system `python`.

After editing `.py` files: `-m ruff check --fix <files>`, then `-m ruff format <files>`, on just those files; then the project's `ty check` command from its `CLAUDE.md`; then the touched modules with `-m unittest <module>`.
