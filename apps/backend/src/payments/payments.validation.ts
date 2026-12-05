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
