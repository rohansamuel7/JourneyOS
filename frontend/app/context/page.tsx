import type { Metadata } from "next";
import { connection } from "next/server";
import { ConnectionsWorkspace } from "@/components/connections-workspace";

export const metadata: Metadata = { title: "Connections" };

/** `?case=` opens that case first. An address is only known once someone asks for the page, so it is not built in advance. */
export default async function ContextPage() {
  await connection();
  return <ConnectionsWorkspace />;
}
