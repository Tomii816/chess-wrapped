import { Chess, type PieceSymbol, type Square } from "chess.js";
import { StockfishPool } from "@/lib/stockfish-pool";
import type {
  AnalyzedGame,
  BrilliantMoveItem,
  BrilliantScanProgress,
  EvalResult,
  LifetimeApiResponse,
  LifetimeCompactGame,
  SacrificeCategory,
} from "@/types/chess";

const STORAGE_PREFIX = "chess-wrapped-brilliants-v1:";
const CACHE_VERSION = 1;
const MAX_STAGE1_CANDIDATES = 260;
const MAX_STAGE2_SURVIVORS = 80;

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const PIECE_LABELS: Record<"Q" | "R" | "B" | "N", string> = {
  Q: "Queen",
  R: "Rook",
  B: "Bishop",
  N: "Knight",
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
  try {
    const raw = window.localStorage.getItem(
      `${STORAGE_PREFIX}${username.trim().toLowerCase()}`
    );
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

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function evalToUserCp(ev: EvalResult, userColor: "white" | "black"): number {
  const sign = userColor === "white" ? 1 : -1;
  if (ev.mateIn !== null) {
    const mateSign = ev.mateIn === 0 ? (ev.cp >= 0 ? 1 : -1) : ev.mateIn > 0 ? 1 : -1;
    const mag = 9600 - Math.min(90, Math.abs(ev.mateIn) * 10);
    return mateSign * sign * mag;
  }
  return ev.cp * sign;
}

function evalToUserWinProb(ev: EvalResult, userColor: "white" | "black"): number {
  const sign = userColor === "white" ? 1 : -1;
  if (ev.mateIn !== null) {
    if (ev.mateIn === 0) return ev.cp * sign >= 0 ? 100 : 0;
    return ev.mateIn * sign > 0 ? 100 : 0;
  }
  const whiteCp = clamp(ev.cp, -2500, 2500);
  const whiteProb = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * whiteCp)) - 1);
  return userColor === "white" ? whiteProb : 100 - whiteProb;
}

function computeMaterialDiff(chess: Chess, userSide: "w" | "b"): number {
  let score = 0;
  for (const row of chess.board()) {
    for (const sq of row) {
      if (!sq) continue;
      const val = PIECE_VALUES[sq.type];
      score += sq.color === userSide ? val : -val;
    }
  }
  return score;
}

function minAttackerValue(chess: Chess, square: Square, byColor: "w" | "b"): number | null {
  const attackers = chess.attackers(square, byColor);
  if (attackers.length === 0) return null;
  let minVal = 99;
  for (const sq of attackers) {
    const piece = chess.get(sq);
    if (!piece) continue;
    const v = piece.type === "k" ? 10 : PIECE_VALUES[piece.type];
    if (v < minVal) minVal = v;
  }
  return minVal === 99 ? null : minVal;
}

interface SacrificeGeometry {
  sacrificedPiece: "Q" | "R" | "B" | "N";
  sacSquare: Square;
  category: SacrificeCategory;
  categoryLabel: string;
  materialDiffAfter: number;
  priorityBoost: number;
}

function classifySacrificeGeometry(params: {
  beforeChess: Chess;
  afterChess: Chess;
  movePiece: PieceSymbol;
  capturedPiece?: PieceSymbol;
  to: Square;
  isCheck: boolean;
  isCheckmate: boolean;
  userSide: "w" | "b";
}): SacrificeGeometry | null {
  const {
    beforeChess,
    afterChess,
    movePiece,
    capturedPiece,
    to,
    isCheck,
    isCheckmate,
    userSide,
  } = params;

  const oppSide: "w" | "b" = userSide === "w" ? "b" : "w";
  const materialDiffAfter = computeMaterialDiff(afterChess, userSide);
  const capturedVal = capturedPiece ? PIECE_VALUES[capturedPiece] : 0;

  // Immediate checkmate on an attacked square doesn't let opponent capture, skip non-sac mates unless leaving material en prise isn't tested
  if (isCheckmate && PIECE_VALUES[movePiece] >= 3) {
    // Still recognize Queen/Rook/Minor mate on protected square only if sacrifice preceded or landing square was attacked;
    // actually if mate is already delivered, opponent cannot capture anyway.
  }

  // Case 1: Moved Queen/Rook/Bishop/Knight directly onto a square where opponent can win material
  if (
    movePiece === "q" ||
    movePiece === "r" ||
    movePiece === "b" ||
    movePiece === "n"
  ) {
    const movedVal = PIECE_VALUES[movePiece];
    const minOppAttacker = minAttackerValue(afterChess, to, oppSide);
    const hasDefenders = afterChess.isAttacked(to, userSide);

    const unguardedSac =
      minOppAttacker !== null && !hasDefenders && movedVal > capturedVal;
    const cheaperAttackerSac =
      minOppAttacker !== null &&
      movedVal - capturedVal >= 2 &&
      minOppAttacker < movedVal;

    if (unguardedSac || cheaperAttackerSac) {
      const sym = movePiece.toUpperCase() as "Q" | "R" | "B" | "N";
      let category: SacrificeCategory = "piece_sac";
      let categoryLabel = `${PIECE_LABELS[sym]} Sacrifice`;
      let priorityBoost = 18;

      if (sym === "Q") {
        category = "queen_sac";
        categoryLabel = "Queen Sacrifice";
        priorityBoost = 55;
      } else if (sym === "R" && capturedVal <= 3 && capturedVal > 0) {
        category = "exchange_sac";
        categoryLabel = "Exchange Sacrifice";
        priorityBoost = 34;
      } else if (sym === "R") {
        category = "exchange_sac";
        categoryLabel = "Rook Sacrifice";
        priorityBoost = 38;
      } else if (capturedVal === 1) {
        category = "piece_sac";
        categoryLabel = `${PIECE_LABELS[sym]} Sacrifice`;
        priorityBoost = 26;
      }

      if (isCheck) priorityBoost += 14;

      return {
        sacrificedPiece: sym,
        sacSquare: to,
        category,
        categoryLabel,
        materialDiffAfter,
        priorityBoost,
      };
    }
  }

  // Case 2: Tactical deflection/leaving another non-pawn piece (Q/R/B/N) en prise
  let bestOther: { sym: "Q" | "R" | "B" | "N"; sq: Square; val: number } | null =
    null;
  for (const row of afterChess.board()) {
    for (const pieceOnSq of row) {
      if (!pieceOnSq || pieceOnSq.color !== userSide) continue;
      if (pieceOnSq.square === to) continue;
      if (pieceOnSq.type === "p" || pieceOnSq.type === "k") continue;

      const val = PIECE_VALUES[pieceOnSq.type];
      const oppAtkAfter = minAttackerValue(afterChess, pieceOnSq.square, oppSide);
      if (oppAtkAfter === null) continue;

      const userDefAfter = afterChess.isAttacked(pieceOnSq.square, userSide);
      const isLooseAfter = !userDefAfter || oppAtkAfter < val;
      if (!isLooseAfter) continue;

      // Require that the opponent wasn't already equally winning this piece OR user answered with an even stronger counter-threat/capture
      const oppAtkBefore = minAttackerValue(beforeChess, pieceOnSq.square, oppSide);
      const wasAlreadyHanging =
        oppAtkBefore !== null &&
        (!beforeChess.isAttacked(pieceOnSq.square, userSide) || oppAtkBefore < val);

      if (wasAlreadyHanging && !isCheck && capturedVal < val - 2) {
        continue;
      }

      const sym = pieceOnSq.type.toUpperCase() as "Q" | "R" | "B" | "N";
      if (!bestOther || val > bestOther.val) {
        bestOther = { sym, sq: pieceOnSq.square, val };
      }
    }
  }

  if (bestOther) {
    return {
      sacrificedPiece: bestOther.sym,
      sacSquare: bestOther.sq,
      category: bestOther.sym === "Q" ? "queen_sac" : "tactical_sac",
      categoryLabel:
        bestOther.sym === "Q"
          ? "Queen En Prise"
          : `Desperado / ${PIECE_LABELS[bestOther.sym]} Sac`,
      materialDiffAfter,
      priorityBoost: bestOther.sym === "Q" ? 36 : 16,
    };
  }

  return null;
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
  geometry: SacrificeGeometry;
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
  sacrificedPiece: "Q" | "R" | "B" | "N";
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
    // Prefer capturing directly on the sacrificed square with lowest-value attacker
    const capturesOnSacSquare = legalMoves
      .filter((m) => m.to === sacSquare && m.isCapture())
      .sort((a, b) => PIECE_VALUES[a.piece] - PIECE_VALUES[b.piece]);

    const fallbackCaptures = legalMoves
      .filter((m) => m.isCapture() && m.captured && PIECE_VALUES[m.captured] >= 3)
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
      if (!p.isUserMove || p.ply <= 7) continue;
      if (p.classification !== "brilliant") continue;

      try {
        const beforeChess = new Chess(p.fenBefore);
        const afterChess = new Chess(p.fenAfter);
        const from = p.uci.slice(0, 2) as Square;
        const to = p.uci.slice(2, 4) as Square;
        const pieceBefore = beforeChess.get(from);
        const capturedBefore = beforeChess.get(to);
        if (!pieceBefore) continue;

        const geometry = classifySacrificeGeometry({
          beforeChess,
          afterChess,
          movePiece: pieceBefore.type,
          capturedPiece: capturedBefore?.type,
          to,
          isCheck: p.san.includes("+") || p.san.includes("#"),
          isCheckmate: p.san.includes("#"),
          userSide: p.color,
        });
        if (!geometry) continue;

        const prev = i > 0 ? g.plies[i - 1] : null;
        const bestCp = evalToUserCp(p.evalBefore, g.userColor);
        const line2 = p.evalBefore.lines[1];
        const secondCp = line2
          ? evalToUserCp(
              { ...p.evalBefore, cp: line2.cp, mateIn: line2.mateIn },
              g.userColor
            )
          : null;
        const gapCp = secondCp !== null ? Math.max(0, bestCp - secondCp) : 90;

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
          sacrificedPieceName: PIECE_LABELS[geometry.sacrificedPiece],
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
          secondBestCp: secondCp,
          gapCp,
          cpl: p.cpl,
          materialDiffAfter: geometry.materialDiffAfter,
          bestContinuationUci:
            p.evalBefore.lines[0]?.pvUci?.slice(0, 6) || [p.uci],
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

  // Stage 1: Fast chess.js sacrifice pre-filter across all compact games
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

        if (turnColor === userSide && ply >= 8) {
          const geometry = classifySacrificeGeometry({
            beforeChess: beforeSnap,
            afterChess: chess,
            movePiece: move.piece,
            capturedPiece: move.captured,
            to: move.to as Square,
            isCheck: chess.isCheck(),
            isCheckmate: chess.isCheckmate(),
            userSide,
          });

          if (geometry) {
            const winBonus = game.userResult === "win" ? 20 : 0;
            const recencyBonus = Math.max(0, 12 - Math.floor(gi / 25));
            const ratingBonus = Math.min(10, Math.floor(game.opponent.rating / 250));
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
              priority: geometry.priorityBoost + winBonus + recencyBonus + ratingBonus,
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
    typeof navigator !== "undefined" && (navigator.hardwareConcurrency || 4) >= 6
      ? 3
      : 2;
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
          if (winBefore < 8) return;

          let winAfter = 100;
          let cpAfter = 9600;
          const afterBoard = new Chess(c.fenAfter);
          if (!afterBoard.isCheckmate()) {
            const evAfter = await evalCached(c.fenAfter, {
              depth: 10,
              movetime: 75,
              multiPv: 1,
            });
            winAfter = evalToUserWinProb(evAfter, c.game.userColor);
            cpAfter = evalToUserCp(evAfter, c.game.userColor);
          }

          const cpBefore = evalToUserCp(evBefore, c.game.userColor);
          const winDrop = Math.max(0, winBefore - winAfter);
          const cpl = Math.max(0, cpBefore - cpAfter);
          const engineTopMatch = evBefore.bestMoveUci === c.uci;

          if ((winDrop <= 8 && cpl <= 65) || (engineTopMatch && winDrop <= 10)) {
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
          if (screenedCount % 8 === 0 || screenedCount === cappedCandidates.length) {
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
    const toVerify = survivors.slice(0, MAX_STAGE2_SURVIVORS).map((s) => s.candidate);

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
            movetime: 480,
            multiPv: 3,
          });

          const afterBoard = new Chess(c.fenAfter);
          let evAfter: EvalResult;
          if (afterBoard.isCheckmate()) {
            const sign = c.game.userColor === "white" ? 1 : -1;
            evAfter = {
              cp: sign * 10000,
              mateIn: 0,
              depth: 15,
              bestMoveUci: null,
              lines: [],
            };
          } else {
            evAfter = await evalCached(c.fenAfter, {
              depth: 14,
              movetime: 280,
              multiPv: 1,
            });
          }

          const winBefore = evalToUserWinProb(evBefore, c.game.userColor);
          const winAfter = evalToUserWinProb(evAfter, c.game.userColor);
          const cpBefore = evalToUserCp(evBefore, c.game.userColor);
          const cpAfter = evalToUserCp(evAfter, c.game.userColor);

          const winDrop = Math.max(0, Math.round((winBefore - winAfter) * 10) / 10);
          const cpl = Math.max(0, Math.round(cpBefore - cpAfter));

          // Soundness cutoff: discard blunders masquerading as sacs
          if (winDrop > 6.5 || cpl > 50 || winBefore < 12) {
            return;
          }

          const bestLine = evBefore.lines[0];
          const secondLine = evBefore.lines[1];
          const topCp = bestLine
            ? evalToUserCp(
                { ...evBefore, cp: bestLine.cp, mateIn: bestLine.mateIn },
                c.game.userColor
              )
            : cpBefore;
          const secondBestCp = secondLine
            ? evalToUserCp(
                { ...evBefore, cp: secondLine.cp, mateIn: secondLine.mateIn },
                c.game.userColor
              )
            : null;
          const gapCp =
            secondBestCp !== null ? Math.max(0, Math.round(topCp - secondBestCp)) : 0;

          const matchedTopOrNearly =
            evBefore.bestMoveUci === c.uci || (cpl <= 22 && winDrop <= 3.0);
          const alreadyCruising =
            winBefore > 94 && !afterBoard.isCheckmate() && evBefore.mateIn === null;

          const isStrictBrilliant =
            matchedTopOrNearly &&
            winDrop <= 3.5 &&
            cpl <= 25 &&
            winBefore >= 14 &&
            !alreadyCruising &&
            evBefore.lines.length >= 2 &&
            gapCp >= 55;

          const refutation = await computeAcceptedRefutation({
            fenAfter: c.fenAfter,
            sacSquare: c.geometry.sacSquare,
            sacrificedPiece: c.geometry.sacrificedPiece,
            pool,
            signal,
          });

          const matchingLine =
            evBefore.lines.find((l) => l.pvUci[0] === c.uci) || bestLine;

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
            sacrificedPieceName: PIECE_LABELS[c.geometry.sacrificedPiece],
            category: c.geometry.category,
            categoryLabel: c.geometry.categoryLabel,
            isStrictBrilliant,
            fenPrev: c.fenPrev,
            prevMoveSan: c.prevMoveSan,
            prevMoveUci: c.prevMoveUci,
            fenBefore: c.fenBefore,
            fenAfter: c.fenAfter,
            evalBefore: evBefore,
            evalAfter: evAfter,
            secondBestCp,
            gapCp,
            cpl,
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
          if (isStrictBrilliant) strictBrilliantCount += 1;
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
