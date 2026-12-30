import type { Metadata } from "next";
import { AuthProvider } from "@/components/AuthProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "QuantBench — CFD Quant Workbench",
  description:
    "Ingest 2-year CFD market data into DuckDB & Parquet, draft strategies with Groq AI and automatic 429 failover, run low-commission SimBroker backtests, Bar Replay, Pine Script v5, and purged walk-forward validation.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#09090B] font-sans text-zinc-100 antialiased selection:bg-emerald-500/30 selection:text-emerald-200">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
