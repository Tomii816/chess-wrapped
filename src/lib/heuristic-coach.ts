import { describeMoveMotifs, formatEval, pvUciToSan, uciToSan } from "@/lib/tactics";
import type {
  ChessProfile,
  CoachingReport,
  EvalResult,
  MoveExplanation,
  WrappedStats,
} from "@/types/chess";

export function generateHeuristicReport(params: {
  username: string;
  profile: ChessProfile;
  stats: WrappedStats;
}): CoachingReport {
  const { username, stats } = params;
  const persona = stats.baselinePersona;

  const strengths: CoachingReport["strengths"] = [];
  const leaks: CoachingReport["leaks"] = [];
  const gameplan: CoachingReport["gameplan"] = [];

  // Strength 1: Strongest phase
  const phases = [
    { name: "Opening Prep", acc: stats.openingAccuracy },
    { name: "Middlegame Vision", acc: stats.middlegameAccuracy },
    { name: "Endgame Technique", acc: stats.endgameAccuracy },
  ].sort((a, b) => b.acc - a.acc);

  strengths.push({
    title: `${phases[0].name} Anchor`,
    detail: `Your sharpest stretch across ${stats.scannedCount} scanned games is ${phases[0].name.toLowerCase()}, consistently out-calculating opponents when plans clarify.`,
    metric: `${phases[0].acc.toFixed(1)}% accuracy`,
  });

  // Strength 2: Favorite opening or brilliant finds
  if (stats.counts.brilliant + stats.counts.great >= 2) {
    strengths.push({
      title: "High-Impact Tactical Radar",
      detail: `You found ${stats.counts.brilliant + stats.counts.great} critical brilliant or great moves under pressure, turning tense positions in your favor.`,
      metric: `${stats.counts.brilliant + stats.counts.great} spark moves`,
    });
  } else {
    strengths.push({
      title: "Trusted Opening Home",
      detail: `With White you lean reliably into the ${stats.favoriteWhiteOpening.name}, scoring ${stats.favoriteWhiteOpening.winRate}% across recent outings.`,
      metric: `${stats.favoriteWhiteOpening.count} games`,
    });
  }

  // Strength 3: Best win / clutch / comebacks
  if (stats.bestWinSummary) {
    strengths.push({
      title: "Big-Stage Execution",
      detail: `You took down ${stats.bestWinSummary.opponent} (${stats.bestWinSummary.opponentRating}) in the ${stats.bestWinSummary.opening} with surgical precision.`,
      metric: `${stats.bestWinSummary.accuracy.toFixed(1)}% game acc`,
    });
  } else {
    strengths.push({
      title: "Resilient Mindset",
      detail: `Your clutch index sits at ${stats.clutchRating}/99 in balanced positions, keeping opponents working even in complex middlegames.`,
      metric: `${stats.clutchRating}/99 clutch`,
    });
  }

  // Leak 1: Blunders / missed wins
  const bigErrors = stats.counts.blunder + stats.counts.missedWin;
  if (bigErrors > 0) {
    leaks.push({
      title: "One-Move Tactical Oversights",
      detail: stats.biggestBlunderSummary
        ? `Against ${stats.biggestBlunderSummary.opponent} on move ${stats.biggestBlunderSummary.moveNumber}, ${stats.biggestBlunderSummary.playedSan} dropped ${stats.biggestBlunderSummary.swingText.replace("-", "")} where ${stats.biggestBlunderSummary.bestSan} held firm.`
        : `Across the scanned sample, ${bigErrors} major tactical swings decided games that were otherwise playable or winning.`,
      metric: `${bigErrors} major swings`,
    });
  } else {
    leaks.push({
      title: "Subtle Positional Drift",
      detail: `You avoided major collapses, though ${stats.counts.inaccuracy + stats.counts.mistake} minor inaccuracies gradually surrendered initiative.`,
      metric: `${stats.avgCpl} avg CPL`,
    });
  }

  // Leak 2: Weakest game phase
  const weakestPhase = phases[2];
  leaks.push({
    title: `${weakestPhase.name} Slippage`,
    detail: `Compared to your ${phases[0].acc.toFixed(1)}% peak phase, accuracy dips in ${weakestPhase.name.toLowerCase()} transitions—especially when piece tension peaks.`,
    metric: `${weakestPhase.acc.toFixed(1)}% accuracy`,
  });

  // Leak 3: Low clock or black defense
  if (
    stats.lowClockAccuracy !== null &&
    stats.lowClockAccuracy < stats.overallAccuracy - 3
  ) {
    leaks.push({
      title: "Clock-Trouble Precision Drop",
      detail: `Once your clock runs low in ${stats.signatureTimeControl.label}, calculation quality falls off sharply compared to your normal pace.`,
      metric: `${stats.lowClockAccuracy.toFixed(1)}% low-clock`,
    });
  } else {
    leaks.push({
      title: "Black Repertoire Exposure",
      detail: `Your ${stats.favoriteBlackOpening.name} scores ${stats.favoriteBlackOpening.winRate}%—tightening the first 10 moves will cut early middlegame pressure.`,
      metric: `${stats.favoriteBlackOpening.winRate}% win rate`,
    });
  }

  // Gameplan
  gameplan.push({
    focus: "Pre-Move Blunder Check",
    drill:
      "Before committing in sharp positions, scan all opponent checks, captures, and hanging undefended pieces for 3 seconds.",
    timeframe: "Every game",
  });

  gameplan.push({
    focus: `Shore Up ${weakestPhase.name}`,
    drill: `Replay your ${stats.counts.blunder + stats.counts.missedWin > 0 ? "Rewrite History" : "key"} puzzles in this deck and verify the engine's alternative ideas.`,
    timeframe: "10 mins / session",
  });

  gameplan.push({
    focus: `Sharpen ${stats.favoriteBlackOpening.name}`,
    drill:
      "Review the first 8–10 moves of your two worst Black losses in the Explorer to lock in cleaner development squares.",
    timeframe: "This week",
  });

  const coachNote = `${username}, you play at a ${stats.overallAccuracy.toFixed(1)}% baseline in ${stats.signatureTimeControl.label} with an aggression score of ${stats.aggressionIndex}/99. Clean up those critical turning points in Replay Mode and your rating ceiling jumps immediately.`;

  return {
    provider: "heuristic",
    personaTitle: persona.title,
    personaTagline: persona.tagline,
    personaAccent: persona.accent,
    strengths: strengths.slice(0, 3),
    leaks: leaks.slice(0, 3),
    gameplan: gameplan.slice(0, 3),
    coachNote,
  };
}

export function generateHeuristicMoveExplanation(params: {
  fen: string;
  userColor: "white" | "black";
  kind: "brilliance" | "rewrite";
  bestMoveUci: string;
  playedMoveUci: string;
  attemptedMoveUci?: string;
  pvUci: string[];
  evalBefore: EvalResult;
  evalAfterBest: EvalResult;
  evalAfterPlayed: EvalResult;
  evalAfterAttempt?: EvalResult;
  opponentName?: string;
}): MoveExplanation {
  const {
    fen,
    kind,
    bestMoveUci,
    playedMoveUci,
    attemptedMoveUci,
    pvUci,
    evalBefore,
    evalAfterPlayed,
    evalAfterAttempt,
    opponentName,
  } = params;

  const bestSan = uciToSan(fen, bestMoveUci) || bestMoveUci;
  const playedSan = uciToSan(fen, playedMoveUci) || playedMoveUci;
  const attemptSan = attemptedMoveUci
    ? uciToSan(fen, attemptedMoveUci) || attemptedMoveUci
    : null;

  const motifs = describeMoveMotifs(fen, bestMoveUci);
  const pvSan = pvUciToSan(fen, pvUci.length ? pvUci : [bestMoveUci], 4).join(
    " "
  );

  const reasons: string[] = [];
  if (motifs) {
    if (motifs.isCheckmate) {
      reasons.push(`${bestSan} delivers immediate checkmate.`);
    } else if (motifs.isCheck) {
      reasons.push(
        `${bestSan} strikes with check, seizing the initiative without giving the opponent breathing room.`
      );
    }
    if (motifs.forkedPieces.length >= 2) {
      reasons.push(
        `Moving the ${motifs.pieceName} simultaneously pressures the opponent's ${motifs.forkedPieces.slice(0, 2).join(" and ")}.`
      );
    } else if (motifs.isCapture && motifs.capturedPieceName) {
      reasons.push(
        `It removes the defending ${motifs.capturedPieceName} cleanly${motifs.materialDeltaAfterMove > 0 ? " for concrete material gain" : ""}.`
      );
    }
    if (motifs.isPromotion && motifs.promotedTo) {
      reasons.push(`Promotes directly into a decisive ${motifs.promotedTo}.`);
    } else if (motifs.isCastle) {
      reasons.push(
        `Tucks your king away while connecting the rooks toward open central files.`
      );
    } else if (motifs.isCentralPush && !motifs.isCapture) {
      reasons.push(
        `Anchors your ${motifs.pieceName} on a key central square, restricting enemy counterplay.`
      );
    }
  }

  if (reasons.length === 0) {
    reasons.push(
      `${bestSan} coordinates your pieces along the critical line (${pvSan || bestSan}), maintaining evaluation ${formatEval(evalBefore.cp, evalBefore.mateIn)}.`
    );
  }

  const headline =
    kind === "brilliance"
      ? `${bestSan} hits the critical tactical mark`
      : `${bestSan} was the clean saving resource`;

  const whyBestWorks = `${reasons.join(" ")} Top engine continuation: ${pvSan || bestSan}.`;

  let comparison = "";
  if (attemptSan && attemptedMoveUci !== bestMoveUci) {
    const attemptEvalText = evalAfterAttempt
      ? formatEval(evalAfterAttempt.cp, evalAfterAttempt.mateIn)
      : "worse";
    comparison = `Your try ${attemptSan} leaves the evaluation at ${attemptEvalText}, whereas ${bestSan} keeps the full edge. `;
  }

  if (kind === "brilliance") {
    comparison += `In the actual game${opponentName ? ` vs ${opponentName}` : ""}, you trusted ${playedSan} and nailed the engine's top choice.`;
  } else {
    comparison += `In the game${opponentName ? ` vs ${opponentName}` : ""}, ${playedSan} swung the position to ${formatEval(evalAfterPlayed.cp, evalAfterPlayed.mateIn)}, giving away key counterplay.`;
  }

  const keyTakeaway = motifs?.isCheck
    ? "Checks and forcing captures come first when evaluating sharp positions."
    : motifs?.forkedPieces.length
    ? "Look for double attacks on undefended or loosely protected pieces."
    : "Compare candidate forcing lines before settling on a quiet practical move.";

  return {
    provider: "heuristic",
    headline,
    whyBestWorks,
    comparison: comparison.trim(),
    keyTakeaway,
  };
}
