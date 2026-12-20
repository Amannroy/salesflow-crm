import type { ThrottlerGetTrackerFunction } from '@nestjs/throttler';

interface TrackedRequest {
  headers?: Record<string, string | string[] | undefined>;
  ip?: string;
  socket?: { remoteAddress?: string };
}

/** The client IP for a request; see clientIpTracker. */
export function resolveClientIp(header: string, req: TrackedRequest): string {
  const name = header.toLowerCase();
  if (name) {
    const raw = req.headers?.[name];
    const value = (Array.isArray(raw) ? raw[0] : raw)?.trim();
    if (value) return value.slice(0, 64);
  }
  return req.ip ?? req.socket?.remoteAddress ?? 'unknown';
}

/**
 * Key for the login rate limit: the client IP.
 *
 * Behind a hosting edge, every request comes from the edge's proxies, so
 * the socket address would put all visitors in one bucket. Render's
 * Cloudflare edge overwrites `True-Client-IP` with the real client IP;
 * `X-Forwarded-For` is passed through as the client sent it, so it is
 * never used. Without a configured header (local development) the socket
 * address is used. If the header is missing, all such requests share the
 * socket address's bucket: stricter, never looser.
 */
export function clientIpTracker(header: string): ThrottlerGetTrackerFunction {
  return (req: TrackedRequest) => resolveClientIp(header, req);
}
