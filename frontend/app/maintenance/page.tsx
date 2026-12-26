import type { Metadata } from "next";
import { connection } from "next/server";
import { MaintenanceWorkspace } from "@/components/maintenance-workspace";

export const metadata: Metadata = { title: "Maintenance" };

/** `?case=` opens that case's work first. Its own page links here. An address is only known once someone asks for the page, so it is not built in advance. */
export default async function MaintenancePage() {
  await connection();
  return <MaintenanceWorkspace />;
}
