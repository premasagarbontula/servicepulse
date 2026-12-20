import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "ServicePulse | Operations overview",
  description: "Usage, reliability and spend for eight services.",
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
