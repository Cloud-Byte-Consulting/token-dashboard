// Build the dashboard dataset from all sources.
//
//   1. EXACT     <- parse local Codex + Claude Code logs
//   2. ACTIVITY  <- merge data/manual.json (your chat / Copilot / Gemini / Cursor counts)
//                   and any chat exports listed there
//   3. ESTIMATE  <- merge the labeled band from data/manual.json
//
// Writes:
//   data/daily-burn.local.json   (PRIVATE, full detail incl. evidence — gitignored)
//   data/daily-burn.sample.json  (SHAREABLE, scrubbed — this is what the app imports)
//
// Usage:  npm run data
//         npm run data -- --no-scrub      (skip writing the shareable sample)
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  pullClaudeCode,
  pullCodex,
  parseChatExport,
  mergeByDate,
  blankRow,
  readJsonSafe,
  writeJson,
  scrubRow,
  fillConfidence,
} from "./lib/sources.mjs";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const DATA = join(ROOT, "data");
const LOCAL = join(DATA, "daily-burn.local.json");
const SAMPLE = join(DATA, "daily-burn.sample.json");
const MANUAL = join(DATA, "manual.json");

const args = process.argv.slice(2);
const noScrub = args.includes("--no-scrub");

const base = new Map(); // date -> row

// Seed from existing private file so re-runs are additive, not destructive.
for (const row of readJsonSafe(LOCAL, [])) {
  base.set(row.date, { ...blankRow(row.date), ...row });
}

// 1. EXACT lanes from local logs.
const cc = pullClaudeCode();
mergeByDate(base, cc, ["claude_code_tokens", "claude_code_calls"]);
console.log(
  `Claude Code: ${cc.length} day(s), ${sum(cc, "claude_code_tokens").toLocaleString()} burn tokens ` +
    `(input+output+cache_creation). Excluded ${(cc.excludedCacheRead || 0).toLocaleString()} cache-read tokens.`,
);

const codex = pullCodex();
mergeByDate(base, codex, ["codex_tokens"]);
console.log(
  codex.length
    ? `Codex: ${codex.length} day(s), ${sum(codex, "codex_tokens").toLocaleString()} tokens.`
    : "Codex: no logs found at ~/.codex/sessions (lane stays empty).",
);

// 2 + 3. Manual activity + estimate + driver/evidence + optional chat exports.
const manual = readJsonSafe(MANUAL, { rows: [], exports: [] });

for (const exp of manual.exports ?? []) {
  try {
    const rows = parseChatExport({ file: join(ROOT, exp.file), source: exp.source });
    const owned =
      exp.source === "chatgpt"
        ? ["chatgpt_conversations", "chatgpt_messages", "chatgpt_files"]
        : ["claude_chat_conversations", "claude_chat_messages"];
    mergeByDate(base, rows, owned);
    console.log(`Export (${exp.source}): merged ${rows.length} day(s) from ${exp.file}.`);
  } catch (e) {
    console.warn(`Export (${exp.source}) skipped: ${e.message}`);
  }
}

const MANUAL_KEYS = [
  "copilot_prompts",
  "copilot_agent_messages",
  "github_copilot_chats",
  "gemini_conversations",
  "gemini_messages",
  "cursor_requests",
  "cursor_calls",
  "chatgpt_conversations",
  "chatgpt_messages",
  "chatgpt_files",
  "claude_chat_conversations",
  "claude_chat_messages",
  "chat_tokens_low",
  "chat_tokens_high",
  "confidence",
  "driver",
  "evidence",
];
mergeByDate(base, manual.rows ?? [], MANUAL_KEYS);

// Finalize.
const rows = [...base.values()]
  .map(fillConfidence)
  .sort((a, b) => a.date.localeCompare(b.date));

writeJson(LOCAL, rows);
console.log(`\nWrote ${rows.length} row(s) -> data/daily-burn.local.json (PRIVATE).`);

if (!noScrub) {
  writeJson(SAMPLE, rows.map(scrubRow));
  console.log(`Wrote ${rows.length} scrubbed row(s) -> data/daily-burn.sample.json (shareable).`);
} else {
  console.log("Skipped sample (--no-scrub). Remember to scrub before deploying.");
}

function sum(list, key) {
  return list.reduce((n, r) => n + (r[key] || 0), 0);
}
