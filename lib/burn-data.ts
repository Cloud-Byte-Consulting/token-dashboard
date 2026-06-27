import { formatTokens } from "./token-math";

// Three-lane data model.
// EXACT    = measured token logs only (Codex, Claude Code, API, Azure OpenAI).
// ACTIVITY = measured counts from chat / assistant exports (NOT tokens).
//            ChatGPT, Claude chat, Microsoft Copilot, Gemini, Cursor.
// ESTIMATE = a single optional token band for all non-exact tools, never a point value.
//
// Honesty rules baked into the types:
//  - Only the EXACT lane is summed into exact_total.
//  - The ESTIMATE lane is ALWAYS a band (low/high) with a confidence label.
//  - Activity counts are never tokens and are never folded into exact_total.
export const exactColumns = [
  { key: "codex_tokens", label: "Codex", source: "codex" },
  { key: "claude_code_tokens", label: "Claude Code", source: "claude_code" },
  { key: "api_tokens", label: "API usage", source: "api" },
  { key: "azure_openai_tokens", label: "Azure OpenAI", source: "azure_openai" },
] as const;

// Per-tool activity surfaces. Grouped so the dashboard can render each tool as
// activity (its own counts), never folded into a token bar. None of these
// expose exact token counts, so they live outside the EXACT lane by design.
export const activitySurfaces = [
  {
    source: "chatgpt",
    label: "ChatGPT",
    note: "consumer chat — no token data",
    metrics: [
      { key: "chatgpt_conversations", label: "convos" },
      { key: "chatgpt_messages", label: "messages" },
      { key: "chatgpt_files", label: "files" },
    ],
  },
  {
    source: "claude_chat",
    label: "Claude chat",
    note: "consumer chat — no token data",
    metrics: [
      { key: "claude_chat_conversations", label: "convos" },
      { key: "claude_chat_messages", label: "messages" },
    ],
  },
  {
    source: "copilot",
    label: "Microsoft Copilot",
    note: "own prompt counts — no token data",
    metrics: [
      { key: "copilot_prompts", label: "prompts" },
      { key: "copilot_agent_messages", label: "agent msgs" },
      { key: "github_copilot_chats", label: "gh chats" },
    ],
  },
  {
    source: "gemini",
    label: "Gemini",
    note: "consumer app — no token data",
    metrics: [
      { key: "gemini_conversations", label: "convos" },
      { key: "gemini_messages", label: "messages" },
    ],
  },
  {
    source: "cursor",
    label: "Cursor",
    note: "subscription — requests, not tokens",
    metrics: [
      { key: "cursor_requests", label: "requests" },
      { key: "cursor_calls", label: "calls" },
    ],
  },
] as const;

// Flat list of every activity metric key (used for summing / table columns).
export const activityColumns = activitySurfaces.flatMap((surface) =>
  surface.metrics.map((metric) => ({
    key: metric.key,
    label: `${surface.label} ${metric.label}`,
    source: surface.source,
  })),
);

export const estimateColumns = [
  { key: "chat_tokens_low", label: "Chat est. low", source: "chat_est" },
  { key: "chat_tokens_high", label: "Chat est. high", source: "chat_est" },
] as const;

export type ExactKey = (typeof exactColumns)[number]["key"];
export type ActivityKey = (typeof activityColumns)[number]["key"];
export type EstimateKey = (typeof estimateColumns)[number]["key"];
export type Confidence = "measured" | "floor" | "rough";

export type RawBurnRow = {
  date: string;
  // EXACT lane (measured logs only)
  codex_tokens?: number;
  claude_code_tokens?: number;
  claude_code_calls?: number;
  api_tokens?: number;
  azure_openai_tokens?: number;
  // ACTIVITY lane (measured from exports / own counts, NOT tokens)
  chatgpt_conversations?: number;
  chatgpt_messages?: number;
  chatgpt_files?: number;
  claude_chat_conversations?: number;
  claude_chat_messages?: number;
  copilot_prompts?: number;
  copilot_agent_messages?: number;
  github_copilot_chats?: number;
  gemini_conversations?: number;
  gemini_messages?: number;
  cursor_requests?: number;
  cursor_calls?: number;
  // ESTIMATE lane (always a BAND, covers all non-exact tools)
  chat_tokens_low?: number;
  chat_tokens_high?: number;
  confidence?: string; // narrowed to Confidence on ingest
  // Metadata
  driver: string;
  evidence?: string;
  // Deprecated fields, migrated on ingest. Do not write these in new data.
  total?: number;
  claude_chat_est?: number;
  chatgpt_est?: number;
};

export type BurnRow = {
  date: string;
  // EXACT lane
  codex_tokens: number;
  claude_code_tokens: number;
  claude_code_calls: number;
  api_tokens: number;
  azure_openai_tokens: number;
  exact_total: number; // sum of measured token columns ONLY, never estimates
  // ACTIVITY lane
  chatgpt_conversations: number;
  chatgpt_messages: number;
  chatgpt_files: number;
  claude_chat_conversations: number;
  claude_chat_messages: number;
  copilot_prompts: number;
  copilot_agent_messages: number;
  github_copilot_chats: number;
  gemini_conversations: number;
  gemini_messages: number;
  cursor_requests: number;
  cursor_calls: number;
  // ESTIMATE lane
  chat_tokens_low: number;
  chat_tokens_high: number;
  confidence: Confidence;
  // Metadata
  driver: string;
  evidence: string;
};

export function normalizeRows(rows: RawBurnRow[]): BurnRow[] {
  return rows
    .map((row) => {
      const codex = asNumber(row.codex_tokens);
      const claudeCode = asNumber(row.claude_code_tokens);
      const api = asNumber(row.api_tokens);
      const azure = asNumber(row.azure_openai_tokens);
      // EXACT lane only. Estimates never enter this sum.
      const exact_total = codex + claudeCode + api + azure;

      // Backward compat: migrate deprecated point estimates into a band.
      const legacyEst = asNumber(row.claude_chat_est) + asNumber(row.chatgpt_est);
      const chat_low = asNumber(row.chat_tokens_low) || legacyEst;
      const chat_high = asNumber(row.chat_tokens_high) || Math.round(chat_low * 1.5);

      const activityCount =
        asNumber(row.chatgpt_conversations) +
        asNumber(row.chatgpt_messages) +
        asNumber(row.claude_chat_conversations) +
        asNumber(row.claude_chat_messages) +
        asNumber(row.copilot_prompts) +
        asNumber(row.copilot_agent_messages) +
        asNumber(row.github_copilot_chats) +
        asNumber(row.gemini_conversations) +
        asNumber(row.gemini_messages) +
        asNumber(row.cursor_requests) +
        asNumber(row.cursor_calls);
      const defaultConfidence: Confidence =
        exact_total > 0 ? "measured" : activityCount > 0 ? "floor" : "rough";
      const confidence: Confidence = isConfidence(row.confidence)
        ? row.confidence
        : defaultConfidence;

      return {
        date: row.date,
        codex_tokens: codex,
        claude_code_tokens: claudeCode,
        claude_code_calls: asNumber(row.claude_code_calls),
        api_tokens: api,
        azure_openai_tokens: azure,
        exact_total,
        chatgpt_conversations: asNumber(row.chatgpt_conversations),
        chatgpt_messages: asNumber(row.chatgpt_messages),
        chatgpt_files: asNumber(row.chatgpt_files),
        claude_chat_conversations: asNumber(row.claude_chat_conversations),
        claude_chat_messages: asNumber(row.claude_chat_messages),
        copilot_prompts: asNumber(row.copilot_prompts),
        copilot_agent_messages: asNumber(row.copilot_agent_messages),
        github_copilot_chats: asNumber(row.github_copilot_chats),
        gemini_conversations: asNumber(row.gemini_conversations),
        gemini_messages: asNumber(row.gemini_messages),
        cursor_requests: asNumber(row.cursor_requests),
        cursor_calls: asNumber(row.cursor_calls),
        chat_tokens_low: chat_low,
        chat_tokens_high: chat_high,
        confidence,
        driver: row.driver || "unlabeled",
        evidence: row.evidence || "",
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function sumExact(rows: BurnRow[], key: ExactKey) {
  return rows.reduce((sum, row) => sum + row[key], 0);
}

export function sumActivity(rows: BurnRow[], key: ActivityKey) {
  return rows.reduce((sum, row) => sum + row[key], 0);
}

// Total measured messages/prompts across every chat & assistant surface.
// This is ACTIVITY, never tokens.
export function totalActivityMessages(rows: BurnRow[]) {
  return (
    sumActivity(rows, "chatgpt_messages") +
    sumActivity(rows, "claude_chat_messages") +
    sumActivity(rows, "copilot_prompts") +
    sumActivity(rows, "copilot_agent_messages") +
    sumActivity(rows, "github_copilot_chats") +
    sumActivity(rows, "gemini_messages") +
    sumActivity(rows, "cursor_requests")
  );
}

export function totalActivityConversations(rows: BurnRow[]) {
  return (
    sumActivity(rows, "chatgpt_conversations") +
    sumActivity(rows, "claude_chat_conversations") +
    sumActivity(rows, "gemini_conversations")
  );
}

export function estimateBand(rows: BurnRow[]): { low: number; high: number } {
  return rows.reduce(
    (band, row) => ({
      low: band.low + row.chat_tokens_low,
      high: band.high + row.chat_tokens_high,
    }),
    { low: 0, high: 0 },
  );
}

export type AdaptiveHeadline = {
  type: "exact" | "activity" | "estimate";
  primary: { label: string; value: string };
  secondary?: { label: string; value: string };
};

// Lead with whatever is actually measured. Exact-dominant days lead with
// exact tokens. Chat/assistant-only days lead with measured activity and
// demote the token figure to a labeled band. Never present a mixed total as exact.
export function getAdaptiveHeadline(rows: BurnRow[]): AdaptiveHeadline {
  const exactTotal = rows.reduce((sum, row) => sum + row.exact_total, 0);
  const convos = totalActivityConversations(rows);
  const messages = totalActivityMessages(rows);
  const { low, high } = estimateBand(rows);
  const band = `~${formatTokens(low)}-${formatTokens(high)}`;

  if (exactTotal > low) {
    return {
      type: "exact",
      primary: { label: "Exact tokens", value: formatTokens(exactTotal) },
      secondary: low > 0 ? { label: "Est. chat & assistants", value: `${band} est.` } : undefined,
    };
  }

  if (convos > 0 || messages > 0) {
    return {
      type: "activity",
      primary: { label: "Conversations", value: `${convos}` },
      secondary: { label: "Est. tokens", value: `${band}, rough` },
    };
  }

  return {
    type: "estimate",
    primary: { label: "Est. tokens", value: band },
    secondary: { label: "Confidence", value: "rough estimate" },
  };
}

function asNumber(value: number | undefined) {
  return Number.isFinite(value) ? Number(value) : 0;
}

function isConfidence(value: string | undefined): value is Confidence {
  return value === "measured" || value === "floor" || value === "rough";
}
