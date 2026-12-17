import type { Metadata } from "next";
import Script from "next/script";
import "./globals.css";

export const metadata: Metadata = {
  title: "Captionist — Accurate South Asian captions",
  description:
    "Create captions for Hinglish, Urdu, Hindi, Punjabi, and English in Roman, Devanagari, Urdu, or translated English script.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <Script
          id="captionist-theme"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var old=localStorage.getItem('captionforge-theme');var saved=localStorage.getItem('captionist-theme')||old;localStorage.setItem('captionist-theme',saved||'dark');var dark=saved?saved==='dark':true;document.documentElement.classList.toggle('dark',dark)}catch(e){document.documentElement.classList.add('dark')}})();`,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
