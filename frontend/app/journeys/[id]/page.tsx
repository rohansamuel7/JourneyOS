import type { Metadata } from "next";
import { JourneyDetail } from "@/components/journey-detail";

export const metadata: Metadata = { title: "Customer case" };

export default async function JourneyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <JourneyDetail id={id} />;
}
