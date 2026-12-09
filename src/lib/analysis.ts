import { Chess } from "chess.js";
import { parseTimeControlBaseSeconds } from "@/lib/openings";
import { checkTerminalPosition, StockfishPool } from "@/lib/stockfish-pool";
import { getMaterialBalance, uciToSan } from "@/lib/tactics";
import type {
  AnalysisDepth,
  AnalysisProgress,
  AnalyzedGame,
  AnalyzedPly,
  ArchiveSummary,
  ChessProfile,
  EvalResult,
  MoveClassification,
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

  // Check if user played a sacrifice / tactical brilliancy
  if (isTopMove || cpl <= 12) {
    const matBefore = getMaterialBalance(ply.fenBefore, ply.color);
    const matAfter = getMaterialBalance(ply.fenAfter, ply.color);
    const sacrificedMaterial = matBefore - matAfter >= 1;

    if (
      secondBestWinGap >= 11 &&
      beforeWin >= 20 &&
      beforeWin <= 82 &&
      (sacrificedMaterial || secondBestWinGap >= 18)
    ) {
      return {
        classification: "brilliant",
        cpl,
        winDrop,
        beforeWin,
        afterWin,
      };
    }

    if (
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
        "Refuses to fold in worse positions, waiting patiently for one tactical spark.",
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
      title: "The Spark Hunter",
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

function buildSolutionLine(fen: string, pvUci: string[]): string[] {
  if (!pvUci.length) return [];
  const line: string[] = [];
  try {
    const chess = new Chess(fen);
    for (const uci of pvUci.slice(0, 3)) {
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
  // Keep either 1-ply (if 2nd/3rd incomplete) or 3-ply (User -> Opp -> User)
  if (line.length >= 3) return line.slice(0, 3);
  return line.slice(0, 1);
}

function extractPuzzles(games: AnalyzedGame[]): PuzzleItem[] {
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
      pv[0] === bestUci ? pv : [bestUci]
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
    if (selected.length >= 4) break;
    pushCandidate(c, false);
  }
  for (const c of rewriteCandidates) {
    if (selected.length >= 8) break;
    pushCandidate(c, false);
  }
  // Top up to at least 6 (up to 8) allowing a second puzzle from a game if needed
  if (selected.length < 6) {
    for (const c of [...brillianceCandidates, ...rewriteCandidates]) {
      if (selected.length >= 8) break;
      pushCandidate(c, true);
    }
  }

  return selected;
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

  const pass1Depth = Math.max(10, depth - 2);
  const pass1Movetime = depth === 14 ? 230 : depth === 12 ? 150 : 95;

  // Pass 1: Scan game by game with concurrency inside each game across the worker pool
  for (let gi = 0; gi < parsedByGame.length; gi++) {
    if (signal.aborted) break;
    if (shouldFinishEarly() && completedRawGames.length >= 5) {
      break;
    }

    const entry = parsedByGame[gi];
    const uniqueFens: string[] = [];
    const seenInGame = new Set<string>();

    // Collect every position from ply 6 onward (before & after each ply)
    for (let i = 5; i < entry.plies.length; i++) {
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
        if (completedPlies % 4 === 0) {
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

    // Quick tally for live progress ticker
    const tempAnalyzed = completedRawGames.map((c) =>
      buildAnalyzedGame(c.game, c.plies, evalCache)
    );
    lastBrilliancies = tempAnalyzed.reduce(
      (s, g) => s + g.counts.brilliant + g.counts.great,
      0
    );
    lastBlunders = tempAnalyzed.reduce(
      (s, g) => s + g.counts.blunder + g.counts.missed_win,
      0
    );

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

  // Pass 2: Deep MultiPV 2 refinement on top critical positions (depth 12-14)
  const initialAnalyzed = completedRawGames.map((c) =>
    buildAnalyzedGame(c.game, c.plies, evalCache)
  );

  const refineCandidates: Array<{ fen: string; priority: number }> = [];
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

      if (isCriticalMistake || isSharpMatch) {
        seenRefine.add(p.fenBefore);
        refineCandidates.push({
          fen: p.fenBefore,
          priority: isCriticalMistake ? 100 + p.winDrop : 95,
        });
      }
    }
  }

  refineCandidates.sort((a, b) => b.priority - a.priority);
  const toRefine = refineCandidates.slice(0, 24);
  const pass2Depth = depth >= 12 ? Math.max(13, depth) : 11;
  const pass2Movetime = depth === 14 ? 560 : depth === 12 ? 420 : 280;

  let refinedDone = 0;
  await Promise.all(
    toRefine.map(async ({ fen }) => {
      if (signal.aborted) return;
      try {
        const deepEval = await pool.evaluatePosition(fen, {
          depth: pass2Depth,
          movetime: pass2Movetime,
          multiPv: 2,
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
          brillianciesFound: initialAnalyzed.reduce(
            (s, g) => s + g.counts.brilliant + g.counts.great,
            0
          ),
          blundersFound: initialAnalyzed.reduce(
            (s, g) => s + g.counts.blunder + g.counts.missed_win,
            0
          ),
        });
      }
    })
  );

  const analyzedGames = completedRawGames.map((c) =>
    buildAnalyzedGame(c.game, c.plies, evalCache)
  );
  const stats = computeWrappedStats(analyzedGames, archiveSummary, profile);
  const puzzles = extractPuzzles(analyzedGames);

  return { analyzedGames, stats, puzzles };
}
