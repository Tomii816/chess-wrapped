import { NextRequest, NextResponse } from "next/server";
import { Chess } from "chess.js";
import { isPremiumProfile } from "@/lib/vip";
import { formatTimeControl, parseOpeningInfo } from "@/lib/openings";
import type {
  LifetimeApiResponse,
  LifetimeCompactGame,
  TimeClass,
} from "@/types/chess";

export const maxDuration = 45;

const USER_AGENT = "ChessWrapped/1.0 (https://chess.com public API client)";
const MAX_GAMES = 600;
const CHUNK_SIZE = 4;

interface ChessComGameRaw {
  url: string;
  pgn?: string;
  time_control?: string;
  end_time?: number;
  rated?: boolean;
  time_class?: TimeClass;
  rules?: string;
  eco?: string;
  uuid?: string;
  white?: { username: string; rating: number; result: string };
  black?: { username: string; rating: number; result: string };
}

const WIN_CODES = new Set(["win"]);
const DRAW_CODES = new Set([
  "agreed",
  "stalemate",
  "repetition",
  "insufficient",
  "timevsinsufficient",
  "50move",
]);

function normalizeResult(code: string): "win" | "loss" | "draw" {
  const lower = (code || "").toLowerCase();
  if (WIN_CODES.has(lower)) return "win";
  if (DRAW_CODES.has(lower)) return "draw";
  return "loss";
}

function normalizeTimeClass(raw?: string): TimeClass {
  if (
    raw === "bullet" ||
    raw === "blitz" ||
    raw === "rapid" ||
    raw === "daily"
  ) {
    return raw;
  }
  return "blitz";
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJsonWithRetry(url: string, noStore = false): Promise<Response> {
  const init: RequestInit & { next?: { revalidate: number } } = {
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "application/json",
    },
    ...(noStore ? { cache: "no-store" } : { next: { revalidate: 3600 } }),
  };

  let res = await fetch(url, init);
  if (res.status === 429 || res.status === 503) {
    await sleep(650);
    res = await fetch(url, init);
  }
  return res;
}

function extractMovesSan(pgn: string): string[] | null {
  // Reject non-standard starting FEN games (e.g. thematic tournaments or Chess960)
  if (
    /\[FEN\s+"(?!rnbqkbnr\/pppppppp\/8\/8\/8\/8\/PPPPPPPP\/RNBQKBNR\s)/i.test(
      pgn
    )
  ) {
    return null;
  }
  try {
    const chess = new Chess();
    chess.loadPgn(pgn);
    const history = chess.history();
    return history.length >= 10 ? history : null;
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const rawUser = req.nextUrl.searchParams.get("username") || "";
  const cleanUser = rawUser.trim().replace(/^@/, "");

  if (!cleanUser || !/^[a-zA-Z0-9_-]{2,30}$/.test(cleanUser)) {
    return NextResponse.json(
      { error: "Please enter a valid Chess.com username." },
      { status: 400 }
    );
  }

  if (!isPremiumProfile(cleanUser)) {
    return NextResponse.json(
      { error: "Lifetime archive vault is unlocked exclusively for PREMIUM profiles." },
      { status: 403 }
    );
  }

  const lowerUser = cleanUser.toLowerCase();
  const encoded = encodeURIComponent(lowerUser);

  try {
    const archivesRes = await fetchJsonWithRetry(
      `https://api.chess.com/pub/player/${encoded}/games/archives`,
      true
    );

    if (archivesRes.status === 404) {
      return NextResponse.json(
        { error: `No Chess.com user found for "${cleanUser}".` },
        { status: 404 }
      );
    }
    if (!archivesRes.ok) {
      return NextResponse.json(
        { error: "Unable to load lifetime archives from Chess.com." },
        { status: 502 }
      );
    }

    const archivesData = (await archivesRes.json()) as { archives?: string[] };
    const archiveUrls = [...(archivesData.archives || [])].reverse();

    const collected: LifetimeCompactGame[] = [];
    const seenIds = new Set<string>();
    let totalStandardGames = 0;

    for (let i = 0; i < archiveUrls.length; i += CHUNK_SIZE) {
      const chunk = archiveUrls.slice(i, i + CHUNK_SIZE);
      const monthResponses = await Promise.all(
        chunk.map(async (url, offset) => {
          try {
            const globalIdx = i + offset;
            const res = await fetchJsonWithRetry(url, globalIdx < 2);
            if (!res.ok) return [];
            const data = (await res.json()) as { games?: ChessComGameRaw[] };
            return data.games || [];
          } catch {
            return [];
          }
        })
      );

      for (const monthGames of monthResponses) {
        for (const g of monthGames) {
          if (g.rules !== "chess" || !g.pgn || !g.white || !g.black) continue;

          const whiteLower = g.white.username.toLowerCase();
          const blackLower = g.black.username.toLowerCase();
          if (whiteLower !== lowerUser && blackLower !== lowerUser) continue;

          totalStandardGames += 1;

          const id =
            g.uuid ||
            g.url ||
            `${g.end_time ?? 0}-${whiteLower}-${blackLower}`;
          if (seenIds.has(id)) continue;

          const movesSan = extractMovesSan(g.pgn);
          if (!movesSan) continue;
          seenIds.add(id);

          const isWhite = whiteLower === lowerUser;
          const userSide = isWhite ? g.white : g.black;
          const oppSide = isWhite ? g.black : g.white;
          const timeClass = normalizeTimeClass(g.time_class);
          const timeControlRaw = g.time_control || "180";

          const ecoCodeMatch = g.pgn.match(/\[ECO\s+"([^"]+)"\]/i);
          const ecoUrlMatch = g.pgn.match(/\[ECOUrl\s+"([^"]+)"\]/i);
          const ecoCode = ecoCodeMatch?.[1];
          const ecoUrl = ecoUrlMatch?.[1] || g.eco;
          const openingInfo = parseOpeningInfo(ecoCode, ecoUrl);

          collected.push({
            id,
            url: g.url,
            endTime: g.end_time || 0,
            timeClass,
            timeControlRaw,
            timeControlLabel: formatTimeControl(timeControlRaw, timeClass),
            rated: Boolean(g.rated ?? true),
            userColor: isWhite ? "white" : "black",
            userRating: userSide.rating || 1000,
            userResult: normalizeResult(userSide.result),
            userResultRaw: userSide.result,
            opponent: {
              username: oppSide.username,
              rating: oppSide.rating || 1000,
              resultRaw: oppSide.result,
            },
            openingName: openingInfo.openingName,
            ecoCode,
            ecoUrl,
            movesSan,
            plyCount: movesSan.length,
          });
        }
      }
    }

    collected.sort((a, b) => b.endTime - a.endTime);

    const payload: LifetimeApiResponse = {
      username: lowerUser,
      monthsCount: archiveUrls.length,
      totalStandardGames,
      cappedAt: MAX_GAMES,
      games: collected.slice(0, MAX_GAMES),
    };

    return NextResponse.json(payload);
  } catch (err) {
    console.error("[api/chesscom/lifetime] error:", err);
    return NextResponse.json(
      { error: "Unexpected error while retrieving lifetime Chess.com games." },
      { status: 500 }
    );
  }
}
