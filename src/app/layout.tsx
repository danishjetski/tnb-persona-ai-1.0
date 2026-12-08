import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TNB GenAI Persona Evaluator",
  description: "Evaluate TNB communications with four audience personas.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}