import { HealthPanel } from "@/components/health-panel";
import { Dashboard } from "@/components/dashboard";

export default function OverviewPage() {
  return <>
    <div className="page-header"><p className="eyebrow">CUSTOMER OPERATIONS</p>
      <h1>Portfolio overview</h1><p>Follow customer journeys and operational outcomes from your saved records.</p></div>
    <Dashboard />
    <HealthPanel />
  </>;
}
