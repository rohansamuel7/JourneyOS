import type { Metadata } from "next";
import { connection } from "next/server";
import { LeasingWorkspace } from "@/components/leasing-workspace";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Leasing" };

/** `?case=` opens that case's work first. Its own page links here. An address is only known once someone asks for the page, so it is not built in advance. */
export default async function LeasingPage() {
  await connection();
  return <>
    <PageHeader title="Find them a home they'll say yes to." />
    <LeasingWorkspace />
  </>;
}
