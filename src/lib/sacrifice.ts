import { Chess, type PieceSymbol, type Square } from "chess.js";
import type { EngineLine, EvalResult, SacrificeCategory } from "@/types/chess";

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

export interface DetectedSacrifice {
  kind: "direct" | "passive";
  sacrificedPiece: "Q" | "R" | "B" | "N";
  sacrificedPieceName: string;
  sacSquare: Square;
  category: SacrificeCategory;
  categoryLabel: string;
  netSacrifice: number;
  oppSeeGain: number;
  materialDiffAfter: number;
  priorityBoost: number;
}

export interface BrilliantVerdict {
  isStrictBrilliant: boolean;
  isSharpSacrifice: boolean;
  win1: number;
  win2: number;
  winAfter: number;
  winDrop: number;
  cpl: number;
  winGap: number;
  cpGap: number;
  secondBestCp: number | null;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function evalToUserCp(
  ev: Pick<EvalResult, "cp" | "mateIn">,
  userColor: "white" | "black"
): number {
  const sign = userColor === "white" ? 1 : -1;
  if (ev.mateIn !== null) {
    const mateSign =
      ev.mateIn === 0 ? (ev.cp >= 0 ? 1 : -1) : ev.mateIn > 0 ? 1 : -1;
    const mag = 9600 - Math.min(90, Math.abs(ev.mateIn) * 10);
    return mateSign * sign * mag;
  }
  return ev.cp * sign;
}

export function evalToUserWinProb(
  ev: Pick<EvalResult, "cp" | "mateIn">,
  userColor: "white" | "black"
): number {
  const sign = userColor === "white" ? 1 : -1;
  if (ev.mateIn !== null) {
    if (ev.mateIn === 0) return ev.cp * sign >= 0 ? 100 : 0;
    return ev.mateIn * sign > 0 ? 100 : 0;
  }
  const whiteCp = clamp(ev.cp, -2500, 2500);
  const whiteProb =
    50 + 50 * (2 / (1 + Math.exp(-0.00368208 * whiteCp)) - 1);
  return userColor === "white" ? whiteProb : 100 - whiteProb;
}

export function dedupeEngineLines(lines: EngineLine[]): EngineLine[] {
  const seen = new Set<string>();
  const out: EngineLine[] = [];
  for (const line of lines) {
    const first = line.pvUci[0] || "";
    if (first && seen.has(first)) continue;
    if (first) seen.add(first);
    out.push(line);
  }
  return out;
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

/**
 * Exact legal Static Exchange Evaluation (SEE) on `sq` from the perspective of the
 * side currently to move capturing the piece standing on `sq`.
 */
export function legalSeeOnSquare(chess: Chess, sq: Square): number {
  const target = chess.get(sq);
  if (!target) return 0;

  const sim = new Chess(chess.fen());
  const gains: number[] = [];
  let onSqVal = PIECE_VALUES[target.type];

  while (true) {
    const captures = sim
      .moves({ verbose: true })
      .filter((m) => m.to === sq && m.isCapture())
      .sort((a, b) => {
        const va = a.piece === "k" ? 100 : PIECE_VALUES[a.piece];
        const vb = b.piece === "k" ? 100 : PIECE_VALUES[b.piece];
        return va - vb;
      });
    if (captures.length === 0) break;

    const best = captures[0];
    gains.push(onSqVal);
    onSqVal = best.promotion
      ? PIECE_VALUES[best.promotion]
      : best.piece === "k"
      ? 100
      : PIECE_VALUES[best.piece];
    sim.move(best);
  }

  if (gains.length === 0) return 0;
  for (let i = gains.length - 1; i >= 1; i--) {
    gains[i - 1] = Math.max(0, gains[i - 1] - gains[i]);
  }
  return gains[0];
}

function oppSeeOnSquareBefore(
  fenBefore: string,
  sq: Square,
  oppSide: "w" | "b"
): number {
  const parts = fenBefore.split(" ");
  if (parts.length < 4) return 0;
  parts[1] = oppSide;
  parts[3] = "-";
  try {
    return legalSeeOnSquare(new Chess(parts.join(" ")), sq);
  } catch {
    return 0;
  }
}

function hasSafeRetreat(beforeChess: Chess, fromSq: Square): boolean {
  const moves = beforeChess.moves({ square: fromSq, verbose: true });
  for (const m of moves) {
    if (m.captured && PIECE_VALUES[m.captured] >= PIECE_VALUES[m.piece]) {
      return true;
    }
    try {
      const next = new Chess(beforeChess.fen());
      next.move(m);
      if (legalSeeOnSquare(next, m.to as Square) < 2) {
        return true;
      }
    } catch {
      // Ignore malformed candidate
    }
  }
  return false;
}

function piecePriorityBoost(
  sym: "Q" | "R" | "B" | "N",
  netSac: number,
  isCheck: boolean
): number {
  const base = sym === "Q" ? 45 : sym === "R" ? 30 : 22;
  return base + (netSac >= 3 ? 10 : 0) + (isCheck ? 8 : 0);
}

export function detectPieceSacrifice(
  beforeChess: Chess,
  afterChess: Chess,
  move: {
    from: string;
    to: string;
    piece: PieceSymbol;
    captured?: PieceSymbol;
    promotion?: PieceSymbol;
  },
  userSide: "w" | "b"
): DetectedSacrifice | null {
  if (afterChess.isCheckmate()) return null;
  if (beforeChess.moves().length <= 1) return null;
  if (move.promotion) return null;

  const oppSide: "w" | "b" = userSide === "w" ? "b" : "w";
  const capVal = move.captured ? PIECE_VALUES[move.captured] : 0;
  const movedVal = PIECE_VALUES[move.piece];
  const materialDiffAfter = computeMaterialDiff(afterChess, userSide);
  const fromSeeBefore = oppSeeOnSquareBefore(
    beforeChess.fen(),
    move.from as Square,
    oppSide
  );
  const isCheck = afterChess.isCheck();

  // Case A: Direct piece sacrifice onto destination square
  if (movedVal >= 3) {
    const oppSeeGain = legalSeeOnSquare(afterChess, move.to as Square);
    const netSacrifice = oppSeeGain - capVal;
    const wasTrappedDesperado =
      fromSeeBefore >= 2 && !hasSafeRetreat(beforeChess, move.from as Square);

    if (netSacrifice >= 2 && !wasTrappedDesperado) {
      const sym = move.piece.toUpperCase() as "Q" | "R" | "B" | "N";
      let category: SacrificeCategory = "piece_sac";
      let categoryLabel = `${PIECE_LABELS[sym]} Sacrifice`;

      if (sym === "Q") {
        category = "queen_sac";
        categoryLabel = "Queen Sacrifice";
      } else if (sym === "R") {
        category = "exchange_sac";
        categoryLabel =
          capVal > 0 && capVal <= 3 ? "Exchange Sacrifice" : "Rook Sacrifice";
      }

      return {
        kind: "direct",
        sacrificedPiece: sym,
        sacrificedPieceName: PIECE_LABELS[sym],
        sacSquare: move.to as Square,
        category,
        categoryLabel,
        netSacrifice,
        oppSeeGain,
        materialDiffAfter,
        priorityBoost: piecePriorityBoost(sym, netSacrifice, isCheck),
      };
    }
  }

  // Case B: Passive / deflection sacrifice (leaving another N/B/R/Q en prise)
  if (!beforeChess.isCheck()) {
    let best: {
      sym: "Q" | "R" | "B" | "N";
      sq: Square;
      val: number;
      netSac: number;
      oppSee: number;
    } | null = null;

    for (const row of afterChess.board()) {
      for (const pieceOnSq of row) {
        if (!pieceOnSq || pieceOnSq.color !== userSide) continue;
        if (pieceOnSq.square === move.to) continue;
        if (pieceOnSq.type === "p" || pieceOnSq.type === "k") continue;

        const pieceVal = PIECE_VALUES[pieceOnSq.type];
        const oppSee = legalSeeOnSquare(afterChess, pieceOnSq.square);
        const netSac = oppSee - capVal;
        if (netSac < 2) continue;

        // Reject escaping a fork by rescuing an equal-or-larger attacked piece
        if (fromSeeBefore >= 2 && movedVal >= pieceVal) continue;

        // Reject pieces that were already doomed before this move with no safe retreat
        const sqSeeBefore = oppSeeOnSquareBefore(
          beforeChess.fen(),
          pieceOnSq.square,
          oppSide
        );
        if (sqSeeBefore >= 2 && !hasSafeRetreat(beforeChess, pieceOnSq.square)) {
          continue;
        }

        const sym = pieceOnSq.type.toUpperCase() as "Q" | "R" | "B" | "N";
        if (!best || pieceVal > best.val) {
          best = {
            sym,
            sq: pieceOnSq.square,
            val: pieceVal,
            netSac,
            oppSee,
          };
        }
      }
    }

    if (best) {
      return {
        kind: "passive",
        sacrificedPiece: best.sym,
        sacrificedPieceName: PIECE_LABELS[best.sym],
        sacSquare: best.sq,
        category: best.sym === "Q" ? "queen_sac" : "tactical_sac",
        categoryLabel: `${PIECE_LABELS[best.sym]} Sacrifice`,
        netSacrifice: best.netSac,
        oppSeeGain: best.oppSee,
        materialDiffAfter,
        priorityBoost: piecePriorityBoost(best.sym, best.netSac, isCheck),
      };
    }
  }

  return null;
}

export function evaluateBrilliantCriteria(params: {
  playedUci: string;
  evalBefore: EvalResult;
  evalAfter: EvalResult;
  userColor: "white" | "black";
}): BrilliantVerdict {
  const { playedUci, evalBefore, evalAfter, userColor } = params;
  const lines = dedupeEngineLines(evalBefore.lines);
  const l1 = lines[0];
  const l2 = lines[1];

  const win1 = l1
    ? evalToUserWinProb({ cp: l1.cp, mateIn: l1.mateIn }, userColor)
    : evalToUserWinProb(evalBefore, userColor);
  const win2 = l2
    ? evalToUserWinProb({ cp: l2.cp, mateIn: l2.mateIn }, userColor)
    : 0;
  const winAfter = evalToUserWinProb(evalAfter, userColor);

  const cp1 = l1
    ? evalToUserCp({ cp: l1.cp, mateIn: l1.mateIn }, userColor)
    : evalToUserCp(evalBefore, userColor);
  const secondBestCp = l2
    ? Math.round(evalToUserCp({ cp: l2.cp, mateIn: l2.mateIn }, userColor))
    : null;
  const cpAfter = evalToUserCp(evalAfter, userColor);

  const winDrop = Math.max(0, Math.round((win1 - winAfter) * 10) / 10);
  const cpl = Math.max(0, Math.round(cp1 - cpAfter));
  const winGap = l2 ? Math.max(0, win1 - win2) : 0;
  const cpGap = secondBestCp !== null ? Math.max(0, Math.round(cp1 - secondBestCp)) : 0;

  const isTopOrEqual =
    evalBefore.bestMoveUci === playedUci || (winDrop <= 1.5 && cpl <= 15);

  const isStrictBrilliant =
    lines.length >= 2 &&
    isTopOrEqual &&
    winDrop <= 4.0 &&
    cpl <= 35 &&
    winAfter >= 42 &&
    win2 <= 82 &&
    winGap >= 12 &&
    cpGap >= 140;

  const isSharpSacrifice =
    lines.length >= 2 &&
    !isStrictBrilliant &&
    winDrop <= 4.5 &&
    cpl <= 45 &&
    winAfter >= 44 &&
    win2 <= 90 &&
    winGap >= 5 &&
    cpGap >= 65;

  return {
    isStrictBrilliant,
    isSharpSacrifice,
    win1,
    win2,
    winAfter,
    winDrop,
    cpl,
    winGap,
    cpGap,
    secondBestCp,
  };
}
