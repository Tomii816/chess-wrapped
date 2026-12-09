"use client";

import { Chess } from "chess.js";
import type { EngineLine, EvalResult } from "@/types/chess";

const ENGINE_URL =
  "/engine/stockfish-19-lite-single.js#/engine/stockfish-19-lite-single.wasm";

export interface EvaluateOptions {
  depth: number;
  movetime?: number;
  multiPv?: number;
  signal?: AbortSignal;
}

function createAbortError(): Error {
  const err = new Error("Engine evaluation aborted");
  err.name = "AbortError";
  return err;
}

function mateToCp(whiteRelativeMate: number): number {
  const sign = whiteRelativeMate >= 0 ? 1 : -1;
  return sign * Math.max(8500, 10000 - Math.abs(whiteRelativeMate) * 50);
}

export function checkTerminalPosition(fen: string): EvalResult | null {
  try {
    const chess = new Chess(fen);
    if (!chess.isGameOver()) return null;

    if (chess.isCheckmate()) {
      const loser = chess.turn();
      const whiteWon = loser === "b";
      const cp = whiteWon ? 10000 : -10000;
      return {
        cp,
        mateIn: 0,
        depth: 99,
        bestMoveUci: null,
        lines: [
          {
            multipv: 1,
            cp,
            mateIn: 0,
            pvUci: [],
            depth: 99,
          },
        ],
      };
    }

    // Stalemate / insufficient / 50-move / threefold draw
    return {
      cp: 0,
      mateIn: null,
      depth: 99,
      bestMoveUci: null,
      lines: [
        {
          multipv: 1,
          cp: 0,
          mateIn: null,
          pvUci: [],
          depth: 99,
        },
      ],
    };
  } catch {
    return null;
  }
}

class StockfishWorkerSlot {
  private worker: Worker | null = null;
  private readyPromise: Promise<void> | null = null;
  private busy = false;
  private currentMultiPv = 1;
  private listeners = new Set<(line: string) => void>();
  private terminated = false;

  private ensureWorker(): Promise<void> {
    if (this.terminated) {
      this.terminated = false;
    }
    if (this.readyPromise) return this.readyPromise;

    this.readyPromise = new Promise<void>((resolve, reject) => {
      if (typeof Worker === "undefined") {
        reject(new Error("Web Workers are not supported in this browser."));
        return;
      }

      const worker = new Worker(ENGINE_URL);
      this.worker = worker;

      let gotUciOk = false;
      const initTimeout = setTimeout(() => {
        if (!gotUciOk) {
          cleanup();
          reject(new Error("Stockfish WASM worker timed out during UCI init."));
        }
      }, 20000);

      const onMsg = (ev: MessageEvent<unknown>) => {
        const line = typeof ev.data === "string" ? ev.data : String(ev.data ?? "");
        if (!gotUciOk && line === "uciok") {
          gotUciOk = true;
          worker.postMessage("setoption name Hash value 16");
          worker.postMessage("setoption name Threads value 1");
          worker.postMessage("isready");
          return;
        }
        if (gotUciOk && line === "readyok") {
          cleanup();
          resolve();
          return;
        }
      };

      const onErr = (err: ErrorEvent) => {
        cleanup();
        reject(new Error(err.message || "Failed to start Stockfish worker."));
      };

      const cleanup = () => {
        clearTimeout(initTimeout);
        worker.removeEventListener("message", onMsg);
        worker.removeEventListener("error", onErr);
      };

      worker.addEventListener("message", onMsg);
      worker.addEventListener("error", onErr);
      worker.addEventListener("message", (ev: MessageEvent<unknown>) => {
        const text = typeof ev.data === "string" ? ev.data : String(ev.data ?? "");
        for (const fn of this.listeners) {
          fn(text);
        }
      });

      worker.postMessage("uci");
    });

    return this.readyPromise;
  }

  isBusy(): boolean {
    return this.busy;
  }

  private fenceReady(worker: Worker, timeoutMs = 4000): Promise<void> {
    return new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.listeners.delete(onLine);
          resolve();
        }
      }, timeoutMs);

      const onLine = (line: string) => {
        if (line === "readyok" && !settled) {
          settled = true;
          clearTimeout(timer);
          this.listeners.delete(onLine);
          resolve();
        }
      };

      this.listeners.add(onLine);
      worker.postMessage("isready");
    });
  }

  async evaluate(fen: string, options: EvaluateOptions): Promise<EvalResult> {
    if (options.signal?.aborted) {
      throw createAbortError();
    }

    this.busy = true;
    try {
      await this.ensureWorker();
      if (options.signal?.aborted) {
        throw createAbortError();
      }
      const worker = this.worker;
      if (!worker || this.terminated) {
        throw createAbortError();
      }

      const multiPv = Math.max(1, Math.min(3, options.multiPv ?? 1));
      if (multiPv !== this.currentMultiPv) {
        worker.postMessage(`setoption name MultiPV value ${multiPv}`);
        this.currentMultiPv = multiPv;
      }

      // Fence before starting search so previous stopped search output cannot bleed in
      await this.fenceReady(worker);
      if (options.signal?.aborted || this.terminated) {
        throw createAbortError();
      }

      const sideToMove = fen.split(" ")[1] === "b" ? "b" : "w";
      const sign = sideToMove === "b" ? -1 : 1;

      return await new Promise<EvalResult>((resolve, reject) => {
        const linesBySlot = new Map<number, EngineLine>();
        let bestMoveFromEngine: string | null = null;
        let finished = false;

        const maxDuration = Math.max(1200, (options.movetime ?? 400) + 3000);
        const safetyTimer = setTimeout(() => {
          if (!finished) {
            worker.postMessage("stop");
          }
        }, maxDuration);

        const cleanup = () => {
          clearTimeout(safetyTimer);
          this.listeners.delete(onLine);
          options.signal?.removeEventListener("abort", onAbort);
        };

        const finalize = () => {
          if (finished) return;
          finished = true;
          cleanup();

          const rawSortedLines = Array.from(linesBySlot.values()).sort(
            (a, b) => a.multipv - b.multipv
          );
          const seenFirstMove = new Set<string>();
          const sortedLines: EngineLine[] = [];
          for (const line of rawSortedLines) {
            const firstMove = line.pvUci[0] || "";
            if (firstMove && seenFirstMove.has(firstMove)) continue;
            if (firstMove) seenFirstMove.add(firstMove);
            sortedLines.push(line);
          }
          const top = sortedLines[0];
          resolve({
            cp: top?.cp ?? 0,
            mateIn: top?.mateIn ?? null,
            depth: top?.depth ?? options.depth,
            bestMoveUci:
              bestMoveFromEngine && bestMoveFromEngine !== "(none)"
                ? bestMoveFromEngine
                : top?.pvUci[0] ?? null,
            lines: sortedLines,
          });
        };

        const onAbort = () => {
          if (finished) return;
          finished = true;
          cleanup();
          try {
            worker.postMessage("stop");
          } catch {
            // Worker already closed
          }
          reject(createAbortError());
        };

        const onLine = (raw: string) => {
          if (finished) return;

          if (raw.startsWith("info ")) {
            // Skip bound-only lines if we already have an exact score at same/higher depth
            const depthMatch = raw.match(/\bdepth (\d+)\b/);
            const scoreMatch = raw.match(/\bscore (cp|mate) (-?\d+)\b/);
            if (!depthMatch || !scoreMatch) return;

            const depth = Number(depthMatch[1]);
            const scoreType = scoreMatch[1];
            const rawVal = Number(scoreMatch[2]);
            const multipvMatch = raw.match(/\bmultipv (\d+)\b/);
            const multipv = multipvMatch ? Number(multipvMatch[1]) : 1;
            const isBound =
              raw.includes(" lowerbound") || raw.includes(" upperbound");

            const existing = linesBySlot.get(multipv);
            if (isBound && existing && existing.depth >= depth) {
              return;
            }
            if (existing && existing.depth > depth) {
              return;
            }

            const pvMatch = raw.match(/\bpv (.+)$/);
            const pvUci = pvMatch
              ? pvMatch[1]
                  .trim()
                  .split(/\s+/)
                  .filter((m) => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m))
              : existing?.pvUci ?? [];

            let cp = 0;
            let mateIn: number | null = null;
            if (scoreType === "mate") {
              mateIn = rawVal * sign;
              cp = mateToCp(mateIn);
            } else {
              cp = rawVal * sign;
            }

            linesBySlot.set(multipv, {
              multipv,
              cp,
              mateIn,
              pvUci,
              depth,
            });
            return;
          }

          if (raw.startsWith("bestmove ")) {
            const parts = raw.split(/\s+/);
            bestMoveFromEngine = parts[1] ?? null;
            finalize();
          }
        };

        options.signal?.addEventListener("abort", onAbort, { once: true });
        this.listeners.add(onLine);

        worker.postMessage(`position fen ${fen}`);
        if (options.movetime && options.movetime > 0) {
          worker.postMessage(
            `go depth ${options.depth} movetime ${options.movetime}`
          );
        } else {
          worker.postMessage(`go depth ${options.depth}`);
        }
      });
    } finally {
      this.busy = false;
    }
  }

  terminate() {
    this.terminated = true;
    this.listeners.clear();
    if (this.worker) {
      try {
        this.worker.postMessage("quit");
      } catch {
        // Ignore
      }
      this.worker.terminate();
      this.worker = null;
    }
    this.readyPromise = null;
    this.busy = false;
    this.currentMultiPv = 1;
  }
}

export class StockfishPool {
  private slots: StockfishWorkerSlot[] = [];
  private queue: Array<{
    fen: string;
    options: EvaluateOptions;
    resolve: (res: EvalResult) => void;
    reject: (err: unknown) => void;
  }> = [];
  private terminated = false;

  constructor(poolSize?: number) {
    const defaultSize =
      typeof navigator !== "undefined"
        ? Math.min(
            4,
            Math.max(2, Math.floor((navigator.hardwareConcurrency || 4) / 2))
          )
        : 2;
    const count = Math.max(1, poolSize ?? defaultSize);
    for (let i = 0; i < count; i++) {
      this.slots.push(new StockfishWorkerSlot());
    }
  }

  evaluatePosition(
    fen: string,
    options: EvaluateOptions
  ): Promise<EvalResult> {
    if (options.signal?.aborted || this.terminated) {
      return Promise.reject(createAbortError());
    }

    const terminal = checkTerminalPosition(fen);
    if (terminal) {
      return Promise.resolve(terminal);
    }

    return new Promise<EvalResult>((resolve, reject) => {
      if (options.signal?.aborted) {
        reject(createAbortError());
        return;
      }

      const item = { fen, options, resolve, reject };
      this.queue.push(item);

      options.signal?.addEventListener(
        "abort",
        () => {
          const idx = this.queue.indexOf(item);
          if (idx !== -1) {
            this.queue.splice(idx, 1);
            reject(createAbortError());
          }
        },
        { once: true }
      );

      this.pump();
    });
  }

  private pump() {
    if (this.terminated || this.queue.length === 0) return;

    for (const slot of this.slots) {
      if (this.queue.length === 0) break;
      if (slot.isBusy()) continue;

      const job = this.queue.shift();
      if (!job) break;
      if (job.options.signal?.aborted) {
        job.reject(createAbortError());
        continue;
      }

      slot
        .evaluate(job.fen, job.options)
        .then((res) => job.resolve(res))
        .catch((err) => job.reject(err))
        .finally(() => {
          this.pump();
        });
    }
  }

  terminateAll() {
    this.terminated = true;
    while (this.queue.length > 0) {
      const job = this.queue.shift();
      job?.reject(createAbortError());
    }
    for (const slot of this.slots) {
      slot.terminate();
    }
  }
}
