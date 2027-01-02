# Models: owner material and questions

Read when the owner points to images, asks for a survey or outside facts, or when a resumed subagent or a policy question comes up (`.claude/rules/models.md` holds the tiers).

- Images a unit is built from or judged by are looked at by its worker; a folder of them of which only the gist is needed is described by a `sonnet` part. A wide survey of other games or outside facts goes to a `sonnet` `general-purpose` part with WebSearch that reports the findings with their sources. A question the owner asks about the project's own data (stats, logs, counts) is answered by a `.tmp/` script that prints only the numbers asked for. A WebFetch of a long reference table names the one row or value wanted in its prompt. developer.android.com pages serve their whole Markdown (20K+ characters) whatever the prompt asks: a design part fetches them through a `haiku` `web-fetch` agent asked for the quoted sentences only; Apple docs through `developer.apple.com/tutorials/data/documentation/<path>.json` (the HTML page comes back empty). A subagent resumed after a compaction invokes no skill the summary or a system reminder merely lists: a skill's body costs 30–40K tokens. A question about Anthropic's policies (data retention, privacy, plans, pricing for a subscription) is answered by WebSearch and WebFetch of the official page, never by loading the `claude-api` skill (about 60K tokens, for writing API code).
- A large skill (`claude-api` is about 60K, `update-config` about 110K) is never loaded in the main session to check a fact: a `haiku` part loads it and returns the fact in one line; a Claude Code settings or hooks question goes to a `haiku` `claude-code-guide` part.
- Shots are at most 1200 px wide, several tiled into one sheet, with enlarged crops for a detail; a worker Reads as many as the look needs.

Prices per MTok for the models the project uses (a model-price or model-choice question is answered from this table, never by loading the `claude-api` skill, which adds about 60K tokens; a model not listed: WebFetch of the official pricing page naming the one row):

| Model | Input | Output | Cache read |
| --- | --- | --- | --- |
| Fable 5.2 | $8 | $40 | $0.20 |
| Opus 5.6 | $4 | $20 | $0.20 |
| Sonnet 5.6 | $2 | $10 | $0.10 |
| Haiku 5.5 (prompt up to 100K tokens) | $0.10 | $0.50 | – |
| Haiku 5.5 (prompt over 100K tokens) | $0.50 | $2.50 | – |

Current understanding of how the models do as parts:
- Opus: sees the whole and integrates across systems best; results grow with the tokens spent, but it can grind long on what a short owner hint settles.
- Sonnet: strong enough at code for a hunt within one area; Opus stays ahead where several systems meet.
- Fable: no stronger than Opus at coding or agent work and twice its price; its reports read more convincing than they are.
