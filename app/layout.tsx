import type { Metadata } from "next";
import "./globals.css";
import AdminAccessGate from "@/components/AdminAccessGate";

export const metadata: Metadata = {
  title: "Captionist — Accurate South Asian captions",
  description:
    "Create captions for Hinglish, Urdu, Hindi, Punjabi, and English in Roman, Devanagari, Urdu, or translated English script.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        {children}
        <AdminAccessGate />
      </body>
    </html>
  );
}
