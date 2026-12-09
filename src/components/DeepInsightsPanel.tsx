"use client";

import React from "react";
import { motion } from "framer-motion";
import {
  Activity,
  Clock,
  Flame,
  ShieldCheck,
  Sparkles,
  Swords,
  Target,
  TrendingUp,
  Trophy,
  Users,
} from "lucide-react";
import type { CoachingReport, OpeningBreakdownRow, WrappedStats } from "@/types/chess";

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

  const activeHours = deep.timeOfDayPerformance.filter((b) => b.games > 0);
  const bestHourBucket =
    [...activeHours].sort((a, b) => {
      if (b.winRate !== a.winRate) return b.winRate - a.winRate;
      return b.accuracy - a.accuracy;
    })[0]?.bucket ?? null;

  const tiltBad =
    deep.tiltIndicator.verdict.toLowerCase().includes("tilt");

  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay: 0.16 }}
      className="mt-7 space-y-5"
    >
      {/* Extended Report Header + Executive Verdict */}
      <div className="glass-card relative overflow-hidden rounded-3xl border border-cyan-400/25 p-5 sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-gradient-to-br from-cyan-400/20 via-violet-500/20 to-emerald-400/15 blur-3xl"
        />
        <div className="relative z-10 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-cyan-500/15 px-3 py-1 font-mono text-[11px] font-semibold text-cyan-200">
              <Sparkles className="h-3.5 w-3.5" />
              Extended Deep Report · {deep.windowLabel} · Multi-PV{" "}
              {deep.multiPvCount} · Depth {deep.pass2Depth}
            </span>
            <span className="font-mono text-xs text-slate-300">
              {stats.totalMovesEvaluated} moves analyzed · Avg {deep.avgGameLength} moves/game
            </span>
          </div>

          {report.deepVerdict && (
            <p className="text-sm leading-relaxed text-slate-200 sm:text-base">
              {report.deepVerdict}
            </p>
          )}
        </div>
      </div>

      {/* Accuracy & Form Trend + Streaks */}
      {trend.length > 1 && (
        <div className="glass-panel rounded-3xl p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-cyan-300" />
              <h3 className="font-display text-base font-bold text-white">
                Chronological Accuracy &amp; 5-Game Form Trend
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span className="rounded-full border border-emerald-400/30 bg-emerald-500/12 px-2.5 py-0.5 text-emerald-300">
                Best Streak: {deep.winStreakBest}W
              </span>
              <span className="rounded-full border border-rose-400/30 bg-rose-500/12 px-2.5 py-0.5 text-rose-300">
                Worst Slide: {deep.lossStreakWorst}L
              </span>
            </div>
          </div>

          <div className="mt-4 rounded-2xl border border-white/[0.08] bg-[#070a14]/80 p-3">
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
                    r={trend.length > 80 ? "2.4" : "3.3"}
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
                  <span className="h-0.5 w-3 bg-cyan-400" /> 5-Game Avg
                </span>
              </span>
              <span>{formatShortDate(trend[trend.length - 1].endTime)}</span>
            </div>
          </div>
        </div>
      )}

      {/* Row: Color Split & Conversion | Tilt Indicator | How Games End */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* White vs Black + Conversion/Survival */}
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

      {/* Top White & Black Repertoire */}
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
