"use client";

import React from "react";
import { motion } from "framer-motion";
import {
  Crown,
  Gamepad2,
  ListChecks,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useSound } from "@/hooks/useSound";

export type ResultsTab = "wrapped" | "puzzles" | "explorer";

interface HeaderProps {
  hasResults: boolean;
  activeTab: ResultsTab;
  onTabChange: (tab: ResultsTab) => void;
  onNewSearch: () => void;
  puzzleCount: number;
  username?: string;
}

const TABS: Array<{
  id: ResultsTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "wrapped", label: "Wrapped Card", shortLabel: "Card", icon: Sparkles },
  { id: "puzzles", label: "Replay Moments", shortLabel: "Moments", icon: Gamepad2 },
  { id: "explorer", label: "Scanned Games", shortLabel: "Games", icon: ListChecks },
];

export function Header({
  hasResults,
  activeTab,
  onTabChange,
  onNewSearch,
  puzzleCount,
  username,
}: HeaderProps) {
  const { muted, toggleMute, playSelect } = useSound();

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#06070d]/75 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <button
          type="button"
          onClick={() => {
            playSelect();
            if (hasResults) onNewSearch();
          }}
          className="group flex items-center gap-2.5 text-left focus:outline-none"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 via-cyan-400 to-violet-500 p-[1px] shadow-md shadow-violet-500/20">
            <div className="flex h-full w-full items-center justify-center rounded-[11px] bg-[#090b14]">
              <Crown className="h-4 w-4 text-emerald-300 transition-transform duration-300 group-hover:scale-110" />
            </div>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-display text-base font-bold tracking-tight text-white">
                Chess Wrapped
              </span>
              {username && hasResults && (
                <span className="hidden rounded-full border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[11px] text-cyan-300 sm:inline-block">
                  @{username}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 leading-tight">
              Stockfish WASM · AI Coaching
            </p>
          </div>
        </button>

        {hasResults && (
          <nav
            aria-label="Workspace views"
            className="order-3 flex w-full items-center justify-center gap-1 rounded-2xl border border-white/10 bg-white/[0.04] p-1 md:order-2 md:w-auto"
          >
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    playSelect();
                    onTabChange(tab.id);
                  }}
                  className={`relative flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl px-2 py-1.5 text-xs font-medium transition-colors sm:flex-initial sm:px-3.5 sm:text-sm ${
                    isActive
                      ? "text-white"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="activeResultsTab"
                      transition={{ type: "spring", bounce: 0.2, duration: 0.45 }}
                      className="absolute inset-0 rounded-xl bg-gradient-to-r from-violet-500/25 via-cyan-500/20 to-emerald-500/25 border border-white/15 shadow-sm"
                    />
                  )}
                  <Icon className="relative z-10 h-3.5 w-3.5 shrink-0" />
                  <span className="relative z-10 whitespace-nowrap sm:hidden">
                    {tab.shortLabel}
                  </span>
                  <span className="relative z-10 hidden whitespace-nowrap sm:inline">
                    {tab.label}
                  </span>
                  {tab.id === "puzzles" && puzzleCount > 0 && (
                    <span className="relative z-10 rounded-full bg-emerald-400/20 px-1.5 py-0.2 font-mono text-[10px] font-semibold text-emerald-300">
                      {puzzleCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        )}

        <div className="order-2 flex items-center gap-2 md:order-3">
          {hasResults && (
            <button
              type="button"
              onClick={() => {
                playSelect();
                onNewSearch();
              }}
              className="glass-pill flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/10 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5 text-cyan-300" />
              <span className="hidden sm:inline">New Search</span>
            </button>
          )}

          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? "Unmute sound effects" : "Mute sound effects"}
            aria-pressed={muted}
            title={muted ? "Sound muted (click to unmute)" : "Sound on (click to mute)"}
            className={`flex h-9 w-9 items-center justify-center rounded-xl border transition ${
              muted
                ? "border-rose-400/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                : "border-white/12 bg-white/[0.06] text-emerald-300 hover:bg-white/12"
            }`}
          >
            {muted ? (
              <VolumeX className="h-4 w-4" />
            ) : (
              <Volume2 className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
