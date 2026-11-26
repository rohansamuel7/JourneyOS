import type { Metadata } from "next";
import type { ReactNode } from "react";
import { WorkspaceShell } from "@/components/workspace-shell";

import "./globals.css";
import "./workspace.css";
import "./records.css";
import "./workflow-base.css";
import "./design-system.css";
import "./overview.css";
import "./inspectors.css";
import "./workflows.css";
import "./refinements.css";
import "./theme.css";
import "./cityscape.css";
import "./usability.css";

export const metadata: Metadata = {
  title: "JourneyOS | Workspace",
  description: "A local workspace for contextual customer journey operations.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html:
    "try{const p=localStorage.getItem('journeyos-theme');document.documentElement.dataset.theme=p==='light'||p==='dark'?p:matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}catch{document.documentElement.dataset.theme=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}",
  }} /></head><body><WorkspaceShell>{children}</WorkspaceShell></body></html>;
}
