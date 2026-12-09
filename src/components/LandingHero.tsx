"use client";

import React from "react";
import { motion } from "framer-motion";
import {
  AlertCircle,
  ArrowRight,
  Cpu,
  Gamepad2,
  Search,
  Sparkles,
  Zap,
} from "lucide-react";
import { useSound } from "@/hooks/useSound";
import type { AnalysisDepth } from "@/types/chess";

interface LandingHeroProps {
  username: string;
  onUsernameChange: (val: string) => void;
  depth: AnalysisDepth;
  onDepthChange: (d: AnalysisDepth) => void;
  onSubmit: (usernameOverride?: string) => void;
  error: string | null;
  isSubmitting: boolean;
}

const EXAMPLE_PLAYERS = [
  "Hikaru",
  "GothamChess",
  "MagnusCarlsen",
  "DanielNaroditsky",
];

const DEPTH_OPTIONS: Array<{
  depth: AnalysisDepth;
  label: string;
  hint: string;
}> = [
  { depth: 10, label: "10 · Fast", hint: "~15s" },
  { depth: 12, label: "12 · Standard", hint: "Balanced" },
  { depth: 14, label: "14 · Deep", hint: "Sharpest" },
];

export function LandingHero({
  username,
  onUsernameChange,
  depth,
  onDepthChange,
  onSubmit,
  error,
  isSubmitting,
}: LandingHeroProps) {
  const { playSelect } = useSound();

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    playSelect();
    onSubmit();
  };

  return (
    <section className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center px-4 py-10 sm:px-6 lg:py-14">
      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
        className="w-full"
      >
        <div className="glass-card relative mx-auto max-w-2xl overflow-hidden rounded-3xl p-6 sm:p-10">
          {/* Top neon glow rim */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-1/2 h-44 w-96 -translate-x-1/2 rounded-full bg-gradient-to-r from-emerald-400/25 via-cyan-400/25 to-violet-500/30 blur-3xl"
          />

          <div className="relative z-10 flex flex-col items-center text-center">
            <span className="glass-pill mb-5 inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-xs font-medium text-emerald-300">
              <Sparkles className="h-3.5 w-3.5" />
              Season Recap · Powered by Stockfish 19 WASM
            </span>

            <h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-5xl">
              Your Chess Season,{" "}
              <span className="bg-gradient-to-r from-emerald-300 via-cyan-300 to-violet-400 bg-clip-text text-transparent">
                Unwrapped.
              </span>
            </h1>

            <p className="mt-3 max-w-lg text-sm leading-relaxed text-slate-300 sm:text-base">
              Enter your Chess.com handle to scan recent games locally in your
              browser, uncover your AI-coached Playstyle Card, and replay your
              biggest brilliancies and missed saves as puzzles.
            </p>

            <form
              onSubmit={handleFormSubmit}
              className="mt-7 w-full space-y-4 text-left"
            >
              <div className="relative flex flex-col gap-2.5 sm:flex-row">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => onUsernameChange(e.target.value)}
                    placeholder="Enter Chess.com username (e.g. Hikaru)"
                    aria-label="Chess.com username"
                    autoComplete="off"
                    spellCheck={false}
                    className="h-13 w-full rounded-2xl border border-white/15 bg-[#090c17]/80 pl-11 pr-4 font-sans text-sm text-white placeholder-slate-400 outline-none transition focus:border-cyan-400/60 focus:ring-2 focus:ring-cyan-400/25 sm:text-base"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting || !username.trim()}
                  className="group relative inline-flex h-13 shrink-0 items-center justify-center gap-2 overflow-hidden rounded-2xl bg-gradient-to-r from-emerald-400 via-cyan-400 to-violet-500 px-6 font-display text-sm font-bold text-slate-950 shadow-lg shadow-cyan-500/25 transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 sm:text-base"
                >
                  <span>Unwrap My Chess</span>
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </button>
              </div>

              {/* Depth & Quick Examples Row */}
              <div className="flex flex-col justify-between gap-3 pt-1 sm:flex-row sm:items-center">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400 mr-1">
                    Try:
                  </span>
                  {EXAMPLE_PLAYERS.map((handle) => (
                    <button
                      key={handle}
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => {
                        playSelect();
                        onUsernameChange(handle);
                        onSubmit(handle);
                      }}
                      className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:border-cyan-400/40 hover:bg-cyan-400/10 hover:text-white"
                    >
                      {handle}
                    </button>
                  ))}
                </div>

                <div
                  className="flex items-center gap-1 self-start rounded-xl border border-white/10 bg-white/[0.04] p-1 sm:self-auto"
                  role="group"
                  aria-label="Engine analysis depth"
                >
                  <span className="px-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Depth
                  </span>
                  {DEPTH_OPTIONS.map((opt) => {
                    const selected = depth === opt.depth;
                    return (
                      <button
                        key={opt.depth}
                        type="button"
                        onClick={() => {
                          playSelect();
                          onDepthChange(opt.depth);
                        }}
                        title={`${opt.label} (${opt.hint})`}
                        className={`rounded-lg px-2 py-1 font-mono text-[11px] font-medium transition ${
                          selected
                            ? "bg-violet-500/30 text-white border border-violet-400/40"
                            : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        {opt.depth}
                      </button>
                    );
                  })}
                </div>
              </div>
            </form>

            {error && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                role="alert"
                className="mt-5 flex w-full items-start gap-2.5 rounded-2xl border border-rose-400/30 bg-rose-500/12 px-4 py-3 text-left text-xs text-rose-200 sm:text-sm"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <span>{error}</span>
              </motion.div>
            )}
          </div>
        </div>

        {/* Feature highlights strip */}
        <div className="mx-auto mt-6 grid max-w-4xl grid-cols-1 gap-3.5 sm:grid-cols-3">
          {[
            {
              icon: Cpu,
              accent: "text-cyan-300",
              title: "In-Browser Stockfish WASM",
              desc: "Multi-worker depth 10–14 evaluation with zero UI freeze.",
            },
            {
              icon: Zap,
              accent: "text-violet-300",
              title: "Shareable Playstyle Card",
              desc: "Persona badge, phase accuracy, strengths, leaks & PNG export.",
            },
            {
              icon: Gamepad2,
              accent: "text-emerald-300",
              title: "Your Games as Puzzles",
              desc: "Replay your own brilliancies and rewrite your biggest blunders.",
            },
          ].map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="glass-panel rounded-2xl p-4 transition hover:border-white/20"
              >
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/[0.06] border border-white/10">
                    <Icon className={`h-4 w-4 ${feat.accent}`} />
                  </div>
                  <h2 className="font-display text-sm font-semibold text-white">
                    {feat.title}
                  </h2>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-400">
                  {feat.desc}
                </p>
              </div>
            );
          })}
        </div>
      </motion.div>
    </section>
  );
}
