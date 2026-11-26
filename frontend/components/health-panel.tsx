"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, LoaderCircle, RefreshCw, Unplug, TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { getHealth, HealthError, type HealthResponse } from "@/lib/api";

type Connection =
  | { kind: "loading" }
  | { kind: "connected"; health: HealthResponse; checkedAt: string }
  | { kind: "disconnected" | "error"; message: string };

export function HealthPanel() {
  const [attempt, setAttempt] = useState(0);
  const [connection, setConnection] = useState<Connection>({ kind: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    getHealth(controller.signal).then((health) => {
      if (!controller.signal.aborted) {
        setConnection({ kind: "connected", health, checkedAt: new Date().toLocaleTimeString() });
      }
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        setConnection(error instanceof HealthError
          ? { kind: error.kind, message: error.message }
          : { kind: "error", message: "The connection could not be verified." });
      }
    });
    return () => controller.abort();
  }, [attempt]);
  const connected = connection.kind === "connected";
  const loading = connection.kind === "loading";
  const title = connected ? "Connected" : loading ? "Connecting..."
    : connection.kind === "disconnected" ? "Not connected" : "Connection problem";
  const Icon = connected ? CheckCircle2 : loading ? LoaderCircle
    : connection.kind === "disconnected" ? Unplug : TriangleAlert;
  function refresh() {
    setConnection({ kind: "loading" });
    setAttempt((value) => value + 1);
  }
  return <section className="connection-strip" aria-labelledby="health-heading">
    <h2 id="health-heading" className="sr-only">Service health</h2>
    <div className={`connection-status ${connection.kind}`} role="status" aria-live="polite">
      <Icon aria-hidden="true" className={loading ? "animate-spin" : ""} size={16} /><span>{title}</span>
      {(connection.kind === "error" || connection.kind === "disconnected") && <p>{connection.message}</p>}
    </div>
    {connected && <span className="connection-mode">{connection.health.model_mode === "mock" ? "Demo mode" : "Live"}</span>}
    <Button variant="outline" onClick={refresh} disabled={loading}><RefreshCw aria-hidden="true" /> Check connection</Button>
  </section>;
}
