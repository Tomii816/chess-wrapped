"use client";

import React, { useState } from "react";

interface PlayerAvatarProps {
  avatarUrl: string | null;
  username: string;
  sizeClass?: string;
  className?: string;
}

export function PlayerAvatar({
  avatarUrl,
  username,
  sizeClass = "h-14 w-14",
  className = "",
}: PlayerAvatarProps) {
  const [failed, setFailed] = useState(false);
  const proxiedSrc =
    avatarUrl && !failed
      ? `/api/avatar?url=${encodeURIComponent(avatarUrl)}`
      : null;

  const initials = (username || "CW").slice(0, 2).toUpperCase();

  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-2xl border border-white/20 bg-gradient-to-br from-violet-500/40 via-indigo-600/40 to-cyan-500/40 flex items-center justify-center font-display font-bold text-white shadow-lg ${sizeClass} ${className}`}
    >
      {proxiedSrc ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={proxiedSrc}
          alt={`${username} avatar`}
          crossOrigin="anonymous"
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="tracking-wider text-sm">{initials}</span>
      )}
    </div>
  );
}
