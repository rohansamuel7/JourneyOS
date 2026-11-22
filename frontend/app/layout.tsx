import type { Metadata } from "next";
import type { ReactNode } from "react";
import { WorkspaceShell } from "@/components/workspace-shell";

import "./globals.css";
import "./workspace.css";

export const metadata: Metadata = {
  title: "JourneyOS | Workspace",
  description: "A local workspace for contextual customer journey operations.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body><WorkspaceShell>{children}</WorkspaceShell></body></html>;
}
