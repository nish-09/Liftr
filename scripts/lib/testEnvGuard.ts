import * as dotenv from "dotenv";
import * as fs from "node:fs";
import * as path from "node:path";

const ALLOWED_LOCAL_HOSTS = new Set(["127.0.0.1", "localhost"]);
const BLOCKED_PUBLIC_EMAIL_DOMAINS = [
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "icloud.com",
  "proton.me",
  "protonmail.com",
];

function extractHostname(urlString: string): string {
  try {
    return new URL(urlString).hostname.toLowerCase();
  } catch {
    return "";
  }
}

/**
 * Loads ONLY `.env.test.local` and strictly enforces that automated tests
 * run ONLY against a local Supabase environment (127.0.0.1 / localhost).
 * Fails closed if any production Supabase or database URL is detected.
 */
export function loadAndAssertLocalTestEnv(): {
  supabaseUrl: string;
  anonKey: string;
  serviceRoleKey: string;
  databaseUrl: string;
  inbucketUrl: string;
} {
  const testEnvPath = path.resolve(process.cwd(), ".env.test.local");
  if (!fs.existsSync(testEnvPath)) {
    throw new Error(
      [
        "BLOCKED: `.env.test.local` not found.",
        "Automated Auth/DB tests MUST NEVER load `.env.local` (production).",
        "Setup steps:",
        "  1. Start local Supabase: `npx supabase start`",
        "  2. Copy `.env.test.local.example` to `.env.test.local` and paste local keys from `npx supabase status`.",
      ].join("\n")
    );
  }

  // Override any previously loaded env vars strictly from .env.test.local
  dotenv.config({ path: testEnvPath, override: true });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  const databaseUrl = process.env.DATABASE_URL || "";
  const inbucketUrl = process.env.SUPABASE_INBUCKET_URL || "http://127.0.0.1:54324";

  const supabaseHost = extractHostname(supabaseUrl);
  const dbHost = extractHostname(databaseUrl);

  if (
    !supabaseHost ||
    !ALLOWED_LOCAL_HOSTS.has(supabaseHost) ||
    supabaseUrl.includes("supabase.co")
  ) {
    throw new Error(
      `SECURITY BLOCK: Refusing to run automated tests against non-local NEXT_PUBLIC_SUPABASE_URL (${supabaseUrl || "empty"}). Only 127.0.0.1 / localhost is permitted.`
    );
  }

  if (
    !dbHost ||
    !ALLOWED_LOCAL_HOSTS.has(dbHost) ||
    databaseUrl.includes("supabase.com") ||
    databaseUrl.includes("supabase.co")
  ) {
    throw new Error(
      `SECURITY BLOCK: Refusing to run automated tests against non-local DATABASE_URL (${dbHost || "empty"}). Only 127.0.0.1 / localhost is permitted.`
    );
  }

  if (!anonKey || anonKey.startsWith("replace-with-")) {
    throw new Error("Missing valid local NEXT_PUBLIC_SUPABASE_ANON_KEY in `.env.test.local`.");
  }

  if (!serviceRoleKey || serviceRoleKey.startsWith("replace-with-")) {
    throw new Error("Missing valid local SUPABASE_SERVICE_ROLE_KEY in `.env.test.local`.");
  }

  return {
    supabaseUrl,
    anonKey,
    serviceRoleKey,
    databaseUrl,
    inbucketUrl,
  };
}

/**
 * Ensures automated tests never send emails to real or public email providers.
 */
export function assertSafeLocalTestEmail(email: string): void {
  const domain = email.split("@")[1]?.toLowerCase() || "";
  if (!domain || BLOCKED_PUBLIC_EMAIL_DOMAINS.includes(domain) || !domain.endsWith(".local")) {
    throw new Error(
      `SECURITY BLOCK: Test email '${email}' is rejected. Automated tests must only use isolated '.local' addresses (e.g. '@test.liftr.local').`
    );
  }
}
