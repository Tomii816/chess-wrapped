import type { TimeClass } from "@/types/chess";

const ECO_FALLBACK_MAP: Record<string, string> = {
  A00: "Irregular Opening",
  A01: "Nimzo-Larsen Attack",
  A04: "Reti Opening",
  A06: "Reti Opening",
  A10: "English Opening",
  A20: "English Opening",
  A40: "Queen's Pawn Game",
  A45: "Trompowsky Attack",
  A46: "Queen's Pawn Game",
  A48: "London System",
  A50: "Indian Defense",
  A57: "Benko Gambit",
  A60: "Benoni Defense",
  A80: "Dutch Defense",
  B00: "King's Pawn Opening",
  B01: "Scandinavian Defense",
  B02: "Alekhine Defense",
  B06: "Modern Defense",
  B07: "Pirc Defense",
  B10: "Caro-Kann Defense",
  B12: "Caro-Kann Defense",
  B20: "Sicilian Defense",
  B22: "Sicilian Defense Alapin",
  B23: "Sicilian Defense Closed",
  B30: "Sicilian Defense",
  B32: "Sicilian Defense",
  B50: "Sicilian Defense",
  B70: "Sicilian Dragon",
  B90: "Sicilian Najdorf",
  C00: "French Defense",
  C02: "French Defense Advance",
  C10: "French Defense",
  C20: "King's Pawn Game",
  C23: "Bishop's Opening",
  C25: "Vienna Game",
  C30: "King's Gambit",
  C40: "King's Knight Opening",
  C41: "Philidor Defense",
  C42: "Petrov's Defense",
  C44: "Scotch Game",
  C45: "Scotch Game",
  C46: "Three Knights Game",
  C47: "Four Knights Game",
  C50: "Italian Game",
  C55: "Two Knights Defense",
  C60: "Ruy Lopez",
  C65: "Ruy Lopez Berlin",
  C70: "Ruy Lopez",
  C80: "Ruy Lopez Open",
  D00: "Queen's Pawn Game",
  D02: "London System",
  D06: "Queen's Gambit",
  D07: "Chigorin Defense",
  D10: "Slav Defense",
  D20: "Queen's Gambit Accepted",
  D30: "Queen's Gambit Declined",
  D35: "Queen's Gambit Declined",
  D43: "Semi-Slav Defense",
  D50: "Queen's Gambit Declined",
  D70: "Neo-Grunfeld Defense",
  D80: "Grunfeld Defense",
  E00: "Catalan Opening",
  E10: "Queen's Indian Defense",
  E15: "Queen's Indian Defense",
  E20: "Nimzo-Indian Defense",
  E60: "King's Indian Defense",
  E70: "King's Indian Defense",
  E80: "King's Indian Defense",
};

const KNOWN_MULTI_WORD_FAMILIES = [
  "Queen's Gambit Declined",
  "Queen's Gambit Accepted",
  "King's Indian Defense",
  "Queen's Indian Defense",
  "Nimzo-Indian Defense",
  "King's Pawn Opening",
  "Queen's Pawn Game",
  "Caro-Kann Defense",
  "King's Gambit",
  "Sicilian Defense",
  "French Defense",
  "Scandinavian Defense",
  "Alekhine Defense",
  "Benoni Defense",
  "Grunfeld Defense",
  "Catalan Opening",
  "English Opening",
  "Dutch Defense",
  "Modern Defense",
  "Pirc Defense",
  "Philidor Defense",
  "Petrov's Defense",
  "London System",
  "Italian Game",
  "Scotch Game",
  "Vienna Game",
  "Ruy Lopez",
  "Reti Opening",
  "Slav Defense",
  "Semi-Slav Defense",
  "Four Knights Game",
  "Three Knights Game",
  "Two Knights Defense",
  "Bishop's Opening",
  "Nimzo-Larsen Attack",
  "Trompowsky Attack",
];

function titleCaseToken(token: string): string {
  if (!token) return "";
  // Preserve chess moves or ECO codes inside slugs nicely
  if (/^[KQRNB]?[a-h]?[1-8]?x?[a-h][1-8]/.test(token)) {
    return token;
  }
  const lower = token.toLowerCase();
  if (["and", "with", "of", "the", "in", "to", "vs"].includes(lower)) {
    return lower;
  }
  return token.charAt(0).toUpperCase() + token.slice(1);
}

export function parseOpeningInfo(
  ecoCode?: string,
  ecoUrl?: string
): { eco: string; openingName: string; openingFamily: string } {
  const cleanEco = (ecoCode || "").trim().toUpperCase() || "A00";

  if (ecoUrl) {
    const slugMatch = ecoUrl.match(/\/openings\/([^?#]+)/i);
    if (slugMatch?.[1]) {
      const rawSlug = decodeURIComponent(slugMatch[1]);
      const tokens = rawSlug.split("-").filter(Boolean);

      // Cut off trailing move sequences like 2...e6 or 3.Nf3
      const familyTokens: string[] = [];
      for (const tok of tokens) {
        if (/^\d+\./.test(tok) || /^\d+\.\.\./.test(tok)) {
          break;
        }
        familyTokens.push(tok);
      }

      const fullWords = tokens
        .filter((tok) => !/^\d+\.{1,3}/.test(tok))
        .map(titleCaseToken);

      const cleanFull = fullWords
        .join(" ")
        .replace(/\bKings\b/g, "King's")
        .replace(/\bQueens\b/g, "Queen's")
        .replace(/\bPetrovs\b/g, "Petrov's")
        .replace(/\bBishops\b/g, "Bishop's")
        .replace(/\bCaro Kann\b/g, "Caro-Kann")
        .replace(/\bSemi Slav\b/g, "Semi-Slav")
        .replace(/\bNimzo Indian\b/g, "Nimzo-Indian")
        .replace(/\bNimzo Larsen\b/g, "Nimzo-Larsen")
        .trim();

      const rawFamilyPhrase = familyTokens
        .map(titleCaseToken)
        .join(" ")
        .replace(/\bKings\b/g, "King's")
        .replace(/\bQueens\b/g, "Queen's")
        .replace(/\bPetrovs\b/g, "Petrov's")
        .replace(/\bBishops\b/g, "Bishop's")
        .replace(/\bCaro Kann\b/g, "Caro-Kann")
        .replace(/\bSemi Slav\b/g, "Semi-Slav")
        .replace(/\bNimzo Indian\b/g, "Nimzo-Indian")
        .replace(/\bNimzo Larsen\b/g, "Nimzo-Larsen")
        .trim();

      const matchedKnown = KNOWN_MULTI_WORD_FAMILIES.find((fam) =>
        rawFamilyPhrase.toLowerCase().startsWith(fam.toLowerCase())
      );

      const openingFamily =
        matchedKnown ||
        rawFamilyPhrase.split(/\s+/).slice(0, 3).join(" ") ||
        ECO_FALLBACK_MAP[cleanEco] ||
        "Unclassified Opening";

      return {
        eco: cleanEco,
        openingName: cleanFull || openingFamily,
        openingFamily,
      };
    }
  }

  // Fallback to ECO code lookup (exact or tens bucket)
  const tensKey = `${cleanEco.slice(0, 2)}0`;
  const fallbackName =
    ECO_FALLBACK_MAP[cleanEco] ||
    ECO_FALLBACK_MAP[tensKey] ||
    `${cleanEco} Opening`;

  return {
    eco: cleanEco,
    openingName: fallbackName,
    openingFamily: fallbackName,
  };
}

export function formatTimeControl(raw: string, timeClass: TimeClass): string {
  const classTitle = timeClass.charAt(0).toUpperCase() + timeClass.slice(1);
  if (!raw) return classTitle;

  if (raw.includes("/")) {
    const [, secsStr] = raw.split("/");
    const secs = Number(secsStr);
    if (Number.isFinite(secs) && secs >= 86400) {
      const days = Math.round(secs / 86400);
      return `${classTitle} ${days}d`;
    }
    return classTitle;
  }

  const parts = raw.split("+");
  const baseSec = Number(parts[0]);
  const incSec = parts[1] ? Number(parts[1]) : 0;

  if (!Number.isFinite(baseSec) || baseSec <= 0) return classTitle;

  if (baseSec < 60) {
    return `${classTitle} ${baseSec}s+${Number.isFinite(incSec) ? incSec : 0}`;
  }
  const mins = Math.round((baseSec / 60) * 10) / 10;
  return `${classTitle} ${mins}+${Number.isFinite(incSec) ? incSec : 0}`;
}

export function parseTimeControlBaseSeconds(raw: string): number {
  if (!raw || raw.includes("/")) return 86400;
  const base = Number(raw.split("+")[0]);
  return Number.isFinite(base) && base > 0 ? base : 180;
}

export function parseTermination(
  winnerResult: string,
  loserResult: string
): string {
  const code = (loserResult || winnerResult || "").toLowerCase();
  switch (code) {
    case "checkmated":
      return "Checkmate";
    case "resigned":
      return "Resignation";
    case "timeout":
      return "On time";
    case "abandoned":
      return "Abandoned";
    case "agreed":
      return "Draw by agreement";
    case "stalemate":
      return "Stalemate";
    case "repetition":
      return "Threefold repetition";
    case "insufficient":
      return "Insufficient material";
    case "timevsinsufficient":
      return "Timeout vs insufficient";
    case "50move":
      return "50-move rule";
    default:
      return "Game ended";
  }
}
