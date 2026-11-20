import "./globals.css";
import type { ReactNode } from "react";

export const metadata = { title: "AuraFlow Studio", description: "AI automation command center for ASMR YouTube channels" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
      </head>
      <body className="bg-obsidian font-sans text-white antialiased">{children}</body>
    </html>
  );
}
