"use client";

import { LeasingWorkspace } from "@/components/leasing-workspace";

export default function LeasingPage() {
  return <><div className="page-header"><h1>Leasing</h1></div>
    <LeasingWorkspace onChange={() => { /* This workspace refreshes its own records. */ }} /></>;
}
