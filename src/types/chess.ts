export type AnalysisDepth = 10 | 12 | 14;

export type TimeClass = "bullet" | "blitz" | "rapid" | "daily";

export type GameBucket = "recent" | "best_win" | "collapse";

export type PersonaAccent =
  | "violet-cyan"
  | "emerald-teal"
  | "amber-rose"
  | "indigo-fuchsia";

export interface RatingRecord {
  current: number;
  best?: number;
  win: number;
  loss: number;
  draw: number;
}

export interface ChessProfile {
  username: string;
  displayName: string;
  avatarUrl: string | null;
  title?: string;
  countryCode?: string;
  url: string;
  ratings: Partial<Record<TimeClass, RatingRecord>>;
}

export interface RawCuratedGame {
  id: string;
  url: string;
  endTime: number;
  timeClass: TimeClass;
  timeControl: string;
  timeControlLabel: string;
  rated: boolean;
  pgn: string;
  userColor: "white" | "black";
  result: "win" | "loss" | "draw";
  termination: string;
  userRating: number;
  opponent: {
    username: string;
    rating: number;
  };
  eco: string;
  openingName: string;
  openingFamily: string;
  buckets: GameBucket[];
  plyCount: number;
  peakMaterialAdvantage: number;
}

export interface OpeningStat {
  name: string;
  count: number;
  winRate: number;
}

export interface ArchiveSummary {
  totalFetched: number;
  monthsScanned: number;
  record: {
    win: number;
    loss: number;
    draw: number;
  };
  favoriteWhiteOpening: OpeningStat;
  favoriteBlackOpening: OpeningStat;
  signatureTimeControl: {
    label: string;
    timeClass: TimeClass;
    count: number;
  };
}

export interface ChessComApiResponse {
  profile: ChessProfile;
  archiveSummary: ArchiveSummary;
  games: RawCuratedGame[];
  isDeepTier?: boolean;
  isPremium?: boolean;
  weekGamesCount?: number;
}

export interface LifetimeCompactGame {
  id: string;
  url: string;
  endTime: number;
  timeClass: TimeClass;
  timeControlRaw: string;
  timeControlLabel: string;
  rated: boolean;
  userColor: "white" | "black";
  userRating: number;
  userResult: "win" | "loss" | "draw";
  userResultRaw: string;
  opponent: {
    username: string;
    rating: number;
    resultRaw: string;
  };
  openingName: string;
  ecoCode?: string;
  ecoUrl?: string;
  movesSan: string[];
  plyCount: number;
}

export interface LifetimeApiResponse {
  username: string;
  monthsCount: number;
  totalStandardGames: number;
  cappedAt: number;
  games: LifetimeCompactGame[];
}

export type SacrificeCategory =
  | "queen_sac"
  | "exchange_sac"
  | "piece_sac"
  | "tactical_sac";

export interface BrilliantMoveItem {
  id: string;
  gameId: string;
  gameUrl: string;
  ply: number;
  moveNumber: number;
  userColor: "white" | "black";
  san: string;
  uci: string;
  from: string;
  to: string;
  sacrificedPiece: "Q" | "R" | "B" | "N";
  sacrificedPieceName: string;
  category: SacrificeCategory;
  categoryLabel: string;
  isStrictBrilliant: boolean;
  fenPrev: string | null;
  prevMoveSan: string | null;
  prevMoveUci: string | null;
  fenBefore: string;
  fenAfter: string;
  evalBefore: EvalResult;
  evalAfter: EvalResult;
  secondBestCp: number | null;
  gapCp: number;
  cpl: number;
  materialDiffAfter: number;
  bestContinuationUci: string[];
  acceptedLineUci: string[];
  acceptedSan: string | null;
  opponent: {
    username: string;
    rating: number;
  };
  userRating: number;
  openingName: string;
  timeClass: TimeClass;
  timeControlLabel: string;
  gameResult: "win" | "loss" | "draw";
  endTime: number;
}

export interface BrilliantScanProgress {
  stage:
    | "idle"
    | "fetching"
    | "prefiltering"
    | "screening"
    | "verifying"
    | "done"
    | "cancelled"
    | "error";
  fetchedGames: number;
  totalStandardGames: number;
  monthsCount: number;
  candidatesTotal: number;
  screenedCount: number;
  verifiedTotal: number;
  verifiedCount: number;
  strictBrilliantCount: number;
  sharpSacCount: number;
  errorMessage?: string;
}

export interface PieceStatRow {
  piece: "P" | "N" | "B" | "R" | "Q" | "K";
  label: string;
  moves: number;
  accuracy: number;
  avgCpl: number;
  blunders: number;
  greatOrBrilliant: number;
}

export interface CastlingSplitStat {
  label: string;
  games: number;
  winRate: number;
  accuracy: number;
}

export interface OpeningRecommendation {
  color: "white" | "black";
  name: string;
  eco: string;
  movesPreview: string;
  styleTag: string;
  fitReason: string;
  replacesOpening?: string;
  targetOutcome: string;
}

export interface ActionableTip {
  id: string;
  category: "Openings" | "Tactics" | "Endgame" | "Time" | "Mindset";
  priority: "High" | "Medium";
  title: string;
  metricBadge: string;
  action: string;
  targetDrill: string;
}

export interface OpeningBreakdownRow {
  name: string;
  games: number;
  win: number;
  draw: number;
  loss: number;
  winRate: number;
  avgAccuracy: number;
}

export interface DeepPlayerInsights {
  windowLabel: string;
  weekGamesCount: number;
  pass2Depth: number;
  multiPvCount: number;
  whiteColorStats: {
    games: number;
    winRate: number;
    accuracy: number;
  };
  blackColorStats: {
    games: number;
    winRate: number;
    accuracy: number;
  };
  whiteOpenings: OpeningBreakdownRow[];
  blackOpenings: OpeningBreakdownRow[];
  winStreakBest: number;
  lossStreakWorst: number;
  tiltIndicator: {
    sessionPairsAfterWin: number;
    sessionPairsAfterLoss: number;
    afterWinWinRate: number | null;
    afterLossWinRate: number | null;
    afterWinAccuracy: number | null;
    afterLossAccuracy: number | null;
    verdict: string;
  };
  terminationBreakdown: {
    winsByCheckmate: number;
    winsByResignation: number;
    winsByTimeout: number;
    lossesByCheckmate: number;
    lossesByResignation: number;
    lossesByTimeout: number;
  };
  timeOfDayPerformance: Array<{
    bucket: "Morning" | "Afternoon" | "Evening" | "Late Night";
    games: number;
    winRate: number;
    accuracy: number;
  }>;
  topRivals: Array<{
    username: string;
    games: number;
    win: number;
    draw: number;
    loss: number;
    avgOpponentRating: number;
  }>;
  accuracyTrend: Array<{
    index: number;
    endTime: number;
    opponent: string;
    result: "win" | "loss" | "draw";
    accuracy: number;
    rollingAvg: number;
  }>;
  avgGameLength: number;
  conversionRate: number | null;
  survivalRate: number | null;
  ratingTrajectory?: Array<{
    index: number;
    endTime: number;
    rating: number;
    timeClass: TimeClass;
    result: "win" | "loss" | "draw";
  }>;
  moveQualityCounts?: {
    brilliant: number;
    great: number;
    best: number;
    good: number;
    inaccuracy: number;
    mistake: number;
    missedWin: number;
    blunder: number;
  };
  phaseBreakdown?: {
    opening: { moves: number; avgCpl: number; blunderShare: number; accuracy: number };
    middlegame: { moves: number; avgCpl: number; blunderShare: number; accuracy: number };
    endgame: { moves: number; avgCpl: number; blunderShare: number; accuracy: number };
  };
  pieceStats?: PieceStatRow[];
  castlingStats?: CastlingSplitStat[];
  firstBlunderAvgMove?: {
    user: number | null;
    opponent: number | null;
  };
  openingRecommendations?: OpeningRecommendation[];
  actionableTips?: ActionableTip[];
}

export interface EngineLine {
  multipv: number;
  cp: number;
  mateIn: number | null;
  pvUci: string[];
  depth: number;
}

export interface EvalResult {
  cp: number;
  mateIn: number | null;
  depth: number;
  bestMoveUci: string | null;
  lines: EngineLine[];
}

export type MoveClassification =
  | "book"
  | "brilliant"
  | "great"
  | "best"
  | "good"
  | "inaccuracy"
  | "mistake"
  | "missed_win"
  | "blunder";

export interface AnalyzedPly {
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
  evalBefore: EvalResult;
  evalAfter: EvalResult;
  winProbBefore: number;
  winProbAfter: number;
  cpl: number;
  winDrop: number;
  classification: MoveClassification;
  clockSeconds: number | null;
}

export interface AnalyzedGame extends Omit<RawCuratedGame, "pgn"> {
  pgn: string;
  plies: AnalyzedPly[];
  userAccuracy: number;
  avgCpl: number;
  worstWinDrop: number;
  counts: Record<MoveClassification, number>;
  wasComeback: boolean;
  biggestSwingPly: number | null;
}

export interface WrappedStats {
  scannedCount: number;
  totalMovesEvaluated: number;
  scannedRecord: {
    win: number;
    loss: number;
    draw: number;
  };
  overallAccuracy: number;
  avgCpl: number;
  openingAccuracy: number;
  middlegameAccuracy: number;
  endgameAccuracy: number;
  lowClockAccuracy: number | null;
  aggressionIndex: number;
  clutchRating: number;
  comebackCount: number;
  favoriteWhiteOpening: OpeningStat;
  favoriteBlackOpening: OpeningStat;
  signatureTimeControl: {
    label: string;
    timeClass: TimeClass;
    count: number;
  };
  counts: {
    brilliant: number;
    great: number;
    best: number;
    inaccuracy: number;
    mistake: number;
    missedWin: number;
    blunder: number;
  };
  topRating: {
    label: string;
    rating: number;
  } | null;
  bestWinSummary: {
    opponent: string;
    opponentRating: number;
    accuracy: number;
    opening: string;
  } | null;
  biggestBlunderSummary: {
    opponent: string;
    moveNumber: number;
    playedSan: string;
    bestSan: string;
    swingText: string;
  } | null;
  baselinePersona: {
    title: string;
    tagline: string;
    accent: PersonaAccent;
  };
  isDeepTier?: boolean;
  isPremium?: boolean;
  deepInsights?: DeepPlayerInsights;
}

export interface PuzzleItem {
  id: string;
  gameId: string;
  ply: number;
  kind: "brilliance" | "rewrite";
  isBrilliantMove?: boolean;
  fen: string;
  userColor: "white" | "black";
  moveNumber: number;
  opponent: {
    username: string;
    rating: number;
  };
  openingName: string;
  endTime: number;
  gameResult: "win" | "loss" | "draw";
  timeControlLabel: string;
  playedMoveUci: string;
  playedMoveSan: string;
  bestMoveUci: string;
  bestMoveSan: string;
  solutionLineUci: string[];
  evalBefore: EvalResult;
  evalAfterPlayed: EvalResult;
  evalAfterBest: EvalResult;
  topLines: EngineLine[];
}

export interface CoachingReport {
  provider: "gemini" | "openai" | "heuristic";
  personaTitle: string;
  personaTagline: string;
  personaAccent: PersonaAccent;
  strengths: {
    title: string;
    detail: string;
    metric: string;
  }[];
  leaks: {
    title: string;
    detail: string;
    metric: string;
  }[];
  gameplan: {
    focus: string;
    drill: string;
    timeframe: string;
  }[];
  coachNote: string;
  deepVerdict?: string;
}

export interface MoveExplanation {
  provider: "gemini" | "openai" | "heuristic";
  headline: string;
  whyBestWorks: string;
  comparison: string;
  keyTakeaway: string;
}

export interface AnalysisProgress {
  stage: "fetching" | "scanning" | "refining" | "coaching";
  completedGames: number;
  totalGames: number;
  completedPlies: number;
  estimatedPlies: number;
  percent: number;
  brillianciesFound: number;
  blundersFound: number;
}
