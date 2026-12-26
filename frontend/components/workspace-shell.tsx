"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { LeftMessages } from "@/components/left-messages";
import { NewReportKeeper } from "@/components/new-report";
import { RepairNotesKeeper } from "@/components/repair-notes";
import { ThemeToggle } from "@/components/theme-toggle";
import { AreaIcon, type AreaIconName } from "@/components/ui/area-icon";
import { ToastPlace } from "@/components/ui/toast";
import { recordsChanged } from "@/lib/api";
import type { MenuCount, MenuCounts } from "@/lib/attention";
import { loadMenuCounts } from "@/lib/dashboard-api";

/** `area` gives a link its icon, its color in shell.css, and its count where there is one. */
const groups: { href: string; title: string; area: AreaIconName }[][] = [[
  { href: "/", title: "Today", area: "today" },
  { href: "/leasing", title: "Leasing", area: "leasing" },
  { href: "/maintenance", title: "Maintenance", area: "maintenance" },
], [
  { href: "/journeys", title: "Customer cases", area: "cases" },
  { href: "/context", title: "Connections", area: "connections" },
  { href: "/activity", title: "AI activity", area: "activity" },
  { href: "/evaluations", title: "AI performance", area: "performance" },
]];

/** Read again on every page. After a save or a refresh the old numbers go first, because they may no longer be true. */
function useMenuCounts(pathname: string): MenuCounts {
  const [counts, setCounts] = useState<MenuCounts>({});
  const [changes, setChanges] = useState(0);
  useEffect(() => {
    const onChange = () => { setCounts({}); setChanges((value) => value + 1); };
    window.addEventListener(recordsChanged, onChange);
    return () => window.removeEventListener(recordsChanged, onChange);
  }, []);
  useEffect(() => {
    let newest = true;
    loadMenuCounts().then((loaded) => { if (newest) setCounts(loaded); });
    return () => { newest = false; };
  }, [pathname, changes]);
  return counts;
}

const spoken = ({ count, more }: MenuCount) => `${count}${more ? " or more" : ""} ${count === 1 && !more ? "case needs" : "cases need"} you`;

export function WorkspaceShell({ children }: { children: ReactNode }) {
  const pathname = usePathname(), counts = useMenuCounts(pathname);
  const [menuOpen, setMenuOpen] = useState(false), menu = useRef<HTMLButtonElement>(null);
  const isCurrent = (href: string) => href === "/" ? pathname === "/" : pathname.startsWith(href);
  const MenuIcon = menuOpen ? X : Menu;
  function onKeyDown({ key }: KeyboardEvent) {
    if (key !== "Escape" || !menuOpen) return;
    setMenuOpen(false);
    menu.current?.focus();
  }
  return <div className="workspace-shell">
    <a className="skip-link" href="#main-content">Skip to main content</a>
    <aside className="sidebar" aria-label="Workspace navigation" onKeyDown={onKeyDown}>
      <div className="brand"><svg viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="10" fill="var(--coral-strong)" />
        <path d="M8 22V13l8-5 8 5v9" fill="none" stroke="var(--block-text)" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx="16" cy="18" r="3" fill="var(--yellow)" /></svg>JourneyOS</div>
      <button ref={menu} type="button" className="mobile-menu" aria-expanded={menuOpen} aria-controls="workspace-menu"
        onClick={() => setMenuOpen((value) => !value)}><MenuIcon size={20} aria-hidden="true" />Menu</button>
      <div id="workspace-menu" className={menuOpen ? "menu-open" : undefined}>
        <nav aria-label="Main navigation">{groups.map((sections) => <div className="nav-group" key={sections[0].area}>
          {sections.map(({ href, title, area }) => {
            const count = counts[area];
            return <Link key={href} href={href} data-area={area} aria-current={isCurrent(href) ? "page" : undefined}
              aria-description={count && spoken(count)} onClick={() => setMenuOpen(false)}>
              <span className="nav-icon"><AreaIcon name={area} /></span>{title}
              {count && <span className="nav-count" aria-hidden="true">{count.count}{count.more && "+"}</span>}</Link>;
          })}</div>)}
        </nav>
        <div className="sidebar-foot"><span>Demo workspace</span><ThemeToggle /></div>
      </div>
    </aside>
    <div className="main-column"><main id="main-content"><NewReportKeeper away={!isCurrent("/maintenance")}><RepairNotesKeeper>{children}</RepairNotesKeeper></NewReportKeeper></main></div>
    <ToastPlace /><LeftMessages />
  </div>;
}
