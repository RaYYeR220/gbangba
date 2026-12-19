import type { Metadata, Viewport } from "next";
import { Fraunces, Inter, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";

// Inter covers ₦ and Yoruba, Igbo and Hausa letters (ẹ ọ ṣ ị ụ ɓ ɗ ƙ) once latin-ext and vietnamese are loaded.
const inter = Inter({ variable: "--font-inter", subsets: ["latin", "latin-ext", "vietnamese"], display: "swap" });
const fraunces = Fraunces({ variable: "--font-display-face", subsets: ["latin", "latin-ext", "vietnamese"], display: "swap", axes: ["opsz"] });
const plexMono = IBM_Plex_Mono({ variable: "--font-plex-mono", subsets: ["latin", "latin-ext"], weight: ["400", "500"], display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3410"),
  title: "Gbangba — ajo where nobody holds the pot",
  description:
    "Rotating savings (ajo, esusu, adashe, isusu) where every member pays the collector directly, both sides tick each payment, and the record can't be quietly rewritten.",
  openGraph: {
    title: "Gbangba — ajo where nobody holds the pot",
    description: "Members pay the collector directly. Both sides tick it. Every phone checks the record.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#0b0f0d",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning className={`${inter.variable} ${fraunces.variable} ${plexMono.variable} h-full antialiased`}>
      <head>
        {/* the light theme (for reading in sunlight) is a per-phone choice */}
        <script dangerouslySetInnerHTML={{ __html: `try{if(localStorage.getItem("gb:theme")==="light")document.documentElement.dataset.theme="light"}catch(e){}` }} />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
