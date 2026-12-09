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
  if (stats.counts.brilliant >= 1) {
    const brilliantTotal = stats.counts.brilliant;
    strengths.push({
      title: "Genuine Tactical Brilliancy",
      detail: `You found ${brilliantTotal} true sacrifice ${
        brilliantTotal === 1 ? "brilliancy" : "brilliancies"
      } under pressure, turning critical positions decisively in your favor.`,
      metric: `${brilliantTotal} ${
        brilliantTotal === 1 ? "brilliant" : "brilliants"
      }`,
    });
  } else if (stats.counts.great >= 2) {
    strengths.push({
      title: "High-Impact Tactical Radar",
      detail: `You spotted ${stats.counts.great} critical only-moves under pressure, turning tense positions in your favor.`,
      metric: `${stats.counts.great} great moves`,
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

  const deep = stats.isDeepTier ? stats.deepInsights : undefined;
  let deepVerdict: string | undefined;

  if (deep) {
    // Strength 4: Best color or highest-scoring repertoire weapon
    const strongerColor =
      deep.whiteColorStats.winRate >= deep.blackColorStats.winRate
        ? {
            label: "White",
            stat: deep.whiteColorStats,
            topOp: deep.whiteOpenings[0],
          }
        : {
            label: "Black",
            stat: deep.blackColorStats,
            topOp: deep.blackOpenings[0],
          };

    strengths.push({
      title: `${strongerColor.label} Repertoire Edge`,
      detail: strongerColor.topOp
        ? `As ${strongerColor.label}, you score ${strongerColor.stat.winRate}% (${strongerColor.stat.accuracy.toFixed(1)}% avg accuracy), anchored by ${strongerColor.topOp.name} (${strongerColor.topOp.winRate}% in ${strongerColor.topOp.games}g).`
        : `As ${strongerColor.label}, you score ${strongerColor.stat.winRate}% across ${strongerColor.stat.games} games at ${strongerColor.stat.accuracy.toFixed(1)}% accuracy.`,
      metric: `${strongerColor.stat.winRate}% ${strongerColor.label}`,
    });

    // Strength 5: Conversion / Survival / Win Streak / Peak Hour
    const activeHours = deep.timeOfDayPerformance.filter((t) => t.games >= 2);
    const bestHour = [...activeHours].sort((a, b) => b.winRate - a.winRate)[0];

    if (deep.conversionRate !== null && deep.conversionRate >= 72) {
      strengths.push({
        title: "Clinical Advantage Conversion",
        detail: `Once you build a decisive edge across the ${stats.scannedCount}-game scan, you convert ${deep.conversionRate}% of winning positions cleanly${deep.winStreakBest >= 3 ? `—peaking with a ${deep.winStreakBest}-game win streak` : ""}.`,
        metric: `${deep.conversionRate}% converted`,
      });
    } else if (deep.survivalRate !== null && deep.survivalRate >= 25) {
      strengths.push({
        title: "Gritty Defensive Survival",
        detail: `Even after dipping into losing territory, you escape with a win or draw ${deep.survivalRate}% of the time, forcing opponents to prove every point.`,
        metric: `${deep.survivalRate}% saves`,
      });
    } else if (bestHour) {
      strengths.push({
        title: `${bestHour.bucket} Peak Focus`,
        detail: `Your sharpest window is ${bestHour.bucket.toLowerCase()}, scoring ${bestHour.winRate}% at ${bestHour.accuracy.toFixed(1)}% accuracy across ${bestHour.games} games${deep.winStreakBest >= 3 ? ` (best streak: ${deep.winStreakBest}W)` : ""}.`,
        metric: `${bestHour.winRate}% score`,
      });
    } else {
      strengths.push({
        title: "Session Streak Momentum",
        detail: `Your best run hit ${deep.winStreakBest} consecutive wins across ${stats.scannedCount} extended games, showing strong winning momentum when locked in.`,
        metric: `${deep.winStreakBest}-game streak`,
      });
    }

    // Leak 4: Weakest recurring opening (>= 2 games)
    const allOpenings = [
      ...deep.whiteOpenings.map((o) => ({ ...o, color: "White" })),
      ...deep.blackOpenings.map((o) => ({ ...o, color: "Black" })),
    ].filter((o) => o.games >= 2);

    const leakOpening = [...allOpenings].sort((a, b) => {
      if (a.winRate !== b.winRate) return a.winRate - b.winRate;
      return a.avgAccuracy - b.avgAccuracy;
    })[0];

    if (leakOpening) {
      leaks.push({
        title: `${leakOpening.name} Drain`,
        detail: `With ${leakOpening.color}, ${leakOpening.name} scores just ${leakOpening.winRate}% across ${leakOpening.games} games (${leakOpening.avgAccuracy.toFixed(1)}% accuracy)—your clearest opening EV leak.`,
        metric: `${leakOpening.winRate}% (${leakOpening.games}g)`,
      });
    } else {
      const weakerColor =
        deep.whiteColorStats.winRate < deep.blackColorStats.winRate
          ? { label: "White", stat: deep.whiteColorStats }
          : { label: "Black", stat: deep.blackColorStats };
      leaks.push({
        title: `${weakerColor.label} Score Gap`,
        detail: `Your ${weakerColor.label} games trail at ${weakerColor.stat.winRate}% (${weakerColor.stat.accuracy.toFixed(1)}% accuracy) compared to your stronger color.`,
        metric: `${weakerColor.stat.winRate}% ${weakerColor.label}`,
      });
    }

    // Leak 5: Tilt or Termination pattern
    const tilt = deep.tiltIndicator;
    const totalLosses = stats.scannedRecord.loss;
    const timeoutShare =
      totalLosses > 0
        ? Math.round((deep.terminationBreakdown.lossesByTimeout / totalLosses) * 100)
        : 0;

    if (
      tilt.afterLossWinRate !== null &&
      tilt.afterWinWinRate !== null &&
      tilt.afterLossWinRate < tilt.afterWinWinRate - 6
    ) {
      leaks.push({
        title: "Post-Loss Rematch Tilt",
        detail: `In back-to-back games, win rate drops from ${tilt.afterWinWinRate}% after wins to ${tilt.afterLossWinRate}% after losses (${tilt.verdict.toLowerCase()}).`,
        metric: `${tilt.afterLossWinRate}% post-loss`,
      });
    } else if (timeoutShare >= 30 && deep.terminationBreakdown.lossesByTimeout >= 3) {
      leaks.push({
        title: "Flagging & Time-Burn Losses",
        detail: `${deep.terminationBreakdown.lossesByTimeout} of your ${totalLosses} losses (${timeoutShare}%) ended on time—spending too long on early middlegame decisions.`,
        metric: `${deep.terminationBreakdown.lossesByTimeout} timeouts`,
      });
    } else {
      leaks.push({
        title: "Checkmate & Tactical Finales",
        detail: `${deep.terminationBreakdown.lossesByCheckmate} losses ended in direct checkmate (worst streak: ${deep.lossStreakWorst}L)—tightening king safety in sharp lines pays off fast.`,
        metric: `${deep.terminationBreakdown.lossesByCheckmate} mate losses`,
      });
    }

    // Gameplan 4 & 5
    gameplan.push({
      focus: leakOpening
        ? `Plug ${leakOpening.name} (${leakOpening.color})`
        : "Balance Color Preparation",
      drill: leakOpening
        ? `Filter the Explorer for "${leakOpening.name}" and review where your ${leakOpening.avgAccuracy.toFixed(0)}% accuracy drops out of the opening.`
        : "Pick one solid sideline against your most troublesome reply and drill the first 8 moves.",
      timeframe: "2× 15m / week",
    });

    gameplan.push({
      focus:
        tilt.afterLossWinRate !== null &&
        tilt.afterWinWinRate !== null &&
        tilt.afterLossWinRate < tilt.afterWinWinRate - 6
          ? "2-Loss Session Stop-Loss"
          : "Convert Winning Endgames",
      drill:
        tilt.afterLossWinRate !== null &&
        tilt.afterWinWinRate !== null &&
        tilt.afterLossWinRate < tilt.afterWinWinRate - 6
          ? `After two consecutive losses, pause for 3 minutes or switch to Replay Moments before queuing again (${tilt.verdict}).`
          : `When +3.0 or higher (${deep.conversionRate ?? "high"}% conversion), trade queens aggressively into clean winning endgames.`,
      timeframe: "Session rule",
    });

    const rivalText = deep.topRivals[0]
      ? ` Recurring rival ${deep.topRivals[0].username} (${deep.topRivals[0].win}-${deep.topRivals[0].draw}-${deep.topRivals[0].loss} over ${deep.topRivals[0].games}g) headlines your matchup log.`
      : "";
    const convText =
      deep.conversionRate !== null
        ? ` Advantage conversion sits at ${deep.conversionRate}% and defensive survival at ${deep.survivalRate ?? 0}%.`
        : "";

    deepVerdict = `Across ${deep.windowLabel}, ${username} averaged ${stats.overallAccuracy.toFixed(1)}% accuracy (${deep.whiteColorStats.winRate}% as White vs ${deep.blackColorStats.winRate}% as Black, avg ${deep.avgGameLength} moves/game).${convText} Momentum profile: ${tilt.verdict}.${rivalText}`;
  }

  const coachNote = `${username}, you play at a ${stats.overallAccuracy.toFixed(1)}% baseline in ${stats.signatureTimeControl.label} with an aggression score of ${stats.aggressionIndex}/99. Clean up those critical turning points in Replay Mode and your rating ceiling jumps immediately.`;

  const targetCount = deep ? 5 : 3;

  return {
    provider: "heuristic",
    personaTitle: persona.title,
    personaTagline: persona.tagline,
    personaAccent: persona.accent,
    strengths: strengths.slice(0, targetCount),
    leaks: leaks.slice(0, targetCount),
    gameplan: gameplan.slice(0, targetCount),
    coachNote,
    ...(deepVerdict ? { deepVerdict } : {}),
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
  isBrilliant?: boolean;
  sacrificeLabel?: string;
  refutationSan?: string;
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
    isBrilliant = false,
    sacrificeLabel,
    refutationSan,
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

  const headline = isBrilliant
    ? `${bestSan}!! — ${sacrificeLabel ?? "Brilliant Sacrifice"}`
    : kind === "brilliance"
    ? `${bestSan} hits the critical tactical mark`
    : `${bestSan} was the clean saving resource`;

  const whyBestWorks = isBrilliant
    ? `${reasons.join(" ")} Leaving material en prise works because ${
        refutationSan
          ? `capturing runs straight into ${refutationSan}`
          : `tactical follow-ups (${pvSan || bestSan}) keep full control`
      }. Top engine line: ${pvSan || bestSan}.`
    : `${reasons.join(" ")} Top engine continuation: ${pvSan || bestSan}.`;

  let comparison = "";
  if (attemptSan && attemptedMoveUci !== bestMoveUci) {
    const attemptEvalText = evalAfterAttempt
      ? formatEval(evalAfterAttempt.cp, evalAfterAttempt.mateIn)
      : "worse";
    comparison = `Your try ${attemptSan} leaves the evaluation at ${attemptEvalText}, whereas ${bestSan} keeps the full edge. `;
  }

  if (isBrilliant) {
    comparison += `In the live game${opponentName ? ` vs ${opponentName}` : ""}, you actually spotted ${playedSan}!! under pressure—finding a forcing sacrifice that holds up at deep Stockfish check.`;
  } else if (kind === "brilliance") {
    comparison += `In the actual game${opponentName ? ` vs ${opponentName}` : ""}, you trusted ${playedSan} and nailed the engine's top choice.`;
  } else {
    comparison += `In the game${opponentName ? ` vs ${opponentName}` : ""}, ${playedSan} swung the position to ${formatEval(evalAfterPlayed.cp, evalAfterPlayed.mateIn)}, giving away key counterplay.`;
  }

  const keyTakeaway = isBrilliant
    ? "True !! sacrifices thrive on concrete forcing checks, pins, and tempo—calculate what happens if the opponent accepts before discarding a piece."
    : motifs?.isCheck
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
