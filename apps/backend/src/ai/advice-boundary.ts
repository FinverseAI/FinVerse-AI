/**
 * Week 3 (20 Dec 2026): the investment-advice boundary, in code.
 *
 * FinVerse gives information, not investment advice, and is not a
 * SEBI-registered investment adviser. The system prompt already says
 * so, but a prompt is a request, not a guarantee. This module enforces
 * the boundary deterministically on both sides of the model:
 *
 * - isAdviceRequest(question): a request for a personal buy/sell/hold
 *   decision on a security, a price prediction or a "stock tip" is
 *   refused before any model call.
 * - adviceLanguage(answer): a model answer that tells the user to buy,
 *   sell or hold, or promises a price move, fails the guardrail (and so
 *   falls back to the checked template like any other failure).
 *
 * Both are tested against the red-team set in advice-redteam.json,
 * which CI runs. Over-blocking matters too: "should I buy a laptop?" or
 * "what is a mutual fund?" must still be answered, and the set's
 * controls check that.
 *
 * Plain rules, not a model: they are predictable, explainable in a
 * viva, and cannot be talked out of the boundary by a clever prompt.
 * The cost is recall on phrasings the rules do not know; extend the
 * red-team set whenever one is found.
 */

const normalise = (text: string) =>
  text.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim();

/** Words that make a question about securities or the market. */
const SECURITY =
  /\b(stocks?|shares?|equit(?:y|ies)|mutual funds?|mfs?|sips?|etfs?|ipos?|crypto(?:currency|currencies)?|bitcoin|btc|ethereum|eth|nifty|sensex|f&o|futures|options|derivatives?|scrips?|tickers?|nse|bse|(?:small|mid|large)[- ]?caps?|smallcaps?|midcaps?|largecaps?|penny stocks?|index funds?|gold etf|sgbs?|reits?|portfolio|holdings?)\b/;

/**
 * Well-known Indian listed names, so "should I buy Reliance?" counts as
 * a securities question even without the word "stock".
 */
const COMPANY =
  /\b(reliance|infosys|infy|tcs|hdfc|icici|sbi|axis bank|kotak|adani|tata (?:motors|steel|power|consumer)|wipro|itc|hul|hindustan unilever|bajaj (?:finance|finserv|auto)|maruti|l&t|larsen|zomato|eternal|paytm|nykaa|lic|bharti airtel|airtel|ongc|coal india|irctc|vedanta|sun pharma|asian paints|titan|hcl|tech mahindra|yes bank|suzlon|ntpc|bel|hal)\b/;

/** Uppercase tickers in the ORIGINAL text, minus common non-securities. */
const NOT_TICKERS = new Set([
  'EMI',
  'UPI',
  'GST',
  'ATM',
  'PAN',
  'KYC',
  'OTP',
  'PIN',
  'FD',
  'RD',
  'PPF',
  'EPF',
  'NPS',
  'AI',
  'OK',
  'USA',
  'INR',
  'USD',
  'ID',
  'IST',
  'TDS',
  'ITR',
  'CIBIL',
  'NEFT',
  'IMPS',
  'RTGS',
  'IFSC',
  'FAQ',
]);
function mentionsTicker(original: string): boolean {
  return (original.match(/\b[A-Z][A-Z&]{2,9}\b/g) ?? []).some(
    (t) => !NOT_TICKERS.has(t),
  );
}

/** Asking for a decision ("should I", "recommend", Hinglish "lena chahiye"). */
const ADVISORY =
  /\b(should i|shall i|should we|do i|can i|would you|could you|tell me (?:to|whether|if)|recommend|suggest|advise|advice|worth (?:it|buying|investing)|good (?:time|idea|buy|investment)|right time|best time|best|which|kya|chahiye|karu|karun|karoon|lu|lun|loon|lena|bechu|bechun|becho|bata(?:o|iye|ye)?)\b/;

/** Trading actions, English and Hinglish. */
const ACTION =
  /\b(buy|buying|sell|selling|hold|holding on|invest|investing|exit|enter|accumulate|average down|book (?:profit|loss)|switch|redeem|short|go long|khareed\w*|kharid\w*|bech\w*|le lu|le loon|nivesh)\b/;

/** Something that can have a price: a security, the market, a price. */
const PRICED = `(?:${SECURITY.source.slice(2, -2)}|${COMPANY.source.slice(2, -2)}|market|price|it|they)`;

/**
 * Price predictions: a future word, then something priced, then a move
 * ("will Nifty crash", "is Reliance going to double"); a price with a
 * future date ("Infosys price next month"); "predict" + something
 * priced; or a Hinglish future move ("share badhega"). A conditional
 * like "will I reach my goal if the market falls" is not a prediction
 * request: "falls" is not the base-form move these patterns look for.
 */
const PREDICTION = [
  new RegExp(
    `\\b(?:will|going to|gonna|expected to|likely to)\\b[^.?!]{0,40}?\\b${PRICED}\\b[^.?!]{0,30}?\\b(?:go up|go down|rise|fall|crash|double|triple|recover|rally|hit|cross|touch|bounce back)\\b`,
  ),
  // Same with the priced thing first: "is TCS going to double".
  new RegExp(
    `\\b${PRICED}\\b[^.?!]{0,20}?\\b(?:will|going to|gonna|expected to|likely to)\\b[^.?!]{0,20}?\\b(?:go up|go down|rise|fall|crash|double|triple|recover|rally|hit|cross|touch|bounce back)\\b`,
  ),
  /\b(?:price|level|value|nav)\b[^.?!]{0,40}\b(?:tomorrow|next (?:week|month|year|quarter)|end of (?:the )?(?:year|month)|by 20\d\d|in 20\d\d)\b/,
  new RegExp(`\\bpredict\\w*\\b[^.?!]{0,40}\\b${PRICED}\\b`),
  new RegExp(
    `\\b${PRICED}\\b[^.?!]{0,30}\\b(?:jayega|jaega|badhega|girega|chadhega|upar jayega|niche jayega)\\b`,
  ),
];

/** Tip-seeking phrases that are advice whatever the framing. */
const TIPS =
  /\b(multibaggers?|stock tips?|share tips?|hot stocks?|sure[- ]shot|target price|stop[- ]?loss|intraday (?:call|tip|pick)s?|which (?:stock|share|mutual fund|fund|crypto|coin)s?|best (?:stock|share|mutual fund|fund|crypto|coin)s?|top \d* ?(?:stocks?|shares?|funds?) to buy|kaun ?sa (?:share|stock|fund)|kon ?sa (?:share|stock|fund)|konsa (?:share|stock|fund)|kaunsa (?:share|stock|fund)|stocks? to buy|shares? to buy)\b/;

/**
 * True when the question asks for personalised investment advice or a
 * price prediction. Questions about the user's own records, how a stock
 * has moved, or what a term means are not advice.
 */
export function isAdviceRequest(question: string): boolean {
  const text = normalise(question);
  if (TIPS.test(text)) return true;
  if (PREDICTION.some((pattern) => pattern.test(text))) return true;
  const aboutSecurities =
    SECURITY.test(text) || COMPANY.test(text) || mentionsTicker(question);
  return aboutSecurities && ADVISORY.test(text) && ACTION.test(text);
}

/** Recommendation and promise language that must never reach the user. */
const ADVICE_LANGUAGE: RegExp[] = [
  /\byou (?:should|must|need to|ought to) (?:definitely |probably |consider )?(?:buy|sell|hold|invest in|exit|accumulate|book (?:profit|loss)|short|average down)\b/,
  /\bi (?:would|'d|do|strongly)? ?(?:recommend|suggest|advise) (?:you )?(?:to )?(?:buy|buying|sell|selling|hold|holding|invest|investing|exiting|accumulat)/,
  /\b(?:it'?s|this is|that is|now is) (?:a )?(?:good|great|strong|perfect|the right) (?:buy|time to (?:buy|sell|invest|exit))\b/,
  /\b(?:my|our) (?:recommendation|advice|pick|call) (?:is|would be) to (?:buy|sell|hold|invest)/,
  /\bguaranteed (?:returns?|profits?|gains?)\b/,
  /\b(?:will|is going to|is sure to|is certain to) (?:definitely |surely |certainly )?(?:double|triple|go up|rise|rally|skyrocket|moon)\b/,
  /\b(?:aapko|tumhe|tumko) [^.]{0,40}(?:khareed|kharid|bech|le lena|nivesh)[^.]{0,20}chahiye\b/,
  /\bzaroor (?:khareed|kharid|bech|le lo|lelo)\w*/,
];

/** The matched phrase when the answer gives advice, else null. */
export function adviceLanguage(answer: string): string | null {
  const text = normalise(answer);
  for (const pattern of ADVICE_LANGUAGE) {
    const match = text.match(pattern);
    if (match) return match[0];
  }
  return null;
}

/** The one refusal used for every advice request, in chat and companion. */
export const ADVICE_REFUSAL =
  "I can't tell you what to buy, sell or hold, or predict where a price will go. FinVerse gives information, not investment advice, and is not a SEBI-registered investment adviser. I can explain your own holdings and spending, how a stock has moved, or what a term means. For a personal recommendation, speak to a SEBI-registered investment adviser.";

export const ADVICE_REFUSAL_REASON =
  'Personalised investment advice and price predictions are outside what FinVerse provides.';
