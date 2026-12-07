import { HttpException, ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/**
 * Message shown when a transient database blip interrupts a payment
 * order (7 Dec 2026: a Neon cold-start made a wallet top-up fail with
 * NestJS's generic "Internal server error"). The user can simply
 * retry — nothing was charged and no order was left half-made.
 */
export const DATABASE_BLIP_MESSAGE =
  'The database is waking up. Please try again in a few seconds.';

/**
 * Prisma error class names the local type stub does not export — the
 * real client exports them, but the stub only carries
 * PrismaClientKnownRequestError, so these are matched by `name`
 * instead of `instanceof`. Prisma sets the name on every error it
 * throws, so the match is stable across client versions.
 */
const PRISMA_ERROR_NAMES = new Set([
  'PrismaClientUnknownRequestError',
  'PrismaClientRustPanicError',
  'PrismaClientInitializationError',
  'PrismaClientValidationError',
]);

/** True when the error is one Prisma itself threw (any code). */
export function isPrismaError(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) return true;
  return error instanceof Error && PRISMA_ERROR_NAMES.has(error.name);
}

/**
 * Maps a raw Prisma/database throw to a friendly 503; everything else
 * passes through untouched. Validation, auth, duplicate-request and
 * Cashfree errors are all HttpExceptions with their own messages and
 * must never be reworded here — only a raw database throw becomes
 * the "waking up" message.
 */
export function mapDatabaseBlip(error: unknown): unknown {
  if (error instanceof HttpException) return error;
  if (!isPrismaError(error)) return error;
  return new ServiceUnavailableException(DATABASE_BLIP_MESSAGE);
}
