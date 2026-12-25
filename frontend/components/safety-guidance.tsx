import { ShieldAlert } from "lucide-react";
import type { SafetyNotice } from "@/lib/emergency";
import "./today.css";

/** What makes an open case urgent, and what to do about it. It stands above everything else about the case. */
export function SafetyGuidance({ notice }: { notice?: SafetyNotice | null }) {
  return notice && <section className="task-safety" aria-label="Safety guidance"><ShieldAlert size={20} aria-hidden="true" />
    <p><strong>{notice.heading}</strong> <span className="maintenance-guidance">{notice.guidance}</span></p></section>;
}
