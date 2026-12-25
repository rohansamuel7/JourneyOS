import type { Metadata } from "next";
import { LeasingWorkspace } from "@/components/leasing-workspace";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Leasing" };

/** `?case=` opens that case's work first. Its own page links here. */
export default async function LeasingPage({ searchParams }: { searchParams: Promise<{ case?: string }> }) {
  const { case: chosen } = await searchParams;
  return <>
    <PageHeader title="Find them a home they'll say yes to." />
    <LeasingWorkspace chosen={typeof chosen === "string" ? chosen : undefined} />
  </>;
}
