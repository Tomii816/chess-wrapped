"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Chessboard } from "react-chessboard";
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FlipVertical2,
  Gamepad2,
  Pause,
  Play,
  Search,
  Sparkles,
} from "lucide-react";
import { BrilliantSquareBadge } from "@/components/BrilliantVault";
import { EvalBar } from "@/components/EvalBar";
import { useSound } from "@/hooks/useSound";
import { formatEval, uciToSan } from "@/lib/tactics";
import type {
  AnalyzedGame,
  AnalyzedPly,
  MoveClassification,
  PuzzleItem,
} from "@/types/chess";

interface GamesExplorerProps {
  games: AnalyzedGame[];
  puzzles: PuzzleItem[];
  isDeepTier?: boolean;
  initialGameId?: string | null;
  initialPly?: number | null;
  onJumpToPuzzle: (puzzleId: string) => void;
}

type ExplorerTab = "all" | "best_wins" | "recent" | "mistakes";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

const CLASS_BADGE: Record<
  MoveClassification,
  { label: string; symbol: string; pillClass: string; textClass: string }
> = {
  book: {
    label: "Book",
    symbol: "",
    pillClass: "bg-slate-500/20 text-slate-300 border-slate-400/20",
    textClass: "text-slate-400",
  },
  brilliant: {
    label: "Brilliant",
    symbol: "!!",
    pillClass:
      "bg-gradient-to-r from-cyan-500/30 to-teal-500/30 text-cyan-200 border-cyan-300/60 shadow-[0_0_16px_-3px_rgba(34,211,238,0.55)]",
    textClass: "text-cyan-300 font-bold",
  },
  great: {
    label: "Great",
    symbol: "!",
    pillClass: "bg-sky-500/20 text-sky-300 border-sky-400/40",
    textClass: "text-sky-300 font-semibold",
  },
  best: {
    label: "Best",
    symbol: "",
    pillClass: "bg-emerald-500/12 text-emerald-200 border-emerald-400/25",
    textClass: "text-emerald-200",
  },
  good: {
    label: "Good",
    symbol: "",
    pillClass: "bg-white/10 text-slate-200 border-white/15",
    textClass: "text-slate-200",
  },
  inaccuracy: {
    label: "Inaccuracy",
    symbol: "?!",
    pillClass: "bg-amber-400/18 text-amber-200 border-amber-400/35",
    textClass: "text-amber-300",
  },
  mistake: {
    label: "Mistake",
    symbol: "?",
    pillClass: "bg-orange-500/20 text-orange-200 border-orange-400/35",
    textClass: "text-orange-300 font-semibold",
  },
  missed_win: {
    label: "Missed Win",
    symbol: "?!",
    pillClass: "bg-fuchsia-500/20 text-fuchsia-200 border-fuchsia-400/40",
    textClass: "text-fuchsia-300 font-semibold",
  },
  blunder: {
    label: "Blunder",
    symbol: "??",
    pillClass: "bg-rose-500/22 text-rose-200 border-rose-400/45",
    textClass: "text-rose-300 font-bold",
  },
};

function EvalSparkline({
  plies,
  activePlyIdx,
  onSelectPly,
}: {
  plies: AnalyzedPly[];
  activePlyIdx: number;
  onSelectPly: (plyNumber: number) => void;
}) {
  if (plies.length === 0) return null;
  const width = 460;
  const height = 64;

  const points = plies.map((p, idx) => {
    const x =
      plies.length === 1 ? width / 2 : (idx / (plies.length - 1)) * width;
    // White-relative eval winprob plotted 0..100
    const whiteWin =
      p.evalAfter.mateIn !== null
        ? p.evalAfter.mateIn > 0
          ? 100
          : 0
        : 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * p.evalAfter.cp)) - 1);
    const y = height - (whiteWin / 100) * (height - 10) - 5;
    return { x, y, ply: p };
  });

  const pathD = points
    .map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(" ");

  const areaD = `${pathD} L ${width} ${height} L 0 ${height} Z`;

  const activePoint =
    activePlyIdx > 0 && activePlyIdx <= points.length
      ? points[activePlyIdx - 1]
      : null;

  return (
    <div className="rounded-2xl border border-white/10 bg-[#070a14]/85 p-2.5">
      <div className="mb-1 flex items-center justify-between px-1 text-[10px] text-slate-400">
        <span>Evaluation Flow (White top / Black bottom)</span>
        <span className="font-mono">
          Move{" "}
          {activePlyIdx > 0
            ? Math.ceil(activePlyIdx / 2)
            : 0}
          /{Math.ceil(plies.length / 2)}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-14 w-full cursor-pointer overflow-visible"
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = Math.max(
            0,
            Math.min(1, (e.clientX - rect.left) / rect.width)
          );
          const idx = Math.round(ratio * (plies.length - 1));
          onSelectPly(idx + 1);
        }}
      >
        <defs>
          <linearGradient id="sparkFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#34d399" stopOpacity="0.32" />
            <stop offset="50%" stopColor="#22d3ee" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#f43f5e" stopOpacity="0.06" />
          </linearGradient>
        </defs>

        <line
          x1="0"
          y1={height / 2}
          x2={width}
          y2={height / 2}
          stroke="rgba(255,255,255,0.14)"
          strokeDasharray="3 3"
        />

        <path d={areaD} fill="url(#sparkFill)" />
        <path
          d={pathD}
          fill="none"
          stroke="#22d3ee"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />

        {points.map((pt, i) => {
          if (!pt.ply.isUserMove) return null;
          if (pt.ply.classification === "brilliant") {
            return (
              <circle
                key={`b-${i}`}
                cx={pt.x}
                cy={pt.y}
                r="3.6"
                fill="#22d3ee"
              />
            );
          }
          if (pt.ply.classification === "great") {
            return (
              <circle
                key={`g-${i}`}
                cx={pt.x}
                cy={pt.y}
                r="3.2"
                fill="#38bdf8"
              />
            );
          }
          if (
            pt.ply.classification === "blunder" ||
            pt.ply.classification === "missed_win"
          ) {
            return (
              <circle
                key={`e-${i}`}
                cx={pt.x}
                cy={pt.y}
                r="3.2"
                fill="#fb7185"
              />
            );
          }
          return null;
        })}

        {activePoint && (
          <>
            <line
              x1={activePoint.x}
              y1={0}
              x2={activePoint.x}
              y2={height}
              stroke="rgba(255,255,255,0.35)"
              strokeWidth="1"
            />
            <circle
              cx={activePoint.x}
              cy={activePoint.y}
              r="4.5"
              fill="#ffffff"
              stroke="#8b5cf6"
              strokeWidth="2"
            />
          </>
        )}
      </svg>
    </div>
  );
}

export function GamesExplorer({
  games,
  puzzles,
  isDeepTier = false,
  initialGameId,
  initialPly,
  onJumpToPuzzle,
}: GamesExplorerProps) {
  const { playMoveFromFlags, playSelect } = useSound();

  const [tab, setTab] = useState<ExplorerTab>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedGameId, setSelectedGameId] = useState<string>(
    initialGameId && games.some((g) => g.id === initialGameId)
      ? initialGameId
      : games[0]?.id ?? ""
  );
  const [plyIndex, setPlyIndex] = useState<number>(initialPly ?? 0);
  const [flippedBoard, setFlippedBoard] = useState(false);
  const [showBestArrow, setShowBestArrow] = useState(true);
  const [autoPlaying, setAutoPlaying] = useState(false);

  const activeRowRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (initialGameId && games.some((g) => g.id === initialGameId)) {
      setTab("all");
      setSelectedGameId(initialGameId);
      setPlyIndex(initialPly ?? 0);
      setAutoPlaying(false);
    }
  }, [games, initialGameId, initialPly]);

  const filteredGames = useMemo(() => {
    let base: AnalyzedGame[];
    if (tab === "best_wins") {
      base = [...games]
        .filter((g) => g.result === "win" || g.buckets.includes("best_win"))
        .sort((a, b) => b.userAccuracy - a.userAccuracy);
    } else if (tab === "recent") {
      base = [...games].sort((a, b) => b.endTime - a.endTime);
    } else if (tab === "mistakes") {
      base = [...games]
        .filter((g) => g.result === "loss" || g.buckets.includes("collapse"))
        .sort((a, b) => b.worstWinDrop - a.worstWinDrop);
    } else {
      base = isDeepTier || games.length > 20
        ? [...games].sort((a, b) => b.endTime - a.endTime)
        : games;
    }

    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (g) =>
        g.opponent.username.toLowerCase().includes(q) ||
        g.openingFamily.toLowerCase().includes(q) ||
        g.openingName.toLowerCase().includes(q)
    );
  }, [games, isDeepTier, searchQuery, tab]);

  const activeGame = useMemo(() => {
    return (
      filteredGames.find((g) => g.id === selectedGameId) ??
      filteredGames[0] ??
      games[0] ??
      null
    );
  }, [filteredGames, games, selectedGameId]);

  const stepToPly = (nextIdx: number, playAudio = true) => {
    if (!activeGame) return;
    const clamped = Math.max(0, Math.min(activeGame.plies.length, nextIdx));
    setPlyIndex(clamped);
    if (playAudio && clamped > 0) {
      const p = activeGame.plies[clamped - 1];
      if (p) playMoveFromFlags(p.san, p.flags);
    }
  };

  // Auto-play loop
  useEffect(() => {
    if (!autoPlaying || !activeGame) return;
    if (plyIndex >= activeGame.plies.length) {
      setAutoPlaying(false);
      return;
    }

    const timer = setTimeout(() => {
      stepToPly(plyIndex + 1, true);
    }, 750);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPlaying, plyIndex, activeGame?.id]);

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (!activeGame) return;

      if (e.key === "ArrowRight") {
        e.preventDefault();
        setAutoPlaying(false);
        stepToPly(plyIndex + 1, true);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setAutoPlaying(false);
        stepToPly(plyIndex - 1, true);
      } else if (e.key === "Home") {
        e.preventDefault();
        setAutoPlaying(false);
        stepToPly(0, false);
      } else if (e.key === "End") {
        e.preventDefault();
        setAutoPlaying(false);
        stepToPly(activeGame.plies.length, false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeGame, plyIndex]);

  // Scroll active move chip cleanly into view
  useEffect(() => {
    activeRowRef.current?.scrollIntoView({
      block: "nearest",
      behavior: "smooth",
    });
  }, [plyIndex]);

  if (!activeGame) {
    return null;
  }

  const currentPly =
    plyIndex > 0 ? activeGame.plies[plyIndex - 1] ?? null : null;
  const nextPly =
    plyIndex < activeGame.plies.length ? activeGame.plies[plyIndex] : null;
  const currentFen = currentPly ? currentPly.fenAfter : START_FEN;

  const orientation: "white" | "black" = flippedBoard
    ? activeGame.userColor === "white"
      ? "black"
      : "white"
    : activeGame.userColor;

  const currentEval = currentPly
    ? currentPly.evalAfter
    : { cp: 20, mateIn: null };

  const isCurrentBrilliant = Boolean(
    currentPly?.classification === "brilliant"
  );

  // Highlight last moved squares + optional engine best move arrow for current or next ply
  const squareStyles: Record<string, React.CSSProperties> = {};
  if (currentPly) {
    squareStyles[currentPly.from] = isCurrentBrilliant
      ? {
          background:
            "linear-gradient(135deg, rgba(34, 211, 238, 0.46), rgba(20, 184, 166, 0.38))",
        }
      : {
          backgroundColor: "rgba(34, 211, 238, 0.25)",
        };
    squareStyles[currentPly.to] = isCurrentBrilliant
      ? {
          background:
            "linear-gradient(135deg, rgba(34, 211, 238, 0.58), rgba(20, 184, 166, 0.5))",
          boxShadow: "inset 0 0 18px rgba(34, 211, 238, 0.72)",
        }
      : {
          backgroundColor:
            currentPly.classification === "blunder" ||
            currentPly.classification === "missed_win"
              ? "rgba(244, 63, 94, 0.36)"
              : currentPly.classification === "great"
              ? "rgba(56, 189, 248, 0.34)"
              : "rgba(34, 211, 238, 0.32)",
        };
  }

  const arrows: Array<{ startSquare: string; endSquare: string; color: string }> = [];
  if (showBestArrow) {
    const best = nextPly?.evalBefore.bestMoveUci;
    if (best && best.length >= 4) {
      arrows.push({
        startSquare: best.slice(0, 2),
        endSquare: best.slice(2, 4),
        color: "rgba(52, 211, 153, 0.75)",
      });
    }
  }

  const matchingPuzzle = currentPly
    ? puzzles.find(
        (p) => p.gameId === activeGame.id && p.ply === currentPly.ply
      )
    : undefined;

  // Group moves in pairs for clean algebraic sheet
  const moveRows: Array<{
    moveNumber: number;
    white?: AnalyzedPly;
    black?: AnalyzedPly;
  }> = [];
  for (let i = 0; i < activeGame.plies.length; i += 2) {
    moveRows.push({
      moveNumber: Math.floor(i / 2) + 1,
      white: activeGame.plies[i],
      black: activeGame.plies[i + 1],
    });
  }

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
      {/* Top Filter Tabs */}
      <div className="mb-5 flex flex-wrap items-center gap-1.5">
        {(
          [
            { id: "all", label: `All Scanned (${games.length})` },
            { id: "best_wins", label: "Best Wins" },
            { id: "recent", label: "Recent" },
            { id: "mistakes", label: "Biggest Mistakes" },
          ] as Array<{ id: ExplorerTab; label: string }>
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              playSelect();
              setTab(item.id);
              setAutoPlaying(false);
            }}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
              tab === item.id
                ? "border border-white/20 bg-white/14 text-white"
                : "border border-white/8 bg-white/[0.03] text-slate-400 hover:text-slate-200"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: Game Roster */}
        <div className="lg:col-span-4">
          <div className="glass-panel flex max-h-[620px] flex-col rounded-3xl p-3">
            {(isDeepTier || games.length > 20) && (
              <div className="relative mb-2.5">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter opponent or opening..."
                  aria-label="Filter games by opponent or opening"
                  className="w-full rounded-xl border border-white/12 bg-[#080b16]/80 py-2 pl-8 pr-3 text-xs text-white placeholder-slate-400 outline-none focus:border-cyan-400/50"
                />
              </div>
            )}
            <div className="flex-1 space-y-2 overflow-y-auto pr-1">
              {filteredGames.map((g) => {
                const isSelected = g.id === activeGame.id;
                const resultColor =
                  g.result === "win"
                    ? "bg-emerald-400/20 text-emerald-300 border-emerald-400/35"
                    : g.result === "loss"
                    ? "bg-rose-400/20 text-rose-300 border-rose-400/35"
                    : "bg-slate-400/20 text-slate-300 border-slate-400/30";

                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      playSelect();
                      setSelectedGameId(g.id);
                      setPlyIndex(0);
                      setAutoPlaying(false);
                    }}
                    className={`w-full rounded-2xl border p-3 text-left transition ${
                      isSelected
                        ? "border-cyan-400/50 bg-cyan-400/12"
                        : "border-white/[0.06] bg-white/[0.025] hover:border-white/15 hover:bg-white/[0.05]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`rounded-lg border px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${resultColor}`}
                        >
                          {g.result}
                        </span>
                        <span className="truncate font-display text-sm font-semibold text-white">
                          vs {g.opponent.username}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">
                          ({g.opponent.rating})
                        </span>
                      </div>

                      <span className="shrink-0 font-mono text-xs font-bold text-cyan-300">
                        {g.userAccuracy.toFixed(0)}%
                      </span>
                    </div>

                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span className="truncate">{g.openingFamily}</span>
                      <span className="shrink-0 font-mono">
                        {g.timeControlLabel}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span className="rounded bg-white/8 px-1.5 py-0.5 font-mono text-slate-300">
                        {g.userColor === "white" ? "White" : "Black"}
                      </span>
                      {g.counts.brilliant > 0 && (
                        <span className="rounded border border-cyan-400/25 bg-cyan-500/15 px-1.5 py-0.5 font-mono text-cyan-300">
                          +{g.counts.brilliant}{" "}
                          {g.counts.brilliant === 1
                            ? "brilliant"
                            : "brilliants"}
                        </span>
                      )}
                      {g.counts.great > 0 && (
                        <span className="rounded border border-sky-400/25 bg-sky-500/12 px-1.5 py-0.5 font-mono text-sky-300">
                          +{g.counts.great} great
                        </span>
                      )}
                      {g.counts.blunder + g.counts.missed_win > 0 && (
                        <span className="rounded bg-rose-500/15 px-1.5 py-0.5 font-mono text-rose-300">
                          {g.counts.blunder + g.counts.missed_win} blunder
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Column: Board, Sparkline, Controls & Move Sheet */}
        <div className="space-y-4 lg:col-span-8">
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            {/* Board Stage */}
            <div
              className={`glass-card relative overflow-hidden rounded-3xl p-4 transition-all duration-300 xl:col-span-7 ${
                isCurrentBrilliant
                  ? "border border-cyan-400/60 bg-gradient-to-br from-cyan-500/[0.16] via-teal-500/[0.12] to-transparent shadow-[0_0_64px_-12px_rgba(34,211,238,0.6),0_0_30px_-8px_rgba(20,184,166,0.45)]"
                  : ""
              }`}
            >
              {isCurrentBrilliant && (
                <>
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-16 -top-16 h-60 w-60 rounded-full bg-gradient-to-br from-cyan-400/35 via-teal-400/25 to-transparent blur-3xl"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -bottom-16 -left-16 h-52 w-52 rounded-full bg-gradient-to-tr from-teal-500/28 via-cyan-400/20 to-transparent blur-3xl"
                  />
                </>
              )}
              <div className="relative z-10">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-display font-bold text-white">
                    vs {activeGame.opponent.username} (
                    {activeGame.opponent.rating})
                  </span>
                  <span className="ml-2 text-slate-400">
                    · {activeGame.termination}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      playSelect();
                      setShowBestArrow((v) => !v);
                    }}
                    className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                      showBestArrow
                        ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-300"
                        : "border-white/10 bg-white/5 text-slate-400"
                    }`}
                  >
                    Best Arrow
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playSelect();
                      setFlippedBoard((v) => !v);
                    }}
                    title="Flip board"
                    className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:bg-white/10"
                  >
                    <FlipVertical2 className="h-3.5 w-3.5" />
                  </button>
                  <a
                    href={activeGame.url}
                    target="_blank"
                    rel="noreferrer"
                    title="Open on Chess.com"
                    className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:bg-white/10"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>

              <div className="flex items-stretch gap-3">
                <EvalBar
                  cp={currentEval.cp}
                  mateIn={currentEval.mateIn}
                  orientation={orientation}
                />
                <div
                  className={`relative flex-1 overflow-hidden rounded-2xl border transition-all duration-300 ${
                    isCurrentBrilliant
                      ? "border-cyan-300/70 shadow-[0_0_28px_-6px_rgba(34,211,238,0.55)]"
                      : "border-white/15"
                  }`}
                >
                  <Chessboard
                    options={{
                      id: `explorer-board-${activeGame.id.replace(/[^a-zA-Z0-9_-]/g, "_")}`,
                      position: currentFen,
                      boardOrientation: orientation,
                      allowDragging: false,
                      arrows,
                      squareStyles,
                      darkSquareStyle: { backgroundColor: "#44516c" },
                      lightSquareStyle: { backgroundColor: "#cdd5e3" },
                      boardStyle: {
                        borderRadius: "14px",
                        overflow: "hidden",
                      },
                      animationDurationInMs: 140,
                    }}
                  />
                  {currentPly?.isUserMove &&
                    currentPly.classification === "brilliant" && (
                      <BrilliantSquareBadge
                        square={currentPly.to}
                        orientation={orientation}
                        isStrict
                        size="md"
                      />
                    )}
                </div>
              </div>

              {/* Playback Bar */}
              <div className="mt-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Start of game"
                    onClick={() => {
                      setAutoPlaying(false);
                      stepToPly(0, false);
                    }}
                    className="glass-pill rounded-xl p-2 text-slate-300 hover:bg-white/10 hover:text-white"
                  >
                    <ChevronFirst className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Previous move"
                    onClick={() => {
                      setAutoPlaying(false);
                      stepToPly(plyIndex - 1, true);
                    }}
                    className="glass-pill rounded-xl p-2 text-slate-300 hover:bg-white/10 hover:text-white"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={autoPlaying ? "Pause playback" : "Auto-play"}
                    onClick={() => {
                      playSelect();
                      setAutoPlaying((v) => !v);
                    }}
                    className="rounded-xl bg-gradient-to-r from-violet-500/35 to-cyan-500/35 border border-white/20 px-3 py-2 text-xs font-semibold text-white hover:brightness-110"
                  >
                    {autoPlaying ? (
                      <Pause className="h-4 w-4" />
                    ) : (
                      <Play className="h-4 w-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label="Next move"
                    onClick={() => {
                      setAutoPlaying(false);
                      stepToPly(plyIndex + 1, true);
                    }}
                    className="glass-pill rounded-xl p-2 text-slate-300 hover:bg-white/10 hover:text-white"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="End of game"
                    onClick={() => {
                      setAutoPlaying(false);
                      stepToPly(activeGame.plies.length, false);
                    }}
                    className="glass-pill rounded-xl p-2 text-slate-300 hover:bg-white/10 hover:text-white"
                  >
                    <ChevronLast className="h-4 w-4" />
                  </button>
                </div>

                <span className="font-mono text-xs text-slate-400">
                  {activeGame.openingName}
                </span>
              </div>

              <div className="mt-3">
                <EvalSparkline
                  plies={activeGame.plies}
                  activePlyIdx={plyIndex}
                  onSelectPly={(p) => {
                    setAutoPlaying(false);
                    stepToPly(p, true);
                  }}
                />
              </div>
              </div>
            </div>

            {/* Active Move Annotation + Algebraic Move Sheet */}
            <div className="flex flex-col gap-3 xl:col-span-5">
              {/* Current Ply Callout */}
              <div
                className={`rounded-3xl p-4 transition-all duration-300 ${
                  isCurrentBrilliant
                    ? "glass-card border border-cyan-400/55 bg-gradient-to-br from-cyan-500/22 via-teal-500/16 to-cyan-950/30 shadow-[0_0_34px_-8px_rgba(34,211,238,0.5)]"
                    : "glass-panel"
                }`}
              >
                {currentPly ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                          CLASS_BADGE[currentPly.classification].pillClass
                        }`}
                      >
                        <Sparkles className="h-3 w-3" />
                        {CLASS_BADGE[currentPly.classification].label}
                      </span>
                      <span className="font-mono text-xs text-slate-300">
                        {formatEval(
                          currentPly.evalBefore.cp,
                          currentPly.evalBefore.mateIn
                        )}{" "}
                        →{" "}
                        {formatEval(
                          currentPly.evalAfter.cp,
                          currentPly.evalAfter.mateIn
                        )}
                      </span>
                    </div>

                    <p className="font-display text-base font-bold text-white">
                      {currentPly.moveNumber}
                      {currentPly.color === "w" ? "." : "..."} {currentPly.san}
                      {CLASS_BADGE[currentPly.classification].symbol}
                    </p>

                    {currentPly.evalBefore.bestMoveUci &&
                      currentPly.uci !== currentPly.evalBefore.bestMoveUci &&
                      currentPly.ply > 6 && (
                        <div className="space-y-1.5">
                          <p className="text-xs text-slate-300">
                            Engine preferred{" "}
                            <strong className="font-mono text-emerald-300">
                              {uciToSan(
                                currentPly.fenBefore,
                                currentPly.evalBefore.bestMoveUci
                              )}
                            </strong>{" "}
                            {currentPly.cpl > 0
                              ? `(-${currentPly.cpl} cp)`
                              : ""}
                          </p>
                          {currentPly.isUserMove && (
                            <button
                              type="button"
                              onClick={() => {
                                setAutoPlaying(false);
                                stepToPly(plyIndex - 1, false);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-slate-200 transition hover:bg-white/10"
                            >
                              Step back to see arrow
                            </button>
                          )}
                        </div>
                      )}

                    {matchingPuzzle && (
                      <button
                        type="button"
                        onClick={() => {
                          playSelect();
                          onJumpToPuzzle(matchingPuzzle.id);
                        }}
                        className="mt-1 inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25"
                      >
                        <Gamepad2 className="h-3.5 w-3.5" />
                        Practice This Moment in Puzzle Mode
                      </button>
                    )}
                  </div>
                ) : (
                  <div>
                    <p className="font-display text-sm font-bold text-white">
                      Starting Position
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Use the playback bar, sparkline, or Left/Right arrow keys
                      to step through moves.
                    </p>
                  </div>
                )}
              </div>

              {/* Algebraic Move List */}
              <div className="glass-panel flex max-h-[380px] flex-1 flex-col rounded-3xl p-3">
                <div className="mb-2 flex items-center justify-between px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  <span>Move List</span>
                  <span className="font-mono">
                    {activeGame.avgCpl} avg CPL
                  </span>
                </div>
                <div className="flex-1 space-y-1 overflow-y-auto pr-1 font-mono text-xs">
                  {moveRows.map((row) => (
                    <div
                      key={row.moveNumber}
                      className="grid grid-cols-12 items-center gap-1"
                    >
                      <span className="col-span-2 px-1.5 text-slate-500">
                        {row.moveNumber}.
                      </span>
                      {[row.white, row.black].map((mv, slotIdx) => {
                        if (!mv) {
                          return (
                            <span
                              key={slotIdx}
                              className="col-span-5"
                            />
                          );
                        }
                        const isActive = plyIndex === mv.ply;
                        const isBrilliantMove =
                          mv.isUserMove && mv.classification === "brilliant";
                        const badge = CLASS_BADGE[mv.classification];
                        return (
                          <button
                            key={mv.ply}
                            ref={isActive ? activeRowRef : undefined}
                            type="button"
                            onClick={() => {
                              setAutoPlaying(false);
                              stepToPly(mv.ply, true);
                            }}
                            className={`col-span-5 flex items-center justify-between rounded-lg px-2 py-1 text-left transition ${
                              isBrilliantMove
                                ? isActive
                                  ? "border border-cyan-300/75 bg-gradient-to-r from-cyan-400/38 via-teal-400/30 to-cyan-500/28 text-white shadow-[0_0_16px_-3px_rgba(34,211,238,0.6)]"
                                  : "border border-cyan-400/40 bg-gradient-to-r from-cyan-500/24 via-teal-500/18 to-cyan-400/14 text-cyan-100 shadow-[0_0_12px_-4px_rgba(34,211,238,0.42)] hover:from-cyan-500/32 hover:to-teal-500/26"
                                : isActive
                                ? "bg-violet-500/30 text-white border border-violet-400/50"
                                : "hover:bg-white/[0.06] text-slate-200"
                            }`}
                          >
                            <span className={badge.textClass}>
                              {mv.san}
                              {mv.isUserMove ? badge.symbol : ""}
                            </span>
                            {mv.isUserMove &&
                              (mv.classification === "brilliant" ||
                                mv.classification === "blunder" ||
                                mv.classification === "missed_win") && (
                                <span
                                  className={`h-1.5 w-1.5 rounded-full ${
                                    mv.classification === "brilliant"
                                      ? "bg-cyan-300 shadow-[0_0_8px_#22d3ee]"
                                      : "bg-rose-400"
                                  }`}
                                />
                              )}
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
