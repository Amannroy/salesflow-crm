import { CURRENCY, LOCALE } from "./config";

const currency = new Intl.NumberFormat(LOCALE, {
  style: "currency",
  currency: CURRENCY,
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const compactCurrency = new Intl.NumberFormat(LOCALE, {
  style: "currency",
  currency: CURRENCY,
  notation: "compact",
  maximumFractionDigits: 1,
});

/**
 * Formats a decimal string from the API. Intl.NumberFormat accepts numeric
 * strings and formats them exactly, so values are never rounded through a
 * JavaScript float.
 */
export function formatMoney(value: string): string {
  return currency.format(value as Intl.StringNumericLiteral);
}

export function formatMoneyCompact(value: string): string {
  return compactCurrency.format(value as Intl.StringNumericLiteral);
}

const dateTime = new Intl.DateTimeFormat(LOCALE, {
  dateStyle: "medium",
  timeStyle: "short",
});
const dateOnly = new Intl.DateTimeFormat(LOCALE, { dateStyle: "medium" });

/** An ISO timestamp, shown in the viewer's local time zone. */
export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso));
}

export function formatDate(iso: string): string {
  return dateOnly.format(new Date(iso));
}

/**
 * A calendar date (YYYY-MM-DD) such as a deal's expected closing date. It has
 * no time zone, so it is formatted as a UTC date to avoid shifting by a day.
 */
export function formatCalendarDate(ymd: string): string {
  return new Intl.DateTimeFormat(LOCALE, {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(`${ymd}T00:00:00Z`));
}

const relative = new Intl.RelativeTimeFormat(LOCALE, { numeric: "auto" });

/** "5 minutes ago", "yesterday" and so on, relative to `now`. */
export function formatRelative(iso: string, now: number): string {
  // Notifications are past events: clock skew or a later "now" must not
  // render them as "in 5 seconds".
  const seconds = Math.min(0, Math.round((new Date(iso).getTime() - now) / 1000));
  const abs = Math.abs(seconds);
  if (abs < 60) return relative.format(seconds, "second");
  if (abs < 3600) return relative.format(Math.round(seconds / 60), "minute");
  if (abs < 86400) return relative.format(Math.round(seconds / 3600), "hour");
  return relative.format(Math.round(seconds / 86400), "day");
}

/** NEGOTIATION → "Negotiation", IN_PROGRESS → "In progress". */
export function humanize(value: string): string {
  const text = value.toLowerCase().replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Value for <input type="datetime-local"> from an ISO timestamp (local time). */
export function toDateTimeLocal(iso: string): string {
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

/** ISO timestamp with time zone (UTC) from a datetime-local value. */
export function fromDateTimeLocal(local: string): string {
  return new Date(local).toISOString();
}

/** Matches the API's money rule: up to 12 digits and 2 decimals, not negative. */
export const MONEY_PATTERN = /^\d{1,12}(\.\d{1,2})?$/;

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const PHONE_PATTERN = /^\+?[0-9][0-9 ()\-.]{4,28}$/;
