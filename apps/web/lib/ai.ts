import { formatMoney, formatPercent, formatPrice } from "./market.ts";

/**
 * Phase 5: the "not advice" line every AI answer carries. Verbatim the
 * backend's AI_DISCLAIMER (apps/backend/src/ai/ai.prompts.ts) and the
 * guest fallback's disclaimer (lib/guest.ts) — the SSE stream carries
 * no disclaimer in its payload, so the client renders this copy for
 * streamed answers instead of inventing its own. Keep the three in
 * agreement.
 */
export const AI_DISCLAIMER_TEXT =
  "FinVerse AI explains your data to support your decisions. It is not financial advice.";

/**
 * Phase 5 — the FAQ-accordion fallback. Shown when the AI cannot
 * answer (guest demo, unconfigured model, fallback response). Every
 * answer is a deterministic product fact — the readiness weights come
 * from the backend formula (apps/backend/src/readiness/
 * readiness.formula.ts), the delay from the Yahoo label, the
 * capabilities from the tools above. No user numbers, no predictions,
 * nothing the product cannot prove.
 */
export interface AiFaqItem {
  question: string;
  answer: string;
}

export const AI_FAQ: AiFaqItem[] = [
  {
    question: "How is my readiness score calculated?",
    answer:
      "From your recorded data, by a fixed formula — five factors out of 100: Emergency fund 25, Monthly surplus 25, Debt-to-income 20, Portfolio concentration 15, Portfolio volatility 15. An emergency fund covering 6 months of expenses scores full marks on that factor. The AI only explains the score; it never sets it.",
  },
  {
    question: "Is FinVerse AI financial advice?",
    answer:
      "No. FinVerse AI explains your own recorded numbers to support your decisions — it never recommends buying or selling a stock, and it never predicts prices. For personalised advice, speak to a SEBI-registered investment adviser.",
  },
  {
    question: "Why do stock prices say 15-min delayed?",
    answer:
      "Prices come from Yahoo Finance and are about 15 minutes behind the live market — they are not live ticks. Every price on FinVerse carries the delay label so you can see it.",
  },
  {
    question: "What can I ask FinVerse AI?",
    answer:
      "Anything about your recorded money: your spending and budgets, savings goals, portfolio, a stock's computed figures, or your readiness score. Every answer cites the numbers it used — or says plainly when it could not verify them.",
  },
  {
    question: "Why did I get numbers instead of an explanation?",
    answer:
      "When the AI model is unavailable, FinVerse shows your computed figures directly instead of inventing an explanation. The note on the answer says so — ask again later for the full explanation.",
  },
];

/**
 * Shared types and pure helpers for the FinVerse AI chat. The backend
 * answers in this shape (apps/backend/src/ai/ai.service.ts); the client
 * validates it with isAiChatResponse before rendering, so a backend drift
 * fails loudly instead of rendering half a response.
 */

export interface AiClaim {
  text: string;
  source: {
    tool: string;
    values: Record<string, unknown>;
  };
}

/**
 * Phase 3: how the backend verified this answer before it reached the
 * user. `verified` — every claim checked out; `template` — the model's
 * answer failed verification twice, so this summary was generated from
 * the verified numbers instead; `refused` — the model declined;
 * `unavailable` — no model answer was produced (raw metrics fallback).
 */
export interface VerificationState {
  status: "verified" | "template" | "refused" | "unavailable";
  checksPassed: number;
  checksFailed: number;
}

export interface AiChatResponse {
  answer: string | null;
  claims: AiClaim[];
  refused: boolean;
  refusalReason: string | null;
  fallback: boolean;
  fallbackReason: string | null;
  metrics: Record<string, unknown> | null;
  model: string | null;
  toolsUsed: string[];
  disclaimer: string;
  verification: VerificationState;
  /** Citation metadata (item 68); absent on older responses. */
  citations?: AiCitation[];
}

export interface AiStatus {
  configured: boolean;
  primaryModel: string;
  reasoningModel: string;
}

/** One verified-number citation chip (item 68). */
export interface AiCitation {
  text: string;
  source: string;
  label: string;
  values: Record<string, unknown>;
  fetchedAt: string;
  verified: boolean;
}

export function isAiCitation(value: unknown): value is AiCitation {
  if (typeof value !== "object" || value === null) return false;
  const c = value as Record<string, unknown>;
  return (
    typeof c.text === "string" &&
    typeof c.source === "string" &&
    typeof c.label === "string" &&
    typeof c.fetchedAt === "string" &&
    typeof c.verified === "boolean" &&
    typeof c.values === "object" &&
    c.values !== null &&
    !Array.isArray(c.values)
  );
}

/**
 * Contextual suggested questions (item 69), generated from real data:
 * the top overspend category on the dashboard, the stock on a stock
 * page, the goal after a milestone. Each prompt works when clicked.
 */
export function suggestedQuestions(context: {
  topOverspendCategory?: string | null;
  topOverspendAmount?: number | null;
  symbol?: string | null;
  symbolName?: string | null;
  goalName?: string | null;
  goalOnTrack?: boolean | null;
  readinessScore?: number | null;
}): string[] {
  const questions: string[] = [];
  if (context.symbol) {
    questions.push(
      `Why did ${context.symbol} move today?`,
      `Is ${context.symbol} overvalued at its current P/E?`,
    );
  }
  if (context.topOverspendCategory) {
    questions.push(
      `Why did I overspend on ${context.topOverspendCategory} this month?`,
    );
  }
  if (context.goalName) {
    questions.push(
      context.goalOnTrack === false
        ? `Am I on track for ${context.goalName}?`
        : `Am I on track for ${context.goalName}?`,
    );
  }
  if (context.readinessScore !== null && context.readinessScore !== undefined) {
    questions.push("Explain my readiness score.");
  }
  if (questions.length === 0) {
    questions.push(
      "How is my portfolio doing?",
      "What should I watch in the market today?",
    );
  }
  return questions.slice(0, 4);
}

/**
 * Phase 5 — the stock page's Ask-AI context. A stock page dispatches
 * `finverse:ask-context` with this detail: the dock opens pre-filled
 * with the stock's own facts (symbol, name, live price, today's move,
 * delay label) so the question that goes through the AI route already
 * carries the page's context. A missing price is never faked — the
 * line says "No price today" and the prefill drops the price.
 */
export interface StockAskFacts {
  symbol: string;
  name: string | null;
  price: number | null;
  currency: string;
  changePercent: number | null;
}

export function stockAskContext(stock: StockAskFacts): {
  questions: string[];
  prefill: string;
  contextLine: string;
} {
  const questions = suggestedQuestions({
    symbol: stock.symbol,
    symbolName: stock.name,
  });
  const firstQuestion = questions[0] ?? `Why did ${stock.symbol} move today?`;
  const pricePart =
    stock.price !== null
      ? formatPrice(stock.price, stock.currency)
      : "No price today";
  const changePart =
    stock.price !== null && stock.changePercent !== null
      ? ` (${formatPercent(stock.changePercent)} today)`
      : "";
  const contextLine =
    `${stock.symbol}` +
    `${stock.name ? ` · ${stock.name}` : ""}` +
    ` · ${pricePart}${changePart} · 15-min delayed`;
  const prefill =
    stock.price !== null
      ? `${stock.symbol} is at ${pricePart}${changePart} (15-min delayed). ${firstQuestion}`
      : firstQuestion;
  return { questions, prefill, contextLine };
}

/**
 * One extracted expense, from the /api/ai/extract-expense endpoint.
 * `source` says which path produced it: the model, or the deterministic
 * local extractor that runs when the model is unavailable.
 */
export interface ExpenseExtraction {
  amount: number;
  category: string;
  date: string | null;
  merchant: string | null;
  source: "ai" | "local";
}

/** Human-readable labels for the tools a claim can cite. */
const TOOL_LABELS: Record<string, string> = {
  getPortfolioSummary: "Portfolio",
  getBudgetStatus: "Budget",
  getTransactions: "Transactions",
  getStockQuote: "Stock price",
  getStockFundamentals: "Stock fundamentals",
  getCategorySpending: "Category spending",
  getGoalProgress: "Goals",
  getReadinessScore: "Readiness score",
  searchKnowledge: "News & knowledge",
  screenStocks: "Stock screener",
};

export function claimToolLabel(tool: string): string {
  return TOOL_LABELS[tool] ?? tool;
}

const MONEY_KEYS = [
  "spent",
  "amount",
  "total",
  "budgeted",
  "saved",
  "target",
  "remaining",
  "price",
  "value",
  "invested",
  "income",
];

const grouped = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 2,
});

/**
 * Format one evidence value: money-like keys get ₹, others get grouping.
 * Recorded amounts and totals render with 0 decimals via the canonical
 * formatter; a per-unit `price` keeps two decimals via formatPrice.
 */
export function formatEvidenceValue(key: string, value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value)) {
    const lower = key.toLowerCase();
    if (lower.includes("price")) return formatPrice(value);
    if (MONEY_KEYS.some((part) => lower.includes(part)))
      return formatMoney(value);
    return grouped.format(value);
  }
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (value === null || value === undefined) return "–";
  return JSON.stringify(value);
}

/** "category: Food & Dining · totalSpent: ₹8,200" — the evidence line. */
export function formatClaimValues(values: Record<string, unknown>): string {
  return Object.entries(values)
    .map(([key, value]) => `${key}: ${formatEvidenceValue(key, value)}`)
    .join(" · ");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isExpenseExtraction(
  value: unknown,
): value is ExpenseExtraction {
  if (!isRecord(value)) return false;
  if (
    typeof value.amount !== "number" ||
    !Number.isFinite(value.amount) ||
    value.amount <= 0
  )
    return false;
  if (typeof value.category !== "string" || !value.category) return false;
  if (typeof value.date !== "string" && value.date !== null) return false;
  if (typeof value.merchant !== "string" && value.merchant !== null)
    return false;
  if (value.source !== "ai" && value.source !== "local") return false;
  return true;
}

export function isAiChatResponse(value: unknown): value is AiChatResponse {
  if (!isRecord(value)) return false;
  if (typeof value.answer !== "string" && value.answer !== null) return false;
  if (!Array.isArray(value.claims)) return false;
  if (typeof value.refused !== "boolean") return false;
  if (typeof value.refusalReason !== "string" && value.refusalReason !== null)
    return false;
  if (typeof value.fallback !== "boolean") return false;
  if (typeof value.fallbackReason !== "string" && value.fallbackReason !== null)
    return false;
  if (value.metrics !== null && !isRecord(value.metrics)) return false;
  if (typeof value.model !== "string" && value.model !== null) return false;
  if (!Array.isArray(value.toolsUsed)) return false;
  if (typeof value.disclaimer !== "string") return false;
  if (!isRecord(value.verification)) return false;
  if (
    value.citations !== undefined &&
    (!Array.isArray(value.citations) || !value.citations.every(isAiCitation))
  )
    return false;
  if (
    value.verification.status !== "verified" &&
    value.verification.status !== "template" &&
    value.verification.status !== "refused" &&
    value.verification.status !== "unavailable"
  )
    return false;
  if (typeof value.verification.checksPassed !== "number") return false;
  if (typeof value.verification.checksFailed !== "number") return false;
  for (const claim of value.claims) {
    if (!isRecord(claim)) return false;
    if (typeof claim.text !== "string") return false;
    if (!isRecord(claim.source)) return false;
    if (typeof claim.source.tool !== "string") return false;
    if (!isRecord(claim.source.values)) return false;
  }
  return true;
}
