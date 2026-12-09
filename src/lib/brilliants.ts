import { Chess, type PieceSymbol, type Square } from "chess.js";
import {
  dedupeEngineLines,
  detectPieceSacrifice,
  evalToUserCp,
  evalToUserWinProb,
  evaluateBrilliantCriteria,
  type DetectedSacrifice,
} from "@/lib/sacrifice";
import { checkTerminalPosition, StockfishPool } from "@/lib/stockfish-pool";
import type {
  AnalyzedGame,
  BrilliantMoveItem,
  BrilliantScanProgress,
  EvalResult,
  LifetimeApiResponse,
  LifetimeCompactGame,
  SacrificeCategory,
} from "@/types/chess";

const STORAGE_PREFIX = "chess-wrapped-brilliants-v2:";
const LEGACY_STORAGE_PREFIX = "chess-wrapped-brilliants-v1:";
const CACHE_VERSION = 2;
const MAX_STAGE1_CANDIDATES = 900;
const MAX_STAGE2_SURVIVORS = 110;

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export interface BrilliantCacheSnapshot {
  version: number;
  updatedAt: number;
  fetchedGames: number;
  totalStandardGames: number;
  monthsCount: number;
  items: BrilliantMoveItem[];
}

export function loadCachedBrilliants(
  username: string | null | undefined
): BrilliantCacheSnapshot | null {
  if (!username || typeof window === "undefined") return null;
  const cleanUser = username.trim().toLowerCase();
  try {
    window.localStorage.removeItem(`${LEGACY_STORAGE_PREFIX}${cleanUser}`);
  } catch {
    // Ignore cleanup errors
  }

  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${cleanUser}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BrilliantCacheSnapshot>;
    if (
      parsed.version !== CACHE_VERSION ||
      !Array.isArray(parsed.items) ||
      typeof parsed.updatedAt !== "number"
    ) {
      return null;
    }
    return {
      version: CACHE_VERSION,
      updatedAt: parsed.updatedAt,
      fetchedGames: Number(parsed.fetchedGames) || 0,
      totalStandardGames: Number(parsed.totalStandardGames) || 0,
      monthsCount: Number(parsed.monthsCount) || 0,
      items: parsed.items,
    };
  } catch {
    return null;
  }
}

export function saveCachedBrilliants(
  username: string | null | undefined,
  snapshot: BrilliantCacheSnapshot
): void {
  if (!username || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `${STORAGE_PREFIX}${username.trim().toLowerCase()}`,
      JSON.stringify(snapshot)
    );
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

interface CandidateMove {
  game: LifetimeCompactGame;
  ply: number;
  moveNumber: number;
  san: string;
  uci: string;
  from: string;
  to: string;
  fenPrev: string | null;
  prevMoveSan: string | null;
  prevMoveUci: string | null;
  fenBefore: string;
  fenAfter: string;
  geometry: DetectedSacrifice;
  priority: number;
}

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function buildItemId(gameId: string, ply: number): string {
  return `${gameId}:${ply}`;
}

async function computeAcceptedRefutation(params: {
  fenAfter: string;
  sacSquare: string;
  pool: StockfishPool;
  signal: AbortSignal;
}): Promise<{ acceptedLineUci: string[]; acceptedSan: string | null }> {
  const { fenAfter, sacSquare, pool, signal } = params;
  try {
    const chess = new Chess(fenAfter);
    if (chess.isGameOver()) {
      return { acceptedLineUci: [], acceptedSan: null };
    }
    const legalMoves = chess.moves({ verbose: true });
    const capturesOnSacSquare = legalMoves
      .filter((m) => m.to === sacSquare && m.isCapture())
      .sort((a, b) => PIECE_VALUES[a.piece] - PIECE_VALUES[b.piece]);

    const fallbackCaptures = legalMoves
      .filter(
        (m) => m.isCapture() && m.captured && PIECE_VALUES[m.captured] >= 3
      )
      .sort(
        (a, b) =>
          PIECE_VALUES[b.captured as PieceSymbol] -
          PIECE_VALUES[a.captured as PieceSymbol]
      );

    const acceptMove = capturesOnSacSquare[0] || fallbackCaptures[0];
    if (!acceptMove) {
      return { acceptedLineUci: [], acceptedSan: null };
    }

    const acceptUci =
      acceptMove.from + acceptMove.to + (acceptMove.promotion || "");
    const nextChess = new Chess(fenAfter);
    nextChess.move(acceptMove);
    const fenAccepted = nextChess.fen();

    if (nextChess.isGameOver()) {
      return { acceptedLineUci: [acceptUci], acceptedSan: acceptMove.san };
    }

    const ev = await pool.evaluatePosition(fenAccepted, {
      depth: 12,
      movetime: 200,
      multiPv: 1,
      signal,
    });
    const follow = ev.lines[0]?.pvUci?.slice(0, 5) || [];
    return {
      acceptedLineUci: [acceptUci, ...follow],
      acceptedSan: acceptMove.san,
    };
  } catch {
    return { acceptedLineUci: [], acceptedSan: null };
  }
}

export function extractSeedBrilliants(
  analyzedGames: AnalyzedGame[]
): BrilliantMoveItem[] {
  const items: BrilliantMoveItem[] = [];
  for (const g of analyzedGames) {
    for (let i = 0; i < g.plies.length; i++) {
      const p = g.plies[i];
      if (!p.isUserMove || p.ply <= 6) continue;
      if (p.classification !== "brilliant") continue;
      if (p.evalBefore.depth < 14) continue;
      const cleanLines = dedupeEngineLines(p.evalBefore.lines);
      if (cleanLines.length < 2) continue;

      try {
        const beforeChess = new Chess(p.fenBefore);
        const afterChess = new Chess(p.fenAfter);
        const from = p.uci.slice(0, 2) as Square;
        const to = p.uci.slice(2, 4) as Square;
        const promo =
          p.uci.length > 4 ? (p.uci[4] as PieceSymbol) : undefined;
        const pieceBefore = beforeChess.get(from);
        const capturedBefore = beforeChess.get(to);
        if (!pieceBefore) continue;

        const geometry = detectPieceSacrifice(
          beforeChess,
          afterChess,
          {
            from,
            to,
            piece: pieceBefore.type,
            captured: capturedBefore?.type,
            promotion: promo,
          },
          p.color
        );
        if (!geometry) continue;

        const verdict = evaluateBrilliantCriteria({
          playedUci: p.uci,
          evalBefore: p.evalBefore,
          evalAfter: p.evalAfter,
          userColor: g.userColor,
        });
        if (!verdict.isStrictBrilliant) continue;

        const prev = i > 0 ? g.plies[i - 1] : null;
        items.push({
          id: buildItemId(g.id, p.ply),
          gameId: g.id,
          gameUrl: g.url,
          ply: p.ply,
          moveNumber: p.moveNumber,
          userColor: g.userColor,
          san: p.san,
          uci: p.uci,
          from: p.from,
          to: p.to,
          sacrificedPiece: geometry.sacrificedPiece,
          sacrificedPieceName: geometry.sacrificedPieceName,
          category: geometry.category,
          categoryLabel: geometry.categoryLabel,
          isStrictBrilliant: true,
          fenPrev: prev ? prev.fenBefore : null,
          prevMoveSan: prev ? prev.san : null,
          prevMoveUci: prev ? prev.uci : null,
          fenBefore: p.fenBefore,
          fenAfter: p.fenAfter,
          evalBefore: p.evalBefore,
          evalAfter: p.evalAfter,
          secondBestCp: verdict.secondBestCp,
          gapCp: verdict.cpGap,
          cpl: verdict.cpl,
          materialDiffAfter: geometry.materialDiffAfter,
          bestContinuationUci: cleanLines[0]?.pvUci?.slice(0, 6) || [p.uci],
          acceptedLineUci: [],
          acceptedSan: null,
          opponent: {
            username: g.opponent.username,
            rating: g.opponent.rating,
          },
          userRating: g.userRating,
          openingName: g.openingName,
          timeClass: g.timeClass,
          timeControlLabel: g.timeControlLabel,
          gameResult: g.result,
          endTime: g.endTime,
        });
      } catch {
        // Ignore seed edge case
      }
    }
  }
  return sortBrilliants(items);
}

export function sortBrilliants(items: BrilliantMoveItem[]): BrilliantMoveItem[] {
  const catWeight: Record<SacrificeCategory, number> = {
    queen_sac: 4,
    exchange_sac: 3,
    piece_sac: 2,
    tactical_sac: 1,
  };
  return [...items].sort((a, b) => {
    if (a.isStrictBrilliant !== b.isStrictBrilliant) {
      return a.isStrictBrilliant ? -1 : 1;
    }
    if (b.gapCp !== a.gapCp && Math.abs(b.gapCp - a.gapCp) >= 40) {
      return b.gapCp - a.gapCp;
    }
    if (catWeight[b.category] !== catWeight[a.category]) {
      return catWeight[b.category] - catWeight[a.category];
    }
    return b.endTime - a.endTime;
  });
}

export function mergeBrilliantItems(
  base: BrilliantMoveItem[],
  incoming: BrilliantMoveItem[]
): BrilliantMoveItem[] {
  const map = new Map<string, BrilliantMoveItem>();
  for (const item of base) map.set(item.id, item);
  for (const item of incoming) map.set(item.id, item);
  return sortBrilliants(Array.from(map.values()));
}

export async function scanLifetimeBrilliants(params: {
  username: string;
  signal: AbortSignal;
  onProgress: (progress: BrilliantScanProgress) => void;
  onFound: (item: BrilliantMoveItem) => void;
}): Promise<{
  items: BrilliantMoveItem[];
  fetchedGames: number;
  totalStandardGames: number;
  monthsCount: number;
}> {
  const { username, signal, onProgress, onFound } = params;

  onProgress({
    stage: "fetching",
    fetchedGames: 0,
    totalStandardGames: 0,
    monthsCount: 0,
    candidatesTotal: 0,
    screenedCount: 0,
    verifiedTotal: 0,
    verifiedCount: 0,
    strictBrilliantCount: 0,
    sharpSacCount: 0,
  });

  const res = await fetch(
    `/api/chesscom/lifetime?username=${encodeURIComponent(username.trim())}`,
    { signal }
  );
  const data = (await res.json()) as LifetimeApiResponse & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || "Unable to load lifetime archives.");
  }

  const games = data.games || [];
  const totalStandardGames = data.totalStandardGames || games.length;
  const monthsCount = data.monthsCount || 1;

  // Stage 1: Exact legal SEE sacrifice pre-filter across all compact games
  const candidates: CandidateMove[] = [];
  for (let gi = 0; gi < games.length; gi++) {
    if (signal.aborted) {
      const err = new Error("Aborted");
      err.name = "AbortError";
      throw err;
    }

    const game = games[gi];
    const userSide: "w" | "b" = game.userColor === "white" ? "w" : "b";
    try {
      const chess = new Chess();
      let prevFen: string | null = null;
      let prevSan: string | null = null;
      let prevUci: string | null = null;

      for (let i = 0; i < game.movesSan.length; i++) {
        const san = game.movesSan[i];
        const ply = i + 1;
        const fenBefore = chess.fen();
        const beforeSnap = new Chess(fenBefore);
        const turnColor = chess.turn();
        const move = chess.move(san);
        const fenAfter = chess.fen();
        const uci = move.from + move.to + (move.promotion || "");

        if (turnColor === userSide && ply >= 7) {
          const geometry = detectPieceSacrifice(
            beforeSnap,
            chess,
            {
              from: move.from,
              to: move.to,
              piece: move.piece,
              captured: move.captured,
              promotion: move.promotion,
            },
            userSide
          );

          if (geometry) {
            const recencyBonus = Math.max(0, 12 - Math.floor(gi / 25));
            candidates.push({
              game,
              ply,
              moveNumber: Math.ceil(ply / 2),
              san: move.san,
              uci,
              from: move.from,
              to: move.to,
              fenPrev: prevFen,
              prevMoveSan: prevSan,
              prevMoveUci: prevUci,
              fenBefore,
              fenAfter,
              geometry,
              priority: geometry.priorityBoost + recencyBonus,
            });
          }
        }

        prevFen = fenBefore;
        prevSan = move.san;
        prevUci = uci;
      }
    } catch {
      // Skip malformed move sequences safely
    }

    if (gi % 25 === 0) {
      onProgress({
        stage: "prefiltering",
        fetchedGames: games.length,
        totalStandardGames,
        monthsCount,
        candidatesTotal: candidates.length,
        screenedCount: 0,
        verifiedTotal: 0,
        verifiedCount: 0,
        strictBrilliantCount: 0,
        sharpSacCount: 0,
      });
      await yieldToMain();
    }
  }

  candidates.sort((a, b) => b.priority - a.priority);
  const cappedCandidates = candidates.slice(0, MAX_STAGE1_CANDIDATES);

  const poolSize =
    typeof navigator !== "undefined"
      ? Math.min(
          5,
          Math.max(2, Math.floor((navigator.hardwareConcurrency || 4) * 0.75))
        )
      : 3;
  const pool = new StockfishPool(poolSize);
  const evalCache = new Map<string, EvalResult>();

  const evalCached = async (
    fen: string,
    opts: { depth: number; movetime: number; multiPv: number }
  ): Promise<EvalResult> => {
    const key = `${opts.depth}:${opts.multiPv}:${fen}`;
    const hit = evalCache.get(key);
    if (hit) return hit;
    const ev = await pool.evaluatePosition(fen, { ...opts, signal });
    evalCache.set(key, ev);
    return ev;
  };

  try {
    // Stage 2: Fast screening at depth 10 / 75ms
    let screenedCount = 0;
    const survivors: Array<{
      candidate: CandidateMove;
      winDrop: number;
      cpl: number;
      score: number;
    }> = [];

    onProgress({
      stage: "screening",
      fetchedGames: games.length,
      totalStandardGames,
      monthsCount,
      candidatesTotal: cappedCandidates.length,
      screenedCount: 0,
      verifiedTotal: 0,
      verifiedCount: 0,
      strictBrilliantCount: 0,
      sharpSacCount: 0,
    });

    await Promise.all(
      cappedCandidates.map(async (c) => {
        if (signal.aborted) return;
        try {
          const evBefore = await evalCached(c.fenBefore, {
            depth: 10,
            movetime: 75,
            multiPv: 1,
          });
          const winBefore = evalToUserWinProb(evBefore, c.game.userColor);
          if (winBefore < 40) return;

          const terminalAfter = checkTerminalPosition(c.fenAfter);
          const evAfter =
            terminalAfter ??
            (await evalCached(c.fenAfter, {
              depth: 10,
              movetime: 75,
              multiPv: 1,
            }));

          const winAfter = evalToUserWinProb(evAfter, c.game.userColor);
          const cpBefore = evalToUserCp(evBefore, c.game.userColor);
          const cpAfter = evalToUserCp(evAfter, c.game.userColor);
          const winDrop = Math.max(0, winBefore - winAfter);
          const cpl = Math.max(0, cpBefore - cpAfter);
          const engineTopMatch = evBefore.bestMoveUci === c.uci;

          if (winAfter >= 40 && (winDrop <= 7 || engineTopMatch)) {
            survivors.push({
              candidate: c,
              winDrop,
              cpl,
              score:
                c.geometry.priorityBoost +
                (engineTopMatch ? 45 : 0) +
                Math.max(0, 35 - cpl),
            });
          }
        } catch {
          // Ignore single position failure unless aborted
        } finally {
          screenedCount += 1;
          if (
            screenedCount % 8 === 0 ||
            screenedCount === cappedCandidates.length
          ) {
            onProgress({
              stage: "screening",
              fetchedGames: games.length,
              totalStandardGames,
              monthsCount,
              candidatesTotal: cappedCandidates.length,
              screenedCount,
              verifiedTotal: 0,
              verifiedCount: 0,
              strictBrilliantCount: 0,
              sharpSacCount: 0,
            });
          }
        }
      })
    );

    if (signal.aborted) {
      const err = new Error("Aborted");
      err.name = "AbortError";
      throw err;
    }

    survivors.sort((a, b) => b.score - a.score);
    const toVerify = survivors
      .slice(0, MAX_STAGE2_SURVIVORS)
      .map((s) => s.candidate);

    // Stage 3: Deep Multi-PV 3 Verification & "If Accepted" Refutation
    const verifiedItems: BrilliantMoveItem[] = [];
    let verifiedCount = 0;
    let strictBrilliantCount = 0;
    let sharpSacCount = 0;

    onProgress({
      stage: "verifying",
      fetchedGames: games.length,
      totalStandardGames,
      monthsCount,
      candidatesTotal: cappedCandidates.length,
      screenedCount,
      verifiedTotal: toVerify.length,
      verifiedCount: 0,
      strictBrilliantCount: 0,
      sharpSacCount: 0,
    });

    await Promise.all(
      toVerify.map(async (c) => {
        if (signal.aborted) return;
        try {
          const evBefore = await evalCached(c.fenBefore, {
            depth: 15,
            movetime: 550,
            multiPv: 3,
          });

          const terminalAfter = checkTerminalPosition(c.fenAfter);
          const evAfter =
            terminalAfter ??
            (await evalCached(c.fenAfter, {
              depth: 14,
              movetime: 380,
              multiPv: 1,
            }));

          const verdict = evaluateBrilliantCriteria({
            playedUci: c.uci,
            evalBefore: evBefore,
            evalAfter: evAfter,
            userColor: c.game.userColor,
          });

          if (!verdict.isStrictBrilliant && !verdict.isSharpSacrifice) {
            return;
          }

          const refutation = await computeAcceptedRefutation({
            fenAfter: c.fenAfter,
            sacSquare: c.geometry.sacSquare,
            pool,
            signal,
          });

          const cleanLines = dedupeEngineLines(evBefore.lines);
          const matchingLine =
            cleanLines.find((l) => l.pvUci[0] === c.uci) || cleanLines[0];

          const item: BrilliantMoveItem = {
            id: buildItemId(c.game.id, c.ply),
            gameId: c.game.id,
            gameUrl: c.game.url,
            ply: c.ply,
            moveNumber: c.moveNumber,
            userColor: c.game.userColor,
            san: c.san,
            uci: c.uci,
            from: c.from,
            to: c.to,
            sacrificedPiece: c.geometry.sacrificedPiece,
            sacrificedPieceName: c.geometry.sacrificedPieceName,
            category: c.geometry.category,
            categoryLabel: c.geometry.categoryLabel,
            isStrictBrilliant: verdict.isStrictBrilliant,
            fenPrev: c.fenPrev,
            prevMoveSan: c.prevMoveSan,
            prevMoveUci: c.prevMoveUci,
            fenBefore: c.fenBefore,
            fenAfter: c.fenAfter,
            evalBefore: evBefore,
            evalAfter: evAfter,
            secondBestCp: verdict.secondBestCp,
            gapCp: verdict.cpGap,
            cpl: verdict.cpl,
            materialDiffAfter: c.geometry.materialDiffAfter,
            bestContinuationUci:
              matchingLine?.pvUci?.slice(0, 6) || [c.uci],
            acceptedLineUci: refutation.acceptedLineUci,
            acceptedSan: refutation.acceptedSan,
            opponent: c.game.opponent,
            userRating: c.game.userRating,
            openingName: c.game.openingName,
            timeClass: c.game.timeClass,
            timeControlLabel: c.game.timeControlLabel,
            gameResult: c.game.userResult,
            endTime: c.game.endTime,
          };

          verifiedItems.push(item);
          if (verdict.isStrictBrilliant) strictBrilliantCount += 1;
          else sharpSacCount += 1;
          onFound(item);
        } catch {
          // Ignore single eval glitch unless aborted
        } finally {
          verifiedCount += 1;
          onProgress({
            stage: "verifying",
            fetchedGames: games.length,
            totalStandardGames,
            monthsCount,
            candidatesTotal: cappedCandidates.length,
            screenedCount,
            verifiedTotal: toVerify.length,
            verifiedCount,
            strictBrilliantCount,
            sharpSacCount,
          });
        }
      })
    );

    const sorted = sortBrilliants(verifiedItems);
    saveCachedBrilliants(username, {
      version: CACHE_VERSION,
      updatedAt: Date.now(),
      fetchedGames: games.length,
      totalStandardGames,
      monthsCount,
      items: sorted,
    });

    onProgress({
      stage: "done",
      fetchedGames: games.length,
      totalStandardGames,
      monthsCount,
      candidatesTotal: cappedCandidates.length,
      screenedCount,
      verifiedTotal: toVerify.length,
      verifiedCount,
      strictBrilliantCount,
      sharpSacCount,
    });

    return {
      items: sorted,
      fetchedGames: games.length,
      totalStandardGames,
      monthsCount,
    };
  } finally {
    pool.terminateAll();
  }
}
