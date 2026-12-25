import type { Metadata } from "next";
import { MaintenanceWorkspace } from "@/components/maintenance-workspace";

export const metadata: Metadata = { title: "Maintenance" };

/** `?case=` opens that case's work first. Its own page links here. */
export default async function MaintenancePage({ searchParams }: { searchParams: Promise<{ case?: string }> }) {
  const { case: chosen } = await searchParams;
  return <MaintenanceWorkspace chosen={typeof chosen === "string" ? chosen : undefined} />;
}
