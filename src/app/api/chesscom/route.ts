import { NextRequest, NextResponse } from "next/server";
import { Chess, type PieceSymbol } from "chess.js";
import {
  formatTimeControl,
  parseOpeningInfo,
  parseTermination,
} from "@/lib/openings";
import { isExtendedProfile } from "@/lib/vip";
import type {
  ArchiveSummary,
  ChessComApiResponse,
  ChessProfile,
  GameBucket,
  OpeningStat,
  RawCuratedGame,
  TimeClass,
} from "@/types/chess";

const USER_AGENT = "ChessWrapped/1.0 (https://chess.com public API client)";
const USERNAME_RE = /^[a-zA-Z0-9_-]{2,40}$/;

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

interface ChessComPlayerSide {
  rating: number;
  result: string;
  username: string;
}

interface ChessComArchiveGame {
  url: string;
  uuid?: string;
  pgn?: string;
  time_control?: string;
  end_time: number;
  rated?: boolean;
  time_class?: string;
  rules?: string;
  eco?: string;
  white: ChessComPlayerSide;
  black: ChessComPlayerSide;
}

class HttpStatusError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJsonWithRetry<T>(url: string, noStore = false): Promise<T> {
  let attempt = 0;
  while (attempt < 2) {
    const res = await fetch(url, {
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/json",
      },
      ...(noStore ? { cache: "no-store" as const } : { next: { revalidate: 120 } }),
    });

    if (res.ok) {
      return (await res.json()) as T;
    }

    if ((res.status === 429 || res.status === 503) && attempt === 0) {
      attempt += 1;
      await sleep(900);
      continue;
    }

    throw new HttpStatusError(
      res.status,
      `Chess.com API error ${res.status} for ${url}`
    );
  }
  throw new HttpStatusError(503, "Chess.com API temporarily unavailable");
}

function normalizeTimeClass(raw?: string): TimeClass {
  const lower = (raw || "").toLowerCase();
  if (
    lower === "bullet" ||
    lower === "blitz" ||
    lower === "rapid" ||
    lower === "daily"
  ) {
    return lower;
  }
  return "blitz";
}

function mapChessComResult(result: string): "win" | "loss" | "draw" {
  const code = result.toLowerCase();
  if (code === "win") return "win";
  if (
    [
      "agreed",
      "stalemate",
      "repetition",
      "insufficient",
      "timevsinsufficient",
      "50move",
    ].includes(code)
  ) {
    return "draw";
  }
  return "loss";
}

function extractHeaderTag(pgn: string, tag: string): string | undefined {
  const match = pgn.match(new RegExp(`^\\[${tag}\\s+"([^"]*)"\\]`, "m"));
  return match?.[1];
}

function computeGameMetricsFromPgn(
  pgn: string,
  userColor: "white" | "black"
): {
  plyCount: number;
  peakMaterialAdvantage: number;
  eco?: string;
  ecoUrl?: string;
} | null {
  try {
    const chess = new Chess();
    chess.loadPgn(pgn);
    const moves = chess.history({ verbose: true });
    if (moves.length < 12) return null;

    let whiteMatBalance = 0;
    let peak = 0;
    for (const mv of moves) {
      if (mv.captured) {
        const val = PIECE_VALUES[mv.captured];
        whiteMatBalance += mv.color === "w" ? val : -val;
      }
      if (mv.promotion) {
        const promoVal = PIECE_VALUES[mv.promotion] - 1;
        whiteMatBalance += mv.color === "w" ? promoVal : -promoVal;
      }
      const userAdv =
        userColor === "white" ? whiteMatBalance : -whiteMatBalance;
      if (userAdv > peak) peak = userAdv;
    }

    const headers = chess.getHeaders();
    return {
      plyCount: moves.length,
      peakMaterialAdvantage: peak,
      eco: headers.ECO || extractHeaderTag(pgn, "ECO"),
      ecoUrl: headers.ECOUrl || extractHeaderTag(pgn, "ECOUrl"),
    };
  } catch {
    return null;
  }
}

function computeTopOpening(
  games: RawCuratedGame[],
  color: "white" | "black"
): OpeningStat {
  const subset = games.filter((g) => g.userColor === color);
  if (subset.length === 0) {
    return {
      name: color === "white" ? "Various 1.e4/1.d4" : "Flexible Defense",
      count: 0,
      winRate: 0,
    };
  }

  const map = new Map<string, { count: number; wins: number; draws: number }>();
  for (const g of subset) {
    const key = g.openingFamily || g.openingName;
    const prev = map.get(key) ?? { count: 0, wins: 0, draws: 0 };
    prev.count += 1;
    if (g.result === "win") prev.wins += 1;
    else if (g.result === "draw") prev.draws += 1;
    map.set(key, prev);
  }

  const sorted = Array.from(map.entries()).sort((a, b) => {
    if (b[1].count !== a[1].count) return b[1].count - a[1].count;
    return b[1].wins - a[1].wins;
  });

  const [name, stat] = sorted[0];
  const winRate = Math.round(
    ((stat.wins + stat.draws * 0.5) / stat.count) * 100
  );
  return { name, count: stat.count, winRate };
}

export async function GET(request: NextRequest) {
  const rawUsername = request.nextUrl.searchParams.get("username")?.trim() ?? "";
  if (!USERNAME_RE.test(rawUsername)) {
    return NextResponse.json(
      {
        error:
          "Please enter a valid Chess.com username (2–40 characters, letters, numbers, _ or -).",
      },
      { status: 400 }
    );
  }

  const username = rawUsername.toLowerCase();
  const deepTier = isExtendedProfile(username);

  try {
    const profilePromise = fetchJsonWithRetry<{
      username: string;
      name?: string;
      avatar?: string;
      title?: string;
      country?: string;
      url: string;
    }>(`https://api.chess.com/pub/player/${username}`, deepTier);

    const statsPromise = fetchJsonWithRetry<{
      chess_bullet?: {
        last?: { rating: number };
        best?: { rating: number };
        record?: { win: number; loss: number; draw: number };
      };
      chess_blitz?: {
        last?: { rating: number };
        best?: { rating: number };
        record?: { win: number; loss: number; draw: number };
      };
      chess_rapid?: {
        last?: { rating: number };
        best?: { rating: number };
        record?: { win: number; loss: number; draw: number };
      };
      chess_daily?: {
        last?: { rating: number };
        best?: { rating: number };
        record?: { win: number; loss: number; draw: number };
      };
    }>(`https://api.chess.com/pub/player/${username}/stats`, deepTier).catch(
      () => null
    );

    const archivesPromise = fetchJsonWithRetry<{ archives: string[] }>(
      `https://api.chess.com/pub/player/${username}/games/archives`,
      deepTier
    );

    const [rawProfile, rawStats, rawArchives] = await Promise.all([
      profilePromise,
      statsPromise,
      archivesPromise,
    ]);

    const archiveUrls = rawArchives.archives ?? [];
    if (archiveUrls.length === 0) {
      return NextResponse.json(
        { error: `No public game archives found for "${rawProfile.username}".` },
        { status: 422 }
      );
    }

    // Fetch up to latest 3 months (or 4th if under threshold)
    const collectedRaw: ChessComArchiveGame[] = [];
    let monthsScanned = 0;

    for (let idx = archiveUrls.length - 1; idx >= 0 && monthsScanned < 4; idx--) {
      if (monthsScanned >= 3 && collectedRaw.length >= (deepTier ? 260 : 24)) {
        break;
      }
      const monthRes = await fetchJsonWithRetry<{
        games: ChessComArchiveGame[];
      }>(archiveUrls[idx], deepTier);
      monthsScanned += 1;
      const monthGames = (monthRes.games ?? []).filter(
        (g) => g.rules === "chess" && Boolean(g.pgn)
      );
      if (monthGames.length > 0) {
        collectedRaw.push(...monthGames);
      }
    }

    // Sort newest first and parse up to 100 (or 300 for deepTier) recent games
    collectedRaw.sort((a, b) => b.end_time - a.end_time);

    const maxValidParse = deepTier ? 300 : 100;
    const validGames: Array<{
      game: RawCuratedGame;
      loserResultCode: string;
    }> = [];

    for (const item of collectedRaw) {
      if (validGames.length >= maxValidParse) break;
      if (!item.pgn) continue;

      const isWhite = item.white.username.toLowerCase() === username;
      const isBlack = item.black.username.toLowerCase() === username;
      if (!isWhite && !isBlack) continue;

      const userColor: "white" | "black" = isWhite ? "white" : "black";
      const userSide = isWhite ? item.white : item.black;
      const oppSide = isWhite ? item.black : item.white;

      const parsed = computeGameMetricsFromPgn(item.pgn, userColor);
      if (!parsed) continue;

      const timeClass = normalizeTimeClass(item.time_class);
      const timeControl = item.time_control || "180";
      const timeControlLabel = formatTimeControl(timeControl, timeClass);
      const result = mapChessComResult(userSide.result);
      const loserResult =
        result === "win"
          ? oppSide.result
          : result === "loss"
          ? userSide.result
          : userSide.result;

      const { eco, openingName, openingFamily } = parseOpeningInfo(
        parsed.eco,
        parsed.ecoUrl || item.eco
      );

      const gameId =
        item.uuid ||
        item.url.split("/").filter(Boolean).pop() ||
        `${item.end_time}-${validGames.length}`;

      validGames.push({
        game: {
          id: gameId,
          url: item.url,
          endTime: item.end_time,
          timeClass,
          timeControl,
          timeControlLabel,
          rated: Boolean(item.rated),
          pgn: item.pgn,
          userColor,
          result,
          termination: parseTermination(
            result === "win" ? userSide.result : oppSide.result,
            loserResult
          ),
          userRating: userSide.rating,
          opponent: {
            username: oppSide.username,
            rating: oppSide.rating,
          },
          eco,
          openingName,
          openingFamily,
          buckets: [],
          plyCount: parsed.plyCount,
          peakMaterialAdvantage: parsed.peakMaterialAdvantage,
        },
        loserResultCode: loserResult.toLowerCase(),
      });
    }

    if (validGames.length === 0) {
      return NextResponse.json(
        {
          error: `No recent standard chess games (with at least 6 moves) were found for "${rawProfile.username}".`,
        },
        { status: 422 }
      );
    }

    const recent100 = validGames.map((v) => v.game);

    // Archive summary across recent valid games
    let win = 0;
    let loss = 0;
    let draw = 0;
    const tcCounts = new Map<
      string,
      { label: string; timeClass: TimeClass; count: number }
    >();

    for (const g of recent100) {
      if (g.result === "win") win += 1;
      else if (g.result === "loss") loss += 1;
      else draw += 1;

      const prevTc = tcCounts.get(g.timeControlLabel) ?? {
        label: g.timeControlLabel,
        timeClass: g.timeClass,
        count: 0,
      };
      prevTc.count += 1;
      tcCounts.set(g.timeControlLabel, prevTc);
    }

    const signatureTc =
      Array.from(tcCounts.values()).sort((a, b) => b.count - a.count)[0] ?? {
        label: "Blitz 3+0",
        timeClass: "blitz" as TimeClass,
        count: recent100.length,
      };

    const archiveSummary: ArchiveSummary = {
      totalFetched: recent100.length,
      monthsScanned,
      record: { win, loss, draw },
      favoriteWhiteOpening: computeTopOpening(recent100, "white"),
      favoriteBlackOpening: computeTopOpening(recent100, "black"),
      signatureTimeControl: signatureTc,
    };

    // Curate 16–18 balanced games: Recent (5) + Best Wins (6) + Collapses (6)
    const bucketMap = new Map<string, Set<GameBucket>>();
    const addBucket = (id: string, bucket: GameBucket) => {
      const set = bucketMap.get(id) ?? new Set<GameBucket>();
      set.add(bucket);
      bucketMap.set(id, set);
    };

    const selectedOrder: string[] = [];
    const byId = new Map<string, RawCuratedGame>();
    for (const v of validGames) {
      byId.set(v.game.id, v.game);
    }

    const pushPicked = (id: string, bucket: GameBucket) => {
      addBucket(id, bucket);
      if (!selectedOrder.includes(id)) {
        selectedOrder.push(id);
      }
    };

    const weekCutoff = Math.floor(Date.now() / 1000) - 7 * 86400;
    const weekGames = validGames.filter((v) => v.game.endTime >= weekCutoff);
    const weekIdSet = new Set(weekGames.map((v) => v.game.id));

    const scoreWin = (v: { game: RawCuratedGame; loserResultCode: string }) =>
      v.game.opponent.rating -
      v.game.userRating +
      v.game.opponent.rating * 0.08 +
      (["checkmated", "resigned"].includes(v.loserResultCode) ? 25 : 0);

    const scoreLoss = (v: { game: RawCuratedGame; loserResultCode: string }) =>
      v.game.peakMaterialAdvantage * 45 +
      (v.game.userRating - v.game.opponent.rating) +
      (v.game.plyCount <= 56 ? 60 : 0);

    const winsRanked = [...validGames]
      .filter((v) => v.game.result === "win")
      .sort((a, b) => scoreWin(b) - scoreWin(a));

    const lossesSource = deepTier ? validGames : validGames.slice(0, 55);
    const lossesRanked = [...lossesSource]
      .filter((v) => v.game.result === "loss")
      .sort((a, b) => scoreLoss(b) - scoreLoss(a));

    if (deepTier) {
      // Tag deep buckets across recent / wins / collapses
      for (const v of validGames.slice(0, 12)) {
        addBucket(v.game.id, "recent");
      }
      for (const v of winsRanked.slice(0, 15)) {
        addBucket(v.game.id, "best_win");
      }
      for (const v of lossesRanked.slice(0, 15)) {
        addBucket(v.game.id, "collapse");
      }

      // High-signal first: 10 newest -> 12 best week wins -> 12 biggest week collapses -> all remaining 7-day games (up to 200)
      for (const v of validGames.slice(0, 10)) {
        pushPicked(v.game.id, "recent");
      }
      for (const v of winsRanked.filter((w) => weekIdSet.has(w.game.id)).slice(0, 12)) {
        pushPicked(v.game.id, "best_win");
      }
      for (const v of lossesRanked.filter((l) => weekIdSet.has(l.game.id)).slice(0, 12)) {
        pushPicked(v.game.id, "collapse");
      }
      for (const v of weekGames) {
        if (selectedOrder.length >= 200) break;
        if (!selectedOrder.includes(v.game.id)) {
          selectedOrder.push(v.game.id);
          addBucket(
            v.game.id,
            v.game.result === "win"
              ? "best_win"
              : v.game.result === "loss"
              ? "collapse"
              : "recent"
          );
        }
      }
      const minDeepTarget = Math.min(40, validGames.length);
      for (const v of [...winsRanked, ...lossesRanked, ...validGames]) {
        if (selectedOrder.length >= minDeepTarget) break;
        if (!selectedOrder.includes(v.game.id)) {
          selectedOrder.push(v.game.id);
          addBucket(
            v.game.id,
            v.game.result === "win"
              ? "best_win"
              : v.game.result === "loss"
              ? "collapse"
              : "recent"
          );
        }
      }
    } else {
      // Standard 16–18 balanced games: Recent (5) + Best Wins (6) + Collapses (6)
      for (const v of validGames.slice(0, 5)) {
        pushPicked(v.game.id, "recent");
      }
      for (const v of winsRanked.slice(0, 6)) {
        pushPicked(v.game.id, "best_win");
      }
      for (const v of lossesRanked.slice(0, 6)) {
        pushPicked(v.game.id, "collapse");
      }

      const TARGET_COUNT = Math.min(16, validGames.length);
      for (const v of [...winsRanked, ...lossesRanked, ...validGames]) {
        if (selectedOrder.length >= TARGET_COUNT) break;
        if (!selectedOrder.includes(v.game.id)) {
          selectedOrder.push(v.game.id);
          addBucket(
            v.game.id,
            v.game.result === "win"
              ? "best_win"
              : v.game.result === "loss"
              ? "collapse"
              : "recent"
          );
        }
      }
    }

    const curatedGames: RawCuratedGame[] = selectedOrder
      .slice(0, deepTier ? 200 : 18)
      .map((id) => {
        const g = byId.get(id)!;
        return {
          ...g,
          buckets: Array.from(bucketMap.get(id) ?? ["recent"]),
        };
      });

    const ratings: ChessProfile["ratings"] = {};
    const mapStat = (
      s?: {
        last?: { rating: number };
        best?: { rating: number };
        record?: { win: number; loss: number; draw: number };
      }
    ) =>
      s?.last?.rating
        ? {
            current: s.last.rating,
            best: s.best?.rating,
            win: s.record?.win ?? 0,
            loss: s.record?.loss ?? 0,
            draw: s.record?.draw ?? 0,
          }
        : undefined;

    if (rawStats) {
      const rapid = mapStat(rawStats.chess_rapid);
      const blitz = mapStat(rawStats.chess_blitz);
      const bullet = mapStat(rawStats.chess_bullet);
      const daily = mapStat(rawStats.chess_daily);
      if (rapid) ratings.rapid = rapid;
      if (blitz) ratings.blitz = blitz;
      if (bullet) ratings.bullet = bullet;
      if (daily) ratings.daily = daily;
    }

    const countryMatch = rawProfile.country?.match(/\/country\/([A-Z]{2})$/i);

    const profile: ChessProfile = {
      username: rawProfile.username,
      displayName: rawProfile.name?.trim() || rawProfile.username,
      avatarUrl: rawProfile.avatar ?? null,
      title: rawProfile.title,
      countryCode: countryMatch?.[1]?.toUpperCase(),
      url: rawProfile.url,
      ratings,
    };

    const payload: ChessComApiResponse = {
      profile,
      archiveSummary,
      games: curatedGames,
      isDeepTier: deepTier,
      isPremium: deepTier,
      weekGamesCount: weekGames.length,
    };

    return NextResponse.json(payload);
  } catch (err) {
    if (err instanceof HttpStatusError) {
      if (err.status === 404) {
        return NextResponse.json(
          { error: `Player "${rawUsername}" was not found on Chess.com.` },
          { status: 404 }
        );
      }
      if (err.status === 429) {
        return NextResponse.json(
          {
            error:
              "Chess.com public API rate limit reached. Please wait a few seconds and try again.",
          },
          { status: 429 }
        );
      }
    }

    return NextResponse.json(
      {
        error:
          "Could not fetch games from Chess.com right now. Check the username or try again shortly.",
      },
      { status: 502 }
    );
  }
}
