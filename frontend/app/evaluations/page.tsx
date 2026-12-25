import type { Metadata } from "next";
import { EvaluationResults } from "@/components/evaluation-results";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "AI performance" };

export default function EvaluationsPage() {
  return <>
    <PageHeader title="AI performance" />
    <EvaluationResults />
  </>;
}
