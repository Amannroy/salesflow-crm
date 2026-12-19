/**
 * Public, build-time configuration. NEXT_PUBLIC_* values are inlined into the
 * browser bundle, so never put secrets here.
 */

/** Base URL of the NestJS API, including the /api prefix. */
export const API_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api"
).replace(/\/+$/, "");

/** Socket.IO connects to the API's origin; the namespace is added per socket. */
export const SOCKET_URL = new URL(API_URL).origin;

/**
 * Currency convention: the API stores amounts as exact decimals without a
 * currency, and the whole organisation uses one currency. It is configured
 * here (default Indian rupee, formatted for the en-IN locale) and applied
 * only when displaying values. Amounts are always sent to the API as strings.
 */
export const CURRENCY = process.env.NEXT_PUBLIC_CURRENCY ?? "INR";
export const LOCALE = process.env.NEXT_PUBLIC_LOCALE ?? "en-IN";
