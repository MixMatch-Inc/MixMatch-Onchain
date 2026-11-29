import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Hanken_Grotesk } from "next/font/google";
import "./globals.css";
import { ToastProvider } from "@/components/Toast";

export const dynamic = "force-dynamic"; // pages read live API data

const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-display", display: "swap" });
const body = Hanken_Grotesk({ subsets: ["latin"], variable: "--font-body", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL((process.env.WEB_ORIGIN ?? "http://localhost:3000").split(",")[0].trim()),
  title: { default: "MixMatch: find your people, your sound, your next opportunity", template: "%s · MixMatch" },
  description: "Build your Soundprint, discover people who share your taste, join your city's Circles, and get booked. Made for Nigeria's music scene.",
  openGraph: { siteName: "MixMatch", type: "website", title: "MixMatch", description: "Find your people. Find your sound. Find your next opportunity." },
  twitter: { card: "summary_large_image" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0D0B0A" };

export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="en-NG" className={`${display.variable} ${body.variable}`}><body><ToastProvider>{children}</ToastProvider></body></html>;
}
