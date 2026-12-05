import { BadRequestException } from '@nestjs/common';

/**
 * Validation for `POST /api/payments/order`.
 *
 * Phase A honesty note: there is no priced product yet (no Pro tiers,
 * no wallet top-up flow), so the amount arrives from the client — but
 * it is never trusted as-is. The server validates it strictly (integer
 * paise, ₹1 minimum — Cashfree's minimum order — ₹1,00,000 maximum)
 * and the Cashfree order is created with exactly that validated
 * amount; the webhook must then report the same amount before the
 * order can become PAID. Phases B/C will derive amounts from plan /
 * goal / bill records instead, and this endpoint will take a purpose
 * reference rather than an amount.
 */
export const MIN_ORDER_AMOUNT_MINOR = 100;
export const MAX_ORDER_AMOUNT_MINOR = 10_000_000;

const PURPOSE_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export interface CreateOrderInput {
  amountMinor: number;
  currency: string;
  purpose: string;
}

export function validateCreateOrder(input: unknown): CreateOrderInput {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new BadRequestException('Send the order as JSON.');
  }
  const { amountMinor, currency, purpose } = input as Record<string, unknown>;
  if (typeof amountMinor !== 'number' || !Number.isInteger(amountMinor)) {
    throw new BadRequestException(
      'amountMinor must be an integer number of paise.',
    );
  }
  if (amountMinor < MIN_ORDER_AMOUNT_MINOR) {
    throw new BadRequestException('The minimum order amount is ₹1.');
  }
  if (amountMinor > MAX_ORDER_AMOUNT_MINOR) {
    throw new BadRequestException('The maximum order amount is ₹1,00,000.');
  }
  if (currency !== undefined && currency !== 'INR') {
    throw new BadRequestException('Only INR orders are supported.');
  }
  if (
    purpose !== undefined &&
    (typeof purpose !== 'string' || !PURPOSE_PATTERN.test(purpose))
  ) {
    throw new BadRequestException(
      'purpose must be 1-64 letters, digits, "-" or "_".',
    );
  }
  return {
    amountMinor,
    currency: 'INR',
    purpose: typeof purpose === 'string' ? purpose : 'general',
  };
}

/**
 * Cashfree return paths (Phases B/C/D). The frontend sends only a
 * same-origin path (e.g. "/dashboard?topup=done"); the backend
 * prefixes it with BETTER_AUTH_URL. A full URL, a protocol-relative
 * path or a backslash is rejected — the return URL must never be an
 * open redirect.
 */
export function validateReturnPath(input: unknown): string | undefined {
  if (input === undefined || input === null) return undefined;
  if (
    typeof input !== 'string' ||
    !input.startsWith('/') ||
    input.startsWith('//') ||
    input.includes('\\') ||
    input.length > 200
  ) {
    throw new BadRequestException(
      'returnPath must be a same-origin path starting with "/".',
    );
  }
  return input;
}

function validateAmountMinor(
  value: unknown,
  minimum: number,
  minimumLabel: string,
): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new BadRequestException(
      'amountMinor must be an integer number of paise.',
    );
  }
  if (value < minimum) {
    throw new BadRequestException(`The minimum amount is ${minimumLabel}.`);
  }
  if (value > MAX_ORDER_AMOUNT_MINOR) {
    throw new BadRequestException('The maximum amount is ₹1,00,000.');
  }
  return value;
}

export interface TopUpInput {
  amountMinor: number;
  returnPath?: string;
}

/** Phase C: a wallet top-up. The amount is the user's chosen amount,
 * server-validated to Cashfree's bounds — the webhook must then
 * report the same amount before anything is credited. */
export function validateTopUp(input: unknown): TopUpInput {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new BadRequestException('Send the top-up as JSON.');
  }
  const { amountMinor, returnPath } = input as Record<string, unknown>;
  return {
    amountMinor: validateAmountMinor(amountMinor, MIN_ORDER_AMOUNT_MINOR, '₹1'),
    returnPath: validateReturnPath(returnPath),
  };
}

export interface GoalContributeInput {
  amountMinor: number;
  source: 'checkout' | 'wallet';
  returnPath?: string;
}

/** Phase C: fund a goal by checkout or from the wallet balance. */
export function validateGoalContribute(input: unknown): GoalContributeInput {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new BadRequestException('Send the contribution as JSON.');
  }
  const { amountMinor, source, returnPath } = input as Record<string, unknown>;
  if (source !== 'checkout' && source !== 'wallet') {
    throw new BadRequestException('source must be "checkout" or "wallet".');
  }
  return {
    amountMinor: validateAmountMinor(amountMinor, MIN_ORDER_AMOUNT_MINOR, '₹1'),
    source,
    returnPath: validateReturnPath(returnPath),
  };
}

export interface RefundRequestInput {
  paymentId: string;
  amountMinor?: number;
  reason?: string;
}

/** Phase E: request a refund. amountMinor defaults to the full
 * payment amount (set by the service); a partial refund must be
 * smaller than the payment. The request only creates a PENDING
 * record — nothing is executed until the confirm step. */
export function validateRefundRequest(input: unknown): RefundRequestInput {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new BadRequestException('Send the refund request as JSON.');
  }
  const { paymentId, amountMinor, reason } = input as Record<string, unknown>;
  if (typeof paymentId !== 'string' || !paymentId.trim()) {
    throw new BadRequestException('paymentId is required.');
  }
  if (
    reason !== undefined &&
    (typeof reason !== 'string' || reason.trim().length > 200)
  ) {
    throw new BadRequestException('reason must be at most 200 characters.');
  }
  return {
    paymentId: paymentId.trim(),
    amountMinor:
      amountMinor === undefined
        ? undefined
        : validateAmountMinor(amountMinor, MIN_ORDER_AMOUNT_MINOR, '₹1'),
    reason:
      typeof reason === 'string' && reason.trim() ? reason.trim() : undefined,
  };
}

const PAYOUT_MODES = new Set(['upi', 'banktransfer', 'imps', 'neft', 'rtgs']);

const VPA_PATTERN = /^[\w.-]{2,}@[a-zA-Z]{2,}$/;
const IFSC_PATTERN = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const ACCOUNT_PATTERN = /^[0-9]{9,18}$/;

export interface ReimburseInput {
  amountMinor: number;
  mode: string;
  beneName: string;
  beneVpa?: string;
  beneAccount?: string;
  beneIfsc?: string;
}

/**
 * Phase E: reimburse someone via Payouts directTransfer. Cashfree
 * requires amount > ₹1.00 for directTransfer, so the minimum here
 * is ₹2 (200 paise) — a ₹1 payout is rejected by Cashfree itself.
 * UPI needs a VPA; bank modes need an account number + IFSC.
 */
export function validateReimburse(input: unknown): ReimburseInput {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new BadRequestException('Send the reimbursement as JSON.');
  }
  const { amountMinor, mode, beneName, beneVpa, beneAccount, beneIfsc } =
    input as Record<string, unknown>;
  // directTransfer rejects amounts <= ₹1.00; use ₹2 as the floor.
  const validatedAmount = validateAmountMinor(amountMinor, 200, '₹2');
  if (typeof mode !== 'string' || !PAYOUT_MODES.has(mode)) {
    throw new BadRequestException(
      'mode must be one of upi, banktransfer, imps, neft, rtgs.',
    );
  }
  if (
    typeof beneName !== 'string' ||
    beneName.trim().length < 2 ||
    beneName.trim().length > 120
  ) {
    throw new BadRequestException('beneName is required (2-120 characters).');
  }
  if (mode === 'upi') {
    if (typeof beneVpa !== 'string' || !VPA_PATTERN.test(beneVpa.trim())) {
      throw new BadRequestException('A valid UPI ID (name@bank) is required.');
    }
    return {
      amountMinor: validatedAmount,
      mode,
      beneName: beneName.trim(),
      beneVpa: beneVpa.trim(),
    };
  }
  if (
    typeof beneAccount !== 'string' ||
    !ACCOUNT_PATTERN.test(beneAccount.trim())
  ) {
    throw new BadRequestException(
      'A valid bank account number (9-18 digits) is required.',
    );
  }
  if (
    typeof beneIfsc !== 'string' ||
    !IFSC_PATTERN.test(beneIfsc.trim().toUpperCase())
  ) {
    throw new BadRequestException('A valid IFSC is required.');
  }
  return {
    amountMinor: validatedAmount,
    mode,
    beneName: beneName.trim(),
    beneAccount: beneAccount.trim(),
    beneIfsc: beneIfsc.trim().toUpperCase(),
  };
}
