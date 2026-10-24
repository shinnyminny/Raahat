import type { Metadata } from "next";
import "@fontsource/manrope/400.css";
import "@fontsource/manrope/500.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/manrope/800.css";
import "./landing.css";
import "./landing-refinements.css";

// The landing page has its own root layout so its global styles never reach
// the app at /app (moving between root layouts is a full page load).
export const metadata: Metadata = {
  title: "Raahat — A clearer next step",
  description:
    "Understand a document request, review the right response, and follow it until the insurer clears the query. By MUVOLT.",
};

export default function LandingLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
