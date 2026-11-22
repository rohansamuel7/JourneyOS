"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, Compass, GitBranch, Home, ListChecks, Menu, ShieldCheck, Users, Wrench, Building2 } from "lucide-react";

const sections = [
  { href: "/", title: "Overview", icon: Home },
  { href: "/journeys", title: "Customer journeys", icon: Users },
  { href: "/context", title: "Context graph", icon: GitBranch },
  { href: "/activity", title: "Agent activity", icon: Activity },
  { href: "/leasing", title: "Leasing", icon: Building2 },
  { href: "/maintenance", title: "Maintenance", icon: Wrench },
  { href: "/evaluations", title: "Evaluation results", icon: ListChecks },
];

export function WorkspaceShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const active = sections.find((section) => section.href === "/" ? pathname === "/" : pathname.startsWith(section.href));
  return <div className="workspace-shell">
    <a className="skip-link" href="#main-content">Skip to main content</a>
    <aside className="sidebar" aria-label="Workspace navigation">
      <div className="brand"><span className="brand-mark"><Compass aria-hidden="true" /></span>
        <span>Journey<span className="brand-accent">OS</span><small>OPERATIONS WORKSPACE</small></span></div>
      <button className="mobile-menu" aria-expanded={menuOpen} aria-controls="workspace-nav"
        onClick={() => setMenuOpen((value) => !value)}><Menu size={20} aria-hidden="true" /> Navigation</button>
      <nav id="workspace-nav" aria-label="Main navigation" className={menuOpen ? "menu-open" : ""}>
        {sections.map(({ href, title, icon: Icon }) => <Link key={href} href={href}
          aria-current={active?.href === href ? "page" : undefined} onClick={() => setMenuOpen(false)}>
          <Icon size={19} aria-hidden="true" />{title}</Link>)}
      </nav>
      <div className="sidebar-note"><ShieldCheck size={18} aria-hidden="true" /><div>Local workspace<small>Synthetic data · Mock AI</small></div></div>
    </aside>
    <div className="main-column"><header className="topbar"><span>Workspace <span className="breadcrumb">/ {active?.title || "Journey detail"}</span></span>
      <span className="environment-label"><ShieldCheck size={16} aria-hidden="true" />Local demo</span></header>
      <main id="main-content">{children}<footer className="workspace-footer"><span>JourneyOS</span><span>Context. Action. Outcome.</span></footer></main>
    </div>
  </div>;
}
