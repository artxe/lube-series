# Models

Work is divided by unit of work, never by tokens, tool calls or context size. A unit is one thing with its own finished result: a feature, a bug, a screen, a question. One worker takes it from the first look to the checked result: finding the cause, deciding, building, looking at it, fixing.
- One unit asked for: the main session does it itself, edits of any size included. It hands out no single step of it, and no second worker builds what the first one found.
- Several independent units (none waits on another, none edits the same files): one part each, at once (`parts` skill first).
- Also handed out: bulky reading or long output of which only a few lines are needed, and mechanical bulk work.
- A brief gives the goal, the owner's words, what is known, what must not change and what proves it done, not the steps. The worker may look things up itself.
- Context growth is never a reason to stop, cut, hand over or refuse: sessions and parts compact on their own. An owner's request unrelated to what this session has done goes, before any work on it, to a waiting session where there is one (`todo-items` skill, Baton), else is done here.

The cheapest model that does the unit well:
- `haiku`: mechanical work with exact instructions, or work a command judges.
- `sonnet`: a unit that is clear and within one area.
- `opus`: a unit with an unknown cause across areas, or a design or a look to get right; it also builds and fixes what it found.
- `fable`: only what the owner names it for (no edge over Opus, at twice the price).

A look: whoever builds it shoots it and looks at it itself every round, and fixes it in the same context; a fresh `opus` judge, never Astra, looks once, when the builder finds nothing more worth fixing. No Claude model builds or polishes visual assets (textures, sprites, motion, imported models): Astra where a project's rules set it up (only to make images and for audio or video), else ask the owner. A 3D model made in code is built by `opus`.

Never load `claude-api` or `update-config` in the main session for one fact. That, and the owner's images, surveys, data, policy and price questions: `parts/models.md`.

Every Agent call names its `model` and `subagent_type: "part"` (`parts` skill). Subagents run in the foreground (`run_in_background: false`), independent ones as several Agent calls in one message; never end a turn while one works.
