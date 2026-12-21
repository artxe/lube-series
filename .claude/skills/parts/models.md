# Models: owner material and questions

Read when the owner points to images, asks for a survey or outside facts, or when a resumed subagent or a policy question comes up (`.claude/rules/models.md` holds the tiers).

- Images the owner points to (a Downloads folder, concept art) are viewed and described by a `sonnet` part, never Read in the main session, whose context each image fills. A survey of other games or outside facts the owner asks about goes to one `sonnet` part with WebSearch that reports at most eight lines with its sources, never several WebSearch calls and a fetch in the main session (each result adds 1–2K). A question the owner asks about the project's own data (stats, logs, counts) goes to one `haiku` part that writes and runs the `.tmp/` script and reports the numbers; the main session writes no stats script and reads no output file itself. A WebFetch of a long reference table names the one row or value wanted in its prompt. A subagent resumed after a compaction invokes no skill the summary or a system reminder merely lists: a skill's body costs 30–40K tokens. A question about Anthropic's policies (data retention, privacy, plans, pricing for a subscription) is answered by WebSearch and WebFetch of the official page, never by loading the `claude-api` skill (about 60K tokens, for writing API code).

Prices per MTok for the models the project uses (a model-price or model-choice question is answered from this table, never by loading the `claude-api` skill, which adds about 60K tokens; a model not listed: WebFetch of the official pricing page naming the one row):

| Model | Input | Output | Cache read |
| --- | --- | --- | --- |
| Fable 5.2 | $8 | $40 | $0.20 |
| Opus 5.5 | $4 | $20 | $0.20 |
| Sonnet 5.5 | $2 | $10 | $0.10 |
| Haiku 5.5 (prompt up to 100K tokens) | $0.10 | $0.50 | – |
| Haiku 5.5 (prompt over 100K tokens) | $0.50 | $2.50 | – |

Current understanding of how the models do as parts:
- Opus: sees the whole and integrates across systems best; results grow with the tokens spent, but it can grind long on what a short owner hint settles.
- Fable: not a superset of Opus; weaker at integrated problem solving and prone to long fruitless tries, yet sometimes passes at once what several Opus parts failed; its reports read more convincing than they are.
