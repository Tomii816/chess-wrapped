"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Chessboard, type Arrow } from "react-chessboard";
import { Chess, type Square } from "chess.js";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Crown,
  ExternalLink,
  Eye,
  Flame,
  Lightbulb,
  Loader2,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Swords,
  Trophy,
} from "lucide-react";
import { useSound } from "@/hooks/useSound";
import { StockfishPool } from "@/lib/stockfish-pool";
import { formatEval, pvUciToSan, uciToSan } from "@/lib/tactics";
import type {
  BrilliantMoveItem,
  BrilliantScanProgress,
  EvalResult,
  MoveExplanation,
  SacrificeCategory,
} from "@/types/chess";

interface BrilliantVaultProps {
  username: string;
  items: BrilliantMoveItem[];
  progress: BrilliantScanProgress;
  lastUpdatedAt: number | null;
  onRescan: () => void;
  onCancelScan: () => void;
}

type GalleryFilter = "strict" | "all" | SacrificeCategory;
type GallerySort = "brilliance" | "newest" | "opponent";

function sanitizeDomId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, "_");
}

function squareToPercent(square: string, orientation: "white" | "black") {
  const fileIdx = Math.max(0, Math.min(7, square.charCodeAt(0) - 97));
  const rankNum = Math.max(1, Math.min(8, Number(square[1]) || 1));
  const col = orientation === "white" ? fileIdx : 7 - fileIdx;
  const row = orientation === "white" ? 8 - rankNum : rankNum - 1;
  const rawLeft = (col + 1) * 12.5;
  const rawTop = row * 12.5;
  // Clamp slightly so badge never clips past board edges
  const left = Math.min(94, Math.max(10, rawLeft));
  const top = Math.min(90, Math.max(6, rawTop));
  return { left: `${left}%`, top: `${top}%` };
}

export function BrilliantSquareBadge({
  square,
  orientation,
  isStrict = true,
  size = "md",
}: {
  square: string;
  orientation: "white" | "black";
  isStrict?: boolean;
  size?: "sm" | "md";
}) {
  const pos = squareToPercent(square, orientation);
  const dimClass =
    size === "sm"
      ? "h-5 w-5 text-[10px] ring-2"
      : "h-7 w-7 text-xs ring-2 sm:h-8 sm:w-8 sm:text-sm";
  const colorClass = isStrict
    ? "bg-gradient-to-br from-cyan-300 via-cyan-400 to-teal-400 text-slate-950 ring-[#041820] shadow-[0_0_18px_rgba(34,211,238,0.85),0_0_8px_rgba(20,184,166,0.65)]"
    : "bg-amber-400 text-slate-950 ring-slate-950 shadow-[0_4px_14px_rgba(251,191,36,0.5)]";

  return (
    <div
      aria-hidden="true"
      style={{
        left: pos.left,
        top: pos.top,
        transform: "translate(-78%, -22%)",
      }}
      className={`pointer-events-none absolute z-20 flex items-center justify-center rounded-full font-display font-black leading-none tracking-tighter ${dimClass} ${colorClass}`}
    >
      {isStrict ? "!!" : "!"}
    </div>
  );
}

function formatDate(unixSeconds: number): string {
  try {
    return new Date(unixSeconds * 1000).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

function formatScanTime(ms: number): string {
  try {
    return new Date(ms).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export function BrilliantVault({
  username,
  items,
  progress,
  lastUpdatedAt,
  onRescan,
  onCancelScan,
}: BrilliantVaultProps) {
  const { playMove, playCapture, playMoveFromFlags, playWrong, playSelect, playBrilliant } =
    useSound();

  const strictCount = useMemo(
    () => items.filter((i) => i.isStrictBrilliant).length,
    [items]
  );

  const [filter, setFilter] = useState<GalleryFilter>("strict");
  const [sortBy, setSortBy] = useState<GallerySort>("brilliance");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Gracefully fall back to "all" when zero strict !! found after scan completes or if only sacs exist
  useEffect(() => {
    if (
      filter === "strict" &&
      strictCount === 0 &&
      items.length > 0 &&
      (progress.stage === "done" || progress.stage === "idle")
    ) {
      setFilter("all");
    }
  }, [filter, strictCount, items.length, progress.stage]);

  const filteredItems = useMemo(() => {
    const list = items.filter((item) => {
      if (filter === "strict") return item.isStrictBrilliant;
      if (filter === "all") return true;
      return item.category === filter;
    });

    const catRank: Record<SacrificeCategory, number> = {
      queen_sac: 4,
      exchange_sac: 3,
      piece_sac: 2,
      tactical_sac: 1,
    };

    return [...list].sort((a, b) => {
      if (sortBy === "newest") return b.endTime - a.endTime;
      if (sortBy === "opponent") return b.opponent.rating - a.opponent.rating;
      if (a.isStrictBrilliant !== b.isStrictBrilliant) {
        return a.isStrictBrilliant ? -1 : 1;
      }
      if (Math.abs(b.gapCp - a.gapCp) >= 40) return b.gapCp - a.gapCp;
      if (catRank[b.category] !== catRank[a.category]) {
        return catRank[b.category] - catRank[a.category];
      }
      return b.endTime - a.endTime;
    });
  }, [items, filter, sortBy]);

  const selectedItem = useMemo(
    () => items.find((i) => i.id === selectedId) ?? null,
    [items, selectedId]
  );

  // Arena state for Relive !! mode
  const [phase, setPhase] = useState<"solving" | "wrong" | "solved" | "revealed">(
    "solving"
  );
  const [displayFen, setDisplayFen] = useState<string>("");
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: string;
    to: string;
  } | null>(null);
  const [hintLevel, setHintLevel] = useState<0 | 1 | 2>(0);
  const [attemptedUci, setAttemptedUci] = useState<string | null>(null);
  const [attemptEval, setAttemptEval] = useState<EvalResult | null>(null);
  const [checkingAttempt, setCheckingAttempt] = useState(false);
  const [activeLineKind, setActiveLineKind] = useState<"best" | "accepted">("best");
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [explanation, setExplanation] = useState<MoveExplanation | null>(null);
  const [loadingExplain, setLoadingExplain] = useState(false);

  const arenaPoolRef = useRef<StockfishPool | null>(null);
  const setupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      arenaPoolRef.current?.terminateAll();
      arenaPoolRef.current = null;
      if (setupTimerRef.current) clearTimeout(setupTimerRef.current);
    };
  }, []);

  // Load selected brilliant item and animate incoming opponent move cleanly
  useEffect(() => {
    if (setupTimerRef.current) {
      clearTimeout(setupTimerRef.current);
      setupTimerRef.current = null;
    }
    if (!selectedItem) return;

    setPhase("solving");
    setSelectedSquare(null);
    setPendingPromotion(null);
    setHintLevel(0);
    setAttemptedUci(null);
    setAttemptEval(null);
    setCheckingAttempt(false);
    setActiveLineKind("best");
    setStepIndex(0);
    setExplanation(null);

    if (selectedItem.fenPrev && selectedItem.prevMoveSan) {
      setDisplayFen(selectedItem.fenPrev);
      setupTimerRef.current = setTimeout(() => {
        setDisplayFen(selectedItem.fenBefore);
        playMoveFromFlags(selectedItem.prevMoveSan || "", "");
      }, 380);
    } else {
      setDisplayFen(selectedItem.fenBefore);
    }
  }, [selectedItem, playMoveFromFlags]);

  const fetchCoachBreakdown = useCallback(
    async (item: BrilliantMoveItem, triedUci?: string, triedEval?: EvalResult | null) => {
      setLoadingExplain(true);
      try {
        const acceptedSan = item.acceptedLineUci.length
          ? pvUciToSan(item.fenAfter, item.acceptedLineUci, 4).join(" ")
          : undefined;
        const res = await fetch("/api/coach", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "explain-move",
            fen: item.fenBefore,
            userColor: item.userColor,
            kind: "brilliance",
            isBrilliant: true,
            sacrificeLabel: item.categoryLabel,
            refutationSan: acceptedSan,
            bestMoveUci: item.uci,
            playedMoveUci: item.uci,
            attemptedMoveUci: triedUci,
            pvUci: item.bestContinuationUci,
            evalBefore: item.evalBefore,
            evalAfterBest: item.evalAfter,
            evalAfterPlayed: item.evalAfter,
            evalAfterAttempt: triedEval ?? undefined,
            opponentName: item.opponent.username,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as MoveExplanation;
          setExplanation(data);
        }
      } catch {
        // Silently ignore transient explanation failures
      } finally {
        setLoadingExplain(false);
      }
    },
    []
  );

  // Follow-up continuation stepping
  const currentLineUci = useMemo(() => {
    if (!selectedItem) return [];
    if (activeLineKind === "accepted" && selectedItem.acceptedLineUci.length > 0) {
      return [selectedItem.uci, ...selectedItem.acceptedLineUci];
    }
    return selectedItem.bestContinuationUci.length > 0
      ? selectedItem.bestContinuationUci
      : [selectedItem.uci];
  }, [selectedItem, activeLineKind]);

  const currentLineSan = useMemo(() => {
    if (!selectedItem) return [];
    return pvUciToSan(selectedItem.fenBefore, currentLineUci, 6);
  }, [selectedItem, currentLineUci]);

  const boardFen = useMemo(() => {
    if (!selectedItem) return "";
    if (phase === "solving" || phase === "wrong") {
      return displayFen || selectedItem.fenBefore;
    }
    try {
      const chess = new Chess(selectedItem.fenBefore);
      const count = Math.max(1, Math.min(stepIndex + 1, currentLineUci.length));
      for (let i = 0; i < count; i++) {
        const uci = currentLineUci[i];
        if (!uci || uci.length < 4) break;
        chess.move({
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          promotion: uci.length > 4 ? uci[4] : undefined,
        });
      }
      return chess.fen();
    } catch {
      return selectedItem.fenAfter;
    }
  }, [selectedItem, phase, displayFen, stepIndex, currentLineUci]);

  const submitMove = useCallback(
    async (from: string, to: string, promotion?: string) => {
      if (!selectedItem || phase !== "solving") return false;
      const chess = new Chess(selectedItem.fenBefore);
      let playedSan = "";
      let playedFlags = "";
      try {
        const move = chess.move({ from, to, promotion });
        playedSan = move.san;
        playedFlags = move.flags;
      } catch {
        return false;
      }

      const uci = `${from}${to}${promotion || ""}`;
      setSelectedSquare(null);
      setPendingPromotion(null);

      if (uci === selectedItem.uci) {
        setPhase("solved");
        setStepIndex(0);
        setAttemptedUci(uci);
        playMoveFromFlags(playedSan, playedFlags);
        playBrilliant();
        void fetchCoachBreakdown(selectedItem);
        return true;
      }

      // Check on-demand if candidate alternative equals top engine evaluation or mate
      playWrong();
      setPhase("wrong");
      setAttemptedUci(uci);
      setCheckingAttempt(true);
      try {
        if (!arenaPoolRef.current) {
          arenaPoolRef.current = new StockfishPool(1);
        }
        const ev = await arenaPoolRef.current.evaluatePosition(chess.fen(), {
          depth: 13,
          movetime: 420,
          multiPv: 1,
        });
        setAttemptEval(ev);
        void fetchCoachBreakdown(selectedItem, uci, ev);
      } catch {
        // Non-blocking
      } finally {
        setCheckingAttempt(false);
      }
      return true;
    },
    [selectedItem, phase, playMoveFromFlags, playBrilliant, playWrong, fetchCoachBreakdown]
  );

  const handlePieceDrop = useCallback(
    ({
      sourceSquare,
      targetSquare,
    }: {
      sourceSquare: string;
      targetSquare: string | null;
    }) => {
      if (!selectedItem || phase !== "solving" || !targetSquare) return false;
      const chess = new Chess(selectedItem.fenBefore);
      const legal = chess.moves({ square: sourceSquare as Square, verbose: true });
      const matching = legal.filter((m) => m.to === targetSquare);
      if (matching.length === 0) return false;

      if (matching.some((m) => m.isPromotion())) {
        setPendingPromotion({ from: sourceSquare, to: targetSquare });
        return false;
      }
      void submitMove(sourceSquare, targetSquare);
      return true;
    },
    [selectedItem, phase, submitMove]
  );

  const handleSquareClick = useCallback(
    ({ square }: { square: string }) => {
      if (!selectedItem || phase !== "solving") return;
      const chess = new Chess(selectedItem.fenBefore);

      if (selectedSquare && selectedSquare !== square) {
        const legal = chess.moves({ square: selectedSquare as Square, verbose: true });
        const matches = legal.filter((m) => m.to === square);
        if (matches.length > 0) {
          if (matches.some((m) => m.isPromotion())) {
            setPendingPromotion({ from: selectedSquare, to: square });
            return;
          }
          void submitMove(selectedSquare, square);
          return;
        }
      }

      const piece = chess.get(square as Square);
      const turn = chess.turn();
      if (piece && piece.color === turn) {
        playSelect();
        setSelectedSquare(square === selectedSquare ? null : square);
      } else {
        setSelectedSquare(null);
      }
    },
    [selectedItem, phase, selectedSquare, submitMove, playSelect]
  );

  const squareStyles = useMemo<Record<string, React.CSSProperties>>(() => {
    const styles: Record<string, React.CSSProperties> = {};
    if (!selectedItem) return styles;

    if (selectedSquare && phase === "solving") {
      styles[selectedSquare] = {
        backgroundColor: "rgba(34, 211, 238, 0.36)",
      };
      try {
        const chess = new Chess(selectedItem.fenBefore);
        const moves = chess.moves({ square: selectedSquare as Square, verbose: true });
        for (const m of moves) {
          if (m.isCapture()) {
            styles[m.to] = {
              background:
                "radial-gradient(circle, transparent 56%, rgba(34, 211, 238, 0.78) 60%, transparent 66%)",
            };
          } else {
            styles[m.to] = {
              background:
                "radial-gradient(circle, rgba(34, 211, 238, 0.76) 22%, transparent 25%)",
            };
          }
        }
      } catch {
        // Ignore
      }
    }

    if (phase === "solving" && hintLevel >= 2) {
      styles[selectedItem.from] = {
        boxShadow: "inset 0 0 0 3px rgba(34, 211, 238, 0.92)",
        backgroundColor: "rgba(34, 211, 238, 0.25)",
      };
    }

    if (phase === "solved" || phase === "revealed") {
      styles[selectedItem.from] = {
        background:
          "linear-gradient(135deg, rgba(34, 211, 238, 0.46), rgba(20, 184, 166, 0.38))",
      };
      styles[selectedItem.to] = {
        background:
          "linear-gradient(135deg, rgba(34, 211, 238, 0.6), rgba(20, 184, 166, 0.52))",
        boxShadow: "inset 0 0 18px rgba(34, 211, 238, 0.72)",
      };
    } else if (phase === "wrong" && attemptedUci && attemptedUci.length >= 4) {
      styles[attemptedUci.slice(0, 2)] = {
        backgroundColor: "rgba(251, 113, 133, 0.34)",
      };
      styles[attemptedUci.slice(2, 4)] = {
        backgroundColor: "rgba(251, 113, 133, 0.44)",
      };
    }

    return styles;
  }, [selectedItem, selectedSquare, phase, hintLevel, attemptedUci]);

  const arrows = useMemo<Arrow[]>(() => {
    if (!selectedItem) return [];
    const list: Arrow[] = [];
    if (phase === "solved" || phase === "revealed") {
      list.push({
        startSquare: selectedItem.from,
        endSquare: selectedItem.to,
        color: "rgba(34, 211, 238, 0.92)",
      });
    } else if (phase === "wrong" && attemptedUci && attemptedUci.length >= 4) {
      list.push({
        startSquare: attemptedUci.slice(0, 2),
        endSquare: attemptedUci.slice(2, 4),
        color: "rgba(251, 113, 133, 0.85)",
      });
    }
    return list;
  }, [selectedItem, phase, attemptedUci]);

  const isScanning =
    progress.stage === "fetching" ||
    progress.stage === "prefiltering" ||
    progress.stage === "screening" ||
    progress.stage === "verifying";

  const scanPercent = useMemo(() => {
    if (progress.stage === "fetching") return 14;
    if (progress.stage === "prefiltering") return 28;
    if (progress.stage === "screening") {
      const r =
        progress.candidatesTotal > 0
          ? progress.screenedCount / progress.candidatesTotal
          : 0;
      return Math.round(28 + r * 34);
    }
    if (progress.stage === "verifying") {
      const r =
        progress.verifiedTotal > 0
          ? progress.verifiedCount / progress.verifiedTotal
          : 0;
      return Math.round(62 + r * 36);
    }
    if (progress.stage === "done") return 100;
    return 0;
  }, [progress]);

  // RELIVE !! ARENA VIEW
  if (selectedItem) {
    const idxInFiltered = filteredItems.findIndex((i) => i.id === selectedItem.id);
    const hasPrev = idxInFiltered > 0;
    const hasNext = idxInFiltered >= 0 && idxInFiltered < filteredItems.length - 1;
    const evalSign = selectedItem.userColor === "white" ? 1 : -1;
    const attemptMoveSan = attemptedUci
      ? uciToSan(selectedItem.fenBefore, attemptedUci)
      : null;

    return (
      <section className="mx-auto max-w-6xl space-y-5">
        {/* Top Breadcrumb + Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              playSelect();
              setSelectedId(null);
            }}
            className="glass-pill inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-cyan-300" />
            Back to Brilliant Vault
          </button>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/50 bg-gradient-to-r from-cyan-500/20 to-teal-500/20 px-3 py-1 font-mono text-[11px] font-bold text-cyan-200">
              <Crown className="h-3.5 w-3.5 text-amber-300" />
              RELIVE {selectedItem.isStrictBrilliant ? "!!" : "!"} MODE
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={!hasPrev}
                onClick={() => {
                  if (!hasPrev) return;
                  playSelect();
                  setSelectedId(filteredItems[idxInFiltered - 1].id);
                }}
                aria-label="Previous brilliant moment"
                className="glass-pill flex h-8 w-8 items-center justify-center rounded-lg text-slate-200 disabled:opacity-35"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={!hasNext}
                onClick={() => {
                  if (!hasNext) return;
                  playSelect();
                  setSelectedId(filteredItems[idxInFiltered + 1].id);
                }}
                aria-label="Next brilliant moment"
                className="glass-pill flex h-8 w-8 items-center justify-center rounded-lg text-slate-200 disabled:opacity-35"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Main Standout Cyan-Teal Glowing Relive Arena */}
        <div
          className={`glass-card relative overflow-hidden rounded-3xl p-4 sm:p-6 transition-all duration-300 ${
            phase === "solved" || phase === "revealed"
              ? "border border-cyan-300/65 bg-gradient-to-br from-cyan-500/[0.16] via-teal-500/[0.12] to-transparent shadow-[0_0_72px_-12px_rgba(34,211,238,0.62),0_0_32px_-8px_rgba(20,184,166,0.45)]"
              : "border border-cyan-400/40 bg-gradient-to-br from-cyan-500/[0.08] via-teal-500/[0.06] to-transparent shadow-[0_24px_70px_-20px_rgba(34,211,238,0.35)]"
          }`}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-gradient-to-br from-cyan-400/35 via-teal-400/25 to-transparent blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -left-24 h-64 w-64 rounded-full bg-gradient-to-tr from-teal-500/28 via-cyan-500/20 to-transparent blur-3xl"
          />

          <div className="relative z-10 grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left: Interactive Chessboard */}
            <div className="lg:col-span-6">
              <div className="mb-3 flex items-center justify-between gap-2 text-xs">
                <span className="font-mono font-semibold text-slate-200">
                  vs {selectedItem.opponent.username} ({selectedItem.opponent.rating})
                </span>
                <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 font-mono text-[11px] text-slate-300">
                  Move {selectedItem.moveNumber} · {selectedItem.userColor}
                </span>
              </div>

              <div
                className={`relative mx-auto aspect-square w-full max-w-[490px] rounded-2xl p-1 transition-all duration-300 ${
                  phase === "solved" || phase === "revealed"
                    ? "border-2 border-cyan-300/70 bg-[#071620] shadow-[0_0_52px_-10px_rgba(34,211,238,0.65),0_0_24px_-6px_rgba(20,184,166,0.45)]"
                    : "border-2 border-cyan-400/45 bg-[#08141c] shadow-[0_0_40px_-12px_rgba(34,211,238,0.48)]"
                }`}
              >
                <Chessboard
                  options={{
                    id: `relive-brilliant-${sanitizeDomId(selectedItem.id)}`,
                    position: boardFen,
                    boardOrientation: selectedItem.userColor,
                    allowDragging: phase === "solving",
                    onPieceDrop: handlePieceDrop,
                    onSquareClick: handleSquareClick,
                    squareStyles,
                    arrows,
                    clearArrowsOnClick: false,
                    clearArrowsOnPositionChange: false,
                    animationDurationInMs: 220,
                    boardStyle: { borderRadius: "12px" },
                    darkSquareStyle: { backgroundColor: "#172531" },
                    lightSquareStyle: { backgroundColor: "#293f4f" },
                  }}
                />

                {(phase === "solved" || phase === "revealed") && stepIndex === 0 && (
                  <BrilliantSquareBadge
                    square={selectedItem.to}
                    orientation={selectedItem.userColor}
                    isStrict={selectedItem.isStrictBrilliant}
                    size="md"
                  />
                )}

                {pendingPromotion && (
                  <div className="absolute inset-0 z-30 flex items-center justify-center rounded-2xl bg-slate-950/75 backdrop-blur-sm">
                    <div className="glass-panel rounded-2xl p-4 text-center">
                      <p className="mb-3 text-xs font-semibold text-white">
                        Choose Promotion Piece
                      </p>
                      <div className="flex items-center gap-2">
                        {(["q", "r", "b", "n"] as const).map((promo) => (
                          <button
                            key={promo}
                            type="button"
                            onClick={() =>
                              void submitMove(
                                pendingPromotion.from,
                                pendingPromotion.to,
                                promo
                              )
                            }
                            className="rounded-xl border border-cyan-400/45 bg-cyan-500/20 px-4 py-2 font-mono text-sm font-bold uppercase text-white hover:bg-cyan-500/35"
                          >
                            {promo}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Follow-up Continuation Stepper after Solved or Revealed */}
              {(phase === "solved" || phase === "revealed") &&
                currentLineSan.length > 0 && (
                  <div className="mx-auto mt-3 max-w-[490px] rounded-2xl border border-cyan-400/35 bg-[#07131b]/90 p-3 shadow-[0_0_24px_-8px_rgba(34,211,238,0.4)]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            playSelect();
                            setActiveLineKind("best");
                            setStepIndex(0);
                          }}
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                            activeLineKind === "best"
                              ? "bg-gradient-to-r from-cyan-400 to-teal-400 text-slate-950"
                              : "bg-white/[0.05] text-slate-300 hover:bg-white/10"
                          }`}
                        >
                          Best Continuation
                        </button>
                        {selectedItem.acceptedLineUci.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              playSelect();
                              setActiveLineKind("accepted");
                              setStepIndex(Math.min(1, currentLineUci.length - 1));
                            }}
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                              activeLineKind === "accepted"
                                ? "bg-amber-400 text-slate-950"
                                : "bg-white/[0.05] text-slate-300 hover:bg-white/10"
                            }`}
                          >
                            Why Sacrifice Works (If {selectedItem.acceptedSan || "Accepted"})
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={stepIndex <= 0}
                          onClick={() => {
                            playMove();
                            setStepIndex((s) => Math.max(0, s - 1));
                          }}
                          aria-label="Step back in brilliant line"
                          className="glass-pill flex h-7 w-7 items-center justify-center rounded-lg text-slate-200 disabled:opacity-35"
                        >
                          <ChevronLeft className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={stepIndex >= currentLineSan.length - 1}
                          onClick={() => {
                            playCapture();
                            setStepIndex((s) =>
                              Math.min(currentLineSan.length - 1, s + 1)
                            );
                          }}
                          aria-label="Step forward in brilliant line"
                          className="glass-pill flex h-7 w-7 items-center justify-center rounded-lg text-slate-200 disabled:opacity-35"
                        >
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-2.5 flex flex-wrap gap-1.5 font-mono text-xs">
                      {currentLineSan.map((san, idx) => (
                        <button
                          key={`${san}-${idx}`}
                          type="button"
                          onClick={() => {
                            playMove();
                            setStepIndex(idx);
                          }}
                          className={`rounded-lg px-2 py-0.5 transition ${
                            stepIndex === idx
                              ? "border border-cyan-300 bg-gradient-to-r from-cyan-500/30 to-teal-500/25 font-bold text-cyan-100"
                              : "bg-white/[0.04] text-slate-300 hover:bg-white/10"
                          }`}
                        >
                          {idx === 0
                            ? `${san}${selectedItem.isStrictBrilliant ? "!!" : "!"}`
                            : san}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
            </div>

            {/* Right: Metadata, Controls & Deep Breakdown */}
            <div className="flex flex-col justify-between space-y-4 lg:col-span-6">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-300/50 bg-gradient-to-r from-cyan-500/20 to-teal-500/20 px-3 py-1 text-xs font-bold text-cyan-200">
                    <Sparkles className="h-3.5 w-3.5" />
                    {selectedItem.isStrictBrilliant
                      ? `!! True Brilliant · ${selectedItem.categoryLabel}`
                      : `! Sharp Sacrifice · ${selectedItem.categoryLabel}`}
                  </span>
                  <span className="rounded-full border border-white/12 bg-white/[0.04] px-2.5 py-1 font-mono text-[11px] text-slate-300">
                    {selectedItem.sacrificedPieceName} Sacrifice
                  </span>
                  {selectedItem.secondBestCp !== null && selectedItem.gapCp > 0 && (
                    <span className="rounded-full border border-amber-400/30 bg-amber-500/12 px-2.5 py-1 font-mono text-[11px] text-amber-200">
                      +{(selectedItem.gapCp / 100).toFixed(1)} over #2 move
                    </span>
                  )}
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <h3 className="font-display text-lg font-bold text-white sm:text-xl">
                    {phase === "solved"
                      ? `Nailed it! ${selectedItem.san}${selectedItem.isStrictBrilliant ? "!!" : "!"}`
                      : phase === "revealed"
                      ? `Your Game Brilliancy: ${selectedItem.san}${selectedItem.isStrictBrilliant ? "!!" : "!"}`
                      : phase === "wrong"
                      ? `Not quite — ${attemptMoveSan || "that move"} misses the sacrifice`
                      : `Relive your ${selectedItem.categoryLabel.toLowerCase()} as ${selectedItem.userColor}`}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-300 sm:text-sm">
                    {phase === "solving"
                      ? `In your actual ${selectedItem.timeControlLabel} game (${selectedItem.openingName}), you unleashed a sound tactical sacrifice right here. Find the move you played on the board.`
                      : phase === "wrong"
                      ? checkingAttempt
                        ? "Checking candidate continuation with Stockfish Depth 13..."
                        : `Engine eval after ${attemptMoveSan}: ${
                            attemptEval
                              ? formatEval(attemptEval.cp * evalSign, attemptEval.mateIn)
                              : "weaker"
                          }. Reset to try the sacrifice again or reveal it below.`
                      : `Verified at Stockfish Depth 15 Multi-PV 3 (${selectedItem.cpl} CPL) vs ${selectedItem.opponent.username} on ${formatDate(
                          selectedItem.endTime
                        )}.`}
                  </p>

                  {hintLevel >= 1 && phase === "solving" && (
                    <div className="mt-3 rounded-xl border border-cyan-400/35 bg-gradient-to-r from-cyan-500/15 to-teal-500/12 px-3 py-2 text-xs text-cyan-100">
                      <strong className="font-semibold">Hint:</strong> Look for a
                      forcing{" "}
                      <span className="font-semibold text-white">
                        {selectedItem.sacrificedPieceName}
                      </span>{" "}
                      {selectedItem.categoryLabel.toLowerCase()}
                      {hintLevel >= 2
                        ? ` launching from ${selectedItem.from.toUpperCase()}.`
                        : " that creates immediate tempo."}
                    </div>
                  )}
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center gap-2">
                  {phase === "solving" && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          playSelect();
                          setHintLevel((h) => (h < 2 ? ((h + 1) as 0 | 1 | 2) : 2));
                        }}
                        className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/20"
                      >
                        <Lightbulb className="h-3.5 w-3.5" />
                        {hintLevel === 0
                          ? "Motif Hint"
                          : hintLevel === 1
                          ? "Highlight Piece"
                          : "Piece Highlighted"}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          playBrilliant();
                          setPhase("revealed");
                          setStepIndex(0);
                          void fetchCoachBreakdown(selectedItem);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/12"
                      >
                        <Eye className="h-3.5 w-3.5 text-amber-300" />
                        Reveal !! Move
                      </button>
                    </>
                  )}

                  {phase !== "solving" && (
                    <button
                      type="button"
                      onClick={() => {
                        playSelect();
                        setPhase("solving");
                        setAttemptedUci(null);
                        setAttemptEval(null);
                        setHintLevel(0);
                        setStepIndex(0);
                        setDisplayFen(selectedItem.fenBefore);
                      }}
                      className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/12"
                    >
                      <RotateCcw className="h-3.5 w-3.5 text-cyan-300" />
                      Try Again
                    </button>
                  )}

                  {selectedItem.gameUrl && (
                    <a
                      href={selectedItem.gameUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium text-slate-300 transition hover:bg-white/10 hover:text-white"
                    >
                      <ExternalLink className="h-3.5 w-3.5 text-cyan-300" />
                      Chess.com Game
                    </a>
                  )}
                </div>

                {/* Stockfish Top Lines Table */}
                <div className="rounded-2xl border border-white/10 bg-[#070b14]/80 p-3.5">
                  <p className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Depth 15 Multi-PV Engine Verification
                  </p>
                  <div className="space-y-1.5">
                    {selectedItem.evalBefore.lines.slice(0, 3).map((line) => {
                      const lineSan = pvUciToSan(
                        selectedItem.fenBefore,
                        line.pvUci,
                        4
                      ).join(" ");
                      const isThisMove = line.pvUci[0] === selectedItem.uci;
                      const showMoves = phase !== "solving";
                      return (
                        <div
                          key={line.multipv}
                          className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 font-mono text-[11px] ${
                            isThisMove && showMoves
                              ? "border-cyan-400/50 bg-gradient-to-r from-cyan-500/18 to-teal-500/14 text-cyan-100"
                              : "border-white/[0.06] bg-white/[0.02] text-slate-300"
                          }`}
                        >
                          <span className="truncate">
                            #{line.multipv}{" "}
                            {showMoves
                              ? lineSan
                              : isThisMove
                              ? "Hidden Brilliant Line"
                              : `Alternative #${line.multipv}`}
                          </span>
                          <span className="shrink-0 font-bold text-white">
                            {formatEval(line.cp * evalSign, line.mateIn)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Coach Tactical Breakdown */}
                {(loadingExplain || explanation) && (
                  <div className="rounded-2xl border border-cyan-400/35 bg-gradient-to-br from-cyan-500/[0.12] to-teal-500/[0.08] p-4">
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-cyan-300" />
                      <h4 className="font-display text-sm font-bold text-white">
                        {loadingExplain
                          ? "Coach analyzing the sacrifice..."
                          : explanation?.headline}
                      </h4>
                    </div>
                    {!loadingExplain && explanation && (
                      <div className="mt-2 space-y-2 text-xs leading-relaxed text-slate-200">
                        <p>{explanation.whyBestWorks}</p>
                        <p className="text-slate-300">{explanation.comparison}</p>
                        <p className="rounded-xl border border-white/10 bg-black/25 px-3 py-2 text-[11px] text-cyan-100">
                          <strong className="text-white">Rule of thumb:</strong>{" "}
                          {explanation.keyTakeaway}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 font-mono text-[11px] text-slate-400">
                <span>{selectedItem.openingName}</span>
                <span className="capitalize">
                  Result: {selectedItem.gameResult} · {selectedItem.timeControlLabel}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  // VAULT GALLERY VIEW
  return (
    <section className="mx-auto max-w-6xl space-y-5">
      {/* Header Hero Card */}
      <div className="glass-card relative overflow-hidden rounded-3xl border border-cyan-400/40 bg-gradient-to-br from-cyan-500/[0.12] via-teal-500/[0.08] to-transparent p-5 sm:p-6 shadow-[0_20px_60px_-20px_rgba(34,211,238,0.4)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-gradient-to-br from-cyan-400/30 via-teal-400/20 to-transparent blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-20 -left-20 h-56 w-56 rounded-full bg-gradient-to-tr from-teal-500/22 via-cyan-500/15 to-transparent blur-3xl"
        />
        <div className="relative z-10 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-gradient-to-r from-amber-400/20 to-cyan-400/20 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-200">
                <Crown className="h-3 w-3 text-amber-300" />
                PREMIUM Lifetime !! Vault
              </span>
              <span className="rounded-full border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-cyan-200">
                @{username}
              </span>
            </div>

            <h2 className="mt-2 font-display text-xl font-bold text-white sm:text-2xl">
              Your Lifetime{" "}
              <span className="text-cyan-300">!! Brilliant Moves</span> &amp;
              Sacrifices
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-300 sm:text-sm">
              Every standard game in your Chess.com history is screened for genuine
              piece sacrifices and verified with Stockfish Depth 15 Multi-PV 3 so you
              can inspect or relive your sharpest ideas.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {isScanning ? (
              <button
                type="button"
                onClick={() => {
                  playSelect();
                  onCancelScan();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/35 bg-rose-500/15 px-3.5 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25"
              >
                Stop Lifetime Scan
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  playSelect();
                  onRescan();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/50 bg-gradient-to-r from-cyan-500/25 to-teal-500/20 px-4 py-2 text-xs font-bold text-white transition hover:brightness-110"
              >
                <RefreshCw className="h-3.5 w-3.5 text-cyan-300" />
                Rescan Lifetime
              </button>
            )}
          </div>
        </div>

        {/* Live Scan Progress Bar or Stats Row */}
        {isScanning ? (
          <div className="relative z-10 mt-4 rounded-2xl border border-cyan-400/35 bg-black/30 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="flex items-center gap-2 font-semibold text-cyan-200">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {progress.stage === "fetching"
                  ? "Fetching all lifetime archive months..."
                  : progress.stage === "prefiltering"
                  ? `Scanning sacrifice candidates across ${progress.fetchedGames} lifetime games...`
                  : progress.stage === "screening"
                  ? `Stockfish Depth 10 screening (${progress.screenedCount}/${progress.candidatesTotal} sacrifices)...`
                  : `Multi-PV 3 Depth 15 verification (${progress.verifiedCount}/${progress.verifiedTotal})...`}
              </span>
              <span className="font-mono text-[11px] text-slate-300">
                {scanPercent}% · {progress.strictBrilliantCount} !! ·{" "}
                {progress.sharpSacCount} !
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-teal-300 to-cyan-200 transition-all duration-300"
                style={{ width: `${Math.max(5, scanPercent)}%` }}
              />
            </div>
          </div>
        ) : (
          <div className="relative z-10 mt-4 flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-300">
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-3 py-1.5">
              <Flame className="h-3.5 w-3.5 text-cyan-300" />
              <strong className="text-white">{strictCount}</strong> Strict !!
              Brilliants
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5">
              <Swords className="h-3.5 w-3.5 text-amber-300" />
              <strong className="text-white">{items.length}</strong> Total verified
              sacrifices
            </span>
            {progress.totalStandardGames > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5">
                <Trophy className="h-3.5 w-3.5 text-emerald-300" />
                {progress.fetchedGames} / {progress.totalStandardGames} standard games
                ({progress.monthsCount}m)
              </span>
            )}
            {lastUpdatedAt && (
              <span className="text-slate-400">
                Cached at {formatScanTime(lastUpdatedAt)}
              </span>
            )}
          </div>
        )}

        {progress.stage === "error" && progress.errorMessage && (
          <p className="relative z-10 mt-3 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {progress.errorMessage}
          </p>
        )}
      </div>

      {/* Filter & Sort Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "strict", label: `Brilliants !! (${strictCount})` },
              { id: "all", label: `All Sacrifices (${items.length})` },
              { id: "queen_sac", label: "Queen Sacs" },
              { id: "exchange_sac", label: "Exchange Sacs" },
              { id: "piece_sac", label: "Piece Sacs" },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                playSelect();
                setFilter(f.id);
              }}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                filter === f.id
                  ? "bg-gradient-to-r from-cyan-400 to-teal-400 text-slate-950 shadow"
                  : "glass-pill text-slate-300 hover:bg-white/10 hover:text-white"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 font-mono text-[11px]">
          <span className="text-slate-400">Sort:</span>
          {(
            [
              { id: "brilliance", label: "Sharpest !!" },
              { id: "newest", label: "Newest" },
              { id: "opponent", label: "Highest Opp" },
            ] as const
          ).map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                playSelect();
                setSortBy(s.id);
              }}
              className={`rounded-lg px-2.5 py-1 transition ${
                sortBy === s.id
                  ? "border border-cyan-400/55 bg-cyan-500/20 font-bold text-cyan-200"
                  : "border border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {strictCount === 0 && items.length > 0 && !isScanning && (
        <div className="rounded-2xl border border-amber-400/25 bg-amber-500/[0.07] px-4 py-2.5 text-xs text-amber-100">
          Zero sacrifices in this archive met strict uniqueness thresholds (a genuine
          legal piece sacrifice with ≥ 12% win-chance (+1.40 eval) lead over the #2
          move from a non-crushing position). Showing your sound sharp sacrifices
          (!); click any card to relive the tactic!
        </div>
      )}

      {/* Vault Grid */}
      {filteredItems.length === 0 ? (
        <div className="glass-panel rounded-3xl p-8 text-center">
          <p className="font-display text-base font-semibold text-white">
            {isScanning
              ? "Searching your lifetime games for sound tactical sacrifices..."
              : "No sacrifices match the active filter yet."}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {isScanning
              ? "Cards will stream in here as Stockfish finishes Depth 15 Multi-PV verification."
              : "Try switching to All Sacrifices or triggering a fresh Rescan Lifetime."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredItems.map((item, idx) => (
            <motion.div
              key={item.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, delay: Math.min(idx * 0.03, 0.35) }}
              className={`glass-panel group relative flex flex-col justify-between overflow-hidden rounded-3xl border p-4 transition hover:-translate-y-0.5 ${
                item.isStrictBrilliant
                  ? "border-cyan-400/45 bg-gradient-to-br from-cyan-500/[0.12] via-teal-500/[0.08] to-transparent shadow-[0_12px_36px_-14px_rgba(34,211,238,0.45)] hover:border-cyan-300/80"
                  : "border-white/12 hover:border-amber-400/45"
              }`}
            >
              <div>
                {/* Board Thumbnail */}
                <div
                  className={`relative mx-auto aspect-square w-full max-w-[260px] rounded-xl p-1 ${
                    item.isStrictBrilliant
                      ? "border border-cyan-400/40 bg-[#07151f] shadow-[0_0_24px_-8px_rgba(34,211,238,0.4)]"
                      : "border border-white/10 bg-[#081018]"
                  }`}
                >
                  <Chessboard
                    options={{
                      id: `thumb-${sanitizeDomId(item.id)}`,
                      position: item.fenAfter,
                      boardOrientation: item.userColor,
                      allowDragging: false,
                      arrows: [
                        {
                          startSquare: item.from,
                          endSquare: item.to,
                          color: item.isStrictBrilliant
                            ? "rgba(34, 211, 238, 0.92)"
                            : "rgba(251, 191, 36, 0.85)",
                        },
                      ],
                      boardStyle: {
                        borderRadius: "8px",
                        pointerEvents: "none",
                      },
                      darkSquareStyle: { backgroundColor: "#172531" },
                      lightSquareStyle: { backgroundColor: "#293f4f" },
                    }}
                  />
                  <BrilliantSquareBadge
                    square={item.to}
                    orientation={item.userColor}
                    isStrict={item.isStrictBrilliant}
                    size="sm"
                  />
                </div>

                {/* Move Header */}
                <div className="mt-3.5 flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`rounded-md px-2 py-0.5 font-mono text-xs font-black ${
                          item.isStrictBrilliant
                            ? "bg-gradient-to-r from-cyan-400 to-teal-300 text-slate-950 shadow-[0_0_12px_-2px_rgba(34,211,238,0.5)]"
                            : "bg-amber-400 text-slate-950"
                        }`}
                      >
                        {item.moveNumber}
                        {item.userColor === "white" ? "." : "..."}{" "}
                        {item.san}
                        {item.isStrictBrilliant ? "!!" : "!"}
                      </span>
                      <span className="text-[11px] font-semibold text-slate-200">
                        {item.categoryLabel}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-xs text-slate-400">
                      vs {item.opponent.username} ({item.opponent.rating}) ·{" "}
                      <span className="capitalize">{item.gameResult}</span>
                    </p>
                  </div>

                  {item.secondBestCp !== null && item.gapCp > 0 && (
                    <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] text-cyan-200">
                      +{(item.gapCp / 100).toFixed(1)} vs #2
                    </span>
                  )}
                </div>

                <p className="mt-1.5 truncate font-mono text-[10px] text-slate-400">
                  {item.openingName} · {item.timeControlLabel} ·{" "}
                  {formatDate(item.endTime)}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  playSelect();
                  setSelectedId(item.id);
                }}
                className={`mt-4 flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition ${
                  item.isStrictBrilliant
                    ? "bg-gradient-to-r from-cyan-400 to-teal-400 text-slate-950 shadow-[0_0_18px_-4px_rgba(34,211,238,0.55)] hover:brightness-110"
                    : "border border-amber-400/40 bg-amber-400/15 text-amber-200 hover:bg-amber-400/25"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                Relive {item.isStrictBrilliant ? "!!" : "!"} Moment
              </button>
            </motion.div>
          ))}
        </div>
      )}
    </section>
  );
}
