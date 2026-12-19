/**
 * Canonical form for email addresses: trimmed and lowercase.
 * The database enforces the same rule with a CHECK constraint.
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
