import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";

import "./globals.css";
import { DashboardProvider } from "@/components/dashboard-context";
import { SnapshotProvider } from "@/components/snapshot-provider";
import { Shell } from "@/components/Shell";
import { SITE_URL } from "@/lib/site";

const TITLE = "agentmon: see how you use your coding agents";
const DESCRIPTION =
  "Tokens, models, projects, sessions and habits, counted from the logs Claude Code, Codex and OpenCode keep on your computer. Nothing is uploaded.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: TITLE, template: "%s · agentmon" },
  description: DESCRIPTION,
  applicationName: "agentmon",
  authors: [{ name: "Satvik Sawhney", url: "https://satviksawhney.vercel.app" }],
  openGraph: { type: "website", siteName: "agentmon", title: TITLE, description: DESCRIPTION },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

// Resolve and apply the saved theme before paint to avoid a flash. Mirrors
// src/lib/themes.ts (kept inline + dependency-free so it runs in <head>).
const themeScript = `(function(){try{var LIGHT={paper:1,rose:1,solar:1};var t=localStorage.getItem('ca-theme')||'midnight';var r=t==='system'?(window.matchMedia('(prefers-color-scheme: light)').matches?'paper':'midnight'):t;var el=document.documentElement;el.setAttribute('data-theme',r);el.classList.toggle('dark',!LIGHT[r]);}catch(e){var d=document.documentElement;d.setAttribute('data-theme','midnight');d.classList.add('dark');}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <SnapshotProvider>
          <DashboardProvider>
            <Shell>{children}</Shell>
          </DashboardProvider>
        </SnapshotProvider>
      </body>
    </html>
  );
}
