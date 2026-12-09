import { Chess, type PieceSymbol, type Square } from "chess.js";

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: "pawn",
  n: "knight",
  b: "bishop",
  r: "rook",
  q: "queen",
  k: "king",
};

export function uciToSan(fen: string, uci: string | null | undefined): string {
  if (!uci || uci.length < 4) return "";
  try {
    const chess = new Chess(fen);
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length > 4 ? uci[4] : undefined;
    const move = chess.move({ from, to, promotion });
    return move.san;
  } catch {
    return uci;
  }
}

export function pvUciToSan(
  fen: string,
  pvUci: string[],
  maxPlies = 5
): string[] {
  const result: string[] = [];
  try {
    const chess = new Chess(fen);
    for (const uci of pvUci.slice(0, maxPlies)) {
      if (!uci || uci.length < 4) break;
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promotion = uci.length > 4 ? uci[4] : undefined;
      const move = chess.move({ from, to, promotion });
      result.push(move.san);
    }
  } catch {
    // Stop cleanly if PV truncates or diverges
  }
  return result;
}

export function formatEval(cp: number, mateIn: number | null): string {
  if (mateIn !== null) {
    if (mateIn === 0) {
      return cp >= 0 ? "+#" : "-#";
    }
    const sign = mateIn > 0 ? "+" : "-";
    return `${sign}M${Math.abs(mateIn)}`;
  }
  if (cp >= 10000) return "+#";
  if (cp <= -10000) return "-#";
  const pawns = cp / 100;
  if (Math.abs(pawns) < 0.05) return "0.0";
  const sign = pawns > 0 ? "+" : "";
  return `${sign}${pawns.toFixed(1)}`;
}

export function getMaterialBalance(fen: string, color: "w" | "b"): number {
  const chess = new Chess(fen);
  const board = chess.board();
  let total = 0;
  for (const row of board) {
    for (const sq of row) {
      if (!sq) continue;
      const val = PIECE_VALUES[sq.type];
      total += sq.color === color ? val : -val;
    }
  }
  return total;
}

export interface MoveMotifs {
  san: string;
  pieceName: string;
  isCapture: boolean;
  capturedPieceName: string | null;
  isCheck: boolean;
  isCheckmate: boolean;
  isPromotion: boolean;
  promotedTo: string | null;
  isCastle: boolean;
  isCentralPush: boolean;
  forkedPieces: string[];
  materialDeltaAfterMove: number;
  leavesPieceAttacked: boolean;
}

const CENTER_SQUARES = new Set<string>(["d4", "d5", "e4", "e5", "c4", "c5", "f4", "f5"]);

export function describeMoveMotifs(
  fen: string,
  uci: string
): MoveMotifs | null {
  if (!uci || uci.length < 4) return null;
  try {
    const before = new Chess(fen);
    const moverColor = before.turn();
    const oppColor = moverColor === "w" ? "b" : "w";
    const beforeMat = getMaterialBalance(fen, moverColor);

    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length > 4 ? uci[4] : undefined;

    const after = new Chess(fen);
    const move = after.move({ from, to, promotion });
    const afterMat = getMaterialBalance(after.fen(), moverColor);

    // Check what opponent pieces the moved piece attacks from its destination square
    const forkedPieces: string[] = [];
    const board = after.board();
    for (const row of board) {
      for (const sq of row) {
        if (!sq || sq.color !== oppColor || sq.type === "p") continue;
        const attackers = after.attackers(sq.square as Square, moverColor);
        if (attackers.includes(move.to as Square)) {
          forkedPieces.push(PIECE_NAMES[sq.type]);
        }
      }
    }

    const leavesPieceAttacked =
      PIECE_VALUES[move.piece] >= 3 &&
      after.isAttacked(move.to as Square, oppColor) &&
      !after.isAttacked(move.to as Square, moverColor);

    return {
      san: move.san,
      pieceName: PIECE_NAMES[move.piece],
      isCapture: move.isCapture(),
      capturedPieceName: move.captured ? PIECE_NAMES[move.captured] : null,
      isCheck: after.isCheck(),
      isCheckmate: after.isCheckmate(),
      isPromotion: move.isPromotion(),
      promotedTo: move.promotion ? PIECE_NAMES[move.promotion] : null,
      isCastle: move.isKingsideCastle() || move.isQueensideCastle(),
      isCentralPush: CENTER_SQUARES.has(move.to),
      forkedPieces: forkedPieces.length >= 2 ? forkedPieces : [],
      materialDeltaAfterMove: afterMat - beforeMat,
      leavesPieceAttacked,
    };
  } catch {
    return null;
  }
}
