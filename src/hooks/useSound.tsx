"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { chessAudio } from "@/lib/sound";

const STORAGE_KEY = "chess-wrapped-muted";

interface SoundContextValue {
  muted: boolean;
  toggleMute: () => void;
  setMuted: (muted: boolean) => void;
  playMove: () => void;
  playCapture: () => void;
  playCastle: () => void;
  playCheck: () => void;
  playCorrect: () => void;
  playBrilliant: () => void;
  playWrong: () => void;
  playReveal: () => void;
  playSelect: () => void;
  playMoveFromFlags: (san: string, flags: string) => void;
}

const SoundContext = createContext<SoundContextValue | null>(null);

export function SoundProvider({ children }: { children: React.ReactNode }) {
  const [muted, setMutedState] = useState<boolean>(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "true") {
        setMutedState(true);
        chessAudio.setMuted(true);
      }
    } catch {
      // Ignore storage access restrictions
    }
  }, []);

  const setMuted = useCallback((next: boolean) => {
    setMutedState(next);
    chessAudio.setMuted(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, String(next));
    } catch {
      // Ignore storage access restrictions
    }
  }, []);

  const toggleMute = useCallback(() => {
    setMuted(!muted);
    if (muted) {
      // Unmuted: play subtle confirmation tick
      chessAudio.setMuted(false);
      chessAudio.playSelect();
    }
  }, [muted, setMuted]);

  const value = useMemo<SoundContextValue>(
    () => ({
      muted,
      toggleMute,
      setMuted,
      playMove: () => chessAudio.playMove(),
      playCapture: () => chessAudio.playCapture(),
      playCastle: () => chessAudio.playCastle(),
      playCheck: () => chessAudio.playCheck(),
      playCorrect: () => chessAudio.playCorrect(),
      playBrilliant: () => chessAudio.playBrilliant(),
      playWrong: () => chessAudio.playWrong(),
      playReveal: () => chessAudio.playReveal(),
      playSelect: () => chessAudio.playSelect(),
      playMoveFromFlags: (san: string, flags: string) =>
        chessAudio.playMoveFromFlags(san, flags),
    }),
    [muted, setMuted, toggleMute]
  );

  return (
    <SoundContext.Provider value={value}>{children}</SoundContext.Provider>
  );
}

export function useSound(): SoundContextValue {
  const ctx = useContext(SoundContext);
  if (!ctx) {
    throw new Error("useSound must be used inside a SoundProvider");
  }
  return ctx;
}
