"use client";

import React, { forwardRef } from "react";
import { motion } from "framer-motion";
import {
  Award,
  Clock,
  Crown,
  Flame,
  RefreshCw,
  Shield,
  Sparkles,
  Swords,
  Target,
} from "lucide-react";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import type {
  ChessProfile,
  CoachingReport,
  PersonaAccent,
  WrappedStats,
} from "@/types/chess";

const ACCENT_MAP: Record<
  PersonaAccent,
  {
    badgeBg: string;
    glow: string;
    ringStroke: string;
    barGrad: string;
    pillBorder: string;
  }
> = {
  "violet-cyan": {
    badgeBg: "from-violet-500 via-fuchsia-500 to-cyan-400",
    glow: "from-violet-500/30 via-cyan-400/20 to-emerald-400/15",
    ringStroke: "#22d3ee",
    barGrad: "from-violet-400 to-cyan-400",
    pillBorder: "border-cyan-400/25",
  },
  "emerald-teal": {
    badgeBg: "from-emerald-400 via-teal-400 to-cyan-400",
    glow: "from-emerald-500/30 via-teal-400/20 to-cyan-400/15",
    ringStroke: "#34d399",
    barGrad: "from-emerald-400 to-teal-300",
    pillBorder: "border-emerald-400/25",
  },
  "amber-rose": {
    badgeBg: "from-amber-400 via-orange-500 to-rose-500",
    glow: "from-amber-500/28 via-rose-500/22 to-violet-500/15",
    ringStroke: "#fb7185",
    barGrad: "from-amber-400 to-rose-400",
    pillBorder: "border-amber-400/25",
  },
  "indigo-fuchsia": {
    badgeBg: "from-indigo-400 via-violet-500 to-fuchsia-500",
    glow: "from-indigo-500/30 via-fuchsia-500/22 to-cyan-400/15",
    ringStroke: "#e879f9",
    barGrad: "from-indigo-400 to-fuchsia-400",
    pillBorder: "border-fuchsia-400/25",
  },
};

function AccuracyRing({
  accuracy,
  strokeColor,
}: {
  accuracy: number;
  strokeColor: string;
}) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, accuracy));
  const offset = c - (pct / 100) * c;

  return (
    <div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
      <svg className="h-24 w-24 -rotate-90" viewBox="0 0 84 84">
        <circle
          cx="42"
          cy="42"
          r={r}
          fill="none"
          stroke="rgba(255,255,255,0.1)"
          strokeWidth="6"
        />
        <circle
          cx="42"
          cy="42"
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-mono text-lg font-bold text-white leading-none">
          {accuracy.toFixed(1)}%
        </span>
        <span className="mt-0.5 text-[9px] font-medium uppercase tracking-wider text-slate-400">
          Accuracy
        </span>
      </div>
    </div>
  );
}

interface ShareableCardProps {
  profile: ChessProfile;
  stats: WrappedStats;
  report: CoachingReport;
  flipped: boolean;
  onFlipToggle: () => void;
}

export function ShareableCard({
  profile,
  stats,
  report,
  flipped,
  onFlipToggle,
}: ShareableCardProps) {
  const accent = ACCENT_MAP[report.personaAccent] ?? ACCENT_MAP["violet-cyan"];

  return (
    <div className="perspective-1400 w-full">
      <motion.div
        initial={{ opacity: 0, rotateY: -18, scale: 0.96 }}
        animate={{
          opacity: 1,
          rotateY: flipped ? 180 : 0,
          scale: 1,
        }}
        transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
        className="preserve-3d relative w-full cursor-pointer"
        onClick={onFlipToggle}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onFlipToggle();
          }
        }}
        aria-label={
          flipped
            ? "Wrapped card back showing takeaways. Click to flip front."
            : "Wrapped card front showing playstyle persona. Click to flip."
        }
      >
        {/* FRONT FACE */}
        <div
          className={`backface-hidden glass-card relative overflow-hidden rounded-3xl p-6 sm:p-7 ${
            stats.isPremium
              ? "border border-amber-400/35 shadow-[0_24px_80px_-24px_rgba(27,172,166,0.35)]"
              : ""
          }`}
        >
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-gradient-to-br ${accent.glow} blur-3xl`}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -left-16 h-56 w-56 rounded-full bg-gradient-to-tr from-emerald-500/20 to-cyan-500/15 blur-3xl"
          />

          <div className="relative z-10 space-y-5">
            {/* Top Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <PlayerAvatar
                  avatarUrl={profile.avatarUrl}
                  username={profile.username}
                  sizeClass="h-14 w-14"
                />
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {profile.title && (
                      <span className="rounded bg-amber-400/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300 border border-amber-400/30">
                        {profile.title}
                      </span>
                    )}
                    <h2 className="font-display text-lg font-bold text-white leading-tight">
                      {profile.displayName}
                    </h2>
                  </div>
                  <p className="font-mono text-xs text-slate-400">
                    @{profile.username}
                    {stats.topRating
                      ? ` · ${stats.topRating.label} ${stats.topRating.rating}`
                      : ""}
                  </p>
                </div>
              </div>

              {stats.isPremium ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/45 bg-gradient-to-r from-amber-400/20 via-amber-300/15 to-[#1baca6]/25 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-200 shadow-[0_0_20px_-6px_rgba(251,191,36,0.55)]">
                  <Crown className="h-3 w-3 text-amber-300" />
                  PREMIUM
                </span>
              ) : (
                <span className="glass-pill inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                  <Crown className="h-3 w-3 text-emerald-300" />
                  Wrapped
                </span>
              )}
            </div>

            {/* Persona Badge & Title */}
            <div className="rounded-2xl border border-white/12 bg-white/[0.04] p-4">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r ${accent.badgeBg} px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-950 shadow`}
              >
                <Sparkles className="h-3 w-3" />
                Playstyle Persona
              </span>
              <h3 className="mt-2.5 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                {report.personaTitle}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300 sm:text-sm">
                {report.personaTagline}
              </p>
            </div>

            {/* Accuracy Ring + Record + Meters */}
            <div className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-[#080a13]/70 p-4 sm:flex-row sm:items-center">
              <div className="flex items-center gap-4">
                <AccuracyRing
                  accuracy={stats.overallAccuracy}
                  strokeColor={accent.ringStroke}
                />
                <div className="space-y-1">
                  <p className="text-[11px] uppercase tracking-wider text-slate-400">
                    {stats.scannedCount} Games Scanned
                  </p>
                  <p className="font-mono text-sm font-semibold text-white">
                    <span className="text-emerald-300">
                      {stats.scannedRecord.win}W
                    </span>{" "}
                    ·{" "}
                    <span className="text-slate-300">
                      {stats.scannedRecord.draw}D
                    </span>{" "}
                    ·{" "}
                    <span className="text-rose-300">
                      {stats.scannedRecord.loss}L
                    </span>
                  </p>
                  <p className="font-mono text-[11px] text-slate-400">
                    <span className="text-cyan-300">
                      {stats.counts.brilliant}{" "}
                      {stats.counts.brilliant === 1
                        ? "brilliant"
                        : "brilliants"}
                    </span>
                    {stats.counts.great > 0 && (
                      <>
                        {" "}
                        ·{" "}
                        <span className="text-sky-300">
                          {stats.counts.great} great
                        </span>
                      </>
                    )}{" "}
                    · {stats.avgCpl} avg CPL
                  </p>
                </div>
              </div>

              <div className="flex-1 space-y-2.5 sm:border-l sm:border-white/10 sm:pl-4">
                <div>
                  <div className="mb-1 flex items-center justify-between text-[11px]">
                    <span className="flex items-center gap-1 text-slate-300">
                      <Swords className="h-3 w-3 text-rose-300" /> Aggression
                    </span>
                    <span className="font-mono font-semibold text-white">
                      {stats.aggressionIndex}/99
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${accent.barGrad}`}
                      style={{ width: `${stats.aggressionIndex}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-[11px]">
                    <span className="flex items-center gap-1 text-slate-300">
                      <Flame className="h-3 w-3 text-emerald-300" /> Clutch
                    </span>
                    <span className="font-mono font-semibold text-white">
                      {stats.clutchRating}/99
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400"
                      style={{ width: `${stats.clutchRating}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Wrapped-Style Stat Pills */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div className={`rounded-2xl border ${accent.pillBorder} bg-white/[0.035] p-3`}>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Favorite White
                </p>
                <p className="mt-1 truncate font-display text-xs font-semibold text-white sm:text-sm">
                  {stats.favoriteWhiteOpening.name}
                </p>
                <p className="mt-0.5 font-mono text-[10px] text-emerald-300">
                  {stats.favoriteWhiteOpening.winRate}% score ·{" "}
                  {stats.favoriteWhiteOpening.count}g
                </p>
              </div>

              <div className={`rounded-2xl border ${accent.pillBorder} bg-white/[0.035] p-3`}>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Favorite Black
                </p>
                <p className="mt-1 truncate font-display text-xs font-semibold text-white sm:text-sm">
                  {stats.favoriteBlackOpening.name}
                </p>
                <p className="mt-0.5 font-mono text-[10px] text-cyan-300">
                  {stats.favoriteBlackOpening.winRate}% score ·{" "}
                  {stats.favoriteBlackOpening.count}g
                </p>
              </div>

              <div className={`rounded-2xl border ${accent.pillBorder} bg-white/[0.035] p-3`}>
                <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  <Clock className="h-3 w-3" /> Signature Mode
                </p>
                <p className="mt-1 truncate font-display text-xs font-semibold text-white sm:text-sm">
                  {stats.signatureTimeControl.label}
                </p>
                <p className="mt-0.5 font-mono text-[10px] text-violet-300">
                  {stats.signatureTimeControl.count} recent games
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1 text-[11px] text-slate-400">
              <span>Phase Acc: {stats.openingAccuracy.toFixed(0)}% Open · {stats.middlegameAccuracy.toFixed(0)}% Mid · {stats.endgameAccuracy.toFixed(0)}% End</span>
              <span className="inline-flex items-center gap-1 text-cyan-300">
                <RefreshCw className="h-3 w-3" /> Flip card
              </span>
            </div>
          </div>
        </div>

        {/* BACK FACE */}
        <div
          style={{ transform: "rotateY(180deg)" }}
          className="backface-hidden glass-card absolute inset-0 flex flex-col justify-between overflow-hidden rounded-3xl p-6 sm:p-7"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                  Season Breakdown
                </p>
                <h3 className="font-display text-xl font-bold text-white">
                  {report.personaTitle} · Summary
                </h3>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] text-cyan-300">
                <RefreshCw className="h-3 w-3" /> Front
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-emerald-400/20 bg-emerald-500/8 p-3.5">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                  <Award className="h-3.5 w-3.5" /> Top Edge
                </p>
                <ul className="mt-2 space-y-1.5 text-xs text-slate-200">
                  {report.strengths.slice(0, 3).map((s) => (
                    <li key={s.title} className="flex items-start gap-1.5">
                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                      <span>
                        <strong className="text-white">{s.title}</strong> ({s.metric})
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-2xl border border-rose-400/20 bg-rose-500/8 p-3.5">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-rose-300">
                  <Shield className="h-3.5 w-3.5" /> Key Leaks
                </p>
                <ul className="mt-2 space-y-1.5 text-xs text-slate-200">
                  {report.leaks.slice(0, 3).map((l) => (
                    <li key={l.title} className="flex items-start gap-1.5">
                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400" />
                      <span>
                        <strong className="text-white">{l.title}</strong> ({l.metric})
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="rounded-2xl border border-violet-400/25 bg-violet-500/10 p-4">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-violet-200">
                <Target className="h-3.5 w-3.5" /> Coach&apos;s #1 Focus
              </p>
              <p className="mt-1.5 text-sm font-semibold text-white">
                {report.gameplan[0]?.focus}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                {report.gameplan[0]?.drill}
              </p>
            </div>
          </div>

          <p className="border-t border-white/10 pt-3 text-xs italic text-slate-300">
            &ldquo;{report.coachNote}&rdquo;
          </p>
        </div>
      </motion.div>
    </div>
  );
}

/* Flat off-screen social poster specifically built for html-to-image PNG capture (no backdrop-filter or 3D transforms) */
export const ExportWrappedPoster = forwardRef<
  HTMLDivElement,
  {
    profile: ChessProfile;
    stats: WrappedStats;
    report: CoachingReport;
  }
>(function ExportWrappedPoster({ profile, stats, report }, ref) {
  const accent = ACCENT_MAP[report.personaAccent] ?? ACCENT_MAP["violet-cyan"];

  return (
    <div
      ref={ref}
      style={{
        width: 760,
        backgroundColor: "#070912",
        backgroundImage:
          "radial-gradient(circle at 12% 10%, rgba(139, 92, 246, 0.34), transparent 52%), radial-gradient(circle at 88% 15%, rgba(6, 182, 212, 0.26), transparent 48%), radial-gradient(circle at 50% 92%, rgba(16, 185, 129, 0.24), transparent 54%)",
      }}
      className="rounded-[28px] border border-white/15 p-8 font-sans text-slate-100"
    >
      {/* Header Row */}
      <div className="flex items-center justify-between border-b border-white/10 pb-5">
        <div className="flex items-center gap-4">
          <PlayerAvatar
            avatarUrl={profile.avatarUrl}
            username={profile.username}
            sizeClass="h-16 w-16"
          />
          <div>
            <div className="flex items-center gap-2">
              {profile.title && (
                <span className="rounded bg-amber-400/20 px-2 py-0.5 font-mono text-xs font-bold text-amber-300 border border-amber-400/30">
                  {profile.title}
                </span>
              )}
              <h2 className="font-display text-2xl font-bold text-white">
                {profile.displayName}
              </h2>
            </div>
            <p className="font-mono text-xs text-slate-300 mt-0.5">
              @{profile.username}
              {stats.topRating
                ? ` · ${stats.topRating.label} ${stats.topRating.rating}`
                : ""}{" "}
              · {stats.signatureTimeControl.label}
            </p>
          </div>
        </div>

        <div className="text-right">
          {stats.isPremium ? (
            <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/45 bg-gradient-to-r from-amber-400/20 to-[#1baca6]/25 px-3 py-1 font-mono text-xs font-bold uppercase tracking-wider text-amber-200">
              <Crown className="h-3.5 w-3.5 text-amber-300" /> PREMIUM Wrapped
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold text-emerald-300">
              <Crown className="h-3.5 w-3.5" /> Chess Wrapped
            </div>
          )}
          <p className="mt-1.5 font-mono text-[11px] text-slate-400">
            {stats.deepInsights
              ? stats.deepInsights.windowLabel
              : `${stats.scannedCount} Games`}{" "}
            · Stockfish 19
          </p>
        </div>
      </div>

      {/* Persona + Metrics */}
      <div className="mt-5 grid grid-cols-12 gap-4">
        <div className="col-span-7 rounded-2xl border border-white/12 bg-[#111527] p-5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r ${accent.badgeBg} px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-950`}
          >
            <Sparkles className="h-3 w-3" /> Playstyle Persona
          </span>
          <h3 className="mt-2.5 font-display text-3xl font-bold text-white">
            {report.personaTitle}
          </h3>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
            {report.personaTagline}
          </p>
        </div>

        <div className="col-span-5 flex items-center justify-between rounded-2xl border border-white/12 bg-[#111527] p-4">
          <AccuracyRing
            accuracy={stats.overallAccuracy}
            strokeColor={accent.ringStroke}
          />
          <div className="space-y-1.5 text-right">
            <p className="font-mono text-sm font-bold text-white">
              <span className="text-emerald-300">{stats.scannedRecord.win}W</span>{" "}
              · <span className="text-slate-300">{stats.scannedRecord.draw}D</span>{" "}
              · <span className="text-rose-300">{stats.scannedRecord.loss}L</span>
            </p>
            <p className="font-mono text-xs text-slate-300">
              Aggression {stats.aggressionIndex}/99
            </p>
            <p className="font-mono text-xs text-cyan-300">
              Clutch {stats.clutchRating}/99
            </p>
            <p className="font-mono text-xs text-cyan-300">
              {stats.counts.brilliant}{" "}
              {stats.counts.brilliant === 1 ? "Brilliant" : "Brilliants"}
            </p>
          </div>
        </div>
      </div>

      {/* Stat Pills */}
      <div className="mt-4 grid grid-cols-3 gap-3">
        <div className="rounded-xl border border-white/12 bg-[#101425] p-3">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Favorite White
          </p>
          <p className="mt-1 truncate font-display text-sm font-bold text-white">
            {stats.favoriteWhiteOpening.name}
          </p>
          <p className="font-mono text-[11px] text-emerald-300">
            {stats.favoriteWhiteOpening.winRate}% win score
          </p>
        </div>
        <div className="rounded-xl border border-white/12 bg-[#101425] p-3">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Favorite Black
          </p>
          <p className="mt-1 truncate font-display text-sm font-bold text-white">
            {stats.favoriteBlackOpening.name}
          </p>
          <p className="font-mono text-[11px] text-cyan-300">
            {stats.favoriteBlackOpening.winRate}% win score
          </p>
        </div>
        <div className="rounded-xl border border-white/12 bg-[#101425] p-3">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Phase Breakdown
          </p>
          <p className="mt-1 font-mono text-xs font-semibold text-white">
            Open {stats.openingAccuracy.toFixed(0)}% · Mid{" "}
            {stats.middlegameAccuracy.toFixed(0)}% · End{" "}
            {stats.endgameAccuracy.toFixed(0)}%
          </p>
          <p className="font-mono text-[11px] text-violet-300">
            {stats.avgCpl} avg centipawn loss
          </p>
        </div>
      </div>

      {/* Strengths & Leaks */}
      <div className="mt-4 grid grid-cols-2 gap-4">
        <div className="rounded-2xl border border-emerald-400/25 bg-[#0c1c1c] p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-300">
            What You Do Right
          </p>
          <ul className="mt-2.5 space-y-2 text-xs text-slate-200">
            {report.strengths.slice(0, 3).map((s) => (
              <li key={s.title}>
                <span className="font-semibold text-white">{s.title}:</span>{" "}
                {s.detail}
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-2xl border border-rose-400/25 bg-[#1d111b] p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-rose-300">
            What You Should Fix
          </p>
          <ul className="mt-2.5 space-y-2 text-xs text-slate-200">
            {report.leaks.slice(0, 3).map((l) => (
              <li key={l.title}>
                <span className="font-semibold text-white">{l.title}:</span>{" "}
                {l.detail}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Footer Coach Note */}
      <div className="mt-4 rounded-2xl border border-violet-400/25 bg-[#14132a] px-5 py-3.5">
        <p className="text-xs font-bold uppercase tracking-wider text-violet-300">
          Coach&apos;s Gameplan · {report.gameplan[0]?.focus}
        </p>
        <p className="mt-1 text-xs leading-relaxed text-slate-200">
          {report.coachNote}
        </p>
      </div>
    </div>
  );
});
