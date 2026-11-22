"use client";

import { LeasingWorkspace } from "@/components/leasing-workspace";

export default function LeasingPage() {
  return <><div className="page-header"><p className="eyebrow">CUSTOMER OPERATIONS</p><h1>Leasing recovery</h1>
    <p>Review eligible alternatives and record explicit prospect decisions.</p></div>
    <LeasingWorkspace onChange={() => { /* This workspace refreshes its own records. */ }} /></>;
}
