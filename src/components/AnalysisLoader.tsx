"use client";

import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Flame,
  Sparkles,
  X,
} from "lucide-react";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { useSound } from "@/hooks/useSound";
import type { AnalysisProgress, ChessProfile } from "@/types/chess";

interface AnalysisLoaderProps {
  username: string;
  profile: ChessProfile | null;
  progress: AnalysisProgress;
  isDeepTier?: boolean;
  onFinishEarly: () => void;
  onCancel: () => void;
}

const STAGE_PHRASES: Record<AnalysisProgress["stage"], string[]> = {
  fetching: [
    "Pulling your Chess.com archive...",
    "Curating recent games, best wins & dramatic collapses...",
  ],
  scanning: [
    "Scanning your openings & piece development...",
    "Finding your sharpest tactical sacrifices...",
    "Measuring centipawn swings across every phase...",
    "Tracking clock-scramble resilience...",
  ],
  refining: [
    "Refining critical turning points with Multi-PV...",
    "Separating true brilliancies from one-move traps...",
  ],
  coaching: [
    "Drafting your Chess Wrapped Playstyle Card...",
    "Assembling custom Replay Moments from your games...",
  ],
};

export function AnalysisLoader({
  username,
  profile,
  progress,
  isDeepTier = false,
  onFinishEarly,
  onCancel,
}: AnalysisLoaderProps) {
  const { playSelect } = useSound();
  const [phraseIdx, setPhraseIdx] = useState(0);

  const phrases = STAGE_PHRASES[progress.stage];

  useEffect(() => {
    setPhraseIdx(0);
    const interval = setInterval(() => {
      setPhraseIdx((prev) => (prev + 1) % phrases.length);
    }, 2600);
    return () => clearInterval(interval);
  }, [progress.stage, phrases.length]);

  const minEarlyGames = isDeepTier ? 12 : 5;
  const canFinishEarly =
    progress.stage === "scanning" &&
    progress.completedGames >= minEarlyGames &&
    progress.completedGames < progress.totalGames;

  const ratingPills = profile
    ? ([
        ["Rapid", profile.ratings.rapid?.current],
        ["Blitz", profile.ratings.blitz?.current],
        ["Bullet", profile.ratings.bullet?.current],
      ] as Array<[string, number | undefined]>).filter(
        (entry): entry is [string, number] => typeof entry[1] === "number"
      )
    : [];

  return (
    <section className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-4 py-12 sm:px-6">
      <motion.div
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.4 }}
        className="glass-card relative w-full overflow-hidden rounded-3xl p-6 sm:p-10"
      >
        {/* Pulsing gradient orb */}
        <motion.div
          aria-hidden="true"
          animate={{
            scale: [1, 1.15, 1],
            opacity: [0.35, 0.6, 0.35],
          }}
          transition={{ duration: 3.4, repeat: Infinity, ease: "easeInOut" }}
          className="pointer-events-none absolute -top-24 left-1/2 h-56 w-56 -translate-x-1/2 rounded-full bg-gradient-to-tr from-violet-500/40 via-cyan-400/30 to-emerald-400/35 blur-3xl"
        />

        <div className="relative z-10 flex flex-col items-center text-center">
          {/* Player Badge once profile arrives */}
          <div className="mb-5 flex flex-col items-center gap-3">
            {profile ? (
              <PlayerAvatar
                avatarUrl={profile.avatarUrl}
                username={profile.username}
                sizeClass="h-16 w-16"
              />
            ) : (
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-white/15 bg-white/[0.06]">
                <Cpu className="h-7 w-7 animate-pulse text-cyan-300" />
              </div>
            )}

            <div>
              <div className="flex items-center justify-center gap-2">
                {profile?.title && (
                  <span className="rounded bg-amber-400/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300 border border-amber-400/30">
                    {profile.title}
                  </span>
                )}
                <h2 className="font-display text-xl font-bold text-white">
                  @{profile?.username || username}
                </h2>
              </div>

              {ratingPills.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
                  {ratingPills.map(([label, val]) => (
                    <span
                      key={label}
                      className="glass-pill rounded-full px-2.5 py-0.5 font-mono text-[11px] text-slate-300"
                    >
                      {label} <strong className="text-white">{val}</strong>
                    </span>
                  ))}
                </div>
              )}

              {isDeepTier && (
                <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/45 bg-gradient-to-r from-amber-400/20 to-[#1baca6]/20 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-200">
                    <Sparkles className="h-3 w-3 text-amber-300" />
                    PREMIUM
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-cyan-500/15 px-3 py-0.5 font-mono text-[11px] font-semibold text-cyan-200">
                    <Sparkles className="h-3 w-3" />
                    Extended 7-Day Deep Scan ({progress.totalGames} games)
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Animated Cycling Status Phrase */}
          <div className="flex h-12 items-center justify-center">
            <AnimatePresence mode="wait">
              <motion.p
                key={`${progress.stage}-${phraseIdx}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.28 }}
                className="font-display text-base font-medium text-cyan-200 sm:text-lg"
              >
                {phrases[phraseIdx % phrases.length]}
              </motion.p>
            </AnimatePresence>
          </div>

          {/* Progress Bar */}
          <div className="mt-4 w-full max-w-md">
            <div className="mb-2 flex items-center justify-between font-mono text-xs text-slate-300">
              <span>
                {progress.stage === "fetching"
                  ? "Connecting to Chess.com"
                  : progress.stage === "scanning"
                  ? `Game ${progress.completedGames} of ${progress.totalGames}`
                  : progress.stage === "refining"
                  ? "Multi-PV Deep Pass"
                  : "Generating AI Insights"}
              </span>
              <span className="font-semibold text-emerald-300">
                {progress.percent}%
              </span>
            </div>

            <div className="h-3 w-full overflow-hidden rounded-full border border-white/10 bg-white/[0.06] p-0.5">
              <motion.div
                className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-cyan-400 to-violet-500"
                initial={{ width: "4%" }}
                animate={{ width: `${Math.max(5, progress.percent)}%` }}
                transition={{ duration: 0.35, ease: "easeOut" }}
              />
            </div>
          </div>

          {/* Live Discoveries Ticker */}
          <div className="mt-6 grid w-full max-w-lg grid-cols-3 gap-2.5 text-left">
            <div className="glass-panel rounded-2xl p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <CheckCircle2 className="h-3.5 w-3.5 text-cyan-300" />
                <span>Positions</span>
              </div>
              <p className="mt-1 font-mono text-base font-semibold text-white">
                {progress.completedPlies}
              </p>
            </div>

            <div className="glass-panel rounded-2xl p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <Sparkles className="h-3.5 w-3.5 text-cyan-300" />
                <span>Brilliants</span>
              </div>
              <p className="mt-1 font-mono text-base font-semibold text-cyan-300">
                {progress.brillianciesFound}
              </p>
            </div>

            <div className="glass-panel rounded-2xl p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <AlertTriangle className="h-3.5 w-3.5 text-rose-300" />
                <span>Big Swings</span>
              </div>
              <p className="mt-1 font-mono text-base font-semibold text-rose-300">
                {progress.blundersFound}
              </p>
            </div>
          </div>

          {/* Actions */}
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            {canFinishEarly && (
              <button
                type="button"
                onClick={() => {
                  playSelect();
                  onFinishEarly();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-4 py-2 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25"
              >
                <Flame className="h-3.5 w-3.5" />
                Finish with {progress.completedGames} scanned games
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                playSelect();
                onCancel();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-4 py-2 text-xs font-medium text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
              Cancel
            </button>
          </div>
        </div>
      </motion.div>
    </section>
  );
}
