"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, GitBranch, Home, ListChecks, Menu, Users, Wrench, Building2 } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";

const sections = [
  { href: "/", title: "Dashboard", icon: Home },
  { href: "/journeys", title: "Customer cases", icon: Users },
  { href: "/leasing", title: "Leasing", icon: Building2 },
  { href: "/maintenance", title: "Maintenance", icon: Wrench },
  { href: "/context", title: "Customer connections", icon: GitBranch },
  { href: "/activity", title: "AI activity", icon: Activity },
  { href: "/evaluations", title: "AI performance", icon: ListChecks },
];

export function WorkspaceShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const active = sections.find((section) => section.href === "/" ? pathname === "/" : pathname.startsWith(section.href));
  return <div className="workspace-shell">
    <a className="skip-link" href="#main-content">Skip to main content</a>
    <aside className="sidebar" aria-label="Workspace navigation">
      <div className="brand"><ThemeToggle />
        <span>Journey<span className="brand-accent">OS</span></span></div>
      <button className="mobile-menu" aria-expanded={menuOpen} aria-controls="workspace-nav"
        onClick={() => setMenuOpen((value) => !value)}><Menu size={20} aria-hidden="true" /> Menu</button>
      <nav id="workspace-nav" aria-label="Main navigation" className={menuOpen ? "menu-open" : ""}>
        <p className="nav-caption">Workspace</p>
        {sections.map(({ href, title, icon: Icon }) => <Link key={href} href={href}
          aria-current={active?.href === href ? "page" : undefined} onClick={() => setMenuOpen(false)}>
          <Icon size={17} aria-hidden="true" />{title}</Link>)}
      </nav>
    </aside>
    <div className="main-column"><header className="topbar"><span>Workspace <span className="breadcrumb">/ {active?.title || "Case details"}</span></span>
      <span className="environment-label">Demo</span></header>
      <main id="main-content">{children}</main>
    </div>
  </div>;
}
