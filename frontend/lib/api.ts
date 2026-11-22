export type HealthResponse = {
  status: "ok";
  service: "journeyos-api";
  version: "0.1.0";
  model_mode: "mock";
  live_model_enabled: false;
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
    && data.model_mode === "mock" && data.live_model_enabled === false;
}

export async function getHealth(signal: AbortSignal): Promise<HealthResponse> {
  try {
    const response = await fetch(healthUrl(), {
      cache: "no-store",
      signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]),
      headers: { Accept: "application/json" },
    });
    if (!response.ok) throw new HealthError("error", `Service returned HTTP ${response.status}.`);
    const data: unknown = await response.json();
    if (!isHealthResponse(data)) throw new HealthError("error", "Service response could not be verified.");
    return data;
  } catch (error) {
    if (error instanceof HealthError) throw error;
    if (error instanceof SyntaxError) throw new HealthError("error", "Service response was not valid JSON.");
    throw new HealthError("disconnected", "The local service could not be reached. Start it and try again.");
  }
}
