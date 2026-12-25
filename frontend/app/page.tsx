import type { Metadata } from "next";
import { Dashboard } from "@/components/dashboard";

// In full, because the ending the layout adds only reaches the pages below this one.
export const metadata: Metadata = { title: "Today | JourneyOS" };

export default function OverviewPage() {
  return <Dashboard />;
}
