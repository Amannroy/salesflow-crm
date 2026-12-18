export const API_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api"
).replace(/\/+$/, "");

export interface HealthResponse {
  status: "ok";
  service: string;
  timestamp: string;
  uptime: number;
}

export async function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const res = await fetch(`${API_URL}/health`, {
    signal,
    cache: "no-store",
    headers: { Accept: "application/json" },
  });

  if (!res.ok) {
    throw new Error(`API responded with HTTP ${res.status}`);
  }

  return (await res.json()) as HealthResponse;
}
