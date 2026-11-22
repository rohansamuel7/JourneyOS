"use client";

import { MaintenanceWorkspace } from "@/components/maintenance-workspace";

export default function MaintenancePage() {
  return <><div className="page-header"><p className="eyebrow">RESIDENT OPERATIONS</p><h1>Maintenance resolution</h1>
    <p>Inspect reports, prevent duplicate orders, and record repair outcomes.</p></div>
    <MaintenanceWorkspace onChange={() => { /* This workspace refreshes its own records. */ }} /></>;
}
