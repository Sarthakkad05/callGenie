import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Aria Dashboard — CallGenie",
  description: "AI Business Call Agent Dashboard — Coming in Phase 3",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body style={{ margin: 0, background: "#0a0a0f", color: "#e5e7eb", fontFamily: "system-ui, sans-serif" }}>
        {children}
      </body>
    </html>
  );
}
