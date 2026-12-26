export type HealthResponse = {
  status: "ok";
  service: "journeyos-api";
  version: "0.1.0";
  model_mode: "mock" | "live";
  live_model_enabled: boolean;
};

export class HealthError extends Error {
  /** `status` is the code the API answered with, if it answered at all. */
  constructor(public readonly kind: "disconnected" | "error", message: string, public readonly status?: number) {
    super(message);
    this.name = "HealthError";
  }
}

/** Whether the API has no such record, or one of another kind. Asking for it again does not help. */
export const isGone = (failure: unknown): boolean => failure instanceof HealthError && [404, 409, 422].includes(failure.status!);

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

function apiUrl(path: string, query?: URLSearchParams): URL {
    const base = new URL(healthUrl());
    const url = new URL(path, base);
    if (url.origin !== base.origin || !url.pathname.startsWith("/api/v1/")) {
      throw new HealthError("error", "Only local application endpoints are allowed.");
    }
    if (query) url.search = query.toString();
    return url;
}

/** What helps when nobody answers. The API does not answer a page that was opened at "localhost", and the browser then only says that nobody did. */
export const whatToDo = (it = "the application") => location.hostname === "localhost"
  ? `If ${it} is running, open ${location.origin.replace("localhost", "127.0.0.1")} instead of localhost.` : `Check that ${it} is running, then try again.`;

async function readJson(path: string, signal: AbortSignal, query?: URLSearchParams): Promise<unknown> {
  try {
    const response = await fetch(apiUrl(path, query), {
      cache: "no-store",
      signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]),
      headers: { Accept: "application/json" },
    });
    if (!response.ok) throw new HealthError("error", `We could not load this information (error ${response.status}). Try again.`, response.status);
    return await response.json();
  } catch (error) {
    if (error instanceof HealthError) throw error;
    if (error instanceof SyntaxError) throw new HealthError("error", "The information could not be read. Try again.");
    throw new HealthError("disconnected", `The application is not connected. ${whatToDo("it")}`);
  }
}

/**
 * Why the API refused to save something, or `otherwise`. For a step from an outdated page the API asks for a refresh,
 * but the page has then already read the case again.
 */
export function refusal(answer: unknown, otherwise: string): string {
  const { code, detail } = (answer ?? {}) as { code?: unknown; detail?: unknown };
  if (code === "STALE_VERSION") return "This case changed in the meantime, so your step was not saved. Look at the new state and try again.";
  return typeof detail === "string" ? detail : otherwise;
}

/** Sent on the window after every save and refresh, so that numbers outside the page are read again too. */
export const recordsChanged = "journeyos-records-changed";
export const announceRecords = () => { window.dispatchEvent(new Event(recordsChanged)); };

const reads = new Set<Promise<unknown>>();
/** How many saves are waiting for those reads. */
let waiting = 0;
/** Settles once the last save asked for has been answered. */
let saving: Promise<unknown> = Promise.resolve();
/** The browser asks before it closes the page or loads it again. Without the page nobody would hear what became of a save. */
const askFirst = (event: BeforeUnloadEvent) => event.preventDefault();

/** Loads records, after any save asked for earlier. `postJson` says why. */
export async function getJson(path: string, signal: AbortSignal, query?: URLSearchParams): Promise<unknown> {
  await saving;
  const stop = new AbortController();
  if (signal.aborted) stop.abort();
  // Cancelling a read does not stop the API, which stays busy with it. So while a save waits, reads run to their end.
  signal.addEventListener("abort", () => { if (!waiting) stop.abort(); });
  const read: Promise<unknown> = readJson(path, stop.signal, query).finally(() => reads.delete(read));
  reads.add(read);
  return read;
}

/**
 * Sends an action to be saved, after the reads already under way and before any later ones. The local API freezes for
 * five seconds and then refuses the save when the two overlap. Nothing cancels a save, so closing the form it came
 * from cannot lose it. What an unclear answer means is left to the caller.
 */
export function postJson(path: string, body: unknown): Promise<Response> {
  waiting += 1;
  window.addEventListener("beforeunload", askFirst);
  const sent = saving.then(() => Promise.allSettled(reads)).then(() => {
    waiting -= 1;
    return fetch(apiUrl(path), { method: "POST", cache: "no-store", signal: AbortSignal.timeout(65000),
      headers: { Accept: "application/json", "Content-Type": "application/json" }, body: JSON.stringify(body) });
  });
  const answered = sent.catch(() => undefined);
  saving = answered;
  void answered.then(() => {
    // The last one of them lets the page go.
    if (saving === answered) window.removeEventListener("beforeunload", askFirst);
    // Also after a failure, because a save that got no answer may still have been kept.
    announceRecords();
  });
  return sent;
}

export async function getHealth(signal: AbortSignal): Promise<HealthResponse> {
  const data = await getJson("/api/v1/health", signal);
  if (!isHealthResponse(data)) throw new HealthError("error", "The information could not be checked. Try again.");
  return data;
}
