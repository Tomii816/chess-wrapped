const EXTENDED_PROFILES = new Set(["tomiiidk", "fechulini"]);

export function isExtendedProfile(username: string | null | undefined): boolean {
  if (!username) return false;
  return EXTENDED_PROFILES.has(username.trim().toLowerCase());
}

export const isPremiumProfile = isExtendedProfile;

