"use client";

import { useEffect, useState } from "react";
import { RefreshCw, Unplug, TriangleAlert } from "lucide-react";

import { ActionButton } from "@/components/ui/action-button";
import { StatusDot } from "@/components/ui/status-label";
import { getHealth, HealthError, type HealthResponse } from "@/lib/api";
import "./dashboard.css";

type Connection =
  | { kind: "loading" }
  | { kind: "connected"; health: HealthResponse }
  | { kind: "disconnected" | "error"; message: string };

export function HealthPanel() {
  const [attempt, setAttempt] = useState(0);
  const [connection, setConnection] = useState<Connection>({ kind: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    getHealth(controller.signal).then((health) => {
      if (!controller.signal.aborted) setConnection({ kind: "connected", health });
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
  const title = connected ? "Connected" : loading ? "Connecting…"
    : connection.kind === "disconnected" ? "Not connected" : "Connection problem";
  const Icon = connected || loading ? StatusDot : connection.kind === "disconnected" ? Unplug : TriangleAlert;
  function refresh() {
    setConnection({ kind: "loading" });
    setAttempt((value) => value + 1);
  }
  return <section className="connection" aria-labelledby="health-heading">
    <h3 id="health-heading">Service health</h3>
    <div className={`connection-status ${connection.kind}`} role="status" aria-live="polite">
      <Icon aria-hidden="true" size={18} /><span>{title}</span>
      {(connection.kind === "error" || connection.kind === "disconnected") && <p>{connection.message}</p>}
    </div>
    {connected && <span>{connection.health.model_mode === "mock" ? "Demo mode" : "Live"}</span>}
    <ActionButton variant="outline" blocked={loading} onPress={refresh}><RefreshCw aria-hidden="true" /> Check connection</ActionButton>
  </section>;
}
