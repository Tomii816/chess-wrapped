"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AnalysisLoader } from "@/components/AnalysisLoader";
import { BrilliantVault } from "@/components/BrilliantVault";
import { GamesExplorer } from "@/components/GamesExplorer";
import { Header, type ResultsTab } from "@/components/Header";
import { LandingHero } from "@/components/LandingHero";
import { PuzzleMode } from "@/components/PuzzleMode";
import { WrappedView } from "@/components/WrappedView";
import { analyzeGamesPipeline } from "@/lib/analysis";
import {
  extractSeedBrilliants,
  loadCachedBrilliants,
  mergeBrilliantItems,
  scanLifetimeBrilliants,
} from "@/lib/brilliants";
import { generateHeuristicReport } from "@/lib/heuristic-coach";
import { StockfishPool } from "@/lib/stockfish-pool";
import type {
  AnalysisDepth,
  AnalysisProgress,
  AnalyzedGame,
  BrilliantMoveItem,
  BrilliantScanProgress,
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

const IDLE_BRILLIANT_PROGRESS: BrilliantScanProgress = {
  stage: "idle",
  fetchedGames: 0,
  totalStandardGames: 0,
  monthsCount: 0,
  candidatesTotal: 0,
  screenedCount: 0,
  verifiedTotal: 0,
  verifiedCount: 0,
  strictBrilliantCount: 0,
  sharpSacCount: 0,
};

export function ChessWrappedApp() {
  const [phase, setPhase] = useState<AppPhase>("landing");
  const [username, setUsername] = useState("");
  const [depth, setDepth] = useState<AnalysisDepth>(12);
  const [error, setError] = useState<string | null>(null);

  const [loadingProfile, setLoadingProfile] = useState<ChessProfile | null>(null);
  const [isDeepTier, setIsDeepTier] = useState(false);
  const [isPremium, setIsPremium] = useState(false);
  const [progress, setProgress] = useState<AnalysisProgress>(INITIAL_PROGRESS);

  const [results, setResults] = useState<ResultsState | null>(null);
  const [activeTab, setActiveTab] = useState<ResultsTab>("wrapped");

  const [brilliantItems, setBrilliantItems] = useState<BrilliantMoveItem[]>([]);
  const [brilliantProgress, setBrilliantProgress] =
    useState<BrilliantScanProgress>(IDLE_BRILLIANT_PROGRESS);
  const [brilliantUpdatedAt, setBrilliantUpdatedAt] = useState<number | null>(
    null
  );

  const [deepLinkPuzzleId, setDeepLinkPuzzleId] = useState<string | null>(null);
  const [deepLinkExplorer, setDeepLinkExplorer] = useState<{
    gameId: string;
    ply: number;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const poolRef = useRef<StockfishPool | null>(null);
  const finishEarlyRef = useRef<boolean>(false);
  const brilliantAbortRef = useRef<AbortController | null>(null);
  const scannedUserRef = useRef<string | null>(null);

  const cleanupWorkers = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    poolRef.current?.terminateAll();
    poolRef.current = null;
    brilliantAbortRef.current?.abort();
    brilliantAbortRef.current = null;
  };

  useEffect(() => {
    return () => {
      cleanupWorkers();
    };
  }, []);

  const triggerBrilliantScan = useCallback(async (targetUser: string) => {
    const clean = targetUser.trim().toLowerCase();
    if (!clean) return;
    brilliantAbortRef.current?.abort();
    const ctrl = new AbortController();
    brilliantAbortRef.current = ctrl;
    scannedUserRef.current = clean;

    try {
      const res = await scanLifetimeBrilliants({
        username: clean,
        signal: ctrl.signal,
        onProgress: setBrilliantProgress,
        onFound: (item) => {
          setBrilliantItems((prev) => mergeBrilliantItems(prev, [item]));
        },
      });
      if (!ctrl.signal.aborted) {
        setBrilliantItems((prev) => mergeBrilliantItems(prev, res.items));
        setBrilliantUpdatedAt(Date.now());
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        setBrilliantProgress((p) => ({ ...p, stage: "cancelled" }));
        return;
      }
      setBrilliantProgress((p) => ({
        ...p,
        stage: "error",
        errorMessage:
          err instanceof Error
            ? err.message
            : "Unable to complete lifetime brilliant scan.",
      }));
    }
  }, []);

  useEffect(() => {
    if (
      phase === "results" &&
      isPremium &&
      results &&
      activeTab === "brilliants" &&
      scannedUserRef.current !== results.profile.username.toLowerCase() &&
      brilliantUpdatedAt === null
    ) {
      void triggerBrilliantScan(results.profile.username);
    }
  }, [
    phase,
    isPremium,
    results,
    activeTab,
    brilliantUpdatedAt,
    triggerBrilliantScan,
  ]);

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
    setIsPremium(false);
    setResults(null);
    setBrilliantItems([]);
    setBrilliantProgress(IDLE_BRILLIANT_PROGRESS);
    setBrilliantUpdatedAt(null);
    scannedUserRef.current = null;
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
      const premiumTier = Boolean(data.isPremium ?? data.isDeepTier);
      const weekGamesCount = data.weekGamesCount ?? 0;

      setLoadingProfile(data.profile);
      setIsDeepTier(deepTier);
      setIsPremium(premiumTier);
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

      if (premiumTier) {
        const seeds = extractSeedBrilliants(analyzedGames);
        const cached = loadCachedBrilliants(data.profile.username);
        const merged = mergeBrilliantItems(cached?.items ?? [], seeds);
        setBrilliantItems(merged);
        if (cached) {
          setBrilliantUpdatedAt(cached.updatedAt);
          setBrilliantProgress({
            ...IDLE_BRILLIANT_PROGRESS,
            stage: "done",
            fetchedGames: cached.fetchedGames,
            totalStandardGames: cached.totalStandardGames,
            monthsCount: cached.monthsCount,
            strictBrilliantCount: merged.filter((i) => i.isStrictBrilliant).length,
            sharpSacCount: merged.filter((i) => !i.isStrictBrilliant).length,
          });
        }
      }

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
    setIsPremium(false);
    setBrilliantItems([]);
    setBrilliantProgress(IDLE_BRILLIANT_PROGRESS);
    setBrilliantUpdatedAt(null);
    scannedUserRef.current = null;
    setPhase("landing");
  };

  const handleNewSearch = () => {
    cleanupWorkers();
    setResults(null);
    setIsDeepTier(false);
    setIsPremium(false);
    setBrilliantItems([]);
    setBrilliantProgress(IDLE_BRILLIANT_PROGRESS);
    setBrilliantUpdatedAt(null);
    scannedUserRef.current = null;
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
        isPremium={isPremium}
        brilliantCount={brilliantItems.length}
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
                  brilliantCount={brilliantItems.length}
                  onGoToPuzzles={() => setActiveTab("puzzles")}
                  onGoToBrilliants={() => setActiveTab("brilliants")}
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

              {activeTab === "brilliants" && isPremium && (
                <BrilliantVault
                  username={results.profile.username}
                  items={brilliantItems}
                  progress={brilliantProgress}
                  lastUpdatedAt={brilliantUpdatedAt}
                  onRescan={() =>
                    void triggerBrilliantScan(results.profile.username)
                  }
                  onCancelScan={() => {
                    brilliantAbortRef.current?.abort();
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
