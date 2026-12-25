import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import {
  Anton,
  Bebas_Neue,
  DM_Sans,
  Permanent_Marker,
} from "next/font/google";
import PlausibleAnalytics from "../components/PlausibleAnalytics";
import { getSiteUrl } from "../lib/siteUrl";
import Script from "next/script";
import "./globals.css";
import "leaflet/dist/leaflet.css";

const anton = Anton({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-anton",
  display: "swap",
});
const bebas = Bebas_Neue({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-bebas",
  display: "swap",
});
const marker = Permanent_Marker({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-marker",
  display: "swap",
});
const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-dm-sans",
  display: "swap",
});

const siteDescription =
  "Sketch a shape on the map or trace a photo, snap it to real streets, tune waypoints, and export GPX for your watch. Your city is your canvas.";

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: {
    default: "PaceCasso — Design runnable routes on the map",
    template: "%s · PaceCasso",
  },
  description: siteDescription,
  appleWebApp: { title: "PaceCasso", statusBarStyle: "default" },
  openGraph: {
    type: "website",
    locale: "en_US",
    siteName: "PaceCasso",
    title: "PaceCasso",
    description: siteDescription,
  },
  twitter: {
    card: "summary_large_image",
    title: "PaceCasso",
    description: siteDescription,
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const viewport: Viewport = { themeColor: "#ffffff" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${anton.variable} ${bebas.variable} ${marker.variable} ${dmSans.variable}`}
    >
      <body className="min-h-screen bg-pace-warm text-pace-ink antialiased">
        <Script src="/install.js" strategy="beforeInteractive" />
        <PlausibleAnalytics />
        {children}
      </body>
    </html>
  );
}
