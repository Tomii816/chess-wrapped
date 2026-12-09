"use client";

import React, { useEffect, useRef, useState } from "react";
import { toPng } from "html-to-image";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Crown,
  Download,
  RefreshCw,
  Sparkles,
  Target,
} from "lucide-react";
import { DeepInsightsPanel } from "@/components/DeepInsightsPanel";
import {
  ExportWrappedPoster,
  ShareableCard,
} from "@/components/ShareableCard";
import { useSound } from "@/hooks/useSound";
import type {
  ChessProfile,
  CoachingReport,
  WrappedStats,
} from "@/types/chess";

interface WrappedViewProps {
  profile: ChessProfile;
  stats: WrappedStats;
  report: CoachingReport;
  puzzleCount: number;
  brilliantCount?: number;
  onGoToPuzzles: () => void;
  onGoToBrilliants?: () => void;
  onGoToExplorer: () => void;
}

export function WrappedView({
  profile,
  stats,
  report,
  puzzleCount,
  brilliantCount = 0,
  onGoToPuzzles,
  onGoToBrilliants,
  onGoToExplorer,
}: WrappedViewProps) {
  const { playReveal, playSelect } = useSound();
  const [flipped, setFlipped] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState(false);
  const [copied, setCopied] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const posterRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    playReveal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.username]);

  const handleDownloadPng = async () => {
    if (!posterRef.current || exporting) return;
    playSelect();
    setExporting(true);
    setExportError(null);
    try {
      const dataUrl = await toPng(posterRef.current, {
        pixelRatio: 2,
        cacheBust: true,
        backgroundColor: "#070912",
      });
      const link = document.createElement("a");
      link.download = `chess-wrapped-${profile.username}.png`;
      link.href = dataUrl;
      link.click();
      setExported(true);
      setTimeout(() => setExported(false), 2600);
    } catch {
      setExportError(
        "Could not generate PNG in this browser session. Try Copy Summary instead."
      );
    } finally {
      setExporting(false);
    }
  };

  const handleCopySummary = async () => {
    playSelect();
    const lines = [
      `Chess Wrapped · @${profile.username}`,
      `Persona: ${report.personaTitle} — "${report.personaTagline}"`,
      `Accuracy: ${stats.overallAccuracy.toFixed(1)}% (${stats.scannedRecord.win}W-${stats.scannedRecord.draw}D-${stats.scannedRecord.loss}L in ${stats.scannedCount} scanned games)`,
      `White: ${stats.favoriteWhiteOpening.name} (${stats.favoriteWhiteOpening.winRate}%) | Black: ${stats.favoriteBlackOpening.name} (${stats.favoriteBlackOpening.winRate}%)`,
      `Aggression ${stats.aggressionIndex}/99 · Clutch ${stats.clutchRating}/99`,
      `Strengths: ${report.strengths.map((s) => s.title).join(" | ")}`,
      `Coach Focus: ${report.gameplan[0]?.focus} — ${report.gameplan[0]?.drill}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Ignore clipboard failure
    }
  };

  const providerLabel =
    report.provider === "gemini"
      ? "AI Coach · Gemini"
      : report.provider === "openai"
      ? "AI Coach · OpenAI"
      : "Smart Engine Coach";

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
      <div className="grid grid-cols-1 gap-7 lg:grid-cols-12 lg:items-start">
        {/* Left Column: Hero Flip Card + Share Actions */}
        <div className="space-y-4 lg:col-span-5">
          <ShareableCard
            profile={profile}
            stats={stats}
            report={report}
            flipped={flipped}
            onFlipToggle={() => {
              playSelect();
              setFlipped((f) => !f);
            }}
          />

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleDownloadPng}
              disabled={exporting}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-400 via-cyan-400 to-violet-500 px-4 py-3 font-display text-sm font-bold text-slate-950 shadow-lg shadow-cyan-500/20 transition hover:brightness-110 disabled:opacity-60"
            >
              {exported ? (
                <>
                  <Check className="h-4 w-4" /> Saved PNG Card
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" />
                  {exporting ? "Rendering PNG..." : "Download PNG Card"}
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleCopySummary}
              className="glass-pill inline-flex items-center gap-1.5 rounded-2xl px-4 py-3 text-xs font-semibold text-slate-200 transition hover:bg-white/10 hover:text-white"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-300" /> Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-cyan-300" /> Copy
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                playSelect();
                setFlipped((f) => !f);
              }}
              className="glass-pill inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-3 text-xs font-semibold text-slate-200 transition hover:bg-white/10 hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5 text-violet-300" /> Flip
            </button>
          </div>

          {exportError && (
            <p className="text-xs text-rose-300">{exportError}</p>
          )}
        </div>

        {/* Right Column: Strengths, Leaks, Coach's Gameplan & CTAs */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.1 }}
          className="space-y-5 lg:col-span-7"
        >
          {/* Coach Header Banner */}
          <div className="glass-card flex flex-col justify-between gap-4 rounded-3xl p-5 sm:flex-row sm:items-center sm:p-6">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/30 bg-violet-500/15 px-2.5 py-0.5 text-[11px] font-medium text-violet-200">
                  <Sparkles className="h-3 w-3" /> {providerLabel}
                </span>
                {stats.deepInsights && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-cyan-500/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-cyan-200">
                    Extended Deep Scan · Multi-PV{" "}
                    {stats.deepInsights.multiPvCount} · Depth{" "}
                    {stats.deepInsights.pass2Depth}
                  </span>
                )}
              </div>
              <p className="mt-2 text-sm leading-relaxed text-slate-200">
                {report.coachNote}
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                playSelect();
                onGoToPuzzles();
              }}
              className="group shrink-0 inline-flex items-center justify-center gap-2 rounded-2xl border border-emerald-400/35 bg-emerald-500/15 px-4 py-3 font-display text-sm font-bold text-emerald-200 transition hover:bg-emerald-500/25 hover:text-white"
            >
              <span>Replay {puzzleCount} Moments</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </button>
          </div>

          {/* What You Do Right + What You Should Fix */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="glass-panel rounded-3xl border border-emerald-400/20 p-5">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" />
                </div>
                <h3 className="font-display text-base font-bold text-white">
                  What You Do Right
                </h3>
              </div>

              <div className="mt-4 space-y-3">
                {report.strengths.map((item) => (
                  <div
                    key={item.title}
                    className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-display text-sm font-semibold text-white">
                        {item.title}
                      </h4>
                      <span className="shrink-0 rounded-full bg-emerald-400/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                        {item.metric}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                      {item.detail}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="glass-panel rounded-3xl border border-rose-400/20 p-5">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-500/15 text-rose-300">
                  <AlertTriangle className="h-4 w-4" />
                </div>
                <h3 className="font-display text-base font-bold text-white">
                  What You Should Fix
                </h3>
              </div>

              <div className="mt-4 space-y-3">
                {report.leaks.map((item) => (
                  <div
                    key={item.title}
                    className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-display text-sm font-semibold text-white">
                        {item.title}
                      </h4>
                      <span className="shrink-0 rounded-full bg-rose-400/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-rose-300">
                        {item.metric}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                      {item.detail}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Coach's Gameplan */}
          <div className="glass-panel rounded-3xl border border-cyan-400/20 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-300">
                  <Target className="h-4 w-4" />
                </div>
                <h3 className="font-display text-base font-bold text-white">
                  Coach&apos;s Gameplan
                </h3>
              </div>

              <button
                type="button"
                onClick={() => {
                  playSelect();
                  onGoToExplorer();
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-300 transition hover:text-white"
              >
                <Compass className="h-3.5 w-3.5" />
                Inspect All {stats.scannedCount} Games
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {report.gameplan.map((step, idx) => (
                <div
                  key={step.focus}
                  className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-violet-300">
                        Drill 0{idx + 1}
                      </span>
                      <span className="rounded-full bg-white/8 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                        {step.timeframe}
                      </span>
                    </div>
                    <h4 className="mt-2 font-display text-sm font-semibold text-white">
                      {step.focus}
                    </h4>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                      {step.drill}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </motion.div>
      </div>

      {stats.isPremium && onGoToBrilliants && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.12 }}
          className="glass-card relative mt-6 overflow-hidden rounded-3xl border border-cyan-400/45 bg-gradient-to-r from-cyan-500/[0.12] via-teal-500/[0.09] to-transparent p-5 sm:p-6 shadow-[0_20px_60px_-20px_rgba(34,211,238,0.45)]"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/45 bg-gradient-to-r from-amber-400/20 to-cyan-400/20 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-200">
                <Crown className="h-3 w-3 text-amber-300" />
                PREMIUM EXCLUSIVE · Lifetime !! Vault
              </span>
              <h3 className="mt-2 font-display text-lg font-bold text-white sm:text-xl">
                Scan Every Lifetime Game for{" "}
                <span className="text-cyan-300">!! Brilliant Moves</span>
              </h3>
              <p className="mt-1 text-xs text-slate-300 sm:text-sm">
                Discover every true sacrifice across your full Chess.com history and
                relive them interactively on the tactical board
                {brilliantCount > 0 ? ` (${brilliantCount} verified ready)` : ""}.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                playSelect();
                onGoToBrilliants();
              }}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-400 to-teal-400 px-5 py-3 text-xs font-bold text-slate-950 shadow-[0_0_24px_-4px_rgba(34,211,238,0.65)] transition hover:brightness-110"
            >
              <Sparkles className="h-4 w-4" />
              Open Lifetime !! Vault
            </button>
          </div>
        </motion.div>
      )}

      {/* Exclusive Extended Deep Analytics Panel (rendered only when deepInsights exist) */}
      {stats.deepInsights && (
        <DeepInsightsPanel stats={stats} report={report} />
      )}

      {/* Off-screen flat poster strictly for clean html-to-image PNG export */}
      <div
        aria-hidden="true"
        style={{
          position: "fixed",
          left: "-10000px",
          top: 0,
          pointerEvents: "none",
          zIndex: -1,
        }}
      >
        <ExportWrappedPoster
          ref={posterRef}
          profile={profile}
          stats={stats}
          report={report}
        />
      </div>
    </div>
  );
}
