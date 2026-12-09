"use client";

import React from "react";
import { motion } from "framer-motion";
import { cpToWinProb } from "@/lib/analysis";
import { formatEval } from "@/lib/tactics";

interface EvalBarProps {
  cp: number;
  mateIn: number | null;
  orientation: "white" | "black";
  className?: string;
}

export function EvalBar({
  cp,
  mateIn,
  orientation,
  className = "",
}: EvalBarProps) {
  const whiteWinPct = cpToWinProb(cp, mateIn);
  const bottomPct =
    orientation === "white" ? whiteWinPct : 100 - whiteWinPct;

  const isWhiteAdvantage = mateIn !== null ? mateIn > 0 : cp >= 0;
  const label = formatEval(cp, mateIn);

  const bottomBg =
    orientation === "white"
      ? "bg-gradient-to-t from-slate-100 via-white to-cyan-100"
      : "bg-gradient-to-t from-slate-900 via-slate-800 to-slate-700";

  const topBg =
    orientation === "white" ? "bg-[#111524]" : "bg-[#dbe4f2]";

  return (
    <div
      className={`relative flex w-7 shrink-0 flex-col overflow-hidden rounded-xl border border-white/15 shadow-inner ${topBg} ${className}`}
      aria-label={`Engine evaluation ${label}`}
    >
      <motion.div
        className={`mt-auto w-full ${bottomBg}`}
        initial={false}
        animate={{ height: `${Math.max(4, Math.min(96, bottomPct))}%` }}
        transition={{ type: "spring", stiffness: 160, damping: 24 }}
      />

      <span
        className={`pointer-events-none absolute left-0 right-0 text-center font-mono text-[10px] font-bold leading-none ${
          isWhiteAdvantage === (orientation === "white")
            ? orientation === "white"
              ? "bottom-1.5 text-slate-900"
              : "bottom-1.5 text-slate-100"
            : orientation === "white"
            ? "top-1.5 text-slate-200"
            : "top-1.5 text-slate-900"
        }`}
      >
        {label}
      </span>
    </div>
  );
}
