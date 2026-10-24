import type { Metadata } from "next";
import "@fontsource/atkinson-hyperlegible/400.css";
import "@fontsource/atkinson-hyperlegible/700.css";
import "@fontsource-variable/bricolage-grotesque/index.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Raahat – clear the paperwork blocking your health insurance claim",
  description:
    "Raahat reads your insurer's document query, matches your hospital papers to it, submits the response you approve and follows it until the query is cleared.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
