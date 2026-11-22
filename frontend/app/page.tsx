import { Compass, Home, LockKeyhole, ShieldCheck } from "lucide-react";
import Link from "next/link";

import { HealthPanel } from "@/components/health-panel";
import { Dashboard } from "@/components/dashboard";

export default function Workspace() {
  return (
    <div className="workspace-shell">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <aside className="sidebar" aria-label="Workspace navigation">
        <div className="brand"><span className="brand-mark"><Compass aria-hidden="true" /></span>
          <span>Journey<span className="brand-accent">OS</span><small>OPERATIONS WORKSPACE</small></span>
        </div>
        <nav><Link href="/" aria-current="page"><Home aria-hidden="true" size={19} />Overview</Link></nav>
        <div className="sidebar-note"><LockKeyhole aria-hidden="true" size={18} />
          <div>Local workspace<small>Synthetic data only</small></div>
        </div>
      </aside>
      <div className="main-column">
        <header className="topbar"><span>Workspace <span className="breadcrumb">/ Overview</span></span>
          <span className="environment-label"><ShieldCheck aria-hidden="true" size={16} /> Local demo</span>
        </header>
        <main id="main-content">
          <div className="intro overview-intro"><p className="eyebrow">CUSTOMER OPERATIONS</p>
            <h1>Your portfolio, in perspective.</h1>
            <p className="intro-copy">Follow customer journeys and operational outcomes from your saved records.</p>
          </div>
          <Dashboard />
          <HealthPanel />
          <footer className="workspace-footer"><span>JourneyOS</span><span>Context. Action. Outcome.</span></footer>
        </main>
      </div>
    </div>
  );
}
