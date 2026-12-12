/**
 * Validates post-authentication redirect paths to prevent open-redirect attacks.
 * Only relative same-origin paths starting with a single `/` are permitted.
 */
export function sanitizeRedirectPath(
  candidate: string | null | undefined,
  fallback = "/"
): string {
  if (!candidate) return fallback;
  const trimmed = candidate.trim();
  if (!trimmed.startsWith("/")) return fallback;
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\")) return fallback;
  if (/[\r\n]/.test(trimmed)) return fallback;

  // Prevent redirect loops back into auth screens
  const pathOnly = trimmed.split("?")[0] ?? "";
  if (pathOnly === "/login" || pathOnly === "/register") {
    return fallback;
  }

  return trimmed;
}
