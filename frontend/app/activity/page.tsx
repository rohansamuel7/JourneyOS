import type { Metadata } from "next";
import { Suspense } from "react";
import { ActivityWorkspace } from "@/components/activity-workspace";
import { AIStatus } from "@/components/ai-status";

export const metadata: Metadata = { title: "AI activity" };

/** `?run=` opens that action. The address is only known in the browser, so the server sends the loading words first. */
export default function ActivityPage() {
  return <>
    <Suspense fallback={<p className="data-loading" role="status">Loading AI activity…</p>}><ActivityWorkspace /></Suspense>
    <AIStatus />
  </>;
}
