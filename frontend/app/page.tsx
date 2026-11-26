import { HealthPanel } from "@/components/health-panel";
import { Dashboard } from "@/components/dashboard";

export default function OverviewPage() {
  return <>
    <div className="page-header"><h1>Dashboard</h1></div>
    <Dashboard />
    <HealthPanel />
  </>;
}
