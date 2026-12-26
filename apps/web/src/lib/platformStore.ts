// Local-first platform registry for Axiom creator/super-admin (/meadmin).
// Currently backed by browser localStorage so UI flows work end-to-end before
// Supabase SQL migrations and live queries are connected.

export type InstitutionInviteStatus = "pending" | "accepted";

export interface PlatformInstitution {
  id: string;
  name: string;
  code: string;
  location?: string;
  contactEmail?: string;
  inviteStatus?: InstitutionInviteStatus;
  inviteToken?: string;
  inviteSentAt?: string;
  inviteAcceptedAt?: string;
  adminName?: string;
  adminPasswordSalt?: string;
  adminPasswordHash?: string;
  createdAt: string;
}

export function buildInstitutionInviteUrl(token: string): string {
  if (typeof window === "undefined") {
    return `/invite?token=${encodeURIComponent(token)}`;
  }
  const encoded = encodeURIComponent(token);
  if (window.location.protocol === "file:") {
    return `${window.location.href.split("#")[0]}#/invite?token=${encoded}`;
  }
  return `${window.location.origin}/invite?token=${encoded}`;
}

function generateInviteToken(): string {
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 16)}`;
}

export interface InstitutionMember {
  id: string;
  institutionId: string;
  name: string;
  email: string;
  role: "student" | "teacher";
  idNumber?: string;
  department?: string;
  joinedAt: string;
}

interface PlatformRegistryState {
  institutions: PlatformInstitution[];
  members: InstitutionMember[];
}

const STORAGE_KEY = "axiom_platform_registry_v1";

function createEmptyRegistry(): PlatformRegistryState {
  return {
    institutions: [],
    members: [],
  };
}

function readRegistry(): PlatformRegistryState {
  if (typeof window === "undefined") {
    return createEmptyRegistry();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyRegistry();
    const parsed = JSON.parse(raw) as Partial<PlatformRegistryState>;
    return {
      institutions: Array.isArray(parsed.institutions) ? parsed.institutions : [],
      members: Array.isArray(parsed.members) ? parsed.members : [],
    };
  } catch {
    return createEmptyRegistry();
  }
}

function writeRegistry(state: PlatformRegistryState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or restricted-frame errors
  }
}

function makeId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function generateInstitutionCode(name: string): string {
  const cleaned = name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, "")
    .split(/\s+/)
    .filter(Boolean);

  if (cleaned.length === 0) return "INST";
  if (cleaned.length === 1) return cleaned[0].slice(0, 6);
  return cleaned
    .slice(0, 4)
    .map((word) => word[0])
    .join("");
}

export const PlatformStore = {
  getInstitutions(): PlatformInstitution[] {
    return readRegistry().institutions;
  },

  getInstitutionById(id: string): PlatformInstitution | null {
    return readRegistry().institutions.find((inst) => inst.id === id) ?? null;
  },

  addInstitution(input: {
    name: string;
    code?: string;
    location?: string;
    contactEmail?: string;
  }): PlatformInstitution {
    const cleanName = input.name.trim();
    if (!cleanName) {
      throw new Error("Institution name is required.");
    }

    const state = readRegistry();
    const normalizedName = cleanName.toLowerCase();
    if (state.institutions.some((inst) => inst.name.trim().toLowerCase() === normalizedName)) {
      throw new Error("An institution with this name already exists.");
    }

    const cleanCode = (input.code?.trim() || generateInstitutionCode(cleanName)).toUpperCase();
    const cleanEmail = input.contactEmail?.trim().toLowerCase() || "";
    if (!cleanEmail || !cleanEmail.includes("@")) {
      throw new Error("Please enter a valid institute admin email address.");
    }
    const nowIso = new Date().toISOString();
    const institution: PlatformInstitution = {
      id: makeId("inst"),
      name: cleanName,
      code: cleanCode,
      location: input.location?.trim() || undefined,
      contactEmail: cleanEmail,
      inviteStatus: "pending",
      inviteToken: generateInviteToken(),
      inviteSentAt: nowIso,
      createdAt: nowIso,
    };

    state.institutions.unshift(institution);
    writeRegistry(state);
    return institution;
  },

  regenerateInvite(institutionId: string): PlatformInstitution | null {
    const state = readRegistry();
    const target = state.institutions.find((inst) => inst.id === institutionId);
    if (!target) return null;
    target.inviteToken = generateInviteToken();
    target.inviteStatus = "pending";
    target.inviteSentAt = new Date().toISOString();
    target.inviteAcceptedAt = undefined;
    writeRegistry(state);
    return target;
  },

  getInstitutionByInviteToken(token: string): PlatformInstitution | null {
    const cleanToken = token.trim();
    if (!cleanToken) return null;
    return (
      readRegistry().institutions.find((inst) => inst.inviteToken === cleanToken) ?? null
    );
  },

  async acceptInstitutionInvite(input: {
    token: string;
    adminName?: string;
    password: string;
  }): Promise<PlatformInstitution> {
    const cleanToken = input.token.trim();
    if (!cleanToken) {
      throw new Error("Invalid invitation link.");
    }
    if (input.password.length < 8) {
      throw new Error("Password must be at least 8 characters.");
    }

    const state = readRegistry();
    const target = state.institutions.find((inst) => inst.inviteToken === cleanToken);
    if (!target) {
      throw new Error("Invitation not found or link has expired.");
    }
    if (target.inviteStatus === "accepted") {
      throw new Error("This invitation has already been accepted.");
    }

    const saltBuffer = new ArrayBuffer(16);
    const salt = new Uint8Array(saltBuffer);
    window.crypto.getRandomValues(salt);
    const hashHex = await derivePasswordHash(input.password, salt);

    target.inviteStatus = "accepted";
    target.inviteAcceptedAt = new Date().toISOString();
    target.adminName = input.adminName?.trim() || undefined;
    target.adminPasswordSalt = bytesToHex(salt);
    target.adminPasswordHash = hashHex;
    writeRegistry(state);
    return target;
  },

  removeInstitution(institutionId: string): void {
    const state = readRegistry();
    state.institutions = state.institutions.filter((inst) => inst.id !== institutionId);
    state.members = state.members.filter((member) => member.institutionId !== institutionId);
    writeRegistry(state);
  },

  getAllMembers(): InstitutionMember[] {
    return readRegistry().members;
  },

  getMembersByInstitution(
    institutionId: string,
    role?: "student" | "teacher"
  ): InstitutionMember[] {
    const members = readRegistry().members.filter(
      (member) => member.institutionId === institutionId
    );
    return role ? members.filter((member) => member.role === role) : members;
  },

  getInstitutionCounts(institutionId: string): {
    teachers: number;
    students: number;
    total: number;
  } {
    const members = readRegistry().members.filter(
      (member) => member.institutionId === institutionId
    );
    const teachers = members.filter((member) => member.role === "teacher").length;
    const students = members.filter((member) => member.role === "student").length;
    return {
      teachers,
      students,
      total: teachers + students,
    };
  },

  enrollMember(input: {
    institutionId: string;
    name: string;
    email: string;
    role: "student" | "teacher";
    idNumber?: string;
    department?: string;
  }): InstitutionMember | null {
    const state = readRegistry();
    const exists = state.institutions.some((inst) => inst.id === input.institutionId);
    if (!exists) return null;

    const cleanEmail = input.email.trim().toLowerCase();
    const existingIndex = state.members.findIndex(
      (m) =>
        m.institutionId === input.institutionId &&
        m.email.trim().toLowerCase() === cleanEmail &&
        m.role === input.role
    );

    const record: InstitutionMember = {
      id: existingIndex >= 0 ? state.members[existingIndex].id : makeId("mem"),
      institutionId: input.institutionId,
      name: input.name.trim(),
      email: input.email.trim(),
      role: input.role,
      idNumber: input.idNumber?.trim() || undefined,
      department: input.department?.trim() || undefined,
      joinedAt:
        existingIndex >= 0
          ? state.members[existingIndex].joinedAt
          : new Date().toISOString(),
    };

    if (existingIndex >= 0) {
      state.members[existingIndex] = record;
    } else {
      state.members.unshift(record);
    }

    writeRegistry(state);
    return record;
  },

  removeMember(memberId: string): void {
    const state = readRegistry();
    state.members = state.members.filter((member) => member.id !== memberId);
    writeRegistry(state);
  },
};

// Local Platform Owner (/meadmin) authentication store for staging mode
// before Supabase Auth + super_admin RLS is active. Uses Web Crypto PBKDF2-SHA256
// so no plaintext passwords are stored in source code or browser storage.

const OWNER_CRED_KEY = "axiom_meadmin_owner_v1";
const OWNER_SESSION_KEY = "axiom_meadmin_session_v1";
const PBKDF2_ITERATIONS = 120000;

interface StoredOwnerCred {
  email: string;
  saltHex: string;
  hashHex: string;
  createdAt: string;
}

interface StoredOwnerSession {
  email: string;
  provider: "local" | "supabase";
  authenticatedAt: string;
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

async function derivePasswordHash(password: string, salt: Uint8Array<ArrayBuffer>): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await window.crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

function readOwnerCred(): StoredOwnerCred | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(OWNER_CRED_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredOwnerCred>;
    if (!parsed.email || !parsed.saltHex || !parsed.hashHex) return null;
    return parsed as StoredOwnerCred;
  } catch {
    return null;
  }
}

export const PlatformOwnerAuth = {
  hasLocalOwner(): boolean {
    return Boolean(readOwnerCred());
  },

  getActiveSession(): StoredOwnerSession | null {
    if (typeof window === "undefined") return null;
    try {
      const raw = window.sessionStorage.getItem(OWNER_SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<StoredOwnerSession>;
      if (!parsed.email || !parsed.provider) return null;
      return parsed as StoredOwnerSession;
    } catch {
      return null;
    }
  },

  saveSession(email: string, provider: "local" | "supabase"): StoredOwnerSession {
    const session: StoredOwnerSession = {
      email: email.trim().toLowerCase(),
      provider,
      authenticatedAt: new Date().toISOString(),
    };
    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.setItem(OWNER_SESSION_KEY, JSON.stringify(session));
      } catch {
        // Ignore storage errors
      }
    }
    return session;
  },

  clearSession(): void {
    if (typeof window === "undefined") return;
    try {
      window.sessionStorage.removeItem(OWNER_SESSION_KEY);
    } catch {
      // Ignore storage errors
    }
  },

  async setupLocalOwner(email: string, password: string): Promise<StoredOwnerSession> {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      throw new Error("Please enter a valid owner email address.");
    }
    if (password.length < 8) {
      throw new Error("Password must be at least 8 characters.");
    }
    if (readOwnerCred()) {
      throw new Error("A master admin account is already configured on this browser.");
    }

    const saltBuffer = new ArrayBuffer(16);
    const salt = new Uint8Array(saltBuffer);
    window.crypto.getRandomValues(salt);
    const hashHex = await derivePasswordHash(password, salt);

    const cred: StoredOwnerCred = {
      email: cleanEmail,
      saltHex: bytesToHex(salt),
      hashHex,
      createdAt: new Date().toISOString(),
    };
    window.localStorage.setItem(OWNER_CRED_KEY, JSON.stringify(cred));
    return this.saveSession(cleanEmail, "local");
  },

  async verifyLocalOwner(email: string, password: string): Promise<StoredOwnerSession> {
    const cred = readOwnerCred();
    if (!cred) {
      throw new Error("No master admin account exists yet. Create one first.");
    }
    const cleanEmail = email.trim().toLowerCase();
    const candidateHash = await derivePasswordHash(password, hexToBytes(cred.saltHex));
    if (cleanEmail !== cred.email || !constantTimeEqual(candidateHash, cred.hashHex)) {
      throw new Error("Invalid owner email or password.");
    }
    return this.saveSession(cleanEmail, "local");
  },
};

