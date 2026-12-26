// Account security (Change Password / Forgot Password) and Contact inquiry helpers.
// Wired for Supabase Auth when VITE_SUPABASE_URL is configured; otherwise runs
// completely client-side in local staging mode using Web Crypto PBKDF2-SHA256
// and SHA-256 verification codes so every flow works end-to-end before backend setup.

import { isSupabaseConfigured, supabase } from "@/erp/supabase";

const LOCAL_CREDENTIALS_KEY = "axiom_local_passwords_v1";
const RESET_CHALLENGE_KEY = "axiom_password_reset_challenge_v1";
const CONTACT_MESSAGES_KEY = "axiom_contact_messages_v1";
const PBKDF2_ITERATIONS = 120000;
const RESET_TTL_MS = 10 * 60 * 1000;

interface StoredPasswordRecord {
  email: string;
  saltHex: string;
  hashHex: string;
  updatedAt: string;
}

interface StoredResetChallenge {
  email: string;
  codeHashHex: string;
  expiresAt: number;
  verified: boolean;
}

export interface ContactInquiry {
  id: string;
  name: string;
  email: string;
  topic: string;
  message: string;
  createdAt: string;
}

export interface PasswordStrength {
  score: number;
  label: "Too Short" | "Weak" | "Fair" | "Strong";
  hasMinLength: boolean;
  hasUpper: boolean;
  hasNumber: boolean;
  hasSymbol: boolean;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const clean = hex.length % 2 === 0 ? hex : `0${hex}`;
  const buffer = new ArrayBuffer(clean.length / 2);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await window.crypto.subtle.digest("SHA-256", data);
  return bytesToHex(new Uint8Array(digest));
}

async function derivePasswordHash(password: string, salt: Uint8Array<ArrayBuffer>): Promise<string> {
  const keyMaterial = await window.crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await window.crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256"
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

function readPasswordMap(): Record<string, StoredPasswordRecord> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_CREDENTIALS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, StoredPasswordRecord>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writePasswordMap(map: Record<string, StoredPasswordRecord>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCAL_CREDENTIALS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

async function saveLocalPassword(email: string, newPassword: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  const saltBuffer = new ArrayBuffer(16);
  const salt = new Uint8Array(saltBuffer);
  window.crypto.getRandomValues(salt);
  const hashHex = await derivePasswordHash(newPassword, salt);

  const map = readPasswordMap();
  map[cleanEmail] = {
    email: cleanEmail,
    saltHex: bytesToHex(salt),
    hashHex,
    updatedAt: new Date().toISOString()
  };
  writePasswordMap(map);
}

function generateSixDigitCode(): string {
  const buf = new Uint32Array(1);
  window.crypto.getRandomValues(buf);
  return String(100000 + (buf[0] % 900000));
}

function readResetChallenge(): StoredResetChallenge | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(RESET_CHALLENGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredResetChallenge>;
    if (!parsed.email || !parsed.codeHashHex || typeof parsed.expiresAt !== "number") {
      return null;
    }
    return {
      email: parsed.email,
      codeHashHex: parsed.codeHashHex,
      expiresAt: parsed.expiresAt,
      verified: Boolean(parsed.verified)
    };
  } catch {
    return null;
  }
}

function writeResetChallenge(challenge: StoredResetChallenge | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!challenge) {
      window.sessionStorage.removeItem(RESET_CHALLENGE_KEY);
    } else {
      window.sessionStorage.setItem(RESET_CHALLENGE_KEY, JSON.stringify(challenge));
    }
  } catch {
    // Ignore storage errors
  }
}

export function evaluatePasswordStrength(password: string): PasswordStrength {
  const hasMinLength = password.length >= 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasNumber = /\d/.test(password);
  const hasSymbol = /[^A-Za-z0-9]/.test(password);

  if (!hasMinLength) {
    return {
      score: 0,
      label: "Too Short",
      hasMinLength,
      hasUpper,
      hasNumber,
      hasSymbol
    };
  }

  let score = 1;
  if (hasUpper) score += 1;
  if (hasNumber) score += 1;
  if (hasSymbol || password.length >= 12) score += 1;

  const label = score >= 4 ? "Strong" : score >= 2 ? "Fair" : "Weak";
  return {
    score,
    label,
    hasMinLength,
    hasUpper,
    hasNumber,
    hasSymbol
  };
}

export async function changeAccountPassword(input: {
  email: string;
  currentPassword: string;
  newPassword: string;
}): Promise<{ mode: "supabase" | "local"; message: string }> {
  const cleanEmail = input.email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes("@")) {
    throw new Error("Please enter a valid account email address.");
  }
  if (!input.currentPassword) {
    throw new Error("Please enter your current password.");
  }
  if (input.newPassword.length < 8) {
    throw new Error("New password must be at least 8 characters long.");
  }
  if (input.currentPassword === input.newPassword) {
    throw new Error("New password must be different from your current password.");
  }

  if (isSupabaseConfigured && supabase) {
    const { error: signInErr } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password: input.currentPassword
    });
    if (signInErr) {
      throw new Error("Current password is incorrect or account could not be verified.");
    }
    const { error: updateErr } = await supabase.auth.updateUser({
      password: input.newPassword
    });
    if (updateErr) {
      throw new Error(updateErr.message || "Failed to update password.");
    }
    return {
      mode: "supabase",
      message: "Password updated in Supabase Auth."
    };
  }

  // Local staging mode: verify current hash if a local record already exists for this email
  const map = readPasswordMap();
  const existing = map[cleanEmail];
  if (existing) {
    const candidateHash = await derivePasswordHash(
      input.currentPassword,
      hexToBytes(existing.saltHex)
    );
    if (!constantTimeEqual(candidateHash, existing.hashHex)) {
      throw new Error("Current password does not match the saved local password.");
    }
  }

  await saveLocalPassword(cleanEmail, input.newPassword);
  return {
    mode: "local",
    message: existing
      ? "Password changed and re-hashed locally. Live server sync will apply once the backend is connected."
      : "Password updated and saved securely in local staging mode until the backend is connected."
  };
}

export async function requestPasswordReset(email: string): Promise<{
  mode: "supabase" | "local";
  message: string;
  stagingPreviewCode?: string;
  expiresAt?: number;
}> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes("@")) {
    throw new Error("Please enter a valid registered email address.");
  }

  if (isSupabaseConfigured && supabase) {
    const redirectTo =
      typeof window !== "undefined" && window.location.protocol !== "file:"
        ? `${window.location.origin}/login`
        : undefined;
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo
    });
    if (error) {
      throw new Error(error.message || "Could not send password reset email.");
    }
    return {
      mode: "supabase",
      message: "A password reset link has been sent to your email address."
    };
  }

  const code = generateSixDigitCode();
  const codeHashHex = await sha256Hex(`${cleanEmail}:${code}`);
  const expiresAt = Date.now() + RESET_TTL_MS;
  writeResetChallenge({
    email: cleanEmail,
    codeHashHex,
    expiresAt,
    verified: false
  });

  return {
    mode: "local",
    message: "Staging verification code generated (expires in 10 minutes).",
    stagingPreviewCode: code,
    expiresAt
  };
}

export async function verifyPasswordResetCode(input: {
  email: string;
  code: string;
}): Promise<void> {
  const cleanEmail = input.email.trim().toLowerCase();
  const cleanCode = input.code.trim();
  const challenge = readResetChallenge();

  if (!challenge || challenge.email !== cleanEmail) {
    throw new Error("No active reset request found for this email. Request a new code.");
  }
  if (Date.now() > challenge.expiresAt) {
    writeResetChallenge(null);
    throw new Error("Verification code has expired. Please request a new code.");
  }
  if (!/^\d{6}$/.test(cleanCode)) {
    throw new Error("Please enter the 6-digit verification code.");
  }

  const candidateHash = await sha256Hex(`${cleanEmail}:${cleanCode}`);
  if (!constantTimeEqual(candidateHash, challenge.codeHashHex)) {
    throw new Error("Verification code is incorrect.");
  }

  writeResetChallenge({
    ...challenge,
    verified: true
  });
}

export async function completeLocalPasswordReset(input: {
  email: string;
  newPassword: string;
}): Promise<string> {
  const cleanEmail = input.email.trim().toLowerCase();
  const challenge = readResetChallenge();

  if (!challenge || challenge.email !== cleanEmail || !challenge.verified) {
    throw new Error("Please verify your reset code first.");
  }
  if (Date.now() > challenge.expiresAt) {
    writeResetChallenge(null);
    throw new Error("Reset session expired. Please request a new code.");
  }
  if (input.newPassword.length < 8) {
    throw new Error("New password must be at least 8 characters long.");
  }

  await saveLocalPassword(cleanEmail, input.newPassword);
  writeResetChallenge(null);
  return "Password reset complete in local staging mode. Live database sync will apply once the backend is connected.";
}

export function clearPasswordResetChallenge(): void {
  writeResetChallenge(null);
}

export function saveContactInquiry(input: {
  name: string;
  email: string;
  topic: string;
  message: string;
}): ContactInquiry {
  const name = input.name.trim();
  const email = input.email.trim();
  const message = input.message.trim();
  if (!name) throw new Error("Please enter your name.");
  if (!email || !email.includes("@")) throw new Error("Please enter a valid email address.");
  if (message.length < 10) throw new Error("Please write a short message (at least 10 characters).");

  const entry: ContactInquiry = {
    id: `inq-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    email,
    topic: input.topic.trim() || "General Inquiry",
    message,
    createdAt: new Date().toISOString()
  };

  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(CONTACT_MESSAGES_KEY);
      const list = raw ? (JSON.parse(raw) as ContactInquiry[]) : [];
      const next = Array.isArray(list) ? [entry, ...list] : [entry];
      window.localStorage.setItem(CONTACT_MESSAGES_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }
  return entry;
}
