# All Sources Notes

The all-sources dashboard is the most useful version when the user works across tools. It also
requires the strictest fidelity labels. Keep the three lanes separate at every step.

## Collection order

1. Codex exact logs (`~/.codex/sessions/*.jsonl`).
2. Claude Code exact logs (`~/.claude/projects/**/*.jsonl`).
3. ChatGPT and Claude chat activity counts from exports.
4. Optional chat token bands, labeled.

Exact numbers land first. Activity counts land next. Estimates land last, and only after the
user understands the assumption.

## Three-lane normalization

- **EXACT**: Codex and Claude Code measured tokens. Sum into `exact_total`.
- **ACTIVITY**: ChatGPT and Claude chat conversation and message counts. Not tokens.
- **ESTIMATE**: inferred chat token bands. Always `chat_tokens_low` and `chat_tokens_high`,
  labeled with `confidence`.

## Show separate series, not one total

The author's own version shows multiple lines, one per tool, not a single merged number. The
model distribution view keeps each exact source and the chat estimate band visibly apart. Never
merge estimated chat usage into an exact source column or into `exact_total`.

## Interview questions

- Which AI tools did you use in the target date range?
- Which tool is the main source of exact logs?
- Which chat tools only have activity, not tokens?
- What work families should the dashboard track?
- Which evidence notes are private and should never ship?

## Normalization

Every source must land in the same local-day row. If source timestamps disagree because of UTC,
convert first, then aggregate. The point of the dashboard is not only the total. It is the trust
label attached to each source.
