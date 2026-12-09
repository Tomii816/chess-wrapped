"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chess } from "chess.js";
import { Chessboard } from "react-chessboard";
import {
  ArrowRight,
  CheckCircle2,
  Compass,
  Eye,
  HelpCircle,
  Lightbulb,
  RotateCcw,
  Sparkles,
  Swords,
  XCircle,
} from "lucide-react";
import { BrilliantSquareBadge } from "@/components/BrilliantVault";
import { EvalBar } from "@/components/EvalBar";
import { useSound } from "@/hooks/useSound";
import { generateHeuristicMoveExplanation } from "@/lib/heuristic-coach";
import { StockfishPool } from "@/lib/stockfish-pool";
import { formatEval, pvUciToSan } from "@/lib/tactics";
import type {
  EvalResult,
  MoveExplanation,
  PuzzleItem,
} from "@/types/chess";

interface PuzzleModeProps {
  puzzles: PuzzleItem[];
  isDeepTier?: boolean;
  initialPuzzleId?: string | null;
  onInspectGame: (gameId: string, ply: number) => void;
}

type PuzzleFilter = "all" | "brilliance" | "rewrite";
type PuzzleStatus = "idle" | "progress" | "wrong" | "solved" | "revealed";

export function PuzzleMode({
  puzzles,
  isDeepTier = false,
  initialPuzzleId,
  onInspectGame,
}: PuzzleModeProps) {
  const {
    playMoveFromFlags,
    playCorrect,
    playBrilliant,
    playWrong,
    playSelect,
  } = useSound();

  const [filter, setFilter] = useState<PuzzleFilter>("all");
  const [activeId, setActiveId] = useState<string>(
    initialPuzzleId && puzzles.some((p) => p.id === initialPuzzleId)
      ? initialPuzzleId
      : puzzles[0]?.id ?? ""
  );

  const [solvedIds, setSolvedIds] = useState<Set<string>>(() => new Set());
  const [stepIndex, setStepIndex] = useState(0);
  const [boardFen, setBoardFen] = useState("");
  const [status, setStatus] = useState<PuzzleStatus>("idle");
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [hintSquare, setHintSquare] = useState<string | null>(null);
  const [showPlayedArrow, setShowPlayedArrow] = useState(false);
  const [attemptMoveUci, setAttemptMoveUci] = useState<string | null>(null);
  const [attemptEval, setAttemptEval] = useState<EvalResult | null>(null);
  const [checkingEngine, setCheckingEngine] = useState(false);
  const [pendingPromo, setPendingPromo] = useState<{
    from: string;
    to: string;
  } | null>(null);

  const [explanation, setExplanation] = useState<MoveExplanation | null>(null);
  const [loadingExplanation, setLoadingExplanation] = useState(false);

  const explanationCacheRef = useRef<Map<string, MoveExplanation>>(new Map());
  const checkPoolRef = useRef<StockfishPool | null>(null);
  const replyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (initialPuzzleId && puzzles.some((p) => p.id === initialPuzzleId)) {
      setFilter("all");
      setActiveId(initialPuzzleId);
    }
  }, [initialPuzzleId, puzzles]);

  useEffect(() => {
    return () => {
      if (replyTimeoutRef.current) clearTimeout(replyTimeoutRef.current);
      checkPoolRef.current?.terminateAll();
      checkPoolRef.current = null;
    };
  }, []);

  const filteredPuzzles = useMemo(() => {
    if (filter === "all") return puzzles;
    return puzzles.filter((p) => p.kind === filter);
  }, [filter, puzzles]);

  const activePuzzle = useMemo(() => {
    return (
      filteredPuzzles.find((p) => p.id === activeId) ??
      filteredPuzzles[0] ??
      puzzles[0] ??
      null
    );
  }, [activeId, filteredPuzzles, puzzles]);

  // Reset board state whenever switching puzzles
  const resetPuzzleState = useCallback((puzzle: PuzzleItem | null) => {
    if (replyTimeoutRef.current) {
      clearTimeout(replyTimeoutRef.current);
      replyTimeoutRef.current = null;
    }
    if (!puzzle) return;
    setBoardFen(puzzle.fen);
    setStepIndex(0);
    setStatus("idle");
    setStatusMessage("");
    setSelectedSquare(null);
    setHintSquare(null);
    setShowPlayedArrow(false);
    setAttemptMoveUci(null);
    setAttemptEval(null);
    setPendingPromo(null);
    setCheckingEngine(false);
    setExplanation(null);
    setLoadingExplanation(false);
  }, []);

  useEffect(() => {
    resetPuzzleState(activePuzzle);
  }, [activePuzzle, resetPuzzleState]);

  const getCheckerPool = () => {
    if (!checkPoolRef.current) {
      checkPoolRef.current = new StockfishPool(1);
    }
    return checkPoolRef.current;
  };

  const fetchMoveExplanation = useCallback(
    async (
      puzzle: PuzzleItem,
      attemptedUci?: string,
      evalAfterAttempt?: EvalResult
    ) => {
      const cacheKey = `${puzzle.id}:${attemptedUci ?? "solution"}`;
      const cached = explanationCacheRef.current.get(cacheKey);
      if (cached) {
        setExplanation(cached);
        return;
      }

      setLoadingExplanation(true);
      const pvUci = puzzle.topLines[0]?.pvUci ?? [puzzle.bestMoveUci];

      try {
        const res = await fetch("/api/coach", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "explain-move",
            fen: puzzle.fen,
            userColor: puzzle.userColor,
            kind: puzzle.kind,
            bestMoveUci: puzzle.bestMoveUci,
            playedMoveUci: puzzle.playedMoveUci,
            attemptedMoveUci: attemptedUci,
            pvUci,
            evalBefore: puzzle.evalBefore,
            evalAfterBest: puzzle.evalAfterBest,
            evalAfterPlayed: puzzle.evalAfterPlayed,
            evalAfterAttempt,
            opponentName: puzzle.opponent.username,
          }),
        });

        if (res.ok) {
          const data = (await res.json()) as MoveExplanation;
          explanationCacheRef.current.set(cacheKey, data);
          setExplanation(data);
        } else {
          const local = generateHeuristicMoveExplanation({
            fen: puzzle.fen,
            userColor: puzzle.userColor,
            kind: puzzle.kind,
            bestMoveUci: puzzle.bestMoveUci,
            playedMoveUci: puzzle.playedMoveUci,
            attemptedMoveUci: attemptedUci,
            pvUci,
            evalBefore: puzzle.evalBefore,
            evalAfterBest: puzzle.evalAfterBest,
            evalAfterPlayed: puzzle.evalAfterPlayed,
            evalAfterAttempt,
            opponentName: puzzle.opponent.username,
          });
          setExplanation(local);
        }
      } catch {
        const local = generateHeuristicMoveExplanation({
          fen: puzzle.fen,
          userColor: puzzle.userColor,
          kind: puzzle.kind,
          bestMoveUci: puzzle.bestMoveUci,
          playedMoveUci: puzzle.playedMoveUci,
          attemptedMoveUci: attemptedUci,
          pvUci,
          evalBefore: puzzle.evalBefore,
          evalAfterBest: puzzle.evalAfterBest,
          evalAfterPlayed: puzzle.evalAfterPlayed,
          evalAfterAttempt,
          opponentName: puzzle.opponent.username,
        });
        setExplanation(local);
      } finally {
        setLoadingExplanation(false);
      }
    },
    []
  );

  const attemptUserMove = useCallback(
    (from: string, to: string, promotion?: string): boolean => {
      if (!activePuzzle || !boardFen) return false;
      if (status === "solved" || status === "revealed" || checkingEngine) {
        return false;
      }

      let chess: Chess;
      try {
        chess = new Chess(boardFen);
      } catch {
        return false;
      }

      const expectedTurn = activePuzzle.userColor === "white" ? "w" : "b";
      if (chess.turn() !== expectedTurn) return false;

      // Detect promotion if no promotion chosen yet
      const piece = chess.get(from as Parameters<Chess["get"]>[0]);
      if (
        !promotion &&
        piece?.type === "p" &&
        ((piece.color === "w" && to[1] === "8") ||
          (piece.color === "b" && to[1] === "1"))
      ) {
        const legalPromos = chess
          .moves({
            square: from as Parameters<Chess["moves"]>[0]["square"],
            verbose: true,
          })
          .filter((m) => m.to === to && m.promotion);
        if (legalPromos.length > 0) {
          setPendingPromo({ from, to });
          return false;
        }
      }

      const prevFen = boardFen;
      let playedMove;
      try {
        playedMove = chess.move({ from, to, promotion: promotion ?? "q" });
      } catch {
        return false;
      }

      const uci = `${playedMove.from}${playedMove.to}${playedMove.promotion ?? ""}`;
      const nextFen = chess.fen();
      setSelectedSquare(null);
      setHintSquare(null);
      setPendingPromo(null);

      const expectedUci = activePuzzle.solutionLineUci[stepIndex];
      const isDirectMatch = Boolean(expectedUci && uci === expectedUci);

      if (isDirectMatch) {
        setBoardFen(nextFen);
        setAttemptMoveUci(null);
        setAttemptEval(null);
        playMoveFromFlags(playedMove.san, playedMove.flags);

        const nextStep = stepIndex + 1;
        if (nextStep < activePuzzle.solutionLineUci.length) {
          setStatus("progress");
          setStatusMessage("Great start — keep calculating the follow-up!");
          const oppUci = activePuzzle.solutionLineUci[nextStep];

          replyTimeoutRef.current = setTimeout(() => {
            try {
              const replyChess = new Chess(nextFen);
              const oppMove = replyChess.move({
                from: oppUci.slice(0, 2),
                to: oppUci.slice(2, 4),
                promotion: oppUci.length > 4 ? oppUci[4] : undefined,
              });
              setBoardFen(replyChess.fen());
              setStepIndex(nextStep + 1);
              playMoveFromFlags(oppMove.san, oppMove.flags);
            } catch {
              setStatus("solved");
              setSolvedIds((prev) => new Set(prev).add(activePuzzle.id));
              if (activePuzzle.isBrilliantMove) playBrilliant();
              else playCorrect();
              void fetchMoveExplanation(activePuzzle);
            }
          }, 440);
          return true;
        }

        setStatus("solved");
        setStatusMessage(
          activePuzzle.isBrilliantMove
            ? `Brilliant!! ${playedMove.san}!! matched your brilliant sacrifice.`
            : activePuzzle.kind === "brilliance"
            ? `Nailed it! ${playedMove.san} matched your game's top move.`
            : `Solved! ${playedMove.san} rewrites the turning point cleanly.`
        );
        setSolvedIds((prev) => new Set(prev).add(activePuzzle.id));
        if (activePuzzle.isBrilliantMove) playBrilliant();
        else playCorrect();
        void fetchMoveExplanation(activePuzzle);
        return true;
      }

      // Valid legal move that isn't the primary expected move
      setBoardFen(nextFen);
      playMoveFromFlags(playedMove.san, playedMove.flags);
      setAttemptMoveUci(uci);

      if (stepIndex === 0) {
        setCheckingEngine(true);
        const puzzleSnapshot = activePuzzle;
        const moveSan = playedMove.san;
        const isMate = chess.isCheckmate();

        void (async () => {
          try {
            const evalAfterAttempt = await getCheckerPool().evaluatePosition(
              nextFen,
              {
                depth: isDeepTier ? 15 : 13,
                movetime: isDeepTier ? 700 : 480,
                multiPv: 1,
              }
            );
            setAttemptEval(evalAfterAttempt);

            const moverSign = puzzleSnapshot.userColor === "white" ? 1 : -1;
            const bestUserCp = puzzleSnapshot.evalBefore.cp * moverSign;
            const attemptUserCp = evalAfterAttempt.cp * moverSign;
            const delta = bestUserCp - attemptUserCp;

            const sameMate =
              puzzleSnapshot.evalBefore.mateIn !== null &&
              evalAfterAttempt.mateIn !== null &&
              puzzleSnapshot.evalBefore.mateIn * moverSign > 0 &&
              evalAfterAttempt.mateIn * moverSign > 0;

            if (delta <= 30 || sameMate || isMate) {
              setStatus("solved");
              setStatusMessage(
                `Strong find! ${moveSan} is equally winning (${formatEval(
                  evalAfterAttempt.cp,
                  evalAfterAttempt.mateIn
                )}). Engine also loved ${puzzleSnapshot.bestMoveSan}.`
              );
              setSolvedIds((prev) => new Set(prev).add(puzzleSnapshot.id));
              playCorrect();
              void fetchMoveExplanation(puzzleSnapshot, uci, evalAfterAttempt);
              return;
            }

            playWrong();
            setBoardFen(prevFen);
            setStatus("wrong");
            setStatusMessage(
              `${moveSan} shifts the eval to ${formatEval(
                evalAfterAttempt.cp,
                evalAfterAttempt.mateIn
              )}. Try another move or reveal the engine's top line.`
            );
            void fetchMoveExplanation(puzzleSnapshot, uci, evalAfterAttempt);
          } catch {
            playWrong();
            setBoardFen(prevFen);
            setStatus("wrong");
            setStatusMessage(
              `${moveSan} isn't the sharpest follow-up here. Try again!`
            );
          } finally {
            setCheckingEngine(false);
          }
        })();
        return true;
      }

      // Wrong follow-up on move 2 of a tactic
      replyTimeoutRef.current = setTimeout(() => {
        playWrong();
        setBoardFen(prevFen);
        setStatus("wrong");
        setStatusMessage(
          `${playedMove.san} lets the advantage slip on the follow-up. Try finishing the combo!`
        );
      }, 360);
      return true;
    },
    [
      activePuzzle,
      boardFen,
      checkingEngine,
      fetchMoveExplanation,
      isDeepTier,
      playCorrect,
      playMoveFromFlags,
      playWrong,
      status,
      stepIndex,
    ]
  );

  const legalTargets = useMemo(() => {
    const map = new Map<string, boolean>();
    if (!selectedSquare || !boardFen) return map;
    try {
      const chess = new Chess(boardFen);
      const moves = chess.moves({
        square: selectedSquare as Parameters<Chess["moves"]>[0]["square"],
        verbose: true,
      });
      for (const m of moves) {
        map.set(m.to, m.isCapture() || Boolean(map.get(m.to)));
      }
      return map;
    } catch {
      return map;
    }
  }, [boardFen, selectedSquare]);

  const handleSquareClick = ({
    square,
  }: {
    piece: { pieceType: string } | null;
    square: string;
  }) => {
    if (!activePuzzle || !boardFen) return;
    if (status === "solved" || status === "revealed" || checkingEngine) return;

    const expectedTurn = activePuzzle.userColor === "white" ? "w" : "b";

    if (selectedSquare && legalTargets.has(square)) {
      void attemptUserMove(selectedSquare, square);
      return;
    }

    try {
      const chess = new Chess(boardFen);
      if (chess.turn() !== expectedTurn) return;
      const sqPiece = chess.get(square as Parameters<Chess["get"]>[0]);
      if (sqPiece && sqPiece.color === expectedTurn) {
        playSelect();
        setSelectedSquare((prev) => (prev === square ? null : square));
      } else {
        setSelectedSquare(null);
      }
    } catch {
      setSelectedSquare(null);
    }
  };

  const handleShowSolution = () => {
    if (!activePuzzle) return;
    playSelect();
    setShowPlayedArrow(activePuzzle.kind === "rewrite");
    setStatus("revealed");
    try {
      const chess = new Chess(activePuzzle.fen);
      const uci = activePuzzle.bestMoveUci;
      const mv = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? uci[4] : undefined,
      });
      setBoardFen(chess.fen());
      playMoveFromFlags(mv.san, mv.flags);
      setStatusMessage(
        `Engine best move: ${activePuzzle.bestMoveSan} (${formatEval(
          activePuzzle.evalBefore.cp,
          activePuzzle.evalBefore.mateIn
        )}).`
      );
    } catch {
      setStatusMessage(`Engine best move: ${activePuzzle.bestMoveSan}.`);
    }
    void fetchMoveExplanation(activePuzzle, attemptMoveUci ?? undefined, attemptEval ?? undefined);
  };

  const handleShowHint = () => {
    if (!activePuzzle) return;
    playSelect();
    const targetMove =
      activePuzzle.solutionLineUci[stepIndex] ?? activePuzzle.bestMoveUci;
    setHintSquare(targetMove.slice(0, 2));
    setSelectedSquare(targetMove.slice(0, 2));
  };

  const handleNextPuzzle = () => {
    if (!activePuzzle || filteredPuzzles.length <= 1) return;
    playSelect();
    const idx = filteredPuzzles.findIndex((p) => p.id === activePuzzle.id);
    const next = filteredPuzzles[(idx + 1) % filteredPuzzles.length];
    setActiveId(next.id);
  };

  if (!activePuzzle) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 text-center">
        <div className="glass-card rounded-3xl p-8">
          <p className="font-display text-lg font-bold text-white">
            No tactical puzzles could be extracted from this sample.
          </p>
          <p className="mt-2 text-sm text-slate-300">
            Try inspecting all games in the Scanned Games Explorer or running a
            deeper scan.
          </p>
        </div>
      </div>
    );
  }

  // Visual arrows (green for best move, red for what was played in rewrite puzzles)
  const arrows: Array<{ startSquare: string; endSquare: string; color: string }> = [];
  if (status === "solved" || status === "revealed") {
    const best = activePuzzle.bestMoveUci;
    if (best.length >= 4) {
      arrows.push({
        startSquare: best.slice(0, 2),
        endSquare: best.slice(2, 4),
        color:
          activePuzzle.isBrilliantMove || activePuzzle.kind === "brilliance"
            ? "rgba(34, 211, 238, 0.92)"
            : "rgba(52, 211, 153, 0.88)",
      });
    }
    if (
      activePuzzle.kind === "rewrite" &&
      activePuzzle.playedMoveUci.length >= 4
    ) {
      arrows.push({
        startSquare: activePuzzle.playedMoveUci.slice(0, 2),
        endSquare: activePuzzle.playedMoveUci.slice(2, 4),
        color: "rgba(251, 113, 133, 0.88)",
      });
    }
  } else if (showPlayedArrow && activePuzzle.playedMoveUci.length >= 4) {
    arrows.push({
      startSquare: activePuzzle.playedMoveUci.slice(0, 2),
      endSquare: activePuzzle.playedMoveUci.slice(2, 4),
      color: "rgba(251, 113, 133, 0.85)",
    });
  }

  const squareStyles: Record<string, React.CSSProperties> = {};
  if (selectedSquare) {
    squareStyles[selectedSquare] = {
      backgroundColor: "rgba(139, 92, 246, 0.45)",
    };
  }
  if (hintSquare) {
    squareStyles[hintSquare] =
      activePuzzle.isBrilliantMove || activePuzzle.kind === "brilliance"
        ? {
            boxShadow: "inset 0 0 0 3px rgba(34, 211, 238, 0.92)",
            backgroundColor: "rgba(34, 211, 238, 0.28)",
          }
        : {
            boxShadow: "inset 0 0 0 3px rgba(52, 211, 153, 0.9)",
            backgroundColor: "rgba(52, 211, 153, 0.25)",
          };
  }
  if (attemptMoveUci && status === "wrong") {
    squareStyles[attemptMoveUci.slice(0, 2)] = {
      backgroundColor: "rgba(245, 158, 11, 0.35)",
    };
    squareStyles[attemptMoveUci.slice(2, 4)] = {
      backgroundColor: "rgba(244, 63, 94, 0.38)",
    };
  }
  for (const [sq, isCapture] of legalTargets.entries()) {
    squareStyles[sq] = isCapture
      ? {
          ...squareStyles[sq],
          boxShadow: "inset 0 0 0 3px rgba(34, 211, 238, 0.78)",
          backgroundImage:
            "radial-gradient(circle, transparent 58%, rgba(34, 211, 238, 0.45) 64%, transparent 74%)",
        }
      : {
          ...squareStyles[sq],
          backgroundImage:
            "radial-gradient(circle, rgba(34, 211, 238, 0.65) 20%, transparent 24%)",
        };
  }

  const currentEval =
    status === "wrong" && attemptEval
      ? attemptEval
      : status === "solved" || status === "revealed"
      ? activePuzzle.evalAfterBest
      : activePuzzle.evalBefore;

  const isBoardInteractive =
    status !== "solved" && status !== "revealed" && !checkingEngine;

  const isBrilliantGlow = Boolean(
    activePuzzle &&
      (activePuzzle.isBrilliantMove ||
        (activePuzzle.kind === "brilliance" &&
          (status === "solved" || status === "revealed")))
  );

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
      {/* Top Filter & Puzzle Deck Navigator */}
      <div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "all", label: `All Moments (${puzzles.length})` },
              {
                id: "brilliance",
                label: `Relive Brilliance (${
                  puzzles.filter((p) => p.kind === "brilliance").length
                })`,
              },
              {
                id: "rewrite",
                label: `Rewrite History (${
                  puzzles.filter((p) => p.kind === "rewrite").length
                })`,
              },
            ] as Array<{ id: PuzzleFilter; label: string }>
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
                  ? "bg-white/14 text-white border border-white/20"
                  : "border border-white/8 bg-white/[0.03] text-slate-400 hover:text-slate-200"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 font-mono text-xs text-emerald-300">
            {solvedIds.size}/{puzzles.length} Solved
          </span>
          {filteredPuzzles.map((p, idx) => {
            const isCurrent = p.id === activePuzzle.id;
            const isSolved = solvedIds.has(p.id);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  playSelect();
                  setActiveId(p.id);
                }}
                className={`flex h-8 min-w-8 items-center justify-center gap-1 rounded-xl border px-2 font-mono text-xs font-semibold transition ${
                  isCurrent
                    ? "border-cyan-400/60 bg-cyan-400/20 text-white"
                    : isSolved
                    ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-300"
                    : "border-white/10 bg-white/[0.04] text-slate-400 hover:text-white"
                }`}
              >
                {idx + 1}
                {isSolved && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Board + Eval Bar */}
        <div className="lg:col-span-6">
          <div
            className={`glass-card relative overflow-hidden rounded-3xl p-4 sm:p-5 transition-all duration-300 ${
              isBrilliantGlow
                ? "border border-cyan-400/55 bg-gradient-to-br from-cyan-500/[0.16] via-teal-500/[0.12] to-transparent shadow-[0_0_64px_-12px_rgba(34,211,238,0.58),0_0_30px_-8px_rgba(20,184,166,0.45)]"
                : ""
            }`}
          >
            {isBrilliantGlow && (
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
            <div className="flex items-stretch gap-3">
              <EvalBar
                cp={currentEval.cp}
                mateIn={currentEval.mateIn}
                orientation={activePuzzle.userColor}
              />

              <div
                className={`relative flex-1 overflow-hidden rounded-2xl border shadow-2xl transition-all duration-300 ${
                  isBrilliantGlow
                    ? "border-cyan-300/65 shadow-[0_0_32px_-6px_rgba(34,211,238,0.55)]"
                    : "border-white/15"
                }`}
              >
                <Chessboard
                  options={{
                    id: `puzzle-board-${activePuzzle.id.replace(/[^a-zA-Z0-9_-]/g, "_")}`,
                    position: boardFen || activePuzzle.fen,
                    boardOrientation: activePuzzle.userColor,
                    allowDragging: isBoardInteractive,
                    canDragPiece: ({ piece }) => {
                      if (!isBoardInteractive) return false;
                      const expected =
                        activePuzzle.userColor === "white" ? "w" : "b";
                      return piece.pieceType.startsWith(expected);
                    },
                    onPieceDrop: ({ sourceSquare, targetSquare }) => {
                      if (!targetSquare || sourceSquare === targetSquare) {
                        return false;
                      }
                      return attemptUserMove(sourceSquare, targetSquare);
                    },
                    onSquareClick: handleSquareClick,
                    arrows,
                    clearArrowsOnPositionChange: false,
                    clearArrowsOnClick: false,
                    squareStyles,
                    darkSquareStyle: { backgroundColor: "#44516c" },
                    lightSquareStyle: { backgroundColor: "#cdd5e3" },
                    boardStyle: {
                      borderRadius: "14px",
                      overflow: "hidden",
                    },
                    animationDurationInMs: 180,
                  }}
                />

                {activePuzzle.isBrilliantMove &&
                  (status === "solved" || status === "revealed") && (
                    <BrilliantSquareBadge
                      square={activePuzzle.bestMoveUci.slice(2, 4)}
                      orientation={activePuzzle.userColor}
                      isStrict
                      size="md"
                    />
                  )}

                {/* Inline Pawn Promotion Picker */}
                {pendingPromo && (
                  <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm">
                    <div className="glass-card rounded-2xl p-4 text-center">
                      <p className="font-display text-xs font-semibold uppercase tracking-wider text-slate-300">
                        Promote Pawn To
                      </p>
                      <div className="mt-3 flex items-center gap-2">
                        {(
                          [
                            { code: "q", label: "Queen" },
                            { code: "r", label: "Rook" },
                            { code: "b", label: "Bishop" },
                            { code: "n", label: "Knight" },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.code}
                            type="button"
                            onClick={() => {
                              const { from, to } = pendingPromo;
                              setPendingPromo(null);
                              void attemptUserMove(from, to, opt.code);
                            }}
                            className="rounded-xl border border-white/15 bg-white/10 px-3 py-2 font-display text-xs font-bold text-white transition hover:border-cyan-400/50 hover:bg-cyan-400/20"
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Arrow Legend */}
            {(arrows.length > 0 || showPlayedArrow) && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-slate-300">
                <div className="flex items-center gap-4">
                  {(status === "solved" || status === "revealed") && (
                    <span className="flex items-center gap-1.5">
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${
                          activePuzzle.isBrilliantMove ||
                          activePuzzle.kind === "brilliance"
                            ? "bg-cyan-400"
                            : "bg-emerald-400"
                        }`}
                      />
                      Best ({activePuzzle.bestMoveSan})
                    </span>
                  )}
                  {(activePuzzle.kind === "rewrite" &&
                    (status === "solved" ||
                      status === "revealed" ||
                      showPlayedArrow)) && (
                    <span className="flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
                      Played ({activePuzzle.playedMoveSan})
                    </span>
                  )}
                </div>
                <span className="font-mono text-[10px] text-slate-400">
                  Depth {activePuzzle.evalBefore.depth}
                </span>
              </div>
            )}
            </div>
          </div>
        </div>

        {/* Right Side: Prompt, Controls, Feedback & AI Breakdown */}
        <div className="space-y-4 lg:col-span-6">
          <div className="glass-card rounded-3xl p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wider ${
                  activePuzzle.isBrilliantMove
                    ? "border border-cyan-300/55 bg-gradient-to-r from-cyan-500/25 to-teal-500/20 text-cyan-200 shadow-[0_0_16px_-4px_rgba(34,211,238,0.5)]"
                    : activePuzzle.kind === "brilliance"
                    ? "border border-cyan-400/35 bg-cyan-500/15 text-cyan-300"
                    : "border border-rose-400/35 bg-rose-500/15 text-rose-300"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                {activePuzzle.isBrilliantMove
                  ? "!! TRUE BRILLIANT · Relive Your Brilliance"
                  : activePuzzle.kind === "brilliance"
                  ? "Relive Your Brilliance"
                  : "Rewrite History"}
              </span>

              <span className="font-mono text-xs text-slate-400">
                Move {activePuzzle.moveNumber} ·{" "}
                {activePuzzle.userColor === "white" ? "White" : "Black"} to play
              </span>
            </div>

            <h2 className="mt-3 font-display text-xl font-bold text-white sm:text-2xl">
              {activePuzzle.isBrilliantMove
                ? "Find the !! sacrifice you unleashed!"
                : activePuzzle.kind === "brilliance"
                ? "Spot the brilliant move you found!"
                : "Find the saving move you missed!"}
            </h2>

            <p className="mt-1.5 text-xs leading-relaxed text-slate-300 sm:text-sm">
              vs{" "}
              <strong className="text-white">
                {activePuzzle.opponent.username}
              </strong>{" "}
              ({activePuzzle.opponent.rating}) · {activePuzzle.openingName} ·{" "}
              {activePuzzle.timeControlLabel}
              {activePuzzle.solutionLineUci.length >= 3 && (
                <span className="ml-1.5 rounded bg-violet-500/20 px-1.5 py-0.5 font-mono text-[10px] text-violet-200">
                  {Math.ceil(activePuzzle.solutionLineUci.length / 2)}-move tactic
                </span>
              )}
            </p>

            {/* Interactive Status Banner */}
            {(status !== "idle" || checkingEngine) && (
              <div
                className={`mt-4 flex items-start gap-2.5 rounded-2xl border p-3.5 text-xs sm:text-sm ${
                  checkingEngine
                    ? "border-cyan-400/30 bg-cyan-500/10 text-cyan-200"
                    : status === "solved"
                    ? activePuzzle.isBrilliantMove ||
                      activePuzzle.kind === "brilliance"
                      ? "border-cyan-400/45 bg-gradient-to-r from-cyan-500/18 to-teal-500/14 text-cyan-100"
                      : "border-emerald-400/35 bg-emerald-500/12 text-emerald-200"
                    : status === "progress"
                    ? "border-violet-400/35 bg-violet-500/12 text-violet-200"
                    : status === "wrong"
                    ? "border-rose-400/35 bg-rose-500/12 text-rose-200"
                    : "border-cyan-400/30 bg-cyan-500/10 text-cyan-200"
                }`}
              >
                {status === "solved" ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
                ) : status === "wrong" ? (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
                ) : (
                  <Swords className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" />
                )}
                <span>
                  {checkingEngine
                    ? "Checking your move with Stockfish..."
                    : statusMessage}
                </span>
              </div>
            )}

            {/* Action Toolbar */}
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleShowHint}
                disabled={!isBoardInteractive}
                className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10 disabled:opacity-40"
              >
                <Lightbulb className="h-3.5 w-3.5 text-amber-300" />
                Hint
              </button>

              {activePuzzle.kind === "rewrite" && (
                <button
                  type="button"
                  onClick={() => {
                    playSelect();
                    setShowPlayedArrow((v) => !v);
                  }}
                  className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10"
                >
                  <HelpCircle className="h-3.5 w-3.5 text-rose-300" />
                  {showPlayedArrow ? "Hide" : "Show"} Game Move (
                  {activePuzzle.playedMoveSan})
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  playSelect();
                  resetPuzzleState(activePuzzle);
                }}
                className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10"
              >
                <RotateCcw className="h-3.5 w-3.5 text-cyan-300" />
                Retry
              </button>

              {status !== "solved" && status !== "revealed" && (
                <button
                  type="button"
                  onClick={handleShowSolution}
                  className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-violet-200 transition hover:bg-violet-500/20"
                >
                  <Eye className="h-3.5 w-3.5" />
                  Show Solution
                </button>
              )}

              {filteredPuzzles.length > 1 && (
                <button
                  type="button"
                  onClick={handleNextPuzzle}
                  className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 px-4 py-2 font-display text-xs font-bold text-slate-950 transition hover:brightness-110"
                >
                  Next Moment
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Engine Lines & AI Plain-English Breakdown */}
          {(status === "solved" ||
            status === "revealed" ||
            status === "wrong") && (
            <div className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
              {/* Top Engine Lines */}
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Stockfish Top Lines
                </p>
                <div className="mt-2 space-y-1.5">
                  {activePuzzle.topLines.slice(0, isDeepTier ? 3 : 2).map((line, i) => {
                    const lineSan = pvUciToSan(
                      activePuzzle.fen,
                      line.pvUci,
                      5
                    ).join(" ");
                    return (
                      <div
                        key={line.multipv}
                        className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs"
                      >
                        <span className="truncate font-mono text-slate-200">
                          <span className="mr-2 text-slate-400">#{i + 1}</span>
                          {lineSan || activePuzzle.bestMoveSan}
                        </span>
                        <span className="shrink-0 rounded bg-white/10 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-300">
                          {formatEval(line.cp, line.mateIn)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* AI Coach Explanation */}
              <div className="border-t border-white/10 pt-4">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-cyan-300">
                    <Sparkles className="h-3.5 w-3.5" /> Coach Breakdown
                  </span>
                  {explanation && (
                    <span className="font-mono text-[10px] text-slate-400">
                      {explanation.provider === "heuristic"
                        ? "Tactical Engine Coach"
                        : `AI Coach · ${explanation.provider}`}
                    </span>
                  )}
                </div>

                {loadingExplanation ? (
                  <p className="mt-2.5 text-xs text-slate-400 animate-pulse">
                    Analyzing the tactical ideas behind {activePuzzle.bestMoveSan}...
                  </p>
                ) : explanation ? (
                  <div className="mt-2.5 space-y-2.5 text-xs leading-relaxed text-slate-200 sm:text-sm">
                    <p className="font-display font-semibold text-white">
                      {explanation.headline}
                    </p>
                    <p>{explanation.whyBestWorks}</p>
                    <p className="text-slate-300">{explanation.comparison}</p>
                    <div className="rounded-xl border border-violet-400/25 bg-violet-500/10 px-3 py-2 text-xs text-violet-200">
                      <strong>Takeaway:</strong> {explanation.keyTakeaway}
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => {
                    playSelect();
                    onInspectGame(activePuzzle.gameId, activePuzzle.ply);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-300 transition hover:text-white"
                >
                  <Compass className="h-3.5 w-3.5" />
                  Inspect Full Game in Explorer
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
