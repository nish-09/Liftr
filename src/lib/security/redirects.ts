const DEFAULT_INTERNAL_PATH = "/overview";

/**
 * Validates and normalizes internal redirect targets to prevent open redirects,
 * protocol-relative redirects (`//evil.com`), backslash tricks (`/\evil.com`),
 * and control-character bypasses.
 */
export function sanitizeInternalRedirectPath(
  rawNext: string | null | undefined,
  fallback: string = DEFAULT_INTERNAL_PATH
): string {
  if (!rawNext || typeof rawNext !== "string") return fallback;

  const trimmed = rawNext.trim();
  if (!trimmed.startsWith("/")) return fallback;
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\")) return fallback;
  if (/[\r\n\t\0\\]/.test(trimmed)) return fallback;

  try {
    const sentinelOrigin = "https://liftr.invalid";
    const parsed = new URL(trimmed, sentinelOrigin);
    if (parsed.origin !== sentinelOrigin) return fallback;
    if (!parsed.pathname.startsWith("/") || parsed.pathname.startsWith("//")) {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

/**
 * Extracts a normalized host (`hostname:port`) from an app URL env var, returning null if invalid.
 */
export function parseSafeHostFromUrl(rawUrl: string | undefined): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    return parsed.host.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Normalizes auth error messages to prevent account enumeration and backend string leakage
 * while preserving helpful rate-limit and password-policy feedback.
 */
export function normalizeAuthErrorMessage(
  flow: "signin" | "signup" | "reset_password",
  err: { message?: string; status?: number } | null | undefined
): string {
  const msg = (err?.message || "").toLowerCase();
  if (err?.status === 429 || msg.includes("rate limit") || msg.includes("too many requests")) {
    return "Too many attempts. Please wait a few minutes before trying again.";
  }

  if (flow === "signin") {
    return "Unable to sign in with those credentials. Please check your email and password or verify your email link.";
  }

  if (flow === "signup") {
    if (msg.includes("password")) {
      return "Password does not meet security requirements (6 to 128 characters).";
    }
    if (msg.includes("invalid") && msg.includes("email")) {
      return "Please enter a valid email address.";
    }
    // Never reveal "User already registered"
    return "Unable to complete registration. Please check your details or sign in if you already have an account.";
  }

  if (msg.includes("same password") || msg.includes("different from the old password")) {
    return "Please choose a new password that differs from your current password.";
  }
  if (msg.includes("password")) {
    return "Password must be between 6 and 128 characters.";
  }
  return "Unable to update password. Please request a fresh recovery link.";
}
