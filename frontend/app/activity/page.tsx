import { AgentActivity } from "@/components/agent-activity";
import { AIStatus } from "@/components/ai-status";

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ run?: string }> }) {
  const { run } = await searchParams;
  return <><div className="page-header"><p className="eyebrow">EXECUTION HISTORY</p><h1>Agent activity</h1>
    <p>Inspect saved outcomes, tool calls, errors and evidence without reexecuting a workflow.</p></div>
    <AIStatus /><AgentActivity selectedRun={typeof run === "string" ? run : undefined} /></>;
}
