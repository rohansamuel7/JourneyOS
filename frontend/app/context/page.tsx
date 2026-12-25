import type { Metadata } from "next";
import { ConnectionsWorkspace } from "@/components/connections-workspace";

export const metadata: Metadata = { title: "Customer connections" };

export default function ContextPage() { return <ConnectionsWorkspace />; }
