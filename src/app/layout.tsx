import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
title: "PAYGUARD NG",
description: "Incoming payment verification, live transaction monitoring, cashier operations, and reconciliation for Nigerian businesses.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
return (
<html lang="en">
  <body className="antialiased">{children}</body>
</html>
);
}
