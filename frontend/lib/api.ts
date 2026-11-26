export type HealthResponse = {
  status: "ok";
  service: "journeyos-api";
  version: "0.1.0";
  model_mode: "mock" | "live";
  live_model_enabled: boolean;
};

export class HealthError extends Error {
  constructor(public readonly kind: "disconnected" | "error", message: string) {
    super(message);
    this.name = "HealthError";
  }
}

function healthUrl(): string {
  let url: URL;
  try {
    url = new URL(process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000");
  } catch {
    throw new HealthError("error", "The service address must be a valid local HTTP origin.");
  }
  if (url.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(url.hostname)
      || url.username || url.password || url.search || url.hash || url.pathname !== "/" || url.port === "0") {
    throw new HealthError("error", "The service address must be a local HTTP origin.");
  }
  return new URL("/api/v1/health", url).toString();
}

function isHealthResponse(value: unknown): value is HealthResponse {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const data = value as Record<string, unknown>;
  return Object.keys(data).length === 5 && data.status === "ok"
    && data.service === "journeyos-api" && data.version === "0.1.0"
    && (data.model_mode === "mock" || data.model_mode === "live")
    && data.live_model_enabled === (data.model_mode === "live");
}

export function apiUrl(path: string, query?: URLSearchParams): URL {
    const base = new URL(healthUrl());
    const url = new URL(path, base);
    if (url.origin !== base.origin || !url.pathname.startsWith("/api/v1/")) {
      throw new HealthError("error", "Only local application endpoints are allowed.");
    }
    if (query) url.search = query.toString();
    return url;
}

export async function getJson(path: string, signal: AbortSignal, query?: URLSearchParams): Promise<unknown> {
  try {
    const response = await fetch(apiUrl(path, query), {
      cache: "no-store",
      signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]),
      headers: { Accept: "application/json" },
    });
    if (!response.ok) throw new HealthError("error", `We could not load this information (error ${response.status}). Try again.`);
    return await response.json();
  } catch (error) {
    if (error instanceof HealthError) throw error;
    if (error instanceof SyntaxError) throw new HealthError("error", "The information could not be read. Try again.");
    throw new HealthError("disconnected", "The application is not connected. Check that it is running, then try again.");
  }
}

export async function getHealth(signal: AbortSignal): Promise<HealthResponse> {
  const data = await getJson("/api/v1/health", signal);
  if (!isHealthResponse(data)) throw new HealthError("error", "The information could not be checked. Try again.");
  return data;
}
