import { AgentActivity } from "@/components/agent-activity";
import { AIStatus } from "@/components/ai-status";

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ run?: string }> }) {
  const { run } = await searchParams;
  return <><div className="page-header"><div><h1>AI activity</h1><p>See what happened and which customer cases need your attention.</p></div></div>
    <AgentActivity selectedRun={typeof run === "string" ? run : undefined} /><AIStatus /></>;
}
