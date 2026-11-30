import { createClient } from "@supabase/supabase-js";
import { loadAndAssertLocalTestEnv, assertSafeLocalTestEmail } from "./lib/testEnvGuard";

async function fetchInbucketMailboxCount(inbucketUrl: string, mailboxUser: string): Promise<number> {
  // Supports both Inbucket (/api/v1/mailbox/:user) and Mailpit (/api/v1/messages)
  const inbucketRes = await fetch(`${inbucketUrl}/api/v1/mailbox/${encodeURIComponent(mailboxUser)}`);
  if (inbucketRes.ok) {
    const msgs = (await inbucketRes.json()) as unknown[];
    return Array.isArray(msgs) ? msgs.length : 0;
  }

  const mailpitRes = await fetch(`${inbucketUrl}/api/v1/messages`);
  if (mailpitRes.ok) {
    const data = (await mailpitRes.json()) as { messages?: { To?: { Address?: string }[] }[] };
    const list = data.messages || [];
    return list.filter((m) =>
      m.To?.some((rcpt) => rcpt.Address?.toLowerCase().startsWith(`${mailboxUser.toLowerCase()}@`))
    ).length;
  }

  throw new Error(
    `Local email capture service not reachable at ${inbucketUrl}. Ensure local Supabase is running (\`npx supabase start\`).`
  );
}

async function runAuthTests() {
  console.log("=== STARTING LIFTR LOCAL AUTHENTICATION TEST SUITE ===\n");

  const { supabaseUrl, anonKey, serviceRoleKey, inbucketUrl } = loadAndAssertLocalTestEnv();

  const supabase = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const localAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const testEmail = "auth.verify@test.liftr.local";
  assertSafeLocalTestEmail(testEmail);
  const testPassword = "StrongTestPassword99$";

  // Clean up any leftover deterministic test user in LOCAL Supabase only
  const { data: existingUsers } = await localAdmin.auth.admin.listUsers();
  const prevUser = existingUsers?.users.find((u) => u.email === testEmail);
  if (prevUser) {
    await localAdmin.auth.admin.deleteUser(prevUser.id);
  }

  // Test 1: Connect to Local Supabase Auth
  console.log("[TEST 1] Testing Local Supabase Auth connectivity...");
  const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
  if (sessionErr) {
    throw new Error(`Could not connect to local Supabase Auth: ${sessionErr.message}`);
  }
  console.log("PASS: Local Supabase Auth reachable (active:", !!sessionData?.session, ")");

  // Test 2: Login with incorrect credentials
  console.log("\n[TEST 2] Testing login with invalid credentials...");
  const invalidEmail = "nonexistent.athlete@test.liftr.local";
  assertSafeLocalTestEmail(invalidEmail);
  const { data: failLoginData, error: failLoginErr } = await supabase.auth.signInWithPassword({
    email: invalidEmail,
    password: "InvalidPassword123!",
  });

  if (failLoginErr && failLoginErr.message) {
    console.log("PASS: Correctly rejected invalid credentials:", failLoginErr.message);
  } else {
    throw new Error(`Expected login rejection, got: ${JSON.stringify(failLoginData)}`);
  }

  // Test 3: Sign up with deterministic .local email & verify local Inbucket/Mailpit capture
  console.log(`\n[TEST 3] Testing local user registration (${testEmail})...`);
  const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({
    email: testEmail,
    password: testPassword,
    options: {
      data: { display_name: "Local Test Athlete" },
      emailRedirectTo: "http://localhost:3000/auth/callback?next=/overview",
    },
  });

  if (signUpErr || !signUpData?.user) {
    throw new Error(`Local signup failed: ${signUpErr?.message || "no user returned"}`);
  }
  console.log("PASS: Local user created:", signUpData.user.id);
  console.log("PASS: Email confirmation required:", !signUpData.session);

  // Test 4: Password reset request (captured locally)
  console.log("\n[TEST 4] Testing password recovery email capture...");
  const { error: resetErr } = await supabase.auth.resetPasswordForEmail(testEmail, {
    redirectTo: "http://localhost:3000/auth/callback?next=/reset-password",
  });
  if (resetErr) {
    throw new Error(`Password reset request failed: ${resetErr.message}`);
  }

  // Verify emails captured locally in Inbucket / Mailpit
  await new Promise((r) => setTimeout(r, 1000));
  const capturedCount = await fetchInbucketMailboxCount(inbucketUrl, "auth.verify");
  if (capturedCount < 1) {
    throw new Error(`Expected confirmation/reset email in local Inbucket (${inbucketUrl}), found 0.`);
  }
  console.log(`PASS: Verified ${capturedCount} email(s) captured locally in Inbucket/Mailpit (zero production emails sent).`);

  // Cleanup deterministic local test user
  await localAdmin.auth.admin.deleteUser(signUpData.user.id);
  console.log("\n=== ALL LOCAL AUTHENTICATION & EMAIL CAPTURE TESTS PASSED ===");
}

runAuthTests().catch((e) => {
  console.error("AUTH TEST SUITE FAILED:", e instanceof Error ? e.message : e);
  process.exit(1);
});
