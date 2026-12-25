import type { Metadata } from "next";
import { CasesWorkspace } from "@/components/cases-workspace";

export const metadata: Metadata = { title: "Customer cases" };

export default function JourneysPage() { return <CasesWorkspace />; }
