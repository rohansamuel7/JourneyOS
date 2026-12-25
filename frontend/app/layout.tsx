import type { Metadata } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { WorkspaceShell } from "@/components/workspace-shell";

import "./globals.css";
import "./theme.css";
import "./shell.css";
import "./controls.css";
import "./data.css";

// Served from this app, so no page load contacts a font provider. Licences sit beside the files.
const interfaceFont = localFont({ src: "./fonts/figtree.woff2", weight: "400 700", variable: "--font-interface" });
const headingFont = localFont({ src: "./fonts/bricolage-grotesque.woff2", weight: "700", variable: "--font-display" });
const identifierFont = localFont({
  src: [
    { path: "./fonts/atkinson-mono-400.woff2", weight: "400" },
    { path: "./fonts/atkinson-mono-500.woff2", weight: "500" },
  ],
  variable: "--font-identifier",
  preload: false,
});

export const metadata: Metadata = {
  title: { template: "%s | JourneyOS", default: "JourneyOS" },
  description: "A local workspace for contextual customer journey operations.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en" className={`${interfaceFont.variable} ${headingFont.variable} ${identifierFont.variable}`} suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html:
    "try{const p=localStorage.getItem('journeyos-theme');document.documentElement.dataset.theme=p==='light'||p==='dark'?p:matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}catch{document.documentElement.dataset.theme=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}",
  }} /></head><body><WorkspaceShell>{children}</WorkspaceShell></body></html>;
}
