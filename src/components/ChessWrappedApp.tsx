"use client";

import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AnalysisLoader } from "@/components/AnalysisLoader";
import { GamesExplorer } from "@/components/GamesExplorer";
import { Header, type ResultsTab } from "@/components/Header";
import { LandingHero } from "@/components/LandingHero";
import { PuzzleMode } from "@/components/PuzzleMode";
import { WrappedView } from "@/components/WrappedView";
import { analyzeGamesPipeline } from "@/lib/analysis";
import { generateHeuristicReport } from "@/lib/heuristic-coach";
import { StockfishPool } from "@/lib/stockfish-pool";
import type {
  AnalysisDepth,
  AnalysisProgress,
  AnalyzedGame,
  ChessComApiResponse,
  ChessProfile,
  CoachingReport,
  PuzzleItem,
  WrappedStats,
} from "@/types/chess";

type AppPhase = "landing" | "analyzing" | "results";

interface ResultsState {
  profile: ChessProfile;
  analyzedGames: AnalyzedGame[];
  stats: WrappedStats;
  puzzles: PuzzleItem[];
  report: CoachingReport;
}

const INITIAL_PROGRESS: AnalysisProgress = {
  stage: "fetching",
  completedGames: 0,
  totalGames: 16,
  completedPlies: 0,
  estimatedPlies: 500,
  percent: 4,
  brillianciesFound: 0,
  blundersFound: 0,
};

export function ChessWrappedApp() {
  const [phase, setPhase] = useState<AppPhase>("landing");
  const [username, setUsername] = useState("");
  const [depth, setDepth] = useState<AnalysisDepth>(12);
  const [error, setError] = useState<string | null>(null);

  const [loadingProfile, setLoadingProfile] = useState<ChessProfile | null>(null);
  const [isDeepTier, setIsDeepTier] = useState(false);
  const [progress, setProgress] = useState<AnalysisProgress>(INITIAL_PROGRESS);

  const [results, setResults] = useState<ResultsState | null>(null);
  const [activeTab, setActiveTab] = useState<ResultsTab>("wrapped");

  const [deepLinkPuzzleId, setDeepLinkPuzzleId] = useState<string | null>(null);
  const [deepLinkExplorer, setDeepLinkExplorer] = useState<{
    gameId: string;
    ply: number;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const poolRef = useRef<StockfishPool | null>(null);
  const finishEarlyRef = useRef<boolean>(false);

  const cleanupWorkers = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    poolRef.current?.terminateAll();
    poolRef.current = null;
  };

  useEffect(() => {
    return () => {
      cleanupWorkers();
    };
  }, []);

  const startUnwrap = async (usernameOverride?: string) => {
    const target = (usernameOverride ?? username).trim();
    if (!target) {
      setError("Please enter a Chess.com username.");
      return;
    }

    cleanupWorkers();
    finishEarlyRef.current = false;
    setError(null);
    setLoadingProfile(null);
    setIsDeepTier(false);
    setResults(null);
    setDeepLinkPuzzleId(null);
    setDeepLinkExplorer(null);
    setActiveTab("wrapped");
    setProgress(INITIAL_PROGRESS);
    setPhase("analyzing");

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const apiRes = await fetch(
        `/api/chesscom?username=${encodeURIComponent(target)}`,
        { signal: controller.signal }
      );
      const data = (await apiRes.json()) as ChessComApiResponse & {
        error?: string;
      };

      if (!apiRes.ok) {
        throw new Error(
          data.error || "Unable to load that player from Chess.com."
        );
      }

      const deepTier = Boolean(data.isDeepTier);
      const weekGamesCount = data.weekGamesCount ?? 0;

      setLoadingProfile(data.profile);
      setIsDeepTier(deepTier);
      setProgress({
        stage: "scanning",
        completedGames: 0,
        totalGames: data.games.length,
        completedPlies: 0,
        estimatedPlies: data.games.reduce((s, g) => s + g.plyCount, 0),
        percent: 8,
        brillianciesFound: 0,
        blundersFound: 0,
      });

      const poolSize = deepTier
        ? typeof navigator !== "undefined"
          ? Math.min(
              6,
              Math.max(2, Math.floor((navigator.hardwareConcurrency || 4) * 0.75))
            )
          : 4
        : undefined;
      const pool = new StockfishPool(poolSize);
      poolRef.current = pool;

      const { analyzedGames, stats, puzzles } = await analyzeGamesPipeline({
        games: data.games,
        archiveSummary: data.archiveSummary,
        profile: data.profile,
        depth,
        pool,
        signal: controller.signal,
        onProgress: (p) => setProgress(p),
        shouldFinishEarly: () => finishEarlyRef.current,
        deepTier,
        weekGamesCount,
      });

      // Clean up analysis worker pool before moving to coaching
      pool.terminateAll();
      poolRef.current = null;

      if (controller.signal.aborted) return;

      setProgress((prev) => ({
        ...prev,
        stage: "coaching",
        percent: 95,
      }));

      let report: CoachingReport;
      try {
        const coachRes = await fetch("/api/coach", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            mode: "summary",
            username: data.profile.username,
            profile: data.profile,
            stats,
            deepTier,
          }),
        });
        if (coachRes.ok) {
          report = (await coachRes.json()) as CoachingReport;
        } else {
          report = generateHeuristicReport({
            username: data.profile.username,
            profile: data.profile,
            stats,
          });
        }
      } catch (coachErr) {
        if (
          coachErr instanceof Error &&
          coachErr.name === "AbortError"
        ) {
          return;
        }
        report = generateHeuristicReport({
          username: data.profile.username,
          profile: data.profile,
          stats,
        });
      }

      if (controller.signal.aborted) return;

      setResults({
        profile: data.profile,
        analyzedGames,
        stats,
        puzzles,
        report,
      });
      setPhase("results");
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return;
      }
      cleanupWorkers();
      setPhase("landing");
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong analyzing your games."
      );
    }
  };

  const handleCancel = () => {
    cleanupWorkers();
    setIsDeepTier(false);
    setPhase("landing");
  };

  const handleNewSearch = () => {
    cleanupWorkers();
    setResults(null);
    setIsDeepTier(false);
    setPhase("landing");
  };

  return (
    <div className="flex min-h-screen flex-col">
      <Header
        hasResults={phase === "results" && Boolean(results)}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onNewSearch={handleNewSearch}
        puzzleCount={results?.puzzles.length ?? 0}
        username={results?.profile.username}
      />

      <main className="flex flex-1 flex-col">
        <AnimatePresence mode="wait">
          {phase === "landing" && (
            <motion.div
              key="landing"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-1 flex-col"
            >
              <LandingHero
                username={username}
                onUsernameChange={setUsername}
                depth={depth}
                onDepthChange={setDepth}
                onSubmit={startUnwrap}
                error={error}
                isSubmitting={false}
              />
            </motion.div>
          )}

          {phase === "analyzing" && (
            <motion.div
              key="analyzing"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-1 flex-col"
            >
              <AnalysisLoader
                username={username}
                profile={loadingProfile}
                progress={progress}
                isDeepTier={isDeepTier}
                onFinishEarly={() => {
                  finishEarlyRef.current = true;
                }}
                onCancel={handleCancel}
              />
            </motion.div>
          )}

          {phase === "results" && results && (
            <motion.div
              key={`results-${activeTab}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="flex-1"
            >
              {activeTab === "wrapped" && (
                <WrappedView
                  profile={results.profile}
                  stats={results.stats}
                  report={results.report}
                  puzzleCount={results.puzzles.length}
                  onGoToPuzzles={() => setActiveTab("puzzles")}
                  onGoToExplorer={() => setActiveTab("explorer")}
                />
              )}

              {activeTab === "puzzles" && (
                <PuzzleMode
                  puzzles={results.puzzles}
                  isDeepTier={Boolean(results.stats.isDeepTier)}
                  initialPuzzleId={deepLinkPuzzleId}
                  onInspectGame={(gameId, ply) => {
                    setDeepLinkExplorer({ gameId, ply });
                    setActiveTab("explorer");
                  }}
                />
              )}

              {activeTab === "explorer" && (
                <GamesExplorer
                  games={results.analyzedGames}
                  puzzles={results.puzzles}
                  isDeepTier={Boolean(results.stats.isDeepTier)}
                  initialGameId={deepLinkExplorer?.gameId}
                  initialPly={deepLinkExplorer?.ply}
                  onJumpToPuzzle={(puzzleId) => {
                    setDeepLinkPuzzleId(puzzleId);
                    setActiveTab("puzzles");
                  }}
                />
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
