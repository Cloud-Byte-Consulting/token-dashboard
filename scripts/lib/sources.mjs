// Data-collection library for the token-burn dashboard.
//
// THREE LANES — kept strictly separate, exactly as the dashboard expects:
//   EXACT    : Codex + Claude Code measured token logs (this file parses them).
//   ACTIVITY : ChatGPT / Claude chat counts from official exports (this file parses them).
//   ESTIMATE : a labeled band — never measured, supplied via data/manual.json.
//
// Privacy: these parsers emit ONLY dates, token sums, and counts. They never copy
// prompt text, file paths, project names, cwd, or message content into the output.

import { readdirSync, readFileSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { homedir } from "node:os";

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

// Bucket an ISO timestamp into a UTC calendar day "YYYY-MM-DD".
// The dashboard's day boundary is UTC (per the project config).
export function dayKeyUTC(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

// Every field the dashboard understands, zeroed.
export function blankRow(date) {
  return {
    date,
    // EXACT
    codex_tokens: 0,
    claude_code_tokens: 0,
    claude_code_calls: 0,
    api_tokens: 0,
    azure_openai_tokens: 0,
    // ACTIVITY
    chatgpt_conversations: 0,
    chatgpt_messages: 0,
    chatgpt_files: 0,
    claude_chat_conversations: 0,
    claude_chat_messages: 0,
    copilot_prompts: 0,
    copilot_agent_messages: 0,
    github_copilot_chats: 0,
    gemini_conversations: 0,
    gemini_messages: 0,
    cursor_requests: 0,
    cursor_calls: 0,
    // ESTIMATE
    chat_tokens_low: 0,
    chat_tokens_high: 0,
    confidence: "", // computed by fillConfidence unless a source sets it
    // METADATA
    driver: "unlabeled",
    evidence: "",
  };
}

export function readJsonSafe(path, fallback) {
  if (!existsSync(path)) return fallback;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return fallback;
  }
}

export function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(value, null, 2) + "\n");
}

// Recursively list *.jsonl files under a directory (Node 18+).
function walkJsonl(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (entry.isFile() && entry.name.endsWith(".jsonl")) {
      // entry.parentPath (Node 20.12+) or entry.path (older) holds the dir.
      const base = entry.parentPath ?? entry.path ?? dir;
      out.push(join(base, entry.name));
    }
  }
  return out;
}

function eachJsonlLine(file, fn) {
  const text = readFileSync(file, "utf8");
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let obj;
    try {
      obj = JSON.parse(trimmed);
    } catch {
      continue; // skip malformed lines
    }
    fn(obj);
  }
}

// Merge `incoming` rows into `base` (a Map keyed by date), copying only `ownedKeys`.
// This lets each source own its fields without clobbering the others.
export function mergeByDate(baseMap, incoming, ownedKeys) {
  for (const row of incoming) {
    if (!row?.date) continue;
    const target = baseMap.get(row.date) ?? blankRow(row.date);
    for (const key of ownedKeys) {
      if (row[key] !== undefined) target[key] = row[key];
    }
    baseMap.set(row.date, target);
  }
  return baseMap;
}

// ---------------------------------------------------------------------------
// EXACT lane: Claude Code  (~/.claude/projects/**/*.jsonl)
// ---------------------------------------------------------------------------
// Each assistant turn carries message.usage with input/output/cache token counts.
// We count input + output + cache_creation as the "burn" — the delegated-intelligence
// signal. cache_read tokens (re-fed context, typically the bulk of the raw count and
// heavily discounted in billing) are EXCLUDED from the burn so one tool's context
// re-reads don't dwarf everything; the excluded total is returned for transparency.
// Deduped by message id so streamed/retried lines are not double-counted.
// claude_code_calls = assistant turns.
export function pullClaudeCode({ home = homedir(), includeCacheRead = false } = {}) {
  const root = join(home, ".claude", "projects");
  const files = walkJsonl(root);
  const byDay = new Map(); // date -> { tokens, calls }
  const seen = new Set();
  let excludedCacheRead = 0;

  for (const file of files) {
    eachJsonlLine(file, (obj) => {
      if (obj?.type !== "assistant") return;
      const usage = obj?.message?.usage;
      if (!usage) return;
      const id = obj?.message?.id ?? obj?.uuid ?? `${file}:${obj?.requestId}`;
      if (seen.has(id)) return;
      seen.add(id);

      const cacheRead = usage.cache_read_input_tokens || 0;
      excludedCacheRead += cacheRead;
      const tokens =
        (usage.input_tokens || 0) +
        (usage.output_tokens || 0) +
        (usage.cache_creation_input_tokens || 0) +
        (includeCacheRead ? cacheRead : 0);

      const day = dayKeyUTC(obj.timestamp);
      if (!day) return;
      const acc = byDay.get(day) ?? { tokens: 0, calls: 0 };
      acc.tokens += tokens;
      acc.calls += 1;
      byDay.set(day, acc);
    });
  }

  const rows = [...byDay.entries()]
    .map(([date, { tokens, calls }]) => ({
      date,
      claude_code_tokens: tokens,
      claude_code_calls: calls,
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
  rows.excludedCacheRead = includeCacheRead ? 0 : excludedCacheRead;
  return rows;
}

// ---------------------------------------------------------------------------
// EXACT lane: Codex  (~/.codex/sessions/**/*.jsonl)
// ---------------------------------------------------------------------------
// Codex session/rollout files vary by version. We handle the two common shapes:
//   (a) per-turn deltas: payload/info "last_token_usage" { total_tokens, ... }  -> SUM them
//   (b) cumulative:      "total_token_usage" / "token_usage" { total_tokens }   -> take MAX per session
// If neither is present (e.g. no Codex logs on this machine), returns []. Validate
// against your Codex version if numbers look off.
export function pullCodex({ home = homedir() } = {}) {
  const root = join(home, ".codex", "sessions");
  const files = walkJsonl(root);
  const byDay = new Map(); // date -> tokens

  const totalOf = (u) => {
    if (!u || typeof u !== "object") return 0;
    if (typeof u.total_tokens === "number") return u.total_tokens;
    return (
      (u.input_tokens || 0) +
      (u.output_tokens || 0) +
      (u.cached_input_tokens || 0) +
      (u.cache_read_input_tokens || 0) +
      (u.cache_creation_input_tokens || 0)
    );
  };

  for (const file of files) {
    let sessionDelta = 0; // (a) summed per-turn
    let sessionCumulativeMax = 0; // (b) max cumulative
    let sessionDay = null;

    eachJsonlLine(file, (obj) => {
      const day = dayKeyUTC(obj.timestamp || obj.created_at);
      if (day) sessionDay = day;

      // Search a few likely locations for usage objects.
      const info = obj.payload?.info ?? obj.info ?? obj.payload ?? obj;
      const last = info?.last_token_usage;
      const cumulative = info?.total_token_usage ?? info?.token_usage ?? obj?.usage;

      if (last) sessionDelta += totalOf(last);
      if (cumulative) sessionCumulativeMax = Math.max(sessionCumulativeMax, totalOf(cumulative));
    });

    const sessionTokens = sessionDelta > 0 ? sessionDelta : sessionCumulativeMax;
    if (sessionTokens > 0 && sessionDay) {
      byDay.set(sessionDay, (byDay.get(sessionDay) || 0) + sessionTokens);
    }
  }

  return [...byDay.entries()]
    .map(([date, codex_tokens]) => ({ date, codex_tokens }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

// ---------------------------------------------------------------------------
// ACTIVITY lane: ChatGPT / Claude chat exports
// ---------------------------------------------------------------------------
// ChatGPT  : Settings > Data controls > Export data  -> conversations.json
// Claude.ai: Settings > Privacy > Export data         -> conversations.json
// We count conversations / messages (and ChatGPT file attachments) per UTC day.
// NO tokens, NO message text leaves the parser.
export function parseChatExport({ file, source }) {
  const data = readJsonSafe(file, null);
  if (!data) throw new Error(`Could not read export: ${file}`);
  const convos = Array.isArray(data) ? data : data.conversations ?? [];

  const byDay = new Map();
  const bump = (day, field, n = 1) => {
    if (!day) return;
    const row = byDay.get(day) ?? {};
    row[field] = (row[field] || 0) + n;
    byDay.set(day, row);
  };
  const toIso = (t) => (typeof t === "number" ? new Date(t * 1000).toISOString() : t);

  if (source === "chatgpt") {
    for (const c of convos) {
      const cDay = dayKeyUTC(toIso(c.create_time));
      bump(cDay, "chatgpt_conversations");
      const nodes = c.mapping ? Object.values(c.mapping) : [];
      for (const node of nodes) {
        const m = node?.message;
        if (!m || !m.author) continue;
        if (m.author.role === "system") continue;
        const mDay = dayKeyUTC(toIso(m.create_time)) ?? cDay;
        bump(mDay, "chatgpt_messages");
        const parts = m.content?.parts ?? [];
        const hasFile =
          m.content?.content_type === "multimodal_text" ||
          parts.some((p) => p && typeof p === "object" && (p.asset_pointer || p.content_type));
        if (hasFile) bump(mDay, "chatgpt_files");
      }
    }
  } else if (source === "claude") {
    for (const c of convos) {
      const cDay = dayKeyUTC(c.created_at ?? toIso(c.create_time));
      bump(cDay, "claude_chat_conversations");
      const msgs = c.chat_messages ?? c.messages ?? [];
      for (const m of msgs) {
        const mDay = dayKeyUTC(m.created_at ?? toIso(m.create_time)) ?? cDay;
        bump(mDay, "claude_chat_messages");
      }
    }
  } else {
    throw new Error(`Unknown chat export source: ${source} (use "chatgpt" or "claude")`);
  }

  return [...byDay.entries()]
    .map(([date, fields]) => ({ date, ...fields }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

// ---------------------------------------------------------------------------
// Scrub: turn a private row into a shareable one (drops specific evidence text).
// Token totals and counts are safe to publish; the free-text evidence is not.
// ---------------------------------------------------------------------------
const GENERIC_EVIDENCE = {
  shipping: "shipping and review work",
  research: "research and source reading",
  review: "review and correction pass",
  video: "video script and outline work",
  planning: "roadmap and planning",
  writing: "drafting session",
  support: "troubleshooting and support",
  admin: "inbox and light tasks",
};

export function scrubRow(row) {
  return {
    ...row,
    evidence: GENERIC_EVIDENCE[row.driver] ?? "general work",
  };
}

// Decide a confidence label when none was supplied, matching the app's logic.
export function fillConfidence(row) {
  const exact =
    (row.codex_tokens || 0) +
    (row.claude_code_tokens || 0) +
    (row.api_tokens || 0) +
    (row.azure_openai_tokens || 0);
  // "measured" is a fact whenever exact token logs exist — set it unconditionally.
  if (exact > 0) {
    row.confidence = "measured";
    return row;
  }
  // Estimate-only day: honor an explicitly supplied floor/rough label.
  if (row.confidence === "floor" || row.confidence === "rough") return row;
  const activity =
    (row.chatgpt_messages || 0) +
    (row.claude_chat_messages || 0) +
    (row.copilot_prompts || 0) +
    (row.gemini_messages || 0) +
    (row.cursor_requests || 0);
  row.confidence = activity > 0 ? "floor" : "rough";
  return row;
}
