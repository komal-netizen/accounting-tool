import type { Metadata } from "next";
import { Shell } from "@/components/Shell";
import "./globals.css";

export const metadata: Metadata = {
  title: "Munim — Modern Accounting for India",
  description:
    "A fast, modern alternative to Tally for freelancers, salaried professionals and small businesses. Upload bank statements, review smart entries, and get ITR/GST-ready books.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
