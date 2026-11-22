import { Compass, Home, Layers3, LockKeyhole, ShieldCheck, Sparkles } from "lucide-react";
import Link from "next/link";

import { HealthPanel } from "@/components/health-panel";

export default function Workspace() {
  return (
    <div className="workspace-shell">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <aside className="sidebar" aria-label="Workspace navigation">
        <div className="brand"><span className="brand-mark"><Compass aria-hidden="true" /></span>
          <span>Journey<span className="brand-accent">OS</span><small>OPERATIONS WORKSPACE</small></span>
        </div>
        <nav><Link href="/" aria-current="page"><Home aria-hidden="true" size={19} />Workspace</Link></nav>
        <div className="sidebar-note"><LockKeyhole aria-hidden="true" size={18} />
          <div>Local workspace<small>Synthetic data only</small></div>
        </div>
      </aside>
      <div className="main-column">
        <header className="topbar"><span>Workspace <span className="breadcrumb">/ Getting started</span></span>
          <span className="environment-label"><ShieldCheck aria-hidden="true" size={16} /> Local demo</span>
        </header>
        <main id="main-content">
          <div className="intro"><p className="eyebrow">A CLEAR START</p>
            <h1>Every journey starts<br />with a strong foundation.</h1>
            <p className="intro-copy">A connected workspace for thoughtful customer operations.<br className="desktop-break" />
              Start by checking your local service connection.</p>
          </div>
          <HealthPanel />
          <section className="foundation-note" aria-labelledby="foundation-heading">
            <div className="note-icon"><Layers3 aria-hidden="true" size={22} /></div>
            <div><h2 id="foundation-heading">Built for the next step</h2>
              <p>Leasing recovery and maintenance resolution will bring context, actions,
                and clear outcomes into one place.</p></div>
            <Sparkles className="note-spark" aria-hidden="true" size={22} />
          </section>
          <footer className="workspace-footer"><span>JourneyOS</span><span>Context. Action. Outcome.</span></footer>
        </main>
      </div>
    </div>
  );
}
