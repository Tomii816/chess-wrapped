import type {
  ActionableTip,
  DeepPlayerInsights,
  OpeningBreakdownRow,
  OpeningRecommendation,
  WrappedStats,
} from "@/types/chess";

interface CandidateOpeningTemplate {
  color: "white" | "black";
  name: string;
  eco: string;
  movesPreview: string;
  styleTag: string;
  family: "e4" | "d4_c4" | "anti_e4" | "anti_d4";
  aggressionTarget: number;
  blitzFriendly: number;
  keywords: string[];
  targetOutcome: string;
  blurb: (stats: WrappedStats) => string;
}

const OPENING_LIBRARY: CandidateOpeningTemplate[] = [
  // White
  {
    color: "white",
    name: "Vienna Gambit",
    eco: "C25",
    movesPreview: "1. e4 e5 2. Nc3 Nf6 3. f4",
    styleTag: "Sharp Initiative",
    family: "e4",
    aggressionTarget: 76,
    blitzFriendly: 14,
    keywords: ["vienna"],
    targetOutcome: "Early f-file attack & piece play",
    blurb: (s) =>
      `Channels your ${s.aggressionIndex}/99 aggression index into open f-file tactics where natural Black responses walk into theory traps.`,
  },
  {
    color: "white",
    name: "Scotch Game",
    eco: "C45",
    movesPreview: "1. e4 e5 2. Nf3 Nc6 3. d4 exd4 4. Nxd4",
    styleTag: "Open Tactics",
    family: "e4",
    aggressionTarget: 64,
    blitzFriendly: 12,
    keywords: ["scotch"],
    targetOutcome: "Clear central space & active knights",
    blurb: (s) =>
      `Avoids slow Ruy Lopez maneuvering and suits your ${s.signatureTimeControl.timeClass} pace with clean, forcing central development.`,
  },
  {
    color: "white",
    name: "Italian Game: Evans / Giuoco",
    eco: "C50",
    movesPreview: "1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5",
    styleTag: "Flexible Attack",
    family: "e4",
    aggressionTarget: 62,
    blitzFriendly: 11,
    keywords: ["italian", "giuoco", "evans"],
    targetOutcome: "Smooth castling + f7 pressure",
    blurb: (s) =>
      `Keeps opening theory compact while supporting your ${s.openingAccuracy.toFixed(1)}% opening accuracy with recurring kingside attacking motifs.`,
  },
  {
    color: "white",
    name: "Queen's Gambit",
    eco: "D06",
    movesPreview: "1. d4 d5 2. c4",
    styleTag: "Central Squeeze",
    family: "d4_c4",
    aggressionTarget: 54,
    blitzFriendly: 9,
    keywords: ["queen's gambit", "queens gambit"],
    targetOutcome: "Easy development & minority attack",
    blurb: (s) =>
      `Combines sound central control with practical attacking chances—ideal for converting advantages smoothly (${s.endgameAccuracy.toFixed(1)}% endgame baseline).`,
  },
  {
    color: "white",
    name: "London System",
    eco: "D02",
    movesPreview: "1. d4 d5 2. Bf4 Nf6 3. e3",
    styleTag: "Low-Blunder System",
    family: "d4_c4",
    aggressionTarget: 40,
    blitzFriendly: 15,
    keywords: ["london"],
    targetOutcome: "Zero early collapses & fast clock",
    blurb: (s) =>
      `Cuts opening prep time in ${s.signatureTimeControl.label}, keeping your king tucked early while building toward steady middlegame battles.`,
  },
  {
    color: "white",
    name: "Ruy Lopez",
    eco: "C65",
    movesPreview: "1. e4 e5 2. Nf3 Nc6 3. Bb5",
    styleTag: "Classical Pressure",
    family: "e4",
    aggressionTarget: 56,
    blitzFriendly: 6,
    keywords: ["ruy lopez", "spanish"],
    targetOutcome: "Long-term structural edge",
    blurb: (s) =>
      `Rewards strong piece coordination and patient maneuvering, playing to your ${s.clutchRating}/99 clutch nerve in balanced middlegames.`,
  },
  {
    color: "white",
    name: "Catalan Opening",
    eco: "E00",
    movesPreview: "1. d4 Nf6 2. c4 e6 3. g3",
    styleTag: "Endgame Press",
    family: "d4_c4",
    aggressionTarget: 48,
    blitzFriendly: 5,
    keywords: ["catalan"],
    targetOutcome: "Safe king + monster g2 bishop",
    blurb: (s) =>
      `Generates lasting queenside pressure without overextending your king, turning equal positions into favorable late-game squeezes.`,
  },
  {
    color: "white",
    name: "Jobava London",
    eco: "D00",
    movesPreview: "1. d4 d5 2. Nc3 Nf6 3. Bf4",
    styleTag: "Surprise Attack",
    family: "d4_c4",
    aggressionTarget: 72,
    blitzFriendly: 14,
    keywords: ["jobava"],
    targetOutcome: "Fast kingside castling + Nb5 leaps",
    blurb: (s) =>
      `Adds dynamic Nb5/e4 punch to a dependable d4 setup—tailor-made for your ${s.aggressionIndex}/99 attacking tempo.`,
  },

  // Black
  {
    color: "black",
    name: "Caro-Kann Defense",
    eco: "B12",
    movesPreview: "1. e4 c6 2. d4 d5",
    styleTag: "Structural Resilience",
    family: "anti_e4",
    aggressionTarget: 48,
    blitzFriendly: 14,
    keywords: ["caro-kann", "caro kann"],
    targetOutcome: "Healthy pawn structure & c5 breaks",
    blurb: (s) =>
      `Dramatically lowers early blunder risk against 1. e4 while leaving clear tactical counterstrikes for your ${s.clutchRating}/99 endgame focus.`,
  },
  {
    color: "black",
    name: "Sicilian Najdorf / Classical",
    eco: "B90",
    movesPreview: "1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3",
    styleTag: "Dynamic Counterattack",
    family: "anti_e4",
    aggressionTarget: 78,
    blitzFriendly: 10,
    keywords: ["sicilian", "najdorf", "dragon", "taimanov"],
    targetOutcome: "Asymmetric play for all three results",
    blurb: (s) =>
      `Creates imbalanced winning chances right from move one, aligning directly with your ${s.aggressionIndex}/99 aggression index.`,
  },
  {
    color: "black",
    name: "French Defense",
    eco: "C11",
    movesPreview: "1. e4 e6 2. d4 d5 3. Nc3 Nf6",
    styleTag: "Counterpunch Chain",
    family: "anti_e4",
    aggressionTarget: 58,
    blitzFriendly: 11,
    keywords: ["french"],
    targetOutcome: "Guaranteed c5 counterattack on d4",
    blurb: (s) =>
      `Blunts sharp e4 gambits and hands you a dependable ...c5 plan that fits cleanly in ${s.signatureTimeControl.timeClass} games.`,
  },
  {
    color: "black",
    name: "Scandinavian Defense",
    eco: "B01",
    movesPreview: "1. e4 d5 2. exd5 Qxd5 3. Nc3 Qa5",
    styleTag: "Direct Practicality",
    family: "anti_e4",
    aggressionTarget: 62,
    blitzFriendly: 15,
    keywords: ["scandinavian"],
    targetOutcome: "Steers White straight out of prep",
    blurb: (s) =>
      `Forces immediate clarity on move 1 so you keep clock edge and maintain accuracy cleanly through the middlegame.`,
  },
  {
    color: "black",
    name: "King's Indian Defense",
    eco: "E60",
    movesPreview: "1. d4 Nf6 2. c4 g6 3. Nc3 Bg7 4. e4 d6",
    styleTag: "Kingside Storm",
    family: "anti_d4",
    aggressionTarget: 76,
    blitzFriendly: 12,
    keywords: ["king's indian", "kings indian"],
    targetOutcome: "Explosive ...f5 kingside counterplay",
    blurb: (s) =>
      `Lets you castle fast behind a fianchettoed bishop and unleash an unapologetic ...e5/...f5 attack matching your ${s.aggressionIndex}/99 flair.`,
  },
  {
    color: "black",
    name: "Slav Defense",
    eco: "D10",
    movesPreview: "1. d4 d5 2. c4 c6",
    styleTag: "Active Fortress",
    family: "anti_d4",
    aggressionTarget: 50,
    blitzFriendly: 13,
    keywords: ["slav"],
    targetOutcome: "Free light-squared bishop + ...dxc4",
    blurb: (s) =>
      `Solves the passive QGD bishop problem while reinforcing d5—lifting Black's steady accuracy without risking early collapses.`,
  },
  {
    color: "black",
    name: "Nimzo-Indian Defense",
    eco: "E20",
    movesPreview: "1. d4 Nf6 2. c4 e6 3. Nc3 Bb4",
    styleTag: "Elite Imbalance",
    family: "anti_d4",
    aggressionTarget: 60,
    blitzFriendly: 9,
    keywords: ["nimzo"],
    targetOutcome: "Fast castling + ruined White structure",
    blurb: (s) =>
      `Tactically rich piece play against 1. d4 that builds active squares without saddling you with passive positions.`,
  },
  {
    color: "black",
    name: "Queen's Gambit Declined",
    eco: "D30",
    movesPreview: "1. d4 d5 2. c4 e6",
    styleTag: "Bulletproof Core",
    family: "anti_d4",
    aggressionTarget: 42,
    blitzFriendly: 12,
    keywords: ["queen's gambit declined", "tarrasch", "orthogonal"],
    targetOutcome: "Calm development against any d4 setup",
    blurb: (s) =>
      `Neutralizes premature White attacks so you reach the middlegame with an intact king and balanced pawn breaks.`,
  },
];

function isMatchedOpening(rowName: string, keywords: string[]): boolean {
  const lower = rowName.toLowerCase();
  return keywords.some((kw) => lower.includes(kw));
}

function selectForColor(
  color: "white" | "black",
  rows: OpeningBreakdownRow[],
  stats: WrappedStats
): OpeningRecommendation[] {
  const isFast =
    stats.signatureTimeControl.timeClass === "bullet" ||
    stats.signatureTimeControl.timeClass === "blitz";

  const strongKeywords = rows.filter((r) => r.games >= 3 && r.winRate >= 52);
  const weakRow = [...rows]
    .filter((r) => r.games >= 2 && r.winRate < 50)
    .sort((a, b) => a.winRate - b.winRate || a.avgAccuracy - b.avgAccuracy)[0];

  const candidates = OPENING_LIBRARY.filter((c) => c.color === color);

  const scored = candidates
    .filter(
      (c) =>
        !strongKeywords.some((strong) =>
          isMatchedOpening(strong.name, c.keywords)
        )
    )
    .map((c) => {
      const dist = Math.abs(stats.aggressionIndex - c.aggressionTarget);
      let score = 100 - dist * 0.9;
      if (isFast) score += c.blitzFriendly;
      if (stats.openingAccuracy < 72 && c.aggressionTarget <= 62) score += 8;
      if (stats.clutchRating >= 65 && c.aggressionTarget >= 64) score += 6;
      return { template: c, score };
    })
    .sort((a, b) => b.score - a.score);

  const pool = scored.length >= 3 ? scored : candidates.map((c) => ({ template: c, score: 50 }));

  // Ensure both anti_e4 & anti_d4 (or e4 & d4) variety when available
  const picked: CandidateOpeningTemplate[] = [];
  for (const item of pool) {
    if (picked.length >= 3) break;
    if (
      picked.length === 2 &&
      picked.every((p) => p.family === item.template.family) &&
      pool.some((alt) => !picked.includes(alt.template) && alt.template.family !== item.template.family)
    ) {
      continue;
    }
    picked.push(item.template);
  }
  while (picked.length < 3) {
    const next = pool.find((p) => !picked.includes(p.template));
    if (!next) break;
    picked.push(next.template);
  }

  return picked.map((t, idx) => ({
    color,
    name: t.name,
    eco: t.eco,
    movesPreview: t.movesPreview,
    styleTag: t.styleTag,
    fitReason: t.blurb(stats),
    replacesOpening:
      idx === 0 && weakRow && !isMatchedOpening(weakRow.name, t.keywords)
        ? `${weakRow.name} (${weakRow.winRate}% in ${weakRow.games}g)`
        : undefined,
    targetOutcome: t.targetOutcome,
  }));
}

export function buildOpeningRecommendations(
  stats: WrappedStats,
  whiteOpenings: OpeningBreakdownRow[],
  blackOpenings: OpeningBreakdownRow[]
): OpeningRecommendation[] {
  return [
    ...selectForColor("white", whiteOpenings, stats),
    ...selectForColor("black", blackOpenings, stats),
  ];
}

export function buildActionableTips(
  stats: WrappedStats,
  deep: Pick<
    DeepPlayerInsights,
    | "whiteColorStats"
    | "blackColorStats"
    | "whiteOpenings"
    | "blackOpenings"
    | "tiltIndicator"
    | "terminationBreakdown"
    | "conversionRate"
    | "survivalRate"
    | "phaseBreakdown"
    | "pieceStats"
    | "castlingStats"
    | "firstBlunderAvgMove"
  >
): ActionableTip[] {
  const tips: ActionableTip[] = [];

  // 1. Weakest phase breakdown
  if (deep.phaseBreakdown) {
    const phases = [
      {
        key: "Opening" as const,
        cat: "Openings" as const,
        stat: deep.phaseBreakdown.opening,
        drill: "Review move 6–12 deviations in Scanned Games after any early CPL spike.",
      },
      {
        key: "Middlegame" as const,
        cat: "Tactics" as const,
        stat: deep.phaseBreakdown.middlegame,
        drill: "Do 10 tactical check/capture calculation puzzles daily before launching rated games.",
      },
      {
        key: "Endgame" as const,
        cat: "Endgame" as const,
        stat: deep.phaseBreakdown.endgame,
        drill: "Drill rook + pawn activity & king opposition endgames (5 positions/session).",
      },
    ].filter((p) => p.stat.moves >= 12);

    const worstPhase = [...phases].sort(
      (a, b) => b.stat.avgCpl - a.stat.avgCpl || a.stat.accuracy - b.stat.accuracy
    )[0];

    if (worstPhase) {
      tips.push({
        id: "tip-phase",
        category: worstPhase.cat,
        priority: worstPhase.stat.avgCpl >= 45 ? "High" : "Medium",
        title: `Tighten Your ${worstPhase.key} Precision`,
        metricBadge: `${worstPhase.stat.accuracy.toFixed(1)}% acc · ${worstPhase.stat.avgCpl} CPL`,
        action: `${worstPhase.stat.blunderShare}% of your blunders happen in the ${worstPhase.key.toLowerCase()}. Pause 5 seconds on checks and loose pieces before committing there.`,
        targetDrill: worstPhase.drill,
      });
    }
  }

  // 2. Weakest recurring piece
  if (deep.pieceStats?.length) {
    const majorMinor = deep.pieceStats.filter(
      (p) => p.piece !== "K" && p.moves >= 15
    );
    const worstPiece = [...majorMinor].sort(
      (a, b) => b.blunders - a.blunders || a.accuracy - b.accuracy
    )[0];
    if (worstPiece && (worstPiece.blunders >= 2 || worstPiece.accuracy < 76)) {
      tips.push({
        id: "tip-piece",
        category: "Tactics",
        priority: worstPiece.blunders >= 5 ? "High" : "Medium",
        title: `Guard Your ${worstPiece.label} Squares`,
        metricBadge: `${worstPiece.blunders} blunders · ${worstPiece.accuracy.toFixed(1)}%`,
        action: `Your ${worstPiece.label.toLowerCase()}s carry your lowest move accuracy (${worstPiece.avgCpl} avg CPL). Verify defending pieces before swinging them across the board.`,
        targetDrill: `Scan your ${worstPiece.label.toLowerCase()} jumps with a quick backward-checks check before dropping the piece.`,
      });
    }
  }

  // 3. Castling impact
  if (deep.castlingStats && deep.castlingStats.length >= 2) {
    const castledBuckets = deep.castlingStats.filter(
      (c) => c.label !== "Uncastled" && c.games > 0
    );
    const totalCastledGames = castledBuckets.reduce((s, c) => s + c.games, 0);
    const castledWinRate =
      totalCastledGames > 0
        ? Math.round(
            castledBuckets.reduce((s, c) => s + c.winRate * c.games, 0) /
              totalCastledGames
          )
        : null;
    const uncastled = deep.castlingStats.find((c) => c.label === "Uncastled");
    if (
      castledWinRate !== null &&
      uncastled &&
      uncastled.games >= 3 &&
      castledWinRate - uncastled.winRate >= 6
    ) {
      tips.push({
        id: "tip-castle",
        category: "Openings",
        priority: castledWinRate - uncastled.winRate >= 15 ? "High" : "Medium",
        title: "Castle Earlier Before Launching Attacks",
        metricBadge: `${castledWinRate}% castled vs ${uncastled.winRate}% uncastled`,
        action: `You score ${castledWinRate - uncastled.winRate} percentage points higher when your king castles. Finish kingside safety before pushing flank pawns.`,
        targetDrill: "Make castling by move 10 your default checkpoint unless a concrete tactic wins material.",
      });
    }
  }

  // 4. First blunder move number vs opponent
  if (
    deep.firstBlunderAvgMove?.user !== null &&
    deep.firstBlunderAvgMove?.user !== undefined &&
    deep.firstBlunderAvgMove?.opponent !== null &&
    deep.firstBlunderAvgMove?.opponent !== undefined
  ) {
    const uMove = deep.firstBlunderAvgMove.user;
    const oMove = deep.firstBlunderAvgMove.opponent;
    if (uMove <= oMove || uMove < 22) {
      tips.push({
        id: "tip-blunder-timing",
        category: "Tactics",
        priority: uMove < oMove ? "High" : "Medium",
        title: "Outlast the First Tactical Flashpoint",
        metricBadge: `1st blunder avg move ${uMove} vs opp ${oMove}`,
        action: `Your first major slip arrives around move ${uMove}. Doing one 3-candidate blunder check between moves 12–22 shifts pressure straight onto opponents.`,
        targetDrill: "In Replay Moments, focus on Rewrite History positions before move 22.",
      });
    }
  }

  // 5. Time pressure or tilt
  const totalLosses = stats.scannedRecord.loss;
  const timeoutShare =
    totalLosses > 0
      ? Math.round((deep.terminationBreakdown.lossesByTimeout / totalLosses) * 100)
      : 0;

  if (
    deep.tiltIndicator.afterLossWinRate !== null &&
    deep.tiltIndicator.afterWinWinRate !== null &&
    deep.tiltIndicator.afterLossWinRate < deep.tiltIndicator.afterWinWinRate - 6
  ) {
    tips.push({
      id: "tip-tilt",
      category: "Mindset",
      priority: "High",
      title: "Insert a 90-Second Reset After Losses",
      metricBadge: `${deep.tiltIndicator.afterWinWinRate}% post-win → ${deep.tiltIndicator.afterLossWinRate}% post-loss`,
      action: `Immediate rematches or back-to-back queues after a loss cost you ${deep.tiltIndicator.afterWinWinRate - deep.tiltIndicator.afterLossWinRate}% win rate.`,
      targetDrill: "Stop auto-queuing after any loss; check one critical blunder moment first before starting the next game.",
    });
  } else if (timeoutShare >= 25 || (stats.lowClockAccuracy !== null && stats.lowClockAccuracy < stats.overallAccuracy - 6)) {
    tips.push({
      id: "tip-clock",
      category: "Time",
      priority: "High",
      title: "Trim Early Middlegame Clock Burn",
      metricBadge:
        stats.lowClockAccuracy !== null
          ? `${stats.lowClockAccuracy.toFixed(1)}% low-clock acc`
          : `${deep.terminationBreakdown.lossesByTimeout} timeout losses`,
      action: `Accuracy dips or losses cluster once your clock drops low. Decide routine recapture/development moves faster in moves 6–15.`,
      targetDrill: "Target keeping at least 40% of your base clock entering move 20.",
    });
  }

  // 6. Weakest recurring opening or conversion
  const allOpenings = [
    ...deep.whiteOpenings.map((o) => ({ ...o, color: "White" })),
    ...deep.blackOpenings.map((o) => ({ ...o, color: "Black" })),
  ].filter((o) => o.games >= 3 && o.winRate < 50);
  const weakOpening = [...allOpenings].sort(
    (a, b) => a.winRate - b.winRate || a.avgAccuracy - b.avgAccuracy
  )[0];

  if (weakOpening) {
    tips.push({
      id: "tip-opening-leak",
      category: "Openings",
      priority: "High",
      title: `Patch or Swap ${weakOpening.name}`,
      metricBadge: `${weakOpening.winRate}% in ${weakOpening.games}g (${weakOpening.color})`,
      action: `This line leaks Elo on average (${weakOpening.avgAccuracy.toFixed(1)}% accuracy). Either patch move 6–10 traps or adopt the top Opening Lab suggestion.`,
      targetDrill: `Filter Scanned Games by "${weakOpening.name}" and replay the first 10 moves of your losses.`,
    });
  } else if (deep.conversionRate !== null && deep.conversionRate < 80) {
    tips.push({
      id: "tip-conversion",
      category: "Endgame",
      priority: "Medium",
      title: "Trade Down Cleanly When +2.0 Up",
      metricBadge: `${deep.conversionRate}% winning conversion`,
      action: `Once ahead by two pawns, simplify queens or active enemy counterplay instead of chasing extra complications.`,
      targetDrill: "When eval reaches +200cp+, prioritize piece trades and king safety first.",
    });
  }

  return tips.slice(0, 6);
}
