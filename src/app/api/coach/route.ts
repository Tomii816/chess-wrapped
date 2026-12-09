import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import OpenAI from "openai";
import {
  generateHeuristicMoveExplanation,
  generateHeuristicReport,
} from "@/lib/heuristic-coach";
import { describeMoveMotifs, formatEval, pvUciToSan, uciToSan } from "@/lib/tactics";
import type {
  ChessProfile,
  CoachingReport,
  EvalResult,
  MoveExplanation,
  PersonaAccent,
  WrappedStats,
} from "@/types/chess";

const VALID_ACCENTS = new Set<PersonaAccent>([
  "violet-cyan",
  "emerald-teal",
  "amber-rose",
  "indigo-fuchsia",
]);

function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)```$/i);
  return match ? match[1].trim() : trimmed;
}

function validateReportShape(
  obj: unknown,
  provider: "gemini" | "openai",
  fallbackAccent: PersonaAccent,
  expectedCount = 3
): CoachingReport | null {
  if (!obj || typeof obj !== "object") return null;
  const r = obj as Record<string, unknown>;

  if (
    typeof r.personaTitle !== "string" ||
    !r.personaTitle.trim() ||
    typeof r.personaTagline !== "string" ||
    !r.personaTagline.trim() ||
    typeof r.coachNote !== "string" ||
    !r.coachNote.trim()
  ) {
    return null;
  }

  const parseCards = (arr: unknown, key1: string, key2: string, key3: string) => {
    if (!Array.isArray(arr) || arr.length < expectedCount) return null;
    const out = [];
    for (const item of arr.slice(0, expectedCount)) {
      if (!item || typeof item !== "object") return null;
      const rec = item as Record<string, unknown>;
      if (
        typeof rec[key1] !== "string" ||
        !String(rec[key1]).trim() ||
        typeof rec[key2] !== "string" ||
        !String(rec[key2]).trim() ||
        typeof rec[key3] !== "string" ||
        !String(rec[key3]).trim()
      ) {
        return null;
      }
      out.push({
        [key1]: String(rec[key1]).trim(),
        [key2]: String(rec[key2]).trim(),
        [key3]: String(rec[key3]).trim(),
      });
    }
    return out;
  };

  const strengths = parseCards(
    r.strengths,
    "title",
    "detail",
    "metric"
  ) as CoachingReport["strengths"] | null;
  const leaks = parseCards(
    r.leaks,
    "title",
    "detail",
    "metric"
  ) as CoachingReport["leaks"] | null;
  const gameplan = parseCards(
    r.gameplan,
    "focus",
    "drill",
    "timeframe"
  ) as CoachingReport["gameplan"] | null;

  if (!strengths || !leaks || !gameplan) return null;

  const accent =
    typeof r.personaAccent === "string" &&
    VALID_ACCENTS.has(r.personaAccent as PersonaAccent)
      ? (r.personaAccent as PersonaAccent)
      : fallbackAccent;

  const deepVerdict =
    typeof r.deepVerdict === "string" && r.deepVerdict.trim()
      ? r.deepVerdict.trim()
      : undefined;

  return {
    provider,
    personaTitle: r.personaTitle.trim(),
    personaTagline: r.personaTagline.trim(),
    personaAccent: accent,
    strengths,
    leaks,
    gameplan,
    coachNote: r.coachNote.trim(),
    ...(deepVerdict ? { deepVerdict } : {}),
  };
}

function validateExplanationShape(
  obj: unknown,
  provider: "gemini" | "openai"
): MoveExplanation | null {
  if (!obj || typeof obj !== "object") return null;
  const e = obj as Record<string, unknown>;
  if (
    typeof e.headline !== "string" ||
    !e.headline.trim() ||
    typeof e.whyBestWorks !== "string" ||
    !e.whyBestWorks.trim() ||
    typeof e.comparison !== "string" ||
    !e.comparison.trim() ||
    typeof e.keyTakeaway !== "string" ||
    !e.keyTakeaway.trim()
  ) {
    return null;
  }

  return {
    provider,
    headline: e.headline.trim(),
    whyBestWorks: e.whyBestWorks.trim(),
    comparison: e.comparison.trim(),
    keyTakeaway: e.keyTakeaway.trim(),
  };
}

async function callModelJson(prompt: string): Promise<{
  provider: "gemini" | "openai";
  json: unknown;
} | null> {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const openaiKey = process.env.OPENAI_API_KEY?.trim();

  if (geminiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey: geminiKey });
      const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
      const result = await Promise.race([
        ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            responseMimeType: "application/json",
            temperature: 0.6,
          },
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("Gemini timeout")), 12000)
        ),
      ]);

      const text = result.text;
      if (text) {
        return {
          provider: "gemini",
          json: JSON.parse(stripMarkdownFences(text)),
        };
      }
    } catch {
      // Fall through cleanly to OpenAI or heuristic fallback
    }
  }

  if (openaiKey) {
    try {
      const client = new OpenAI({ apiKey: openaiKey });
      const model = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";
      const completion = await Promise.race([
        client.chat.completions.create({
          model,
          response_format: { type: "json_object" },
          temperature: 0.6,
          messages: [
            {
              role: "system",
              content:
                "You are an insightful, encouraging, conversational chess coach creating Spotify-Wrapped style insights. Always return strictly valid JSON matching the requested schema.",
            },
            { role: "user", content: prompt },
          ],
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("OpenAI timeout")), 12000)
        ),
      ]);

      const text = completion.choices[0]?.message?.content;
      if (text) {
        return {
          provider: "openai",
          json: JSON.parse(stripMarkdownFences(text)),
        };
      }
    } catch {
      // Fall through cleanly to heuristic fallback
    }
  }

  return null;
}

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const mode = body.mode;

  if (mode === "summary") {
    const username = String(body.username || "Player");
    const profile = body.profile as ChessProfile | undefined;
    const stats = body.stats as WrappedStats | undefined;

    if (!profile || !stats) {
      return NextResponse.json(
        { error: "Missing profile or stats for summary coaching" },
        { status: 400 }
      );
    }

    const deepTier = Boolean(
      body.deepTier || (stats.isDeepTier && stats.deepInsights)
    );
    const expectedCount = deepTier ? 5 : 3;
    const fallback = generateHeuristicReport({ username, profile, stats });

    const deepSummaryBlock =
      deepTier && stats.deepInsights
        ? {
            windowLabel: stats.deepInsights.windowLabel,
            whiteColorStats: stats.deepInsights.whiteColorStats,
            blackColorStats: stats.deepInsights.blackColorStats,
            topWhiteOpenings: stats.deepInsights.whiteOpenings.slice(0, 3),
            topBlackOpenings: stats.deepInsights.blackOpenings.slice(0, 3),
            winStreakBest: stats.deepInsights.winStreakBest,
            lossStreakWorst: stats.deepInsights.lossStreakWorst,
            tiltIndicator: stats.deepInsights.tiltIndicator,
            conversionRate: stats.deepInsights.conversionRate,
            survivalRate: stats.deepInsights.survivalRate,
            terminationBreakdown: stats.deepInsights.terminationBreakdown,
            timeOfDayPerformance: stats.deepInsights.timeOfDayPerformance,
            topRivals: stats.deepInsights.topRivals.slice(0, 3),
          }
        : undefined;

    const prompt = `Generate a punchy, Spotify-Wrapped style personalized chess playstyle card JSON for Chess.com player "${username}".
Use ONLY the factual metrics below (do not invent openings, scores, or opponents):
${JSON.stringify({
  username,
  topRating: stats.topRating,
  scannedCount: stats.scannedCount,
  scannedRecord: stats.scannedRecord,
  overallAccuracy: stats.overallAccuracy,
  avgCpl: stats.avgCpl,
  openingAccuracy: stats.openingAccuracy,
  middlegameAccuracy: stats.middlegameAccuracy,
  endgameAccuracy: stats.endgameAccuracy,
  lowClockAccuracy: stats.lowClockAccuracy,
  aggressionIndex: stats.aggressionIndex,
  clutchRating: stats.clutchRating,
  comebackCount: stats.comebackCount,
  favoriteWhiteOpening: stats.favoriteWhiteOpening,
  favoriteBlackOpening: stats.favoriteBlackOpening,
  signatureTimeControl: stats.signatureTimeControl,
  counts: stats.counts,
  bestWinSummary: stats.bestWinSummary,
  biggestBlunderSummary: stats.biggestBlunderSummary,
  suggestedPersona: stats.baselinePersona.title,
  ...(deepSummaryBlock ? { deepInsights: deepSummaryBlock } : {}),
})}

Return strictly valid JSON with this exact shape:
{
  "personaTitle": "Catchy 2-4 word title like The Chaos Tactician or The Endgame Boa",
  "personaTagline": "1 punchy sentence (max 18 words)",
  "personaAccent": "one of: violet-cyan | emerald-teal | amber-rose | indigo-fuchsia",
  "strengths": [
    { "title": "3-5 words", "detail": "1-2 concise data-backed sentences", "metric": "short pill e.g. 84.2% Opening" }
  ],
  "leaks": [
    { "title": "3-5 words", "detail": "1-2 concise actionable sentences", "metric": "short pill e.g. 4 blunders" }
  ],
  "gameplan": [
    { "focus": "3-5 words", "drill": "Concrete training habit", "timeframe": "e.g. 10 mins daily" }
  ],
  "coachNote": "2 warm conversational sentences addressing the player directly."${
    deepTier
      ? ',\n  "deepVerdict": "2-3 sentence executive scouting brief citing White vs Black split, conversion/survival, tilt verdict, and top rival if present."'
      : ""
  }
}
Ensure strengths, leaks, and gameplan each contain EXACTLY ${expectedCount} items.`;

    const modelRes = await callModelJson(prompt);
    if (modelRes) {
      const parsed = validateReportShape(
        modelRes.json,
        modelRes.provider,
        stats.baselinePersona.accent,
        expectedCount
      );
      if (parsed) {
        return NextResponse.json(parsed);
      }
    }

    return NextResponse.json(fallback);
  }

  if (mode === "explain-move") {
    const fen = String(body.fen || "");
    const userColor = body.userColor === "black" ? "black" : "white";
    const kind = body.kind === "brilliance" ? "brilliance" : "rewrite";
    const bestMoveUci = String(body.bestMoveUci || "");
    const playedMoveUci = String(body.playedMoveUci || "");
    const attemptedMoveUci = body.attemptedMoveUci
      ? String(body.attemptedMoveUci)
      : undefined;
    const pvUci = Array.isArray(body.pvUci)
      ? body.pvUci.map(String)
      : [bestMoveUci];
    const evalBefore = body.evalBefore as EvalResult | undefined;
    const evalAfterBest = body.evalAfterBest as EvalResult | undefined;
    const evalAfterPlayed = body.evalAfterPlayed as EvalResult | undefined;
    const evalAfterAttempt = body.evalAfterAttempt as EvalResult | undefined;
    const opponentName = body.opponentName
      ? String(body.opponentName)
      : undefined;
    const isBrilliant = Boolean(body.isBrilliant);
    const sacrificeLabel = body.sacrificeLabel
      ? String(body.sacrificeLabel)
      : undefined;
    const refutationSan = body.refutationSan
      ? String(body.refutationSan)
      : undefined;

    if (!fen || !bestMoveUci || !playedMoveUci || !evalBefore || !evalAfterPlayed) {
      return NextResponse.json(
        { error: "Missing required position fields for move explanation" },
        { status: 400 }
      );
    }

    const fallback = generateHeuristicMoveExplanation({
      fen,
      userColor,
      kind,
      bestMoveUci,
      playedMoveUci,
      attemptedMoveUci,
      pvUci,
      evalBefore,
      evalAfterBest: evalAfterBest ?? evalBefore,
      evalAfterPlayed,
      evalAfterAttempt,
      opponentName,
      isBrilliant,
      sacrificeLabel,
      refutationSan,
    });

    const bestSan = uciToSan(fen, bestMoveUci);
    const playedSan = uciToSan(fen, playedMoveUci);
    const attemptSan = attemptedMoveUci ? uciToSan(fen, attemptedMoveUci) : null;
    const motifs = describeMoveMotifs(fen, bestMoveUci);
    const pvSan = pvUciToSan(fen, pvUci, 4).join(" ");

    const prompt = `Explain this chess puzzle moment in plain, sharp coaching English. Return strictly valid JSON.
Context:
- Side to move: ${userColor}
- Mode: ${
      isBrilliant
        ? `LIFETIME !! BRILLIANT MOVE (${sacrificeLabel ?? "Tactical Sacrifice"}) played by the user`
        : kind === "brilliance"
        ? "Player found this strong move in their game"
        : "Player missed this best move in their game"
    }
- FEN: ${fen}
- Best Move: ${bestSan} (${bestMoveUci})
- Move Played in Game: ${playedSan} (${playedMoveUci})
- User Attempted Move Now: ${attemptSan ?? "none"}
- Engine Line (SAN): ${pvSan}${
      refutationSan ? `\n- If Sacrifice Accepted (Engine Line): ${refutationSan}` : ""
    }
- Eval Before: ${formatEval(evalBefore.cp, evalBefore.mateIn)}
- Eval After Game Move: ${formatEval(evalAfterPlayed.cp, evalAfterPlayed.mateIn)}
- Move Motifs: ${JSON.stringify(motifs)}
- Opponent: ${opponentName ?? "Opponent"}

Return JSON:
{
  "headline": "Short punchy 5-8 word headline",
  "whyBestWorks": "2 clear sentences explaining why ${bestSan} works (what threat it creates or stops).",
  "comparison": "1-2 sentences comparing ${bestSan} against ${playedSan}${attemptSan && attemptSan !== bestSan ? ` and ${attemptSan}` : ""}.",
  "keyTakeaway": "1 concise tactical/positional rule of thumb."
}`;

    const modelRes = await callModelJson(prompt);
    if (modelRes) {
      const parsed = validateExplanationShape(modelRes.json, modelRes.provider);
      if (parsed) {
        return NextResponse.json(parsed);
      }
    }

    return NextResponse.json(fallback);
  }

  return NextResponse.json({ error: "Unsupported coach mode" }, { status: 400 });
}
