// Count chat ACTIVITY from an official export (no tokens, no message text).
//
//   ChatGPT  : Settings > Data controls > Export data  -> conversations.json
//   Claude.ai: Settings > Privacy > Export data         -> conversations.json
//
// Usage:
//   node scripts/pull-chat-export.mjs --source chatgpt --file ~/Downloads/conversations.json
//   node scripts/pull-chat-export.mjs --source claude  --file ./export/conversations.json
//
// Prints a JSON array of per-day activity rows to stdout. Pipe or copy these
// counts into data/manual.json (under "rows"), or wire the export into
// data/manual.json "exports" so `npm run data` merges it automatically.
import { parseChatExport } from "./lib/sources.mjs";

const args = process.argv.slice(2);
const get = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
};

const source = get("--source");
const file = get("--file");

if (!source || !file) {
  console.error("Usage: node scripts/pull-chat-export.mjs --source <chatgpt|claude> --file <path>");
  process.exit(1);
}

const rows = parseChatExport({ file, source });
console.log(JSON.stringify(rows, null, 2));
console.error(`\n${rows.length} day(s) of ${source} activity parsed (counts only, no text).`);
