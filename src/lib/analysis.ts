import { Chess, type PieceSymbol, type Square } from "chess.js";
import { parseTimeControlBaseSeconds } from "@/lib/openings";
import {
  detectPieceSacrifice,
  evaluateBrilliantCriteria,
} from "@/lib/sacrifice";
import { checkTerminalPosition, StockfishPool } from "@/lib/stockfish-pool";
import {
  buildActionableTips,
  buildOpeningRecommendations,
} from "@/lib/opening-recommender";
import { getMaterialBalance, uciToSan } from "@/lib/tactics";
import type {
  AnalysisDepth,
  AnalysisProgress,
  AnalyzedGame,
  AnalyzedPly,
  ArchiveSummary,
  ChessProfile,
  DeepPlayerInsights,
  EvalResult,
  MoveClassification,
  OpeningBreakdownRow,
  PersonaAccent,
  PuzzleItem,
  RawCuratedGame,
  WrappedStats,
} from "@/types/chess";

const BOOK_START_EVAL: EvalResult = {
  cp: 20,
  mateIn: null,
  depth: 0,
  bestMoveUci: null,
  lines: [{ multipv: 1, cp: 20, mateIn: null, pvUci: [], depth: 0 }],
};

export function cpToWinProb(cp: number, mateIn: number | null): number {
  if (mateIn !== null) {
    if (mateIn === 0) return cp >= 0 ? 100 : 0;
    return mateIn > 0 ? 100 : 0;
  }
  if (cp >= 9900) return 100;
  if (cp <= -9900) return 0;
  const raw = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
  return Math.max(0, Math.min(100, raw));
}

export function userWinProb(
  evalResult: EvalResult,
  userColor: "white" | "black"
): number {
  const whiteWin = cpToWinProb(evalResult.cp, evalResult.mateIn);
  return userColor === "white" ? whiteWin : 100 - whiteWin;
}

export function moveWinDropToAccuracy(winDrop: number): number {
  const drop = Math.max(0, winDrop);
  const acc = 103.1668 * Math.exp(-0.04354 * drop) - 3.1669;
  return Math.max(0, Math.min(100, acc));
}

function parseClockToSeconds(comment: string | undefined): number | null {
  if (!comment) return null;
  const match = comment.match(/\[%clk\s+(\d+):(\d+):(\d+(?:\.\d+)?)\]/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  const s = Number(match[3]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || !Number.isFinite(s)) {
    return null;
  }
  return h * 3600 + m * 60 + s;
}

function isAbortError(err: unknown): boolean {
  return (
    err instanceof Error &&
    (err.name === "AbortError" || err.message.includes("aborted"))
  );
}

interface ParsedGamePly {
  ply: number;
  moveNumber: number;
  color: "w" | "b";
  isUserMove: boolean;
  san: string;
  uci: string;
  from: string;
  to: string;
  flags: string;
  fenBefore: string;
  fenAfter: string;
  clockSeconds: number | null;
}

function extractGamePlies(game: RawCuratedGame): ParsedGamePly[] {
  const chess = new Chess();
  chess.loadPgn(game.pgn);

  const commentsByFen = new Map<string, string>();
  for (const item of chess.getComments()) {
    commentsByFen.set(item.fen, item.comment);
  }

  const verbose = chess.history({ verbose: true });
  const userLetter = game.userColor === "white" ? "w" : "b";

  return verbose.slice(0, 140).map((mv, idx) => {
    const comment = commentsByFen.get(mv.after);
    const uci = `${mv.from}${mv.to}${mv.promotion ?? ""}`;
    return {
      ply: idx + 1,
      moveNumber: Math.floor(idx / 2) + 1,
      color: mv.color,
      isUserMove: mv.color === userLetter,
      san: mv.san,
      uci,
      from: mv.from,
      to: mv.to,
      flags: mv.flags,
      fenBefore: mv.before,
      fenAfter: mv.after,
      clockSeconds: parseClockToSeconds(comment),
    };
  });
}

function classifyUserMove(
  ply: ParsedGamePly,
  evalBefore: EvalResult,
  evalAfter: EvalResult,
  userColor: "white" | "black"
): {
  classification: MoveClassification;
  cpl: number;
  winDrop: number;
  beforeWin: number;
  afterWin: number;
} {
  const beforeWin = userWinProb(evalBefore, userColor);
  const afterWin = userWinProb(evalAfter, userColor);
  const winDrop = Math.max(0, beforeWin - afterWin);

  const moverSign = userColor === "white" ? 1 : -1;
  const cpBeforeUser = evalBefore.cp * moverSign;
  const cpAfterUser = evalAfter.cp * moverSign;
  const cpl = Math.max(0, Math.min(2000, cpBeforeUser - cpAfterUser));

  if (ply.ply <= 6) {
    return {
      classification: "book",
      cpl: 0,
      winDrop: 0,
      beforeWin,
      afterWin,
    };
  }

  const bestUci = evalBefore.bestMoveUci;
  const isTopMove = bestUci !== null && ply.uci === bestUci;

  // Check MultiPV gap if we refined with 2 lines
  let secondBestWinGap = 0;
  let secondBestCpGap = 0;
  if (evalBefore.lines.length >= 2) {
    const firstLine = evalBefore.lines[0];
    const secondLine = evalBefore.lines[1];
    const firstWin =
      userColor === "white"
        ? cpToWinProb(firstLine.cp, firstLine.mateIn)
        : 100 - cpToWinProb(firstLine.cp, firstLine.mateIn);
    const secondWin =
      userColor === "white"
        ? cpToWinProb(secondLine.cp, secondLine.mateIn)
        : 100 - cpToWinProb(secondLine.cp, secondLine.mateIn);
    secondBestWinGap = Math.max(0, firstWin - secondWin);
    secondBestCpGap = Math.max(
      0,
      (firstLine.cp - secondLine.cp) * moverSign
    );
  }

  // Check if user played a verified sacrifice / tactical brilliancy
  if (
    (isTopMove || cpl <= 15) &&
    evalBefore.lines.length >= 2 &&
    beforeWin >= 40
  ) {
    try {
      const beforeChess = new Chess(ply.fenBefore);
      const afterChess = new Chess(ply.fenAfter);
      const fromSq = ply.uci.slice(0, 2) as Square;
      const toSq = ply.uci.slice(2, 4) as Square;
      const pieceBefore = beforeChess.get(fromSq);
      const capturedBefore = beforeChess.get(toSq);
      const promo =
        ply.uci.length > 4
          ? (ply.uci[4] as PieceSymbol)
          : undefined;

      if (pieceBefore) {
        const sac = detectPieceSacrifice(
          beforeChess,
          afterChess,
          {
            from: fromSq,
            to: toSq,
            piece: pieceBefore.type,
            captured: capturedBefore?.type,
            promotion: promo,
          },
          ply.color
        );
        if (sac) {
          const verdict = evaluateBrilliantCriteria({
            playedUci: ply.uci,
            evalBefore,
            evalAfter,
            userColor,
          });
          if (verdict.isStrictBrilliant) {
            return {
              classification: "brilliant",
              cpl,
              winDrop,
              beforeWin,
              afterWin,
            };
          }
        }
      }
    } catch {
      // Fall through cleanly on malformed position
    }
  }

  if (
    (isTopMove || cpl <= 12) &&
    beforeWin >= 18 &&
    beforeWin <= 84 &&
    (secondBestWinGap >= 10 || secondBestCpGap >= 120)
  ) {
    return {
      classification: "great",
      cpl,
      winDrop,
      beforeWin,
      afterWin,
    };
  }

  // Missed forced mate or decisive win
  const missedForcedMate =
    evalBefore.mateIn !== null &&
    evalBefore.mateIn * moverSign > 0 &&
    Math.abs(evalBefore.mateIn) <= 5 &&
    (evalAfter.mateIn === null || evalAfter.mateIn * moverSign <= 0) &&
    afterWin < 80;

  if ((beforeWin >= 68 && afterWin <= 52) || missedForcedMate) {
    return {
      classification: "missed_win",
      cpl,
      winDrop,
      beforeWin,
      afterWin,
    };
  }

  // Allowed forced mate from a non-lost position
  const allowedMate =
    (evalBefore.mateIn === null || evalBefore.mateIn * moverSign >= 0) &&
    evalAfter.mateIn !== null &&
    evalAfter.mateIn * moverSign < 0 &&
    beforeWin >= 35;

  if (allowedMate || (winDrop > 20 && cpl >= 180)) {
    return {
      classification: "blunder",
      cpl,
      winDrop,
      beforeWin,
      afterWin,
    };
  }

  if (winDrop > 11 && cpl >= 100) {
    return {
      classification: "mistake",
      cpl,
      winDrop,
      beforeWin,
      afterWin,
    };
  }

  if (winDrop > 5 && cpl >= 45) {
    return {
      classification: "inaccuracy",
      cpl,
      winDrop,
      beforeWin,
      afterWin,
    };
  }

  if (isTopMove || cpl <= 15) {
    return {
      classification: "best",
      cpl,
      winDrop,
      beforeWin,
      afterWin,
    };
  }

  return {
    classification: "good",
    cpl,
    winDrop,
    beforeWin,
    afterWin,
  };
}

function emptyCounts(): Record<MoveClassification, number> {
  return {
    book: 0,
    brilliant: 0,
    great: 0,
    best: 0,
    good: 0,
    inaccuracy: 0,
    mistake: 0,
    missed_win: 0,
    blunder: 0,
  };
}

function buildAnalyzedGame(
  raw: RawCuratedGame,
  pliesRaw: ParsedGamePly[],
  evalCache: Map<string, EvalResult>
): AnalyzedGame {
  const counts = emptyCounts();
  const analyzedPlies: AnalyzedPly[] = [];
  let accSum = 0;
  let accCount = 0;
  let cplSum = 0;
  let worstWinDrop = 0;
  let biggestSwingPly: number | null = null;
  let minUserWinDuringGame = 100;

  let prevKnownEval: EvalResult = BOOK_START_EVAL;

  for (const p of pliesRaw) {
    const evalBefore =
      p.ply <= 6
        ? BOOK_START_EVAL
        : evalCache.get(p.fenBefore) ??
          checkTerminalPosition(p.fenBefore) ??
          prevKnownEval;

    const evalAfter =
      p.ply <= 5
        ? BOOK_START_EVAL
        : evalCache.get(p.fenAfter) ??
          checkTerminalPosition(p.fenAfter) ??
          evalBefore;

    prevKnownEval = evalAfter;

    if (p.isUserMove) {
      const res = classifyUserMove(p, evalBefore, evalAfter, raw.userColor);
      counts[res.classification] += 1;

      if (p.ply > 6) {
        accSum += moveWinDropToAccuracy(res.winDrop);
        accCount += 1;
        cplSum += res.cpl;
        if (res.winDrop > worstWinDrop) {
          worstWinDrop = res.winDrop;
          biggestSwingPly = p.ply;
        }
      }

      minUserWinDuringGame = Math.min(minUserWinDuringGame, res.beforeWin);

      analyzedPlies.push({
        ...p,
        evalBefore,
        evalAfter,
        winProbBefore: res.beforeWin,
        winProbAfter: res.afterWin,
        cpl: res.cpl,
        winDrop: res.winDrop,
        classification: res.classification,
      });
    } else {
      const oppRes = classifyUserMove(
        p,
        evalBefore,
        evalAfter,
        raw.userColor === "white" ? "black" : "white"
      );
      const userWinBefore = userWinProb(evalBefore, raw.userColor);
      const userWinAfter = userWinProb(evalAfter, raw.userColor);
      minUserWinDuringGame = Math.min(minUserWinDuringGame, userWinAfter);

      analyzedPlies.push({
        ...p,
        evalBefore,
        evalAfter,
        winProbBefore: userWinBefore,
        winProbAfter: userWinAfter,
        cpl: oppRes.cpl,
        winDrop: oppRes.winDrop,
        classification: p.ply <= 6 ? "book" : oppRes.classification,
      });
    }
  }

  const userAccuracy =
    accCount > 0 ? Math.round((accSum / accCount) * 10) / 10 : 75;
  const avgCpl = accCount > 0 ? Math.round(cplSum / accCount) : 35;

  return {
    ...raw,
    plies: analyzedPlies,
    userAccuracy,
    avgCpl,
    worstWinDrop: Math.round(worstWinDrop * 10) / 10,
    counts,
    wasComeback: raw.result === "win" && minUserWinDuringGame <= 28,
    biggestSwingPly,
  };
}

function chooseBaselinePersona(stats: {
  openingAcc: number;
  midAcc: number;
  endAcc: number;
  lowClockAcc: number | null;
  aggression: number;
  clutch: number;
  comebacks: number;
  blunders: number;
  brilliancies: number;
  avgAcc: number;
}): { title: string; tagline: string; accent: PersonaAccent } {
  if (stats.comebacks >= 2 || stats.clutch >= 78) {
    return {
      title: "The Comeback Phantom",
      tagline:
        "Refuses to fold in worse positions, waiting patiently for one tactical breakthrough.",
      accent: "indigo-fuchsia",
    };
  }
  if (stats.aggression >= 72 && stats.blunders >= 5) {
    return {
      title: "The Chaos Tactician",
      tagline:
        "Pulls opponents into wild tactical complications where calculation decides everything.",
      accent: "amber-rose",
    };
  }
  if (stats.endAcc >= stats.openingAcc + 5 && stats.endAcc >= 74) {
    return {
      title: "The Endgame Boa",
      tagline:
        "Squeezes tiny edges out of dry endgames long after the fireworks fade.",
      accent: "emerald-teal",
    };
  }
  if (stats.openingAcc >= stats.midAcc + 6 && stats.openingAcc >= 78) {
    return {
      title: "The Opening Theorist",
      tagline:
        "Hits the middlegame out of the gate with clean development and booked preparation.",
      accent: "violet-cyan",
    };
  }
  if (
    stats.lowClockAcc !== null &&
    stats.lowClockAcc >= stats.avgAcc - 2 &&
    stats.lowClockAcc >= 70
  ) {
    return {
      title: "The Time-Scramble Artist",
      tagline:
        "Stays eerily composed when the clock dips into seconds and instincts take over.",
      accent: "amber-rose",
    };
  }
  if (stats.brilliancies >= 4 && stats.avgAcc >= 76) {
    return {
      title: "The Brilliant Hunter",
      tagline:
        "Constantly seeks forcing sacrifices and high-impact tactical breakthroughs.",
      accent: "emerald-teal",
    };
  }
  if (stats.blunders <= 3 && stats.avgAcc >= 75) {
    return {
      title: "The Iron Fortress",
      tagline:
        "Prioritizes solid piece harmony and rarely gifts opponents free material.",
      accent: "violet-cyan",
    };
  }
  return {
    title: "The Dynamic Strategist",
    tagline:
      "Balances intuitive piece play with opportunistic tactics across shifting phases.",
    accent: "violet-cyan",
  };
}

function computeWrappedStats(
  games: AnalyzedGame[],
  archiveSummary: ArchiveSummary,
  profile: ChessProfile
): WrappedStats {
  let accSum = 0;
  let accCount = 0;
  let cplSum = 0;

  let openSum = 0;
  let openCount = 0;
  let midSum = 0;
  let midCount = 0;
  let endSum = 0;
  let endCount = 0;

  let lowClockSum = 0;
  let lowClockCount = 0;

  let capturesAndChecks = 0;
  let totalUserMoves = 0;

  let brilliant = 0;
  let great = 0;
  let best = 0;
  let inaccuracy = 0;
  let mistake = 0;
  let missedWin = 0;
  let blunder = 0;

  let win = 0;
  let loss = 0;
  let draw = 0;
  let comebackCount = 0;

  let clutchHits = 0;
  let clutchTotal = 0;

  for (const g of games) {
    if (g.result === "win") win += 1;
    else if (g.result === "loss") loss += 1;
    else draw += 1;

    if (g.wasComeback) comebackCount += 1;

    brilliant += g.counts.brilliant;
    great += g.counts.great;
    best += g.counts.best;
    inaccuracy += g.counts.inaccuracy;
    mistake += g.counts.mistake;
    missedWin += g.counts.missed_win;
    blunder += g.counts.blunder;

    const baseSec = parseTimeControlBaseSeconds(g.timeControl);
    const lowClockThreshold = Math.min(45, Math.max(15, baseSec * 0.2));

    for (const p of g.plies) {
      if (!p.isUserMove) continue;
      totalUserMoves += 1;
      if (
        p.san.includes("x") ||
        p.san.includes("+") ||
        p.san.includes("#")
      ) {
        capturesAndChecks += 1;
      }

      if (p.ply <= 6) continue;
      const moveAcc = moveWinDropToAccuracy(p.winDrop);
      accSum += moveAcc;
      accCount += 1;
      cplSum += p.cpl;

      if (p.ply <= 20) {
        openSum += moveAcc;
        openCount += 1;
      } else if (p.ply <= 58) {
        midSum += moveAcc;
        midCount += 1;
      } else {
        endSum += moveAcc;
        endCount += 1;
      }

      if (p.clockSeconds !== null && p.clockSeconds <= lowClockThreshold) {
        lowClockSum += moveAcc;
        lowClockCount += 1;
      }

      // Clutch metric: accuracy in tense, close or high-pressure positions
      if (p.winProbBefore >= 25 && p.winProbBefore <= 75) {
        clutchTotal += 1;
        if (p.winDrop <= 4) clutchHits += 1;
      }
    }
  }

  const overallAccuracy =
    accCount > 0 ? Math.round((accSum / accCount) * 10) / 10 : 75;
  const avgCpl = accCount > 0 ? Math.round(cplSum / accCount) : 35;
  const openingAccuracy =
    openCount > 0
      ? Math.round((openSum / openCount) * 10) / 10
      : overallAccuracy;
  const middlegameAccuracy =
    midCount > 0
      ? Math.round((midSum / midCount) * 10) / 10
      : overallAccuracy;
  const endgameAccuracy =
    endCount > 0
      ? Math.round((endSum / endCount) * 10) / 10
      : overallAccuracy;
  const lowClockAccuracy =
    lowClockCount >= 4
      ? Math.round((lowClockSum / lowClockCount) * 10) / 10
      : null;

  const forcingRatio =
    totalUserMoves > 0 ? capturesAndChecks / totalUserMoves : 0.25;
  const aggressionIndex = Math.max(
    18,
    Math.min(
      98,
      Math.round(forcingRatio * 175 + (brilliant + great) * 2.4 + blunder * 0.9)
    )
  );

  const rawClutch =
    clutchTotal > 0 ? (clutchHits / clutchTotal) * 84 + comebackCount * 5 : 65;
  const clutchRating = Math.max(22, Math.min(99, Math.round(rawClutch)));

  const ratingEntries = (
    [
      ["Rapid", profile.ratings.rapid?.current],
      ["Blitz", profile.ratings.blitz?.current],
      ["Bullet", profile.ratings.bullet?.current],
      ["Daily", profile.ratings.daily?.current],
    ] as Array<[string, number | undefined]>
  ).filter((entry): entry is [string, number] => typeof entry[1] === "number");

  ratingEntries.sort((a, b) => b[1] - a[1]);
  const topRating = ratingEntries[0]
    ? { label: ratingEntries[0][0], rating: ratingEntries[0][1] }
    : null;

  const bestWinGame = games
    .filter((g) => g.result === "win")
    .sort(
      (a, b) =>
        b.opponent.rating +
        b.userAccuracy * 4 -
        (a.opponent.rating + a.userAccuracy * 4)
    )[0];

  const bestWinSummary = bestWinGame
    ? {
        opponent: bestWinGame.opponent.username,
        opponentRating: bestWinGame.opponent.rating,
        accuracy: bestWinGame.userAccuracy,
        opening: bestWinGame.openingFamily,
      }
    : null;

  let worstPly: { game: AnalyzedGame; ply: AnalyzedPly } | null = null;
  for (const g of games) {
    for (const p of g.plies) {
      if (!p.isUserMove || p.ply <= 6) continue;
      if (!worstPly || p.winDrop > worstPly.ply.winDrop) {
        worstPly = { game: g, ply: p };
      }
    }
  }

  const biggestBlunderSummary = worstPly
    ? {
        opponent: worstPly.game.opponent.username,
        moveNumber: worstPly.ply.moveNumber,
        playedSan: worstPly.ply.san,
        bestSan:
          uciToSan(worstPly.ply.fenBefore, worstPly.ply.evalBefore.bestMoveUci) ||
          worstPly.ply.san,
        swingText: `-${Math.round(worstPly.ply.winDrop)}% win chance`,
      }
    : null;

  const baselinePersona = chooseBaselinePersona({
    openingAcc: openingAccuracy,
    midAcc: middlegameAccuracy,
    endAcc: endgameAccuracy,
    lowClockAcc: lowClockAccuracy,
    aggression: aggressionIndex,
    clutch: clutchRating,
    comebacks: comebackCount,
    blunders: blunder,
    brilliancies: brilliant + great,
    avgAcc: overallAccuracy,
  });

  return {
    scannedCount: games.length,
    totalMovesEvaluated: accCount,
    scannedRecord: { win, loss, draw },
    overallAccuracy,
    avgCpl,
    openingAccuracy,
    middlegameAccuracy,
    endgameAccuracy,
    lowClockAccuracy,
    aggressionIndex,
    clutchRating,
    comebackCount,
    favoriteWhiteOpening: archiveSummary.favoriteWhiteOpening,
    favoriteBlackOpening: archiveSummary.favoriteBlackOpening,
    signatureTimeControl: archiveSummary.signatureTimeControl,
    counts: {
      brilliant,
      great,
      best,
      inaccuracy,
      mistake,
      missedWin,
      blunder,
    },
    topRating,
    bestWinSummary,
    biggestBlunderSummary,
    baselinePersona,
  };
}

function buildSolutionLine(
  fen: string,
  pvUci: string[],
  maxPlies = 3
): string[] {
  if (!pvUci.length) return [];
  const line: string[] = [];
  try {
    const chess = new Chess(fen);
    for (const uci of pvUci.slice(0, maxPlies)) {
      const move = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? uci[4] : undefined,
      });
      line.push(uci);
      if (chess.isGameOver()) break;
      void move;
    }
  } catch {
    return pvUci.slice(0, 1);
  }
  // Keep odd number of plies so user plays the finishing blow (5, 3, or 1)
  if (maxPlies >= 5 && line.length >= 5) return line.slice(0, 5);
  if (line.length >= 3) return line.slice(0, 3);
  return line.slice(0, 1);
}

function extractPuzzles(
  games: AnalyzedGame[],
  deepTier = false
): PuzzleItem[] {
  interface Candidate {
    game: AnalyzedGame;
    ply: AnalyzedPly;
    kind: "brilliance" | "rewrite";
    score: number;
  }

  const brillianceCandidates: Candidate[] = [];
  const rewriteCandidates: Candidate[] = [];

  for (const game of games) {
    for (const ply of game.plies) {
      if (!ply.isUserMove || ply.ply <= 6) continue;
      const bestUci = ply.evalBefore.bestMoveUci;
      if (!bestUci) continue;

      const lines = ply.evalBefore.lines;
      const secondGap =
        lines.length >= 2
          ? Math.abs(lines[0].cp - lines[1].cp)
          : 0;

      if (
        ply.classification === "brilliant" ||
        ply.classification === "great"
      ) {
        brillianceCandidates.push({
          game,
          ply,
          kind: "brilliance",
          score:
            (ply.classification === "brilliant" ? 300 : 180) +
            secondGap +
            (game.result === "win" ? 40 : 0),
        });
      } else if (
        ply.classification === "best" &&
        secondGap >= 95 &&
        ply.winProbBefore >= 20 &&
        ply.winProbBefore <= 84
      ) {
        brillianceCandidates.push({
          game,
          ply,
          kind: "brilliance",
          score: 80 + secondGap,
        });
      }

      if (
        (ply.classification === "blunder" ||
          ply.classification === "missed_win" ||
          ply.classification === "mistake") &&
        ply.uci !== bestUci
      ) {
        rewriteCandidates.push({
          game,
          ply,
          kind: "rewrite",
          score:
            (ply.classification === "missed_win"
              ? 120
              : ply.classification === "blunder"
              ? 100
              : 25) +
            ply.winDrop * 3 +
            secondGap * 0.25,
        });
      }
    }
  }

  brillianceCandidates.sort((a, b) => b.score - a.score);
  rewriteCandidates.sort((a, b) => b.score - a.score);

  const selected: PuzzleItem[] = [];
  const seenFens = new Set<string>();
  const gameUseCount = new Map<string, number>();
  const maxBrilliance = deepTier ? 7 : 4;
  const maxTotal = deepTier ? 16 : 8;
  const minTarget = deepTier ? 12 : 6;
  const maxLinePlies = deepTier ? 5 : 3;

  const pushCandidate = (c: Candidate, allowRepeatGame = false) => {
    if (seenFens.has(c.ply.fenBefore)) return;
    const used = gameUseCount.get(c.game.id) ?? 0;
    if (!allowRepeatGame && used >= 1) return;
    if (allowRepeatGame && used >= 2) return;

    const bestUci = c.ply.evalBefore.bestMoveUci;
    if (!bestUci) return;
    const pv = c.ply.evalBefore.lines[0]?.pvUci ?? [bestUci];
    const solutionLineUci = buildSolutionLine(
      c.ply.fenBefore,
      pv[0] === bestUci ? pv : [bestUci],
      maxLinePlies
    );
    if (solutionLineUci.length === 0) return;

    const bestSan = uciToSan(c.ply.fenBefore, bestUci);
    if (!bestSan) return;

    seenFens.add(c.ply.fenBefore);
    gameUseCount.set(c.game.id, used + 1);

    selected.push({
      id: `${c.kind}-${c.game.id}-${c.ply.ply}`,
      gameId: c.game.id,
      ply: c.ply.ply,
      kind: c.kind,
      fen: c.ply.fenBefore,
      userColor: c.game.userColor,
      moveNumber: c.ply.moveNumber,
      opponent: c.game.opponent,
      openingName: c.game.openingFamily,
      endTime: c.game.endTime,
      gameResult: c.game.result,
      timeControlLabel: c.game.timeControlLabel,
      playedMoveUci: c.ply.uci,
      playedMoveSan: c.ply.san,
      bestMoveUci: bestUci,
      bestMoveSan: bestSan,
      solutionLineUci,
      evalBefore: c.ply.evalBefore,
      evalAfterPlayed: c.ply.evalAfter,
      evalAfterBest: {
        cp: c.ply.evalBefore.cp,
        mateIn: c.ply.evalBefore.mateIn,
        depth: c.ply.evalBefore.depth,
        bestMoveUci: null,
        lines: c.ply.evalBefore.lines,
      },
      topLines: c.ply.evalBefore.lines,
    });
  };

  for (const c of brillianceCandidates) {
    if (selected.length >= maxBrilliance) break;
    pushCandidate(c, false);
  }
  for (const c of rewriteCandidates) {
    if (selected.length >= maxTotal) break;
    pushCandidate(c, false);
  }
  // Top up if under minimum target allowing a second puzzle from a game
  if (selected.length < minTarget) {
    for (const c of [...brillianceCandidates, ...rewriteCandidates]) {
      if (selected.length >= maxTotal) break;
      pushCandidate(c, true);
    }
  }

  return selected;
}

function buildOpeningBreakdown(
  games: AnalyzedGame[],
  color: "white" | "black"
): OpeningBreakdownRow[] {
  const map = new Map<
    string,
    { games: number; win: number; draw: number; loss: number; accSum: number }
  >();
  for (const g of games) {
    if (g.userColor !== color) continue;
    const key = g.openingFamily || g.openingName || "Opening";
    const prev = map.get(key) ?? {
      games: 0,
      win: 0,
      draw: 0,
      loss: 0,
      accSum: 0,
    };
    prev.games += 1;
    if (g.result === "win") prev.win += 1;
    else if (g.result === "draw") prev.draw += 1;
    else prev.loss += 1;
    prev.accSum += g.userAccuracy;
    map.set(key, prev);
  }

  return Array.from(map.entries())
    .map(([name, s]) => ({
      name,
      games: s.games,
      win: s.win,
      draw: s.draw,
      loss: s.loss,
      winRate: Math.round(((s.win + s.draw * 0.5) / s.games) * 100),
      avgAccuracy: Math.round((s.accSum / s.games) * 10) / 10,
    }))
    .sort((a, b) => {
      if (b.games !== a.games) return b.games - a.games;
      return b.winRate - a.winRate;
    })
    .slice(0, 5);
}

function computeColorStats(
  games: AnalyzedGame[],
  color: "white" | "black"
): { games: number; winRate: number; accuracy: number } {
  const subset = games.filter((g) => g.userColor === color);
  if (subset.length === 0) return { games: 0, winRate: 0, accuracy: 0 };
  let score = 0;
  let acc = 0;
  for (const g of subset) {
    score += g.result === "win" ? 1 : g.result === "draw" ? 0.5 : 0;
    acc += g.userAccuracy;
  }
  return {
    games: subset.length,
    winRate: Math.round((score / subset.length) * 100),
    accuracy: Math.round((acc / subset.length) * 10) / 10,
  };
}

function computeDeepInsights(
  games: AnalyzedGame[],
  weekGamesCount: number,
  pass2Depth: number,
  multiPvCount: number
): DeepPlayerInsights {
  const sorted = [...games].sort((a, b) => a.endTime - b.endTime);

  const whiteColorStats = computeColorStats(sorted, "white");
  const blackColorStats = computeColorStats(sorted, "black");
  const whiteOpenings = buildOpeningBreakdown(sorted, "white");
  const blackOpenings = buildOpeningBreakdown(sorted, "black");

  // Streaks & Tilt across consecutive same-session games (<= 2h gap)
  let winStreakBest = 0;
  let lossStreakWorst = 0;
  let curWinStreak = 0;
  let curLossStreak = 0;

  let afterWinCount = 0;
  let afterWinScore = 0;
  let afterWinAcc = 0;

  let afterLossCount = 0;
  let afterLossScore = 0;
  let afterLossAcc = 0;

  for (let i = 0; i < sorted.length; i++) {
    const g = sorted[i];
    if (g.result === "win") {
      curWinStreak += 1;
      curLossStreak = 0;
      if (curWinStreak > winStreakBest) winStreakBest = curWinStreak;
    } else if (g.result === "loss") {
      curLossStreak += 1;
      curWinStreak = 0;
      if (curLossStreak > lossStreakWorst) lossStreakWorst = curLossStreak;
    } else {
      curWinStreak = 0;
      curLossStreak = 0;
    }

    if (i > 0) {
      const prev = sorted[i - 1];
      if (g.endTime - prev.endTime <= 7200) {
        const gScore = g.result === "win" ? 1 : g.result === "draw" ? 0.5 : 0;
        if (prev.result === "win") {
          afterWinCount += 1;
          afterWinScore += gScore;
          afterWinAcc += g.userAccuracy;
        } else if (prev.result === "loss") {
          afterLossCount += 1;
          afterLossScore += gScore;
          afterLossAcc += g.userAccuracy;
        }
      }
    }
  }

  const afterWinWinRate =
    afterWinCount > 0 ? Math.round((afterWinScore / afterWinCount) * 100) : null;
  const afterLossWinRate =
    afterLossCount > 0
      ? Math.round((afterLossScore / afterLossCount) * 100)
      : null;
  const afterWinAccuracy =
    afterWinCount > 0
      ? Math.round((afterWinAcc / afterWinCount) * 10) / 10
      : null;
  const afterLossAccuracy =
    afterLossCount > 0
      ? Math.round((afterLossAcc / afterLossCount) * 10) / 10
      : null;

  let tiltVerdict = "Need more back-to-back games";
  if (
    afterLossCount >= 3 &&
    afterWinCount >= 2 &&
    afterWinWinRate !== null &&
    afterLossWinRate !== null
  ) {
    const winDelta = afterLossWinRate - afterWinWinRate;
    const accDelta = (afterLossAccuracy ?? 0) - (afterWinAccuracy ?? 0);
    if (winDelta >= 5 || (winDelta >= 0 && accDelta >= -1)) {
      tiltVerdict = "Bounce-back fighter";
    } else if (winDelta >= -8 && accDelta >= -3) {
      tiltVerdict = "Ice-cold reset";
    } else if (winDelta >= -18) {
      tiltVerdict = "Mild rematch tilt";
    } else {
      tiltVerdict = "Heavy tilt risk after losses";
    }
  }

  // Terminations
  const terminationBreakdown = {
    winsByCheckmate: 0,
    winsByResignation: 0,
    winsByTimeout: 0,
    lossesByCheckmate: 0,
    lossesByResignation: 0,
    lossesByTimeout: 0,
  };

  for (const g of sorted) {
    const t = g.termination.toLowerCase();
    if (g.result === "win") {
      if (t.includes("checkmate")) terminationBreakdown.winsByCheckmate += 1;
      else if (t.includes("resign")) terminationBreakdown.winsByResignation += 1;
      else if (t.includes("time")) terminationBreakdown.winsByTimeout += 1;
    } else if (g.result === "loss") {
      if (t.includes("checkmate")) terminationBreakdown.lossesByCheckmate += 1;
      else if (t.includes("resign"))
        terminationBreakdown.lossesByResignation += 1;
      else if (t.includes("time")) terminationBreakdown.lossesByTimeout += 1;
    }
  }

  // Time of day performance
  const todBuckets: Record<
    "Morning" | "Afternoon" | "Evening" | "Late Night",
    { games: number; score: number; accSum: number }
  > = {
    Morning: { games: 0, score: 0, accSum: 0 },
    Afternoon: { games: 0, score: 0, accSum: 0 },
    Evening: { games: 0, score: 0, accSum: 0 },
    "Late Night": { games: 0, score: 0, accSum: 0 },
  };

  for (const g of sorted) {
    const hr = new Date(g.endTime * 1000).getHours();
    const bucket: "Morning" | "Afternoon" | "Evening" | "Late Night" =
      hr >= 6 && hr < 12
        ? "Morning"
        : hr >= 12 && hr < 18
        ? "Afternoon"
        : hr >= 18
        ? "Evening"
        : "Late Night";
    todBuckets[bucket].games += 1;
    todBuckets[bucket].score +=
      g.result === "win" ? 1 : g.result === "draw" ? 0.5 : 0;
    todBuckets[bucket].accSum += g.userAccuracy;
  }

  const timeOfDayPerformance = (
    ["Morning", "Afternoon", "Evening", "Late Night"] as const
  ).map((bucket) => {
    const s = todBuckets[bucket];
    return {
      bucket,
      games: s.games,
      winRate: s.games > 0 ? Math.round((s.score / s.games) * 100) : 0,
      accuracy:
        s.games > 0 ? Math.round((s.accSum / s.games) * 10) / 10 : 0,
    };
  });

  // Top recurring rivals (>= 2 games)
  const rivalMap = new Map<
    string,
    {
      username: string;
      games: number;
      win: number;
      draw: number;
      loss: number;
      ratingSum: number;
    }
  >();
  for (const g of sorted) {
    const key = g.opponent.username.toLowerCase();
    const prev = rivalMap.get(key) ?? {
      username: g.opponent.username,
      games: 0,
      win: 0,
      draw: 0,
      loss: 0,
      ratingSum: 0,
    };
    prev.games += 1;
    if (g.result === "win") prev.win += 1;
    else if (g.result === "draw") prev.draw += 1;
    else prev.loss += 1;
    prev.ratingSum += g.opponent.rating;
    rivalMap.set(key, prev);
  }

  const topRivals = Array.from(rivalMap.values())
    .filter((r) => r.games >= 2)
    .map((r) => ({
      username: r.username,
      games: r.games,
      win: r.win,
      draw: r.draw,
      loss: r.loss,
      avgOpponentRating: Math.round(r.ratingSum / r.games),
    }))
    .sort((a, b) => {
      if (b.games !== a.games) return b.games - a.games;
      return b.avgOpponentRating - a.avgOpponentRating;
    })
    .slice(0, 6);

  // Chronological accuracy trend + rolling 5-game average
  const accuracyTrend = sorted.map((g, idx) => {
    const start = Math.max(0, idx - 4);
    const slice = sorted.slice(start, idx + 1);
    const rollingAvg =
      Math.round(
        (slice.reduce((s, item) => s + item.userAccuracy, 0) / slice.length) *
          10
      ) / 10;
    return {
      index: idx + 1,
      endTime: g.endTime,
      opponent: g.opponent.username,
      result: g.result,
      accuracy: g.userAccuracy,
      rollingAvg,
    };
  });

  // Avg full-move length, advantage conversion, defensive survival
  let totalFullMoves = 0;
  let hadWinningEdge = 0;
  let convertedWins = 0;
  let facedLosingSpot = 0;
  let survivedSpots = 0;

  for (const g of sorted) {
    totalFullMoves += Math.ceil(g.plyCount / 2);
    const reachedWin = g.plies.some(
      (p) => p.ply > 6 && (p.winProbBefore >= 80 || p.winProbAfter >= 80)
    );
    if (reachedWin) {
      hadWinningEdge += 1;
      if (g.result === "win") convertedWins += 1;
    }

    const reachedLost = g.plies.some(
      (p) => p.ply > 6 && (p.winProbBefore <= 24 || p.winProbAfter <= 24)
    );
    if (reachedLost) {
      facedLosingSpot += 1;
      if (g.result === "win" || g.result === "draw") survivedSpots += 1;
    }
  }

  const avgGameLength =
    sorted.length > 0 ? Math.round(totalFullMoves / sorted.length) : 0;
  const conversionRate =
    hadWinningEdge >= 2
      ? Math.round((convertedWins / hadWinningEdge) * 100)
      : null;
  const survivalRate =
    facedLosingSpot >= 2
      ? Math.round((survivedSpots / facedLosingSpot) * 100)
      : null;

function extractExtraDeepMetrics(sorted: AnalyzedGame[]) {
  const ratingTrajectory = sorted.map((g, idx) => ({
    index: idx + 1,
    endTime: g.endTime,
    rating: g.userRating,
    timeClass: g.timeClass,
    result: g.result,
  }));

  const moveQualityCounts = {
    brilliant: 0,
    great: 0,
    best: 0,
    good: 0,
    inaccuracy: 0,
    mistake: 0,
    missedWin: 0,
    blunder: 0,
  };

  const phaseAgg = {
    opening: { moves: 0, cplSum: 0, accSum: 0, blunders: 0 },
    middlegame: { moves: 0, cplSum: 0, accSum: 0, blunders: 0 },
    endgame: { moves: 0, cplSum: 0, accSum: 0, blunders: 0 },
  };

  type PieceCode = "Q" | "R" | "B" | "N" | "P" | "K";
  const pieceLabels: Record<PieceCode, string> = {
    Q: "Queen",
    R: "Rook",
    B: "Bishop",
    N: "Knight",
    P: "Pawn",
    K: "King",
  };
  const pieceMap = new Map<
    PieceCode,
    {
      moves: number;
      accSum: number;
      cplSum: number;
      blunders: number;
      greatOrBrilliant: number;
    }
  >();

  const castleMap = new Map<
    string,
    { games: number; win: number; draw: number; accSum: number }
  >();

  const userFirstBlunders: number[] = [];
  const oppFirstBlunders: number[] = [];

  for (const g of sorted) {
    moveQualityCounts.brilliant += g.counts.brilliant;
    moveQualityCounts.great += g.counts.great;
    moveQualityCounts.best += g.counts.best;
    moveQualityCounts.good += g.counts.good;
    moveQualityCounts.inaccuracy += g.counts.inaccuracy;
    moveQualityCounts.mistake += g.counts.mistake;
    moveQualityCounts.missedWin += g.counts.missed_win;
    moveQualityCounts.blunder += g.counts.blunder;

    let castleLabel = "Uncastled";
    for (const p of g.plies) {
      if (!p.isUserMove) continue;
      if (p.san.startsWith("O-O-O")) {
        castleLabel = "Queenside (O-O-O)";
        break;
      }
      if (p.san.startsWith("O-O")) {
        castleLabel = "Kingside (O-O)";
        break;
      }
    }
    const prevC = castleMap.get(castleLabel) ?? {
      games: 0,
      win: 0,
      draw: 0,
      accSum: 0,
    };
    prevC.games += 1;
    if (g.result === "win") prevC.win += 1;
    else if (g.result === "draw") prevC.draw += 1;
    prevC.accSum += g.userAccuracy;
    castleMap.set(castleLabel, prevC);

    let foundUserBlunder = false;
    let foundOppBlunder = false;

    for (const p of g.plies) {
      if (p.ply <= 6) continue;

      if (!p.isUserMove) {
        if (!foundOppBlunder) {
          const oppWinBefore = 100 - userWinProb(p.evalBefore, g.userColor);
          const oppWinAfter = 100 - userWinProb(p.evalAfter, g.userColor);
          if (oppWinBefore - oppWinAfter >= 15) {
            oppFirstBlunders.push(p.moveNumber);
            foundOppBlunder = true;
          }
        }
        continue;
      }

      const moveAcc = moveWinDropToAccuracy(p.winDrop);
      const isBlunderLike =
        p.classification === "blunder" || p.classification === "missed_win";

      if (!foundUserBlunder && isBlunderLike) {
        userFirstBlunders.push(p.moveNumber);
        foundUserBlunder = true;
      }

      const phase =
        p.ply <= 20
          ? phaseAgg.opening
          : p.ply <= 58
          ? phaseAgg.middlegame
          : phaseAgg.endgame;
      phase.moves += 1;
      phase.cplSum += p.cpl;
      phase.accSum += moveAcc;
      if (isBlunderLike) phase.blunders += 1;

      const first = p.san.charAt(0);
      const pieceCode: PieceCode = p.san.startsWith("O-O")
        ? "K"
        : first === "Q" ||
          first === "R" ||
          first === "B" ||
          first === "N" ||
          first === "K"
        ? first
        : "P";
      const prevP = pieceMap.get(pieceCode) ?? {
        moves: 0,
        accSum: 0,
        cplSum: 0,
        blunders: 0,
        greatOrBrilliant: 0,
      };
      prevP.moves += 1;
      prevP.accSum += moveAcc;
      prevP.cplSum += p.cpl;
      if (isBlunderLike) prevP.blunders += 1;
      if (p.classification === "brilliant" || p.classification === "great") {
        prevP.greatOrBrilliant += 1;
      }
      pieceMap.set(pieceCode, prevP);
    }
  }

  const totalPhaseBlunders =
    phaseAgg.opening.blunders +
    phaseAgg.middlegame.blunders +
    phaseAgg.endgame.blunders;

  const formatPhase = (b: typeof phaseAgg.opening) => ({
    moves: b.moves,
    avgCpl: b.moves > 0 ? Math.round(b.cplSum / b.moves) : 0,
    blunderShare:
      totalPhaseBlunders > 0
        ? Math.round((b.blunders / totalPhaseBlunders) * 100)
        : 0,
    accuracy:
      b.moves > 0 ? Math.round((b.accSum / b.moves) * 10) / 10 : 0,
  });

  const pieceOrder: PieceCode[] = ["Q", "R", "B", "N", "P", "K"];
  const pieceStats = pieceOrder
    .map((code) => {
      const s = pieceMap.get(code);
      if (!s || s.moves === 0) return null;
      return {
        piece: code,
        label: pieceLabels[code],
        moves: s.moves,
        accuracy: Math.round((s.accSum / s.moves) * 10) / 10,
        avgCpl: Math.round(s.cplSum / s.moves),
        blunders: s.blunders,
        greatOrBrilliant: s.greatOrBrilliant,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const castlingOrder = ["Kingside (O-O)", "Queenside (O-O-O)", "Uncastled"];
  const castlingStats = castlingOrder
    .map((label) => {
      const c = castleMap.get(label);
      if (!c || c.games === 0) return null;
      return {
        label,
        games: c.games,
        winRate: Math.round(((c.win + c.draw * 0.5) / c.games) * 100),
        accuracy: Math.round((c.accSum / c.games) * 10) / 10,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const avg = (arr: number[]) =>
    arr.length > 0
      ? Math.round(arr.reduce((s, n) => s + n, 0) / arr.length)
      : null;

  return {
    ratingTrajectory,
    moveQualityCounts,
    phaseBreakdown: {
      opening: formatPhase(phaseAgg.opening),
      middlegame: formatPhase(phaseAgg.middlegame),
      endgame: formatPhase(phaseAgg.endgame),
    },
    pieceStats,
    castlingStats,
    firstBlunderAvgMove: {
      user: avg(userFirstBlunders),
      opponent: avg(oppFirstBlunders),
    },
  };
}

  const windowLabel =
    weekGamesCount > 0
      ? `Last 7 Days (${sorted.length} games)`
      : `Extended Sample (${sorted.length} games)`;

  const extraMetrics = extractExtraDeepMetrics(sorted);

  return {
    windowLabel,
    weekGamesCount,
    pass2Depth,
    multiPvCount,
    whiteColorStats,
    blackColorStats,
    whiteOpenings,
    blackOpenings,
    winStreakBest,
    lossStreakWorst,
    tiltIndicator: {
      sessionPairsAfterWin: afterWinCount,
      sessionPairsAfterLoss: afterLossCount,
      afterWinWinRate,
      afterLossWinRate,
      afterWinAccuracy,
      afterLossAccuracy,
      verdict: tiltVerdict,
    },
    terminationBreakdown,
    timeOfDayPerformance,
    topRivals,
    accuracyTrend,
    avgGameLength,
    conversionRate,
    survivalRate,
    ...extraMetrics,
  };
}

export async function analyzeGamesPipeline(params: {
  games: RawCuratedGame[];
  archiveSummary: ArchiveSummary;
  profile: ChessProfile;
  depth: AnalysisDepth;
  pool: StockfishPool;
  signal: AbortSignal;
  onProgress: (progress: AnalysisProgress) => void;
  shouldFinishEarly: () => boolean;
  deepTier?: boolean;
  weekGamesCount?: number;
}): Promise<{
  analyzedGames: AnalyzedGame[];
  stats: WrappedStats;
  puzzles: PuzzleItem[];
}> {
  const {
    games,
    archiveSummary,
    profile,
    depth,
    pool,
    signal,
    onProgress,
    shouldFinishEarly,
    deepTier = false,
    weekGamesCount = 0,
  } = params;

  const parsedByGame = games.map((g) => ({
    game: g,
    plies: extractGamePlies(g),
  }));

  const evalCache = new Map<string, EvalResult>();
  const completedRawGames: { game: RawCuratedGame; plies: ParsedGamePly[] }[] =
    [];

  const totalEstimatedPlies = parsedByGame.reduce(
    (sum, item) => sum + Math.max(0, item.plies.length - 5),
    0
  );
  let completedPlies = 0;
  let lastBrilliancies = 0;
  let lastBlunders = 0;

  let pass1Depth: number;
  let pass1Movetime: number;
  if (deepTier && games.length > 40) {
    pass1Depth = depth === 14 ? 12 : depth === 12 ? 10 : 9;
    pass1Movetime = depth === 14 ? 110 : depth === 12 ? 65 : 42;
  } else if (deepTier) {
    pass1Depth = Math.max(11, depth - 1);
    pass1Movetime = depth === 14 ? 260 : depth === 12 ? 180 : 115;
  } else {
    pass1Depth = Math.max(10, depth - 2);
    pass1Movetime = depth === 14 ? 230 : depth === 12 ? 150 : 95;
  }

  const minEarlyGames = deepTier ? 12 : 5;
  const progressStep = games.length > 40 ? 12 : 4;

  // Pass 1: Scan game by game with concurrency inside each game across the worker pool
  for (let gi = 0; gi < parsedByGame.length; gi++) {
    if (signal.aborted) break;
    if (shouldFinishEarly() && completedRawGames.length >= minEarlyGames) {
      break;
    }

    const entry = parsedByGame[gi];
    const uniqueFens: string[] = [];
    const seenInGame = new Set<string>();
    const longEndgameSkip = deepTier && entry.plies.length > 84;

    // Collect positions from ply 6 onward (before & after each ply)
    for (let i = 5; i < entry.plies.length; i++) {
      if (
        longEndgameSkip &&
        i >= 76 &&
        i < entry.plies.length - 6 &&
        i % 2 === 1
      ) {
        continue;
      }
      const p = entry.plies[i];
      if (!evalCache.has(p.fenBefore) && !seenInGame.has(p.fenBefore)) {
        seenInGame.add(p.fenBefore);
        uniqueFens.push(p.fenBefore);
      }
      if (!evalCache.has(p.fenAfter) && !seenInGame.has(p.fenAfter)) {
        seenInGame.add(p.fenAfter);
        uniqueFens.push(p.fenAfter);
      }
    }

    const tasks = uniqueFens.map(async (fen) => {
      if (signal.aborted) return;
      try {
        const res = await pool.evaluatePosition(fen, {
          depth: pass1Depth,
          movetime: pass1Movetime,
          multiPv: 1,
          signal,
        });
        evalCache.set(fen, res);
      } catch (err) {
        if (!isAbortError(err)) {
          // Ignore rare single-position glitch
        }
      } finally {
        completedPlies += 1;
        if (completedPlies % progressStep === 0) {
          const plyRatio = Math.min(
            1,
            completedPlies / Math.max(1, totalEstimatedPlies)
          );
          onProgress({
            stage: "scanning",
            completedGames: completedRawGames.length,
            totalGames: games.length,
            completedPlies,
            estimatedPlies: Math.max(totalEstimatedPlies, completedPlies),
            percent: Math.min(75, Math.max(8, Math.round(8 + plyRatio * 67))),
            brillianciesFound: lastBrilliancies,
            blundersFound: lastBlunders,
          });
        }
      }
    });

    try {
      await Promise.all(tasks);
    } catch (err) {
      if (isAbortError(err)) throw err;
    }

    if (signal.aborted) break;
    completedRawGames.push(entry);

    // O(1) per-game incremental ticker update
    const singleAnalyzed = buildAnalyzedGame(entry.game, entry.plies, evalCache);
    lastBrilliancies += singleAnalyzed.counts.brilliant;
    lastBlunders +=
      singleAnalyzed.counts.blunder + singleAnalyzed.counts.missed_win;

    const plyRatio = Math.min(
      1,
      completedPlies / Math.max(1, totalEstimatedPlies)
    );
    onProgress({
      stage: "scanning",
      completedGames: completedRawGames.length,
      totalGames: games.length,
      completedPlies,
      estimatedPlies: Math.max(totalEstimatedPlies, completedPlies),
      percent: Math.min(75, Math.max(8, Math.round(8 + plyRatio * 67))),
      brillianciesFound: lastBrilliancies,
      blundersFound: lastBlunders,
    });
  }

  if (signal.aborted) {
    const err = new Error("Aborted");
    err.name = "AbortError";
    throw err;
  }

  // Pass 2: Deep Multi-PV refinement on top critical positions
  const initialAnalyzed = completedRawGames.map((c) =>
    buildAnalyzedGame(c.game, c.plies, evalCache)
  );

  const mistakeRefine: Array<{ fen: string; priority: number }> = [];
  const sharpRefine: Array<{ fen: string; priority: number }> = [];
  const seenRefine = new Set<string>();

  for (const g of initialAnalyzed) {
    for (const p of g.plies) {
      if (!p.isUserMove || p.ply <= 6) continue;
      if (seenRefine.has(p.fenBefore)) continue;

      const isCriticalMistake =
        p.winDrop >= 9 ||
        p.classification === "blunder" ||
        p.classification === "missed_win" ||
        p.classification === "mistake";

      const isSharpMatch =
        p.evalBefore.bestMoveUci === p.uci &&
        p.winProbBefore >= 18 &&
        p.winProbBefore <= 84;

      if (isCriticalMistake) {
        seenRefine.add(p.fenBefore);
        mistakeRefine.push({
          fen: p.fenBefore,
          priority: 100 + p.winDrop,
        });
      } else if (isSharpMatch) {
        seenRefine.add(p.fenBefore);
        let priority = 95 + (50 - Math.abs(50 - p.winProbBefore)) * 0.2;
        if (p.winProbBefore >= 40) {
          try {
            const bCh = new Chess(p.fenBefore);
            const aCh = new Chess(p.fenAfter);
            const fSq = p.uci.slice(0, 2) as Square;
            const tSq = p.uci.slice(2, 4) as Square;
            const pc = bCh.get(fSq);
            const cap = bCh.get(tSq);
            const promo =
              p.uci.length > 4 ? (p.uci[4] as PieceSymbol) : undefined;
            if (
              pc &&
              detectPieceSacrifice(
                bCh,
                aCh,
                {
                  from: fSq,
                  to: tSq,
                  piece: pc.type,
                  captured: cap?.type,
                  promotion: promo,
                },
                p.color
              )
            ) {
              priority = 145;
            }
          } catch {
            // Keep default sharp priority
          }
        }
        sharpRefine.push({
          fen: p.fenBefore,
          priority,
        });
      }
    }
  }

  mistakeRefine.sort((a, b) => b.priority - a.priority);
  sharpRefine.sort((a, b) => b.priority - a.priority);

  let toRefine: Array<{ fen: string; priority: number }>;
  if (deepTier) {
    // Balanced 64-position refinement: up to 40 blunders/missed wins + up to 24 sharp top moves
    const pickedMistakes = mistakeRefine.slice(0, 40);
    const pickedSharp = sharpRefine.slice(0, 64 - pickedMistakes.length);
    toRefine = [...pickedMistakes, ...pickedSharp];
    if (toRefine.length < 64) {
      const usedFens = new Set(toRefine.map((x) => x.fen));
      for (const extra of [...mistakeRefine, ...sharpRefine]) {
        if (toRefine.length >= 64) break;
        if (!usedFens.has(extra.fen)) {
          usedFens.add(extra.fen);
          toRefine.push(extra);
        }
      }
    }
  } else {
    toRefine = [...mistakeRefine, ...sharpRefine]
      .sort((a, b) => b.priority - a.priority)
      .slice(0, 24);
  }

  const pass2MultiPv = deepTier ? 3 : 2;
  const pass2Depth = deepTier
    ? Math.min(16, Math.max(14, depth + 2))
    : depth >= 12
    ? Math.max(13, depth)
    : 11;
  const pass2Movetime = deepTier
    ? depth === 14
      ? 850
      : depth === 12
      ? 650
      : 450
    : depth === 14
    ? 560
    : depth === 12
    ? 420
    : 280;

  let refinedDone = 0;
  const initialBrilliancies = initialAnalyzed.reduce(
    (s, g) => s + g.counts.brilliant,
    0
  );
  const initialBlunders = initialAnalyzed.reduce(
    (s, g) => s + g.counts.blunder + g.counts.missed_win,
    0
  );

  await Promise.all(
    toRefine.map(async ({ fen }) => {
      if (signal.aborted) return;
      try {
        const deepEval = await pool.evaluatePosition(fen, {
          depth: pass2Depth,
          movetime: pass2Movetime,
          multiPv: pass2MultiPv,
          signal,
        });
        evalCache.set(fen, deepEval);
      } catch (err) {
        if (!isAbortError(err)) {
          // Keep Pass 1 eval if refinement fails
        }
      } finally {
        refinedDone += 1;
        onProgress({
          stage: "refining",
          completedGames: completedRawGames.length,
          totalGames: completedRawGames.length,
          completedPlies,
          estimatedPlies: Math.max(totalEstimatedPlies, completedPlies),
          percent: Math.min(
            91,
            Math.round(75 + (refinedDone / Math.max(1, toRefine.length)) * 16)
          ),
          brillianciesFound: initialBrilliancies,
          blundersFound: initialBlunders,
        });
      }
    })
  );

  const analyzedGames = completedRawGames.map((c) =>
    buildAnalyzedGame(c.game, c.plies, evalCache)
  );
  const baseStats = computeWrappedStats(analyzedGames, archiveSummary, profile);
  let stats: WrappedStats = baseStats;

  if (deepTier) {
    const deepCore = computeDeepInsights(
      analyzedGames,
      weekGamesCount,
      pass2Depth,
      pass2MultiPv
    );
    const openingRecommendations = buildOpeningRecommendations(
      baseStats,
      deepCore.whiteOpenings,
      deepCore.blackOpenings
    );
    const actionableTips = buildActionableTips(baseStats, deepCore);
    stats = {
      ...baseStats,
      isDeepTier: true,
      isPremium: true,
      deepInsights: {
        ...deepCore,
        openingRecommendations,
        actionableTips,
      },
    };
  }

  const rawPuzzles = extractPuzzles(analyzedGames, deepTier);
  const brilliantKeys = new Set<string>();
  for (const g of analyzedGames) {
    for (const p of g.plies) {
      if (p.isUserMove && p.classification === "brilliant") {
        brilliantKeys.add(`${g.id}:${p.ply}`);
      }
    }
  }
  const puzzles: PuzzleItem[] = rawPuzzles.map((pz) =>
    pz.kind === "brilliance" && brilliantKeys.has(`${pz.gameId}:${pz.ply}`)
      ? { ...pz, isBrilliantMove: true }
      : pz
  );

  return { analyzedGames, stats, puzzles };
}
