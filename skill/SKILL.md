---
name: token-burn-all-sources
description: Build a token-burn dashboard across Codex, Claude Code, Claude chat, and ChatGPT that separates exact measurements, activity counts, and labeled estimates into three visible lanes, shown as separate per-tool series rather than one merged total.
---

# Token Burn Dashboard For All Sources

Use this skill when the user wants one dashboard across Codex, Claude, and ChatGPT.

## Workflow

1. Copy this repo (the Next.js app at the repo root: `app/`, `lib/`, `data/`, `scripts/`,
   `package.json`) into the user's chosen project folder.
2. Read `references/data-contract.md`, `references/dashboard-spec.md`, and `references/privacy-and-public-data.md`.
3. Read `references/source-notes.md` for source-by-source collection rules.
4. Inventory which sources the user actually uses.
5. Pull exact logs first. Codex and Claude Code where available.
6. Pull chat activity counts from exports into the activity lane.
7. Add a labeled estimate band only after interviewing the user or inspecting approved local
   artifacts.
8. Normalize every source into one daily row and one local timezone.
9. Run the app locally and verify the views render. Scrub before sharing.

## Three-lane model

- **EXACT**: `codex_tokens`, `claude_code_tokens`. Measured logs only, summed into
  `exact_total`. (`api_tokens` and `azure_openai_tokens` are scaffolded columns in the same lane
  but are not yet populated by any parser — see `references/data-contract.md`.)
- **ACTIVITY**: `chatgpt_conversations`, `chatgpt_messages`, `chatgpt_files`,
  `claude_chat_conversations`, `claude_chat_messages`. Measured counts, not tokens.
- **ESTIMATE**: `chat_tokens_low`, `chat_tokens_high` with `confidence`. Always a band.

Show the sources as separate per-tool series, not one merged total. The model distribution view
keeps exact sources and the chat estimate band visibly apart.

## Source Rules

- `codex_tokens`: exact when local Codex logs include token usage.
- `claude_code_tokens`: exact when Claude Code logs include token usage.
- `claude_code_calls`: count meaningful Claude Code sessions or calls.
- ChatGPT and Claude chat: record activity counts. There is no exact token data for chat.
- `chat_tokens_low` and `chat_tokens_high`: a labeled band, never merged into `exact_total`.

## Done Means

- `npm install` succeeds.
- `npm run build` succeeds.
- Exact sources, measured activity, and the estimate band each appear in their own lane.
- Fidelity labels are obvious in every view.
- The dashboard answers the real question. What work should the computer do next?
