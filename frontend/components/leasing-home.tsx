import type { ReactNode } from "react";
import { When } from "@/components/ui/when";
import { label } from "@/lib/format";
import { homeLine, type ShownHome } from "@/lib/leads";
import { statusLook } from "@/lib/status";
import "./leasing.css";

/** What to know about this home before the next step. `ready` means that an offer for it can be created now. */
function note({ offer, fits }: ShownHome, ready: boolean): ReactNode {
  if (!fits) return offer ? "They have declined every available home that fits what they saved." : "No available home fits everything they saved. This one comes closest.";
  switch (offer?.effective_status) {
    case "OFFERED": return <>Good until <When at={offer.expires_at} />. It does not reserve the apartment, so ask them to confirm.</>;
    case "EXPIRED": return <>Their last offer ran out on <When at={offer.expires_at} />. The home still fits everything they saved.</>;
    case "REJECTED": return "They declined this home before, but its rent or their needs have changed since.";
    default: return `This home fits everything they saved.${ready ? "" : " To offer it, write down why their first choice does not suit them."}`;
  }
}

/** The home beside the budget. `children` is what can be done with it. */
export function LeasingHome({ shown, ready, children }: { shown?: ShownHome; ready: boolean; children: ReactNode }) {
  const status = shown?.offer?.effective_status;
  return <section className="home-card" aria-label="Offer">
    {/* The house of the approved design: a window, the door and a window. */}
    <div className="home-art" aria-hidden="true"><div><span /><span className="home-door" /><span /></div></div>
    <div className="home-body">
      <div className="home-name"><h3>{shown ? `Apartment ${shown.home.unit_label}` : "No home fits yet"}</h3>
        {status && <span className="home-tag" data-tone={statusLook(status).tone}>{status === "OFFERED" ? "Offer ready" : label(status)}</span>}</div>
      {shown && <p>{homeLine(shown.home)}</p>}
      <p className="home-note">{shown ? note(shown, ready) : "No available apartment meets this customer's saved needs."}</p>
      {children}
    </div>
  </section>;
}
