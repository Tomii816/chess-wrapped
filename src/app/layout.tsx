import type { Metadata } from "next";
import {
  JetBrains_Mono,
  Plus_Jakarta_Sans,
  Space_Grotesk,
} from "next/font/google";
import { SoundProvider } from "@/hooks/useSound";
import "./globals.css";

const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

const plusJakarta = Plus_Jakarta_Sans({
  variable: "--font-plus-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: "Chess Wrapped — Personalized Chess.com AI Analysis & Puzzle Replay",
  description:
    "Unwrap your Chess.com season with client-side Stockfish WASM analysis, an AI-coached Playstyle Card, and interactive puzzles built from your own games.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${spaceGrotesk.variable} ${plusJakarta.variable} ${jetbrainsMono.variable} h-full antialiased dark`}
    >
      <body className="min-h-full flex flex-col font-sans text-slate-100 selection:bg-violet-500/35 selection:text-white">
        <div className="wrapped-mesh-bg" aria-hidden="true" />
        <div className="wrapped-chess-grid" aria-hidden="true" />
        <SoundProvider>{children}</SoundProvider>
      </body>
    </html>
  );
}
