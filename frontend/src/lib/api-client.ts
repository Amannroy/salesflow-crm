import { API_URL } from "./config";
import { sessionStore } from "./session";

/**
 * Every failed API call becomes an ApiError. `messages` holds the server's
 * validation or error messages (NestJS sends a string or a string array).
 * Status 0 means the API could not be reached.
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly messages: string[],
  ) {
    super(messages[0] ?? `Request failed (HTTP ${status})`);
    this.name = "ApiError";
  }
}

type QueryValue = string | number | boolean | null | undefined;

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  query?: Record<string, QueryValue>;
  /** Send the bearer token (default true). */
  auth?: boolean;
}

function toMessages(payload: unknown, status: number): string[] {
  const message = (payload as { message?: unknown } | null)?.message;
  if (Array.isArray(message)) return message.map(String);
  if (typeof message === "string" && message) return [message];
  return [`Request failed (HTTP ${status})`];
}

export async function request<T>(
  path: string,
  { method = "GET", body, query, auth = true }: RequestOptions = {},
): Promise<T> {
  const url = new URL(API_URL + path);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }

  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const token = auth ? sessionStore.getToken() : null;
  if (token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, [
      "Cannot reach the SalesFlow API. Check that it is running and try again.",
    ]);
  }

  if (response.status === 204) return undefined as T;
  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    // A rejected token ends the session everywhere in the app at once, unless
    // it is a late reply for a token that has already been replaced.
    if (response.status === 401 && token && token === sessionStore.getToken()) {
      sessionStore.end("expired");
    }
    throw new ApiError(response.status, toMessages(payload, response.status));
  }
  return payload as T;
}

/** A short, user-facing description of an error from a query or mutation. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 403 && error.message === "Forbidden resource") {
      return "You don't have permission to do that.";
    }
    return error.messages.join(" ");
  }
  return "Something went wrong. Please try again.";
}
