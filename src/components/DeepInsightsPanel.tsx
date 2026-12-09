"use client";

import React from "react";
import { motion } from "framer-motion";
import {
  Activity,
  Award,
  BookOpen,
  Clock,
  Compass,
  Crown,
  Flame,
  Layers,
  Shield,
  ShieldCheck,
  Sparkles,
  Swords,
  Target,
  TrendingUp,
  Trophy,
  Users,
  Zap,
} from "lucide-react";
import type {
  CoachingReport,
  OpeningBreakdownRow,
  OpeningRecommendation,
  WrappedStats,
} from "@/types/chess";

interface DeepInsightsPanelProps {
  stats: WrappedStats;
  report: CoachingReport;
}

function formatShortDate(unixSeconds: number): string {
  try {
    return new Date(unixSeconds * 1000).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
    });
  } catch {
    return "";
  }
}

function OpeningTable({
  title,
  accentClass,
  rows,
}: {
  title: string;
  accentClass: string;
  rows: OpeningBreakdownRow[];
}) {
  return (
    <div className="glass-panel rounded-3xl p-5">
      <h4 className={`font-display text-sm font-bold ${accentClass}`}>
        {title}
      </h4>
      {rows.length === 0 ? (
        <p className="mt-3 text-xs text-slate-400">
          No games recorded with this color in the scanned window.
        </p>
      ) : (
        <div className="mt-3 space-y-2">
          {rows.map((row) => (
            <div
              key={row.name}
              className="rounded-2xl border border-white/[0.07] bg-white/[0.03] px-3 py-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-display text-xs font-semibold text-white">
                  {row.name}
                </span>
                <span className="shrink-0 font-mono text-[11px] font-bold text-cyan-300">
                  {row.winRate}% score
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between gap-2 font-mono text-[10px] text-slate-400">
                <span>
                  {row.games}g ·{" "}
                  <span className="text-emerald-300">{row.win}W</span>-
                  <span>{row.draw}D</span>-
                  <span className="text-rose-300">{row.loss}L</span>
                </span>
                <span>{row.avgAccuracy.toFixed(1)}% acc</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function RecommendationColumn({
  title,
  accentClass,
  items,
}: {
  title: string;
  accentClass: string;
  items: OpeningRecommendation[];
}) {
  return (
    <div className="glass-panel rounded-3xl p-5">
      <div className="flex items-center gap-2">
        <BookOpen className={`h-4 w-4 ${accentClass}`} />
        <h4 className={`font-display text-sm font-bold ${accentClass}`}>
          {title}
        </h4>
      </div>
      <div className="mt-3 space-y-3">
        {items.map((rec) => (
          <div
            key={`${rec.color}-${rec.name}`}
            className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-200">
                  {rec.eco}
                </span>
                <span className="font-display text-sm font-bold text-white">
                  {rec.name}
                </span>
              </div>
              <span className="rounded-full border border-cyan-400/40 bg-gradient-to-r from-cyan-500/15 to-teal-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-cyan-200">
                {rec.styleTag}
              </span>
            </div>

            <p className="mt-1.5 font-mono text-[11px] text-amber-200/90">
              {rec.movesPreview}
            </p>

            {rec.replacesOpening && (
              <p className="mt-1.5 inline-block rounded-lg border border-rose-400/30 bg-rose-500/10 px-2 py-0.5 font-mono text-[10px] text-rose-200">
                Upgrade over: {rec.replacesOpening}
              </p>
            )}

            <p className="mt-2 text-xs leading-relaxed text-slate-300">
              {rec.fitReason}
            </p>
            <p className="mt-1.5 font-mono text-[10px] text-emerald-300/90">
              Goal: {rec.targetOutcome}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

function TerminationBar({
  label,
  checkmate,
  resignation,
  timeout,
  palette,
}: {
  label: string;
  checkmate: number;
  resignation: number;
  timeout: number;
  palette: "win" | "loss";
}) {
  const total = Math.max(1, checkmate + resignation + timeout);
  const cmPct = (checkmate / total) * 100;
  const resPct = (resignation / total) * 100;
  const toPct = (timeout / total) * 100;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-white">{label}</span>
        <span className="font-mono text-[11px] text-slate-400">
          {checkmate + resignation + timeout} decisive
        </span>
      </div>
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-white/10">
        {checkmate > 0 && (
          <div
            style={{ width: `${cmPct}%` }}
            className={palette === "win" ? "bg-emerald-400" : "bg-rose-500"}
            title={`Checkmate: ${checkmate}`}
          />
        )}
        {resignation > 0 && (
          <div
            style={{ width: `${resPct}%` }}
            className={palette === "win" ? "bg-cyan-400" : "bg-orange-400"}
            title={`Resignation: ${resignation}`}
          />
        )}
        {timeout > 0 && (
          <div
            style={{ width: `${toPct}%` }}
            className={palette === "win" ? "bg-amber-400" : "bg-slate-400"}
            title={`On time: ${timeout}`}
          />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3 font-mono text-[10px] text-slate-300">
        <span className="flex items-center gap-1">
          <span
            className={`h-2 w-2 rounded-full ${
              palette === "win" ? "bg-emerald-400" : "bg-rose-500"
            }`}
          />
          Mate {checkmate}
        </span>
        <span className="flex items-center gap-1">
          <span
            className={`h-2 w-2 rounded-full ${
              palette === "win" ? "bg-cyan-400" : "bg-orange-400"
            }`}
          />
          Resign {resignation}
        </span>
        <span className="flex items-center gap-1">
          <span
            className={`h-2 w-2 rounded-full ${
              palette === "win" ? "bg-amber-400" : "bg-slate-400"
            }`}
          />
          Timeout {timeout}
        </span>
      </div>
    </div>
  );
}

export function DeepInsightsPanel({ stats, report }: DeepInsightsPanelProps) {
  const deep = stats.deepInsights;
  if (!deep) return null;

  const trend = deep.accuracyTrend;
  const svgW = 640;
  const svgH = 128;
  const padX = 12;
  const padY = 14;

  const trendPts = trend.map((pt, idx) => {
    const x =
      trend.length <= 1
        ? svgW / 2
        : padX + (idx / (trend.length - 1)) * (svgW - padX * 2);
    const clampedRoll = Math.max(40, Math.min(100, pt.rollingAvg));
    const clampedRaw = Math.max(40, Math.min(100, pt.accuracy));
    const yRoll =
      svgH - padY - ((clampedRoll - 40) / 60) * (svgH - padY * 2);
    const yRaw =
      svgH - padY - ((clampedRaw - 40) / 60) * (svgH - padY * 2);
    return { x, yRoll, yRaw, pt };
  });

  const rollingPath = trendPts
    .map(
      (p, i) =>
        `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.yRoll.toFixed(1)}`
    )
    .join(" ");

  // Rating trajectory SVG calculation
  const ratingSeries = deep.ratingTrajectory ?? [];
  const ratingMin = ratingSeries.length
    ? Math.min(...ratingSeries.map((r) => r.rating))
    : 0;
  const ratingMax = ratingSeries.length
    ? Math.max(...ratingSeries.map((r) => r.rating))
    : 0;
  const ratingSpan = Math.max(20, ratingMax - ratingMin);
  const ratingLow = ratingMin - Math.round(ratingSpan * 0.15);
  const ratingHigh = ratingMax + Math.round(ratingSpan * 0.15);
  const ratingPts = ratingSeries.map((r, idx) => {
    const x =
      ratingSeries.length <= 1
        ? svgW / 2
        : padX + (idx / (ratingSeries.length - 1)) * (svgW - padX * 2);
    const y =
      svgH -
      padY -
      ((r.rating - ratingLow) / Math.max(1, ratingHigh - ratingLow)) *
        (svgH - padY * 2);
    return { x, y, r };
  });
  const ratingPath = ratingPts
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");
  const ratingDelta =
    ratingSeries.length >= 2
      ? ratingSeries[ratingSeries.length - 1].rating - ratingSeries[0].rating
      : 0;

  const activeHours = deep.timeOfDayPerformance.filter((b) => b.games > 0);
  const bestHourBucket =
    [...activeHours].sort((a, b) => {
      if (b.winRate !== a.winRate) return b.winRate - a.winRate;
      return b.accuracy - a.accuracy;
    })[0]?.bucket ?? null;

  const tiltBad =
    deep.tiltIndicator.verdict.toLowerCase().includes("tilt");

  const mq = deep.moveQualityCounts;
  const mqTotal = mq
    ? Math.max(
        1,
        mq.brilliant +
          mq.great +
          mq.best +
          mq.good +
          mq.inaccuracy +
          mq.mistake +
          mq.missedWin +
          mq.blunder
      )
    : 0;

  const mqSegments = mq
    ? [
        { key: "Brilliant !!", count: mq.brilliant, color: "bg-cyan-400", text: "text-cyan-300" },
        { key: "Great !", count: mq.great, color: "bg-sky-400", text: "text-sky-300" },
        { key: "Best", count: mq.best, color: "bg-emerald-400", text: "text-emerald-300" },
        { key: "Good", count: mq.good, color: "bg-lime-400/75", text: "text-lime-200" },
        { key: "Inaccuracy", count: mq.inaccuracy, color: "bg-amber-300", text: "text-amber-200" },
        { key: "Mistake", count: mq.mistake, color: "bg-orange-400", text: "text-orange-300" },
        { key: "Missed Win", count: mq.missedWin, color: "bg-fuchsia-400", text: "text-fuchsia-300" },
        { key: "Blunder", count: mq.blunder, color: "bg-rose-500", text: "text-rose-300" },
      ]
    : [];

  const whiteRecs = (deep.openingRecommendations ?? []).filter(
    (r) => r.color === "white"
  );
  const blackRecs = (deep.openingRecommendations ?? []).filter(
    (r) => r.color === "black"
  );

  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay: 0.16 }}
      className="mt-7 space-y-5"
    >
      {/* PREMIUM Report Header + Executive Verdict + Section Jumps */}
      <div
        id="deep-overview"
        className="glass-card relative overflow-hidden rounded-3xl border border-amber-400/30 p-5 sm:p-6"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-gradient-to-br from-amber-400/20 via-[#1baca6]/20 to-violet-500/15 blur-3xl"
        />
        <div className="relative z-10 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/45 bg-gradient-to-r from-amber-400/20 to-[#1baca6]/20 px-3 py-1 font-mono text-[11px] font-bold text-amber-200">
                <Crown className="h-3.5 w-3.5 text-amber-300" />
                PREMIUM DEEP REPORT
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-cyan-500/12 px-3 py-1 font-mono text-[11px] font-semibold text-cyan-200">
                <Sparkles className="h-3.5 w-3.5" />
                {deep.windowLabel} · Multi-PV {deep.multiPvCount} · Depth{" "}
                {deep.pass2Depth}
              </span>
            </div>
            <span className="font-mono text-xs text-slate-300">
              {stats.totalMovesEvaluated} moves analyzed · Avg {deep.avgGameLength}{" "}
              moves/game
            </span>
          </div>

          {report.deepVerdict && (
            <p className="text-sm leading-relaxed text-slate-200 sm:text-base">
              {report.deepVerdict}
            </p>
          )}

          {/* Quick jump links */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1 font-mono text-[11px]">
            {[
              { href: "#deep-charts", label: "Charts" },
              { href: "#deep-phases-pieces", label: "Phases & Pieces" },
              { href: "#deep-openings", label: "Repertoire & Lab" },
              { href: "#deep-tips", label: "Pro Tips" },
            ].map((j) => (
              <a
                key={j.href}
                href={j.href}
                className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-slate-300 transition hover:border-cyan-400/40 hover:text-white"
              >
                {j.label}
              </a>
            ))}
          </div>
        </div>
      </div>

      {/* Charts Row: Accuracy Trend + Rating Trajectory */}
      <div id="deep-charts" className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {trend.length > 1 && (
          <div className="glass-panel rounded-3xl p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-cyan-300" />
                <h3 className="font-display text-sm font-bold text-white sm:text-base">
                  Accuracy &amp; 5-Game Form Trend
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                <span className="rounded-full border border-emerald-400/30 bg-emerald-500/12 px-2 py-0.5 text-emerald-300">
                  Best Streak: {deep.winStreakBest}W
                </span>
                <span className="rounded-full border border-rose-400/30 bg-rose-500/12 px-2 py-0.5 text-rose-300">
                  Worst Slide: {deep.lossStreakWorst}L
                </span>
              </div>
            </div>

            <div className="mt-3.5 rounded-2xl border border-white/[0.08] bg-[#070a14]/80 p-3">
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                className="h-32 w-full overflow-visible"
                aria-label="Chronological accuracy and rolling form trend"
              >
                {[50, 70, 90].map((val) => {
                  const y =
                    svgH - padY - ((val - 40) / 60) * (svgH - padY * 2);
                  return (
                    <g key={val}>
                      <line
                        x1={padX}
                        y1={y}
                        x2={svgW - padX}
                        y2={y}
                        stroke="rgba(255,255,255,0.08)"
                        strokeDasharray="3 4"
                      />
                      <text
                        x={2}
                        y={y + 3}
                        fill="rgba(148,163,184,0.65)"
                        fontSize="9"
                        fontFamily="monospace"
                      >
                        {val}%
                      </text>
                    </g>
                  );
                })}

                <path
                  d={rollingPath}
                  fill="none"
                  stroke="#22d3ee"
                  strokeWidth="2.4"
                  strokeLinejoin="round"
                />

                {trendPts.map((p) => {
                  const fill =
                    p.pt.result === "win"
                      ? "#34d399"
                      : p.pt.result === "loss"
                      ? "#fb7185"
                      : "#94a3b8";
                  return (
                    <circle
                      key={p.pt.index}
                      cx={p.x}
                      cy={p.yRaw}
                      r={trend.length > 80 ? "2.4" : "3.2"}
                      fill={fill}
                      opacity="0.85"
                    >
                      <title>
                        {`#${p.pt.index} vs ${p.pt.opponent}: ${p.pt.result.toUpperCase()} (${p.pt.accuracy.toFixed(
                          1
                        )}% acc, 5g avg ${p.pt.rollingAvg.toFixed(1)}%)`}
                      </title>
                    </circle>
                  );
                })}
              </svg>

              <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-slate-400">
                <span>{formatShortDate(trend[0].endTime)}</span>
                <span className="flex items-center gap-3">
                  <span className="flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-emerald-400" /> Win
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-rose-400" /> Loss
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="h-0.5 w-3 bg-cyan-400" /> 5g Avg
                  </span>
                </span>
                <span>{formatShortDate(trend[trend.length - 1].endTime)}</span>
              </div>
            </div>
          </div>
        )}

        {ratingSeries.length > 1 && (
          <div className="glass-panel rounded-3xl p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-amber-300" />
                <h3 className="font-display text-sm font-bold text-white sm:text-base">
                  Rating Trajectory Across Scanned Window
                </h3>
              </div>
              <div className="flex items-center gap-1.5 font-mono text-[10px]">
                <span className="rounded-full border border-white/15 bg-white/[0.04] px-2 py-0.5 text-slate-200">
                  Peak: {ratingMax}
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 ${
                    ratingDelta >= 0
                      ? "border-emerald-400/35 bg-emerald-500/12 text-emerald-300"
                      : "border-rose-400/35 bg-rose-500/12 text-rose-300"
                  }`}
                >
                  {ratingDelta >= 0 ? `+${ratingDelta}` : ratingDelta} net
                </span>
              </div>
            </div>

            <div className="mt-3.5 rounded-2xl border border-white/[0.08] bg-[#070a14]/80 p-3">
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                className="h-32 w-full overflow-visible"
                aria-label="Chronological rating trajectory"
              >
                {[ratingMin, Math.round((ratingMin + ratingMax) / 2), ratingMax].map(
                  (val, i) => {
                    const y =
                      svgH -
                      padY -
                      ((val - ratingLow) / Math.max(1, ratingHigh - ratingLow)) *
                        (svgH - padY * 2);
                    return (
                      <g key={`${val}-${i}`}>
                        <line
                          x1={padX}
                          y1={y}
                          x2={svgW - padX}
                          y2={y}
                          stroke="rgba(255,255,255,0.08)"
                          strokeDasharray="3 4"
                        />
                        <text
                          x={2}
                          y={y + 3}
                          fill="rgba(251,191,36,0.72)"
                          fontSize="9"
                          fontFamily="monospace"
                        >
                          {val}
                        </text>
                      </g>
                    );
                  }
                )}
                <path
                  d={ratingPath}
                  fill="none"
                  stroke="#fbbf24"
                  strokeWidth="2.4"
                  strokeLinejoin="round"
                />
                {ratingPts.map((p) => (
                  <circle
                    key={p.r.index}
                    cx={p.x}
                    cy={p.y}
                    r={ratingPts.length > 80 ? "2.1" : "3"}
                    fill="#fde68a"
                    opacity="0.85"
                  >
                    <title>
                      {`#${p.r.index} (${p.r.timeClass}): ${p.r.rating} (${p.r.result.toUpperCase()})`}
                    </title>
                  </circle>
                ))}
              </svg>

              <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-slate-400">
                <span>Start: {ratingSeries[0].rating}</span>
                <span>Range: {ratingMin} – {ratingMax}</span>
                <span>Latest: {ratingSeries[ratingSeries.length - 1].rating}</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Move Quality Distribution Spectrum */}
      {mq && mqTotal > 0 && (
        <div className="glass-panel rounded-3xl p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-[#45e4dd]" />
              <h3 className="font-display text-sm font-bold text-white sm:text-base">
                Move Quality Spectrum ({mqTotal} classified moves)
              </h3>
            </div>
            <span className="font-mono text-[11px] text-slate-400">
              Clean rate:{" "}
              <strong className="text-emerald-300">
                {Math.round(
                  ((mq.brilliant + mq.great + mq.best + mq.good) / mqTotal) * 100
                )}
                %
              </strong>
            </span>
          </div>

          <div className="mt-3.5 flex h-3.5 w-full overflow-hidden rounded-full bg-white/10">
            {mqSegments.map((seg) =>
              seg.count > 0 ? (
                <div
                  key={seg.key}
                  style={{ width: `${(seg.count / mqTotal) * 100}%` }}
                  className={seg.color}
                  title={`${seg.key}: ${seg.count} (${Math.round(
                    (seg.count / mqTotal) * 100
                  )}%)`}
                />
              ) : null
            )}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
            {mqSegments.map((seg) => (
              <div
                key={seg.key}
                className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-2.5 py-2"
              >
                <div className="flex items-center gap-1.5 text-[10px] text-slate-300">
                  <span className={`h-2 w-2 rounded-full ${seg.color}`} />
                  <span className="truncate">{seg.key}</span>
                </div>
                <p className={`mt-1 font-mono text-sm font-bold ${seg.text}`}>
                  {seg.count}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Phase Breakdown + Piece Mastery + Castling Impact */}
      <div
        id="deep-phases-pieces"
        className="grid grid-cols-1 gap-4 lg:grid-cols-12"
      >
        {/* Phase Breakdown + First Blunder Move Timing */}
        {deep.phaseBreakdown && (
          <div className="glass-panel flex flex-col justify-between rounded-3xl p-5 lg:col-span-4">
            <div>
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-cyan-300" />
                <h4 className="font-display text-sm font-bold text-white">
                  Phase Precision &amp; First Slip
                </h4>
              </div>

              <div className="mt-4 space-y-3">
                {(
                  [
                    {
                      label: "Opening (≤m10)",
                      data: deep.phaseBreakdown.opening,
                      bar: "bg-cyan-400",
                    },
                    {
                      label: "Middlegame (m11–29)",
                      data: deep.phaseBreakdown.middlegame,
                      bar: "bg-violet-400",
                    },
                    {
                      label: "Endgame (m30+)",
                      data: deep.phaseBreakdown.endgame,
                      bar: "bg-emerald-400",
                    },
                  ] as const
                ).map((phase) => (
                  <div
                    key={phase.label}
                    className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-white">
                        {phase.label}
                      </span>
                      <span className="font-mono font-bold text-cyan-200">
                        {phase.data.accuracy.toFixed(1)}%
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
                      <div
                        className={`h-full rounded-full ${phase.bar}`}
                        style={{ width: `${Math.min(100, phase.data.accuracy)}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-slate-400">
                      <span>{phase.data.avgCpl} avg CPL</span>
                      <span className="text-rose-300">
                        {phase.data.blunderShare}% of blunders
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {deep.firstBlunderAvgMove && (
              <div className="mt-4 grid grid-cols-2 gap-2 border-t border-white/10 pt-3">
                <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-2.5">
                  <p className="text-[10px] uppercase tracking-wider text-slate-400">
                    Your 1st Slip
                  </p>
                  <p className="mt-0.5 font-mono text-sm font-bold text-rose-300">
                    {deep.firstBlunderAvgMove.user !== null
                      ? `Move ${deep.firstBlunderAvgMove.user}`
                      : "Rare"}
                  </p>
                </div>
                <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-2.5">
                  <p className="text-[10px] uppercase tracking-wider text-slate-400">
                    Opp 1st Slip
                  </p>
                  <p className="mt-0.5 font-mono text-sm font-bold text-emerald-300">
                    {deep.firstBlunderAvgMove.opponent !== null
                      ? `Move ${deep.firstBlunderAvgMove.opponent}`
                      : "Rare"}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Piece Mastery Matrix */}
        {deep.pieceStats && deep.pieceStats.length > 0 && (
          <div className="glass-panel rounded-3xl p-5 lg:col-span-5">
            <div className="flex items-center gap-2">
              <Compass className="h-4 w-4 text-amber-300" />
              <h4 className="font-display text-sm font-bold text-white">
                Piece-by-Piece Accuracy
              </h4>
            </div>
            <div className="mt-3 space-y-2">
              {deep.pieceStats.map((row) => (
                <div
                  key={row.piece}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.03] px-3 py-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/[0.06] font-mono text-xs font-bold text-white">
                      {row.piece}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white">
                        {row.label}
                      </p>
                      <p className="font-mono text-[10px] text-slate-400">
                        {row.moves} moves · {row.avgCpl} CPL
                      </p>
                    </div>
                  </div>
                  <div className="text-right font-mono">
                    <p className="text-xs font-bold text-cyan-200">
                      {row.accuracy.toFixed(1)}%
                    </p>
                    <p className="text-[10px]">
                      <span className="text-cyan-300">
                        {row.greatOrBrilliant} !/!!
                      </span>{" "}
                      · <span className="text-rose-300">{row.blunders} ??</span>
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Castling Impact */}
        {deep.castlingStats && deep.castlingStats.length > 0 && (
          <div className="glass-panel flex flex-col justify-between rounded-3xl p-5 lg:col-span-3">
            <div>
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-emerald-300" />
                <h4 className="font-display text-sm font-bold text-white">
                  King Safety &amp; Castling
                </h4>
              </div>
              <div className="mt-3.5 space-y-2.5">
                {deep.castlingStats.map((c) => (
                  <div
                    key={c.label}
                    className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-white">{c.label}</span>
                      <span className="font-mono text-[10px] text-slate-400">
                        {c.games}g
                      </span>
                    </div>
                    <div className="mt-1 flex items-baseline justify-between">
                      <span className="font-mono text-base font-bold text-emerald-300">
                        {c.winRate}% win
                      </span>
                      <span className="font-mono text-[11px] text-slate-300">
                        {c.accuracy.toFixed(1)}% acc
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
                      <div
                        className={`h-full rounded-full ${
                          c.label === "Uncastled"
                            ? "bg-amber-400"
                            : "bg-emerald-400"
                        }`}
                        style={{ width: `${c.winRate}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <p className="mt-3 border-t border-white/10 pt-2.5 text-[11px] leading-relaxed text-slate-400">
              Tracks how castling kingside, queenside, or leaving your king in the
              center affects your win rate.
            </p>
          </div>
        )}
      </div>

      {/* Row: Color Split & Conversion | Tilt Indicator | How Games End */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="glass-panel flex flex-col justify-between rounded-3xl p-5">
          <div>
            <div className="flex items-center gap-2">
              <Swords className="h-4 w-4 text-violet-300" />
              <h4 className="font-display text-sm font-bold text-white">
                Color Split &amp; Closing Power
              </h4>
            </div>

            <div className="mt-4 space-y-3">
              {[
                {
                  label: "White",
                  stat: deep.whiteColorStats,
                  bar: "from-slate-100 to-cyan-300",
                },
                {
                  label: "Black",
                  stat: deep.blackColorStats,
                  bar: "from-violet-400 to-indigo-400",
                },
              ].map((c) => (
                <div key={c.label}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-200">
                      {c.label} ({c.stat.games}g)
                    </span>
                    <span className="font-mono text-white">
                      {c.stat.winRate}% win · {c.stat.accuracy.toFixed(1)}% acc
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${c.bar}`}
                      style={{ width: `${c.stat.winRate}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2.5 border-t border-white/10 pt-4">
            <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3">
              <p className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-400">
                <Trophy className="h-3 w-3 text-emerald-300" /> +3.0 Conv.
              </p>
              <p className="mt-1 font-mono text-lg font-bold text-emerald-300">
                {deep.conversionRate !== null ? `${deep.conversionRate}%` : "N/A"}
              </p>
            </div>
            <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3">
              <p className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-400">
                <ShieldCheck className="h-3 w-3 text-cyan-300" /> Save Rate
              </p>
              <p className="mt-1 font-mono text-lg font-bold text-cyan-300">
                {deep.survivalRate !== null ? `${deep.survivalRate}%` : "N/A"}
              </p>
            </div>
          </div>
        </div>

        {/* Momentum & Tilt Indicator */}
        <div className="glass-panel flex flex-col justify-between rounded-3xl p-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-amber-300" />
                <h4 className="font-display text-sm font-bold text-white">
                  Momentum &amp; Tilt Radar
                </h4>
              </div>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                  tiltBad
                    ? "border-rose-400/35 bg-rose-500/15 text-rose-300"
                    : "border-emerald-400/35 bg-emerald-500/15 text-emerald-300"
                }`}
              >
                {deep.tiltIndicator.verdict}
              </span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                  After a Win
                </p>
                <p className="mt-1.5 font-mono text-xl font-bold text-white">
                  {deep.tiltIndicator.afterWinWinRate !== null
                    ? `${deep.tiltIndicator.afterWinWinRate}%`
                    : "—"}
                </p>
                <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                  {deep.tiltIndicator.afterWinAccuracy !== null
                    ? `${deep.tiltIndicator.afterWinAccuracy.toFixed(1)}% acc`
                    : "Need more pairs"}{" "}
                  · {deep.tiltIndicator.sessionPairsAfterWin}g
                </p>
              </div>

              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-rose-300">
                  After a Loss
                </p>
                <p className="mt-1.5 font-mono text-xl font-bold text-white">
                  {deep.tiltIndicator.afterLossWinRate !== null
                    ? `${deep.tiltIndicator.afterLossWinRate}%`
                    : "—"}
                </p>
                <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                  {deep.tiltIndicator.afterLossAccuracy !== null
                    ? `${deep.tiltIndicator.afterLossAccuracy.toFixed(1)}% acc`
                    : "Need more pairs"}{" "}
                  · {deep.tiltIndicator.sessionPairsAfterLoss}g
                </p>
              </div>
            </div>
          </div>

          <p className="mt-4 border-t border-white/10 pt-3 text-xs leading-relaxed text-slate-400">
            Compares back-to-back games played within 2 hours of each other to
            detect rematch tilt vs. recovery resilience.
          </p>
        </div>

        {/* How Games End */}
        <div className="glass-panel flex flex-col justify-between rounded-3xl p-5">
          <div>
            <div className="flex items-center gap-2">
              <Target className="h-4 w-4 text-emerald-300" />
              <h4 className="font-display text-sm font-bold text-white">
                How Games End
              </h4>
            </div>
            <div className="mt-4 space-y-4">
              <TerminationBar
                label="Your Wins"
                checkmate={deep.terminationBreakdown.winsByCheckmate}
                resignation={deep.terminationBreakdown.winsByResignation}
                timeout={deep.terminationBreakdown.winsByTimeout}
                palette="win"
              />
              <TerminationBar
                label="Your Losses"
                checkmate={deep.terminationBreakdown.lossesByCheckmate}
                resignation={deep.terminationBreakdown.lossesByResignation}
                timeout={deep.terminationBreakdown.lossesByTimeout}
                palette="loss"
              />
            </div>
          </div>
          <p className="mt-4 border-t border-white/10 pt-3 font-mono text-[11px] text-slate-400">
            Average game duration: {deep.avgGameLength} moves
          </p>
        </div>
      </div>

      {/* Repertoire & Opening Lab */}
      <div id="deep-openings" className="space-y-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <OpeningTable
            title="Top White Repertoire"
            accentClass="text-emerald-300"
            rows={deep.whiteOpenings}
          />
          <OpeningTable
            title="Top Black Repertoire"
            accentClass="text-cyan-300"
            rows={deep.blackOpenings}
          />
        </div>

        {(whiteRecs.length > 0 || blackRecs.length > 0) && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {whiteRecs.length > 0 && (
              <RecommendationColumn
                title="Opening Lab · Recommended for White"
                accentClass="text-[#6ef3ed]"
                items={whiteRecs}
              />
            )}
            {blackRecs.length > 0 && (
              <RecommendationColumn
                title="Opening Lab · Recommended for Black"
                accentClass="text-amber-300"
                items={blackRecs}
              />
            )}
          </div>
        )}
      </div>

      {/* Tailored Pro Tips & Drills */}
      {deep.actionableTips && deep.actionableTips.length > 0 && (
        <div id="deep-tips" className="glass-panel rounded-3xl p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-amber-300" />
              <h3 className="font-display text-base font-bold text-white">
                Actionable Pro Tips From Your Games
              </h3>
            </div>
            <span className="font-mono text-[11px] text-slate-400">
              Ranked by immediate Elo impact
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {deep.actionableTips.map((tip) => (
              <div
                key={tip.id}
                className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-full border border-white/12 bg-white/[0.05] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-slate-200">
                      {tip.category}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                        tip.priority === "High"
                          ? "border border-rose-400/35 bg-rose-500/15 text-rose-200"
                          : "border border-cyan-400/35 bg-cyan-500/12 text-cyan-200"
                      }`}
                    >
                      {tip.priority} Priority
                    </span>
                  </div>

                  <h4 className="mt-2 font-display text-sm font-bold text-white">
                    {tip.title}
                  </h4>
                  <p className="mt-0.5 font-mono text-[11px] text-cyan-300">
                    {tip.metricBadge}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-slate-300">
                    {tip.action}
                  </p>
                </div>

                <p className="mt-3 rounded-xl border border-cyan-400/25 bg-gradient-to-r from-cyan-500/[0.08] to-teal-500/[0.08] px-3 py-2 text-[11px] text-cyan-100">
                  <strong className="text-white">Drill:</strong> {tip.targetDrill}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Peak Hours & Recurring Rivals */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div
          className={`glass-panel rounded-3xl p-5 ${
            deep.topRivals.length > 0 ? "lg:col-span-6" : "lg:col-span-12"
          }`}
        >
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-cyan-300" />
            <h4 className="font-display text-sm font-bold text-white">
              Performance by Time of Day
            </h4>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-2">
            {deep.timeOfDayPerformance.map((slot) => {
              const isPeak = bestHourBucket === slot.bucket && slot.games > 0;
              return (
                <div
                  key={slot.bucket}
                  className={`rounded-2xl border p-3 ${
                    isPeak
                      ? "border-emerald-400/40 bg-emerald-500/10"
                      : "border-white/[0.08] bg-white/[0.03]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display text-xs font-semibold text-white">
                      {slot.bucket}
                    </span>
                    {isPeak && (
                      <Flame className="h-3.5 w-3.5 text-emerald-300" />
                    )}
                  </div>
                  {slot.games > 0 ? (
                    <>
                      <p className="mt-1 font-mono text-sm font-bold text-cyan-300">
                        {slot.winRate}% win
                      </p>
                      <p className="font-mono text-[10px] text-slate-400">
                        {slot.games}g · {slot.accuracy.toFixed(1)}% acc
                      </p>
                    </>
                  ) : (
                    <p className="mt-1 text-[11px] text-slate-500">No games</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {deep.topRivals.length > 0 && (
          <div className="glass-panel rounded-3xl p-5 lg:col-span-6">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-violet-300" />
              <h4 className="font-display text-sm font-bold text-white">
                Recurring Opponents &amp; Head-to-Head
              </h4>
            </div>
            <div className="mt-3 space-y-2.5">
              {deep.topRivals.map((rival) => {
                const winW = (rival.win / rival.games) * 100;
                const drawW = (rival.draw / rival.games) * 100;
                const lossW = (rival.loss / rival.games) * 100;
                return (
                  <div
                    key={rival.username}
                    className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-display font-semibold text-white">
                        {rival.username}{" "}
                        <span className="font-mono text-[11px] font-normal text-slate-400">
                          (~{rival.avgOpponentRating})
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-slate-300">
                        {rival.games}g ·{" "}
                        <strong className="text-emerald-300">
                          {rival.win}W
                        </strong>
                        -{rival.draw}D-
                        <strong className="text-rose-300">{rival.loss}L</strong>
                      </span>
                    </div>
                    <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-white/10">
                      {winW > 0 && (
                        <div
                          style={{ width: `${winW}%` }}
                          className="bg-emerald-400"
                        />
                      )}
                      {drawW > 0 && (
                        <div
                          style={{ width: `${drawW}%` }}
                          className="bg-slate-400"
                        />
                      )}
                      {lossW > 0 && (
                        <div
                          style={{ width: `${lossW}%` }}
                          className="bg-rose-400"
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </motion.section>
  );
}
