"use client";

import { MaintenanceWorkspace } from "@/components/maintenance-workspace";

export default function MaintenancePage() {
  return <><div className="page-header"><h1>Maintenance</h1></div>
    <MaintenanceWorkspace onChange={() => { /* This workspace refreshes its own records. */ }} /></>;
}
