"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, LoaderCircle, RefreshCw, Server, Unplug, TriangleAlert } from "lucide-react";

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
  const title = connected ? "Backend connected" : loading ? "Checking connection"
    : connection.kind === "disconnected" ? "Backend disconnected" : "Connection error";
  const Icon = connected ? CheckCircle2 : loading ? LoaderCircle
    : connection.kind === "disconnected" ? Unplug : TriangleAlert;

  function refresh() {
    setConnection({ kind: "loading" });
    setAttempt((value) => value + 1);
  }

  return (
    <section className="health-panel" aria-labelledby="health-heading">
      <div className="panel-heading">
        <div className="service-icon"><Server aria-hidden="true" size={22} /></div>
        <div><p className="eyebrow">WORKSPACE CONNECTION</p><h2 id="health-heading">Service health</h2></div>
      </div>
      <div className={`connection-result ${connection.kind}`} role="status" aria-live="polite">
        <Icon aria-hidden="true" className={loading ? "animate-spin" : ""} size={22} />
        <div>
          <h3>{title}</h3>
          <p>{connected ? "JourneyOS API is responding and its connection is verified."
            : loading ? "Contacting the local JourneyOS service."
            : connection.message}</p>
        </div>
      </div>
      {connected && <dl className="service-details">
        <div><dt>Service</dt><dd>{connection.health.service}</dd></div>
        <div><dt>Version</dt><dd>{connection.health.version}</dd></div>
        <div><dt>Model mode</dt><dd>{connection.health.model_mode === "mock" ? "Mock only" : "Live · backend enabled"}</dd></div>
        <div><dt>Last checked</dt><dd>{connection.checkedAt}</dd></div>
      </dl>}
      <div className="panel-footer">
        <p>{connected && connection.health.live_model_enabled ? "Live execution is bounded by backend spending controls." : "Live AI execution is disabled."}</p>
        <Button variant="outline" onClick={refresh} disabled={loading}>
          <RefreshCw aria-hidden="true" /> Check connection
        </Button>
      </div>
    </section>
  );
}
