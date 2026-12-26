"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  BookOpen,
  Building2,
  Check,
  ChevronLeft,
  Clock,
  Copy,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  Users,
  X
} from "lucide-react";
import {
  InstitutionMember,
  PlatformInstitution,
  PlatformOwnerAuth,
  PlatformStore,
  buildInstitutionInviteUrl,
  generateInstitutionCode
} from "@/lib/platformStore";
import { isSupabaseConfigured, supabase } from "@/erp/supabase";
import { AppleLoader } from "./ui/AppleLoader";

interface PlatformAdminScreenProps {
  onExitHome: () => void;
  onPreviewInvite?: (token: string) => void;
}

type MemberTab = "teachers" | "students";

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Unknown";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric"
  });
}

export function PlatformAdminScreen({
  onExitHome,
  onPreviewInvite
}: PlatformAdminScreenProps) {
  // Authentication gate state
  const [ownerEmail, setOwnerEmail] = useState<string | null>(() => {
    const active = PlatformOwnerAuth.getActiveSession();
    return active ? active.email : null;
  });
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [showAuthPassword, setShowAuthPassword] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Registry state
  const [institutions, setInstitutions] = useState<PlatformInstitution[]>([]);
  const [members, setMembers] = useState<InstitutionMember[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedInstitutionId, setSelectedInstitutionId] = useState<string | null>(null);
  const [memberTab, setMemberTab] = useState<MemberTab>("teachers");
  const [memberSearch, setMemberSearch] = useState("");

  // Add Institution Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [instName, setInstName] = useState("");
  const [instCode, setInstCode] = useState("");
  const [instLocation, setInstLocation] = useState("");
  const [instEmail, setInstEmail] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  // Confirm Remove Modal
  const [institutionToDelete, setInstitutionToDelete] = useState<PlatformInstitution | null>(null);

  // Invite feedback & preview modal
  const [recentInviteInstitution, setRecentInviteInstitution] = useState<PlatformInstitution | null>(null);
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);

  const reloadRegistry = () => {
    setInstitutions(PlatformStore.getInstitutions());
    setMembers(PlatformStore.getAllMembers());
  };

  useEffect(() => {
    if (!ownerEmail) return;
    reloadRegistry();
    const handleStorage = () => reloadRegistry();
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [ownerEmail]);

  const countsByInstitution = useMemo(() => {
    const map = new Map<string, { teachers: number; students: number; total: number }>();
    for (const inst of institutions) {
      map.set(inst.id, { teachers: 0, students: 0, total: 0 });
    }
    for (const member of members) {
      const current = map.get(member.institutionId) || { teachers: 0, students: 0, total: 0 };
      if (member.role === "teacher") current.teachers += 1;
      if (member.role === "student") current.students += 1;
      current.total = current.teachers + current.students;
      map.set(member.institutionId, current);
    }
    return map;
  }, [institutions, members]);

  const totalTeachers = useMemo(
    () => members.filter((m) => m.role === "teacher").length,
    [members]
  );
  const totalStudents = useMemo(
    () => members.filter((m) => m.role === "student").length,
    [members]
  );

  const filteredInstitutions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return institutions;
    return institutions.filter(
      (inst) =>
        inst.name.toLowerCase().includes(q) ||
        inst.code.toLowerCase().includes(q) ||
        (inst.location || "").toLowerCase().includes(q)
    );
  }, [institutions, searchQuery]);

  const selectedInstitution = useMemo(
    () => institutions.find((inst) => inst.id === selectedInstitutionId) ?? null,
    [institutions, selectedInstitutionId]
  );

  const selectedInstitutionMembers = useMemo(() => {
    if (!selectedInstitution) return [];
    const roleFilter = memberTab === "teachers" ? "teacher" : "student";
    const q = memberSearch.trim().toLowerCase();
    return members.filter((member) => {
      if (member.institutionId !== selectedInstitution.id) return false;
      if (member.role !== roleFilter) return false;
      if (!q) return true;
      return (
        member.name.toLowerCase().includes(q) ||
        member.email.toLowerCase().includes(q) ||
        (member.idNumber || "").toLowerCase().includes(q) ||
        (member.department || "").toLowerCase().includes(q)
      );
    });
  }, [selectedInstitution, members, memberTab, memberSearch]);

  const selectedCounts = selectedInstitution
    ? countsByInstitution.get(selectedInstitution.id) || { teachers: 0, students: 0, total: 0 }
    : { teachers: 0, students: 0, total: 0 };

  const handleOwnerAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    const email = authEmail.trim();
    if (!email || !authPassword) {
      setAuthError("Please enter an email and password.");
      return;
    }

    setAuthSubmitting(true);
    try {
      if (isSupabaseConfigured && supabase) {
        const { data, error } = await supabase.auth.signInWithPassword({
          email,
          password: authPassword
        });
        if (error || !data.user) {
          throw new Error(error?.message || "Invalid credentials.");
        }
        const { data: profile, error: profileErr } = await supabase
          .from("profiles")
          .select("role")
          .eq("id", data.user.id)
          .single();

        if (profileErr || profile?.role !== "super_admin") {
          await supabase.auth.signOut();
          throw new Error("Access denied. This account does not have platform owner privileges.");
        }
        const session = PlatformOwnerAuth.saveSession(data.user.email || email, "supabase");
        setOwnerEmail(session.email);
      } else {
        // Temporary staging bypass until Supabase Auth is connected
        const session = PlatformOwnerAuth.saveSession(email, "local");
        setOwnerEmail(session.email);
      }
      setAuthPassword("");
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleOwnerSignOut = async () => {
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut().catch(() => {});
    }
    PlatformOwnerAuth.clearSession();
    setOwnerEmail(null);
    setSelectedInstitutionId(null);
    setAuthEmail("");
    setAuthPassword("");
    setAuthError(null);
  };

  const resetAddForm = () => {
    setInstName("");
    setInstCode("");
    setInstLocation("");
    setInstEmail("");
    setFormError(null);
  };

  const handleAddInstitution = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    try {
      const created = PlatformStore.addInstitution({
        name: instName,
        code: instCode,
        location: instLocation,
        contactEmail: instEmail
      });
      reloadRegistry();
      resetAddForm();
      setShowAddModal(false);
      setRecentInviteInstitution(created);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : "Could not add institution.");
    }
  };

  const handleCopyInviteLink = async (inst: PlatformInstitution) => {
    if (!inst.inviteToken) return;
    const link = buildInstitutionInviteUrl(inst.inviteToken);
    try {
      await navigator.clipboard.writeText(link);
      setCopiedInviteId(inst.id);
      setTimeout(() => setCopiedInviteId((prev) => (prev === inst.id ? null : prev)), 2000);
    } catch {
      // Fallback: prompt copy unavailable
    }
  };

  const handleResendInvite = (inst: PlatformInstitution) => {
    const updated = PlatformStore.regenerateInvite(inst.id);
    if (updated) {
      reloadRegistry();
      setRecentInviteInstitution(updated);
    }
  };

  const handleConfirmDeleteInstitution = () => {
    if (!institutionToDelete) return;
    PlatformStore.removeInstitution(institutionToDelete.id);
    if (selectedInstitutionId === institutionToDelete.id) {
      setSelectedInstitutionId(null);
    }
    setInstitutionToDelete(null);
    reloadRegistry();
  };

  const handleRemoveMember = (memberId: string) => {
    PlatformStore.removeMember(memberId);
    reloadRegistry();
  };

  const previewCode = instCode.trim()
    ? instCode.trim().toUpperCase()
    : instName.trim()
      ? generateInstitutionCode(instName)
      : "AUTO";

  // ─── FULL-SCREEN OWNER AUTHENTICATION GATE ───
  if (!ownerEmail) {
    return (
      <div className="min-h-[100dvh] w-full bg-black text-[#f5f5f7] flex flex-col relative overflow-x-hidden antialiased">
        <div className="pointer-events-none fixed -top-40 left-1/2 -translate-x-1/2 w-[900px] h-[460px] bg-[#0071e3]/15 blur-[160px] rounded-full" />
        <div className="pointer-events-none fixed bottom-0 right-0 w-[520px] h-[360px] bg-[#30d158]/10 blur-[160px] rounded-full" />

        <header className="relative z-10 w-full px-4 sm:px-8 lg:px-10 py-5 flex items-center justify-between border-b border-white/[0.08] bg-black/40 backdrop-blur-xl">
          <button
            type="button"
            onClick={onExitHome}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#161618]/90 hover:bg-[#1c1c1e] text-xs sm:text-sm font-medium text-[#86868b] hover:text-white border border-white/10 transition-all cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
            <span>Home</span>
          </button>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold uppercase tracking-wider bg-[#0071e3]/15 text-[#38bdf8] border border-[#0071e3]/30">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Platform Owner Gate</span>
          </span>
        </header>

        <main className="relative z-10 flex-1 w-full grid grid-cols-1 lg:grid-cols-12">
          {/* Left Panel */}
          <section className="hidden lg:flex lg:col-span-5 flex-col justify-between p-10 xl:p-12 border-r border-white/[0.08] bg-[#0e0e10]/70 backdrop-blur-xl gap-6">
            <div className="flex flex-col gap-6">
              <div className="h-14 w-14 rounded-2xl bg-[#0071e3]/15 border border-[#0071e3]/30 flex items-center justify-center">
                <KeyRound className="h-7 w-7 text-[#38bdf8]" />
              </div>
              <div>
                <h1 className="text-3xl xl:text-4xl font-bold tracking-tight text-white leading-tight">
                  Axiom Master Admin Console
                </h1>
                <p className="text-sm xl:text-base text-[#86868b] mt-3 leading-relaxed max-w-md">
                  Restricted platform owner access for managing registered institutions and reviewing enrolled teachers and students across Axiom.
                </p>
              </div>

              {/* 3D Master Admin Emblem */}
              <div className="w-full max-w-sm aspect-square rounded-3xl bg-black border border-white/[0.08] relative overflow-hidden flex items-center justify-center p-4 shadow-2xl group">
                <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(56,189,248,0.12),transparent_65%)]" />
                <img
                  src="./assets/3d/role_super_admin_3d.jpg"
                  alt="Axiom Master Admin"
                  className="relative z-10 h-full w-full object-contain rounded-2xl group-hover:scale-105 transition-transform duration-500"
                />
              </div>
            </div>

            <div className="flex flex-col gap-3 text-xs text-[#86868b]">
              <div className="flex items-center gap-2.5 p-3.5 rounded-2xl bg-black/50 border border-white/[0.08]">
                <Lock className="h-4 w-4 text-[#30d158] shrink-0" />
                <span>
                  {isSupabaseConfigured
                    ? "Verified against Supabase Auth and super_admin profile role."
                    : "Temporary staging login enabled. Any email and password works until Supabase is connected."}
                </span>
              </div>
            </div>
          </section>

          {/* Right Panel: Sign In */}
          <section className="lg:col-span-7 flex flex-col justify-center p-6 sm:p-12 lg:p-16">
            <div className="w-full max-w-xl">
              <div className="lg:hidden mb-6 w-44 h-44 rounded-3xl bg-black border border-white/[0.08] p-2.5 flex items-center justify-center overflow-hidden shadow-xl">
                <img
                  src="./assets/3d/role_super_admin_3d.jpg"
                  alt="Axiom Master Admin"
                  className="h-full w-full object-contain rounded-2xl"
                />
              </div>

              <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                Sign in to Master Console
              </h2>
              <p className="text-sm text-[#86868b] mt-2">
                {isSupabaseConfigured
                  ? "Enter your super_admin Supabase credentials to continue."
                  : "Enter any email and password to unlock this console while in staging mode."}
              </p>

              <form onSubmit={handleOwnerAuthSubmit} className="mt-8 flex flex-col gap-5">
                <div className="flex flex-col gap-2">
                  <label className="text-xs font-semibold uppercase tracking-wider text-[#86868b]">
                    Owner Email
                  </label>
                  <div className="relative flex items-center">
                    <Mail className="h-4.5 w-4.5 text-[#86868b] absolute left-4 pointer-events-none" />
                    <input
                      type="text"
                      value={authEmail}
                      onChange={(e) => setAuthEmail(e.target.value)}
                      placeholder="owner@axiom.edu"
                      autoComplete="username"
                      autoFocus
                      className="w-full pl-11 pr-4 py-3.5 rounded-xl bg-[#161618] border border-white/10 text-sm sm:text-base text-white placeholder-[#86868b] outline-none focus:border-[#0071e3] transition-all"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <label className="text-xs font-semibold uppercase tracking-wider text-[#86868b]">
                    Password
                  </label>
                  <div className="relative flex items-center">
                    <Lock className="h-4.5 w-4.5 text-[#86868b] absolute left-4 pointer-events-none" />
                    <input
                      type={showAuthPassword ? "text" : "password"}
                      value={authPassword}
                      onChange={(e) => setAuthPassword(e.target.value)}
                      placeholder="Enter owner password"
                      autoComplete="current-password"
                      className="w-full pl-11 pr-11 py-3.5 rounded-xl bg-[#161618] border border-white/10 text-sm sm:text-base text-white placeholder-[#86868b] outline-none focus:border-[#0071e3] transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowAuthPassword(!showAuthPassword)}
                      className="absolute right-3.5 text-[#86868b] hover:text-white transition-colors cursor-pointer"
                    >
                      {showAuthPassword ? <EyeOff className="h-4.5 w-4.5" /> : <Eye className="h-4.5 w-4.5" />}
                    </button>
                  </div>
                </div>

                {authError && (
                  <div className="p-3.5 rounded-xl bg-[#ff453a]/10 border border-[#ff453a]/30 text-xs sm:text-sm text-[#ff453a]">
                    {authError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={authSubmitting}
                  className="w-full py-3.5 px-6 rounded-xl bg-[#0071e3] hover:bg-[#0077ed] text-white text-sm sm:text-base font-semibold tracking-wide transition-all shadow-lg active:scale-[0.99] cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {authSubmitting ? (
                    <AppleLoader size="sm" />
                  ) : (
                    <span>Unlock Master Console</span>
                  )}
                </button>
              </form>
            </div>
          </section>
        </main>
      </div>
    );
  }

  // ─── FULL-SCREEN AUTHENTICATED DASHBOARD ───
  return (
    <div className="min-h-[100dvh] w-full bg-black text-[#f5f5f7] antialiased relative overflow-x-hidden flex flex-col">
      {/* Ambient Lighting */}
      <div className="pointer-events-none fixed -top-40 left-1/2 -translate-x-1/2 w-[1000px] h-[440px] bg-[#0071e3]/15 blur-[160px] rounded-full" />
      <div className="pointer-events-none fixed bottom-0 right-0 w-[520px] h-[340px] bg-[#30d158]/10 blur-[160px] rounded-full" />

      {/* Full-Width Top Header */}
      <header className="relative z-20 w-full px-4 sm:px-8 lg:px-10 py-4 border-b border-white/[0.08] bg-black/60 backdrop-blur-xl flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={selectedInstitution ? () => setSelectedInstitutionId(null) : onExitHome}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#161618]/90 hover:bg-[#1c1c1e] text-xs sm:text-sm font-medium text-[#86868b] hover:text-white border border-white/10 transition-all cursor-pointer shrink-0"
          >
            <ChevronLeft className="h-4 w-4" />
            <span>{selectedInstitution ? "All Institutions" : "Home"}</span>
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-white truncate">
                {selectedInstitution ? selectedInstitution.name : "Axiom Master Console"}
              </h1>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider bg-[#0071e3]/15 text-[#38bdf8] border border-[#0071e3]/30 shrink-0">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Platform Owner</span>
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[#86868b] truncate mt-0.5">
              {selectedInstitution
                ? "View and manage teachers and students enrolled in this institution."
                : `Signed in as ${ownerEmail}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap shrink-0">
          {selectedInstitution && (
            <button
              type="button"
              onClick={() => setInstitutionToDelete(selectedInstitution)}
              className="flex items-center gap-2 px-4 py-2 rounded-full bg-[#ff453a]/10 hover:bg-[#ff453a]/20 border border-[#ff453a]/30 text-xs sm:text-sm font-semibold text-[#ff453a] transition-all cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
              <span>Remove Institute</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              resetAddForm();
              setShowAddModal(true);
            }}
            className="flex items-center gap-2 px-5 py-2 rounded-full bg-white text-black text-xs sm:text-sm font-bold shadow-lg hover:bg-neutral-200 hover:scale-[1.02] active:scale-[0.98] transition-all cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Add Institute</span>
          </button>
          <button
            type="button"
            onClick={handleOwnerSignOut}
            className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/[0.06] hover:bg-white/12 border border-white/10 text-xs sm:text-sm font-semibold text-[#86868b] hover:text-white transition-all cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>Logout</span>
          </button>
        </div>
      </header>

      {/* Full-Width Content Workspace */}
      <main className="relative z-10 flex-1 w-full px-4 sm:px-8 lg:px-10 py-6 flex flex-col gap-6">
        {/* Storage Status Notice */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3 rounded-2xl bg-[#161618]/80 border border-white/[0.08] backdrop-blur-xl text-xs text-[#86868b]">
          <div className="flex items-center gap-2.5">
            <Database className="h-4 w-4 text-[#ff9f0a] shrink-0" />
            <span>
              {isSupabaseConfigured
                ? "Supabase connected. Run migrations 001 through 007 to enable live multi-tenant database sync."
                : "Local staging mode active. Institutions added here appear immediately in Teacher and Student Sign Up; database sync will activate once Supabase queries are applied."}
            </span>
          </div>
          <span className="font-mono text-[11px] text-white/60 shrink-0">/meadmin</span>
        </div>

        <AnimatePresence mode="wait" initial={false}>
          {!selectedInstitution ? (
            <motion.div
              key="overview"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="flex-1 flex flex-col gap-6"
            >
              {/* Full-Width Summary Metrics */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  {
                    label: "Institutions",
                    value: institutions.length,
                    icon: <Building2 className="h-4.5 w-4.5 text-[#0071e3]" />,
                    tone: "bg-[#0071e3]/10 border-[#0071e3]/20"
                  },
                  {
                    label: "Enrolled Teachers",
                    value: totalTeachers,
                    icon: <BookOpen className="h-4.5 w-4.5 text-[#ff9f0a]" />,
                    tone: "bg-[#ff9f0a]/10 border-[#ff9f0a]/20"
                  },
                  {
                    label: "Enrolled Students",
                    value: totalStudents,
                    icon: <GraduationCap className="h-4.5 w-4.5 text-[#38bdf8]" />,
                    tone: "bg-[#38bdf8]/10 border-[#38bdf8]/20"
                  },
                  {
                    label: "Total Members",
                    value: totalTeachers + totalStudents,
                    icon: <Users className="h-4.5 w-4.5 text-[#30d158]" />,
                    tone: "bg-[#30d158]/10 border-[#30d158]/20"
                  }
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="p-5 rounded-3xl bg-[#161618]/90 border border-white/[0.08] backdrop-blur-xl flex items-center justify-between gap-4"
                  >
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-[#86868b]">
                        {stat.label}
                      </p>
                      <p className="text-2xl sm:text-3xl font-bold text-white mt-1 tabular-nums">
                        {stat.value}
                      </p>
                    </div>
                    <div className={`h-11 w-11 rounded-2xl border flex items-center justify-center shrink-0 ${stat.tone}`}>
                      {stat.icon}
                    </div>
                  </div>
                ))}
              </div>

              {/* Filter Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="text-base sm:text-lg font-semibold text-white">
                  Registered Institutions ({filteredInstitutions.length})
                </h2>
                <div className="relative w-full sm:w-96">
                  <Search className="h-4 w-4 text-[#86868b] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search institution, code, or city"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#161618] border border-white/10 text-sm text-white placeholder-[#86868b] outline-none focus:border-[#0071e3] transition-all"
                  />
                </div>
              </div>

              {/* Institution Blocks Grid */}
              {institutions.length === 0 ? (
                <div className="flex-1 min-h-[340px] rounded-3xl bg-[#161618]/80 border border-dashed border-white/15 p-10 sm:p-16 text-center flex flex-col items-center justify-center gap-4">
                  <div className="h-14 w-14 rounded-2xl bg-[#0071e3]/10 border border-[#0071e3]/25 flex items-center justify-center">
                    <Building2 className="h-7 w-7 text-[#0071e3]" />
                  </div>
                  <div className="max-w-lg">
                    <h3 className="text-lg sm:text-xl font-bold text-white">
                      No institutions added yet
                    </h3>
                    <p className="text-sm text-[#86868b] mt-1.5">
                      Add your first college, school, or institute to create its dashboard block. Students and teachers will see it when signing up.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      resetAddForm();
                      setShowAddModal(true);
                    }}
                    className="flex items-center gap-2 px-6 py-2.5 rounded-full bg-white text-black text-sm font-bold hover:bg-neutral-200 transition-all cursor-pointer mt-1"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Add First Institute</span>
                  </button>
                </div>
              ) : filteredInstitutions.length === 0 ? (
                <div className="rounded-3xl bg-[#161618]/80 border border-white/[0.08] p-10 text-center text-sm text-[#86868b]">
                  No institutions match your search query.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                  {filteredInstitutions.map((inst) => {
                    const counts = countsByInstitution.get(inst.id) || {
                      teachers: 0,
                      students: 0,
                      total: 0
                    };
                    return (
                      <motion.div
                        key={inst.id}
                        layout
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        onClick={() => {
                          setSelectedInstitutionId(inst.id);
                          setMemberTab("teachers");
                          setMemberSearch("");
                        }}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedInstitutionId(inst.id);
                            setMemberTab("teachers");
                            setMemberSearch("");
                          }
                        }}
                        className="group rounded-3xl bg-[#161618] border border-white/10 hover:border-white/25 p-6 flex flex-col justify-between gap-5 cursor-pointer transition-all hover:bg-[#1a1a1d] shadow-lg shadow-black/40 text-left"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3.5 min-w-0">
                            <div className="h-12 w-12 rounded-2xl bg-[#0071e3]/15 border border-[#0071e3]/25 flex items-center justify-center shrink-0">
                              <Building2 className="h-6 w-6 text-[#38bdf8]" />
                            </div>
                            <div className="min-w-0">
                              <h3 className="text-base sm:text-lg font-bold text-white leading-snug break-words group-hover:text-[#38bdf8] transition-colors">
                                {inst.name}
                              </h3>
                              <div className="flex items-center gap-2 flex-wrap mt-1">
                                <span className="inline-block px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/10 text-[11px] font-mono text-white/80">
                                  {inst.code}
                                </span>
                                {inst.inviteStatus === "accepted" ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#30d158]/15 border border-[#30d158]/30 text-[10px] font-semibold text-[#30d158]">
                                    <Check className="h-3 w-3" />
                                    <span>Active</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#ff9f0a]/15 border border-[#ff9f0a]/30 text-[10px] font-semibold text-[#ff9f0a]">
                                    <Clock className="h-3 w-3" />
                                    <span>Invite Pending</span>
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            title="Remove institute"
                            onClick={(e) => {
                              e.stopPropagation();
                              setInstitutionToDelete(inst);
                            }}
                            className="p-2 rounded-xl text-[#86868b] hover:text-[#ff453a] hover:bg-[#ff453a]/10 transition-all cursor-pointer shrink-0"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>

                        {(inst.location || inst.contactEmail) && (
                          <div className="flex flex-col gap-1.5 text-xs text-[#86868b]">
                            {inst.location && (
                              <div className="flex items-center gap-2 truncate">
                                <MapPin className="h-3.5 w-3.5 shrink-0" />
                                <span className="truncate">{inst.location}</span>
                              </div>
                            )}
                            {inst.contactEmail && (
                              <div className="flex items-center gap-2 truncate">
                                <Mail className="h-3.5 w-3.5 shrink-0" />
                                <span className="truncate">{inst.contactEmail}</span>
                              </div>
                            )}
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-3 pt-4 border-t border-white/[0.08]">
                          <div className="p-3 rounded-2xl bg-black/50 border border-white/[0.06]">
                            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#ff9f0a]">
                              <BookOpen className="h-3.5 w-3.5" />
                              <span>Teachers</span>
                            </div>
                            <p className="text-xl font-bold text-white mt-1 tabular-nums">
                              {counts.teachers}
                            </p>
                          </div>
                          <div className="p-3 rounded-2xl bg-black/50 border border-white/[0.06]">
                            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#38bdf8]">
                              <GraduationCap className="h-3.5 w-3.5" />
                              <span>Students</span>
                            </div>
                            <p className="text-xl font-bold text-white mt-1 tabular-nums">
                              {counts.students}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 text-xs text-[#86868b]">
                          <span>Added {formatShortDate(inst.createdAt)}</span>
                          <div className="flex items-center gap-2">
                            {inst.inviteToken && inst.inviteStatus !== "accepted" && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleCopyInviteLink(inst);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/12 border border-white/10 text-[11px] font-semibold text-white/85 cursor-pointer transition-all"
                              >
                                {copiedInviteId === inst.id ? (
                                  <>
                                    <Check className="h-3 w-3 text-[#30d158]" />
                                    <span>Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" />
                                    <span>Copy Invite</span>
                                  </>
                                )}
                              </button>
                            )}
                            <span className="font-semibold text-white/80 group-hover:text-white">
                              Open Roster
                            </span>
                          </div>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              )}
            </motion.div>
          ) : (
            /* ─── INSTITUTION DETAIL VIEW ─── */
            <motion.div
              key={selectedInstitution.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="flex-1 flex flex-col gap-6"
            >
              {/* Institution Info Banner */}
              <div className="rounded-3xl bg-[#161618] border border-white/10 p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                <div className="flex items-start gap-4 min-w-0">
                  <div className="h-14 w-14 rounded-2xl bg-[#0071e3]/15 border border-[#0071e3]/25 flex items-center justify-center shrink-0">
                    <Building2 className="h-7 w-7 text-[#38bdf8]" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-md bg-white/[0.06] border border-white/10 text-xs font-mono text-white/90">
                        {selectedInstitution.code}
                      </span>
                      {selectedInstitution.inviteStatus === "accepted" ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-[#30d158]/15 border border-[#30d158]/30 text-[11px] font-semibold text-[#30d158]">
                          <Check className="h-3.5 w-3.5" />
                          <span>
                            Admin Active
                            {selectedInstitution.adminName ? ` (${selectedInstitution.adminName})` : ""}
                          </span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-[#ff9f0a]/15 border border-[#ff9f0a]/30 text-[11px] font-semibold text-[#ff9f0a]">
                          <Clock className="h-3.5 w-3.5" />
                          <span>Invite Pending</span>
                        </span>
                      )}
                      <span className="text-xs text-[#86868b]">
                        Added {formatShortDate(selectedInstitution.createdAt)}
                      </span>
                    </div>
                    {selectedInstitution.inviteToken && (
                      <div className="flex flex-wrap items-center gap-2 mt-3">
                        {selectedInstitution.inviteStatus !== "accepted" && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleCopyInviteLink(selectedInstitution)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/12 border border-white/10 text-xs font-semibold text-white transition-all cursor-pointer"
                            >
                              {copiedInviteId === selectedInstitution.id ? (
                                <Check className="h-3.5 w-3.5 text-[#30d158]" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                              <span>
                                {copiedInviteId === selectedInstitution.id ? "Link Copied" : "Copy Invite Link"}
                              </span>
                            </button>
                            {onPreviewInvite && (
                              <button
                                type="button"
                                onClick={() => onPreviewInvite(selectedInstitution.inviteToken!)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0071e3]/15 hover:bg-[#0071e3]/25 border border-[#0071e3]/30 text-xs font-semibold text-[#38bdf8] transition-all cursor-pointer"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                                <span>Open Invite Screen</span>
                              </button>
                            )}
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => handleResendInvite(selectedInstitution)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/10 border border-white/10 text-xs font-medium text-[#86868b] hover:text-white transition-all cursor-pointer"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>Resend Invite</span>
                        </button>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-4 mt-2 text-xs sm:text-sm text-[#86868b]">
                      {selectedInstitution.location && (
                        <span className="inline-flex items-center gap-1.5">
                          <MapPin className="h-4 w-4" />
                          <span>{selectedInstitution.location}</span>
                        </span>
                      )}
                      {selectedInstitution.contactEmail && (
                        <span className="inline-flex items-center gap-1.5">
                          <Mail className="h-4 w-4" />
                          <span>{selectedInstitution.contactEmail}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="px-4 py-2.5 rounded-2xl bg-black/50 border border-white/[0.08]">
                    <span className="block text-[11px] uppercase tracking-wider text-[#ff9f0a] font-semibold">
                      Teachers
                    </span>
                    <span className="text-xl font-bold text-white tabular-nums">
                      {selectedCounts.teachers}
                    </span>
                  </div>
                  <div className="px-4 py-2.5 rounded-2xl bg-black/50 border border-white/[0.08]">
                    <span className="block text-[11px] uppercase tracking-wider text-[#38bdf8] font-semibold">
                      Students
                    </span>
                    <span className="text-xl font-bold text-white tabular-nums">
                      {selectedCounts.students}
                    </span>
                  </div>
                </div>
              </div>

              {/* Tabs & Member Search */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="relative inline-grid grid-cols-2 p-1 rounded-xl bg-[#161618] border border-white/10 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setMemberTab("teachers")}
                    className={`relative z-10 flex items-center justify-center gap-2 px-5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                      memberTab === "teachers" ? "text-black" : "text-[#86868b] hover:text-white"
                    }`}
                  >
                    {memberTab === "teachers" && (
                      <motion.div
                        layoutId="meadmin-member-tab"
                        className="absolute inset-0 rounded-lg bg-[#ff9f0a] z-[-1]"
                        transition={{ type: "spring", stiffness: 500, damping: 35 }}
                      />
                    )}
                    <BookOpen className="h-4 w-4" />
                    <span>Teachers ({selectedCounts.teachers})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMemberTab("students")}
                    className={`relative z-10 flex items-center justify-center gap-2 px-5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                      memberTab === "students" ? "text-white" : "text-[#86868b] hover:text-white"
                    }`}
                  >
                    {memberTab === "students" && (
                      <motion.div
                        layoutId="meadmin-member-tab"
                        className="absolute inset-0 rounded-lg bg-[#0071e3] z-[-1]"
                        transition={{ type: "spring", stiffness: 500, damping: 35 }}
                      />
                    )}
                    <GraduationCap className="h-4 w-4" />
                    <span>Students ({selectedCounts.students})</span>
                  </button>
                </div>

                <div className="relative w-full sm:w-96">
                  <Search className="h-4 w-4 text-[#86868b] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder={`Search ${memberTab} by name, email, or ID`}
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#161618] border border-white/10 text-sm text-white placeholder-[#86868b] outline-none focus:border-[#0071e3] transition-all"
                  />
                </div>
              </div>

              {/* Member Roster Table */}
              <div className="flex-1 rounded-3xl bg-[#161618] border border-white/10 overflow-hidden">
                {selectedInstitutionMembers.length === 0 ? (
                  <div className="min-h-[260px] p-10 sm:p-14 text-center flex flex-col items-center justify-center gap-3">
                    <div className="h-12 w-12 rounded-2xl bg-white/[0.05] border border-white/10 flex items-center justify-center">
                      {memberTab === "teachers" ? (
                        <BookOpen className="h-6 w-6 text-[#ff9f0a]" />
                      ) : (
                        <GraduationCap className="h-6 w-6 text-[#38bdf8]" />
                      )}
                    </div>
                    <h3 className="text-base font-semibold text-white">
                      No {memberTab} enrolled yet
                    </h3>
                    <p className="text-xs sm:text-sm text-[#86868b] max-w-md">
                      {memberTab === "teachers"
                        ? `Teachers who select "${selectedInstitution.name}" during Sign Up will be listed here.`
                        : `Students who select "${selectedInstitution.name}" during Sign Up will be listed here.`}
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[680px] text-left border-collapse">
                      <thead>
                        <tr className="border-b border-white/[0.08] bg-black/30 text-[11px] font-semibold uppercase tracking-wider text-[#86868b]">
                          <th className="px-6 py-3.5">Name</th>
                          <th className="px-6 py-3.5">Email</th>
                          <th className="px-6 py-3.5">
                            {memberTab === "teachers" ? "Faculty ID" : "Roll No / PRN"}
                          </th>
                          <th className="px-6 py-3.5">
                            {memberTab === "teachers" ? "Department" : "Program / Branch"}
                          </th>
                          <th className="px-6 py-3.5">Joined</th>
                          <th className="px-6 py-3.5 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06] text-sm">
                        {selectedInstitutionMembers.map((member) => (
                          <tr key={member.id} className="hover:bg-white/[0.02] transition-colors">
                            <td className="px-6 py-4 font-semibold text-white">
                              {member.name}
                            </td>
                            <td className="px-6 py-4 text-[#86868b]">{member.email}</td>
                            <td className="px-6 py-4 font-mono text-xs text-white/80">
                              {member.idNumber || "Unspecified"}
                            </td>
                            <td className="px-6 py-4 text-[#86868b]">
                              {member.department || "Unspecified"}
                            </td>
                            <td className="px-6 py-4 text-xs text-[#86868b]">
                              {formatShortDate(member.joinedAt)}
                            </td>
                            <td className="px-6 py-4 text-right">
                              <button
                                type="button"
                                onClick={() => handleRemoveMember(member.id)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#ff453a] bg-[#ff453a]/10 hover:bg-[#ff453a]/20 border border-[#ff453a]/25 transition-all cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>Remove</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Add Institution Modal */}
      <AnimatePresence>
        {showAddModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setShowAddModal(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: 0.18 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-3xl bg-[#161618] border border-white/15 shadow-2xl p-6 sm:p-7 flex flex-col gap-5 max-h-[90dvh] overflow-y-auto"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-white">Add Institute</h2>
                  <p className="text-xs sm:text-sm text-[#86868b] mt-1">
                    Teachers and students will be able to select this institution when signing up.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="p-2 rounded-xl text-[#86868b] hover:text-white hover:bg-white/[0.08] cursor-pointer"
                >
                  <X className="h-4.5 w-4.5" />
                </button>
              </div>

              <form onSubmit={handleAddInstitution} className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wider text-[#86868b]">
                    Institution Name
                  </label>
                  <input
                    type="text"
                    value={instName}
                    onChange={(e) => setInstName(e.target.value)}
                    placeholder="Enter college, university, or school name"
                    className="w-full px-4 py-3 rounded-xl bg-black/60 border border-white/10 text-sm text-white placeholder-[#86868b] outline-none focus:border-[#0071e3] transition-all"
                    autoFocus
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wider text-[#86868b]">
                      Short Code (Optional)
                    </label>
                    <input
                      type="text"
                      value={instCode}
                      onChange={(e) => setInstCode(e.target.value)}
                      placeholder={previewCode}
                      className="w-full px-4 py-3 rounded-xl bg-black/60 border border-white/10 text-sm font-mono uppercase text-white placeholder-[#86868b] outline-none focus:border-[#0071e3] transition-all"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wider text-[#86868b]">
                      City / Location (Optional)
                    </label>
                    <input
                      type="text"
                      value={instLocation}
                      onChange={(e) => setInstLocation(e.target.value)}
                      placeholder="City or campus location"
                      className="w-full px-4 py-3 rounded-xl bg-black/60 border border-white/10 text-sm text-white placeholder-[#86868b] outline-none focus:border-[#0071e3] transition-all"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wider text-[#86868b]">
                    Institute Admin Email / Gmail
                  </label>
                  <input
                    type="email"
                    value={instEmail}
                    onChange={(e) => setInstEmail(e.target.value)}
                    placeholder="institute.admin@gmail.com"
                    required
                    className="w-full px-4 py-3 rounded-xl bg-black/60 border border-white/10 text-sm text-white placeholder-[#86868b] outline-none focus:border-[#0071e3] transition-all"
                  />
                  <p className="text-[11px] text-[#86868b]">
                    An invitation link is created for this email so the institute can confirm and set its own password. Automated email delivery activates once backend SMTP or Supabase Auth is connected.
                  </p>
                </div>

                {formError && (
                  <div className="p-3 rounded-xl bg-[#ff453a]/10 border border-[#ff453a]/30 text-xs text-[#ff453a]">
                    {formError}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAddModal(false)}
                    className="px-4 py-2.5 rounded-full bg-white/[0.06] border border-white/10 hover:bg-white/12 text-xs sm:text-sm font-semibold text-[#86868b] hover:text-white transition-all cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-6 py-2.5 rounded-full bg-white text-black text-xs sm:text-sm font-bold hover:bg-neutral-200 transition-all cursor-pointer"
                  >
                    Create Institute
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Invite Created Modal */}
      <AnimatePresence>
        {recentInviteInstitution && recentInviteInstitution.inviteToken && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setRecentInviteInstitution(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: 0.18 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-3xl bg-[#161618] border border-white/15 shadow-2xl p-6 sm:p-7 flex flex-col gap-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="h-11 w-11 rounded-2xl bg-[#30d158]/15 border border-[#30d158]/30 flex items-center justify-center shrink-0">
                    <Send className="h-5 w-5 text-[#30d158]" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-white">Invite Ready</h2>
                    <p className="text-xs text-[#86868b]">
                      {recentInviteInstitution.name} ({recentInviteInstitution.contactEmail})
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setRecentInviteInstitution(null)}
                  className="p-2 rounded-xl text-[#86868b] hover:text-white hover:bg-white/[0.08] cursor-pointer"
                >
                  <X className="h-4.5 w-4.5" />
                </button>
              </div>

              <p className="text-xs sm:text-sm text-[#86868b] leading-relaxed">
                In staging mode, real Gmail delivery is not active yet. Share or open this invite link to preview what <span className="text-white font-medium">{recentInviteInstitution.contactEmail}</span> will see to confirm and create the institute password.
              </p>

              <div className="p-3 rounded-xl bg-black/60 border border-white/10 font-mono text-[11px] text-[#38bdf8] break-all">
                {buildInstitutionInviteUrl(recentInviteInstitution.inviteToken)}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => handleCopyInviteLink(recentInviteInstitution)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-white/[0.06] border border-white/10 hover:bg-white/12 text-xs sm:text-sm font-semibold text-white transition-all cursor-pointer"
                >
                  {copiedInviteId === recentInviteInstitution.id ? (
                    <Check className="h-4 w-4 text-[#30d158]" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                  <span>
                    {copiedInviteId === recentInviteInstitution.id ? "Copied" : "Copy Invite Link"}
                  </span>
                </button>
                {onPreviewInvite && (
                  <button
                    type="button"
                    onClick={() => {
                      const token = recentInviteInstitution.inviteToken!;
                      setRecentInviteInstitution(null);
                      onPreviewInvite(token);
                    }}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-[#30d158] hover:bg-[#34e060] text-black text-xs sm:text-sm font-bold transition-all cursor-pointer"
                  >
                    <ExternalLink className="h-4 w-4" />
                    <span>Open Invite Screen</span>
                  </button>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Confirm Remove Institution Modal */}
      <AnimatePresence>
        {institutionToDelete && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setInstitutionToDelete(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: 0.18 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-3xl bg-[#161618] border border-white/15 shadow-2xl p-6 flex flex-col gap-4"
            >
              <div className="flex items-center gap-3">
                <div className="h-11 w-11 rounded-2xl bg-[#ff453a]/15 border border-[#ff453a]/30 flex items-center justify-center shrink-0">
                  <AlertTriangle className="h-5 w-5 text-[#ff453a]" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-white">Remove Institute?</h2>
                  <p className="text-xs text-[#86868b] mt-0.5">
                    This action removes the institution and its enrolled roster from this console.
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-black/50 border border-white/[0.08] text-sm">
                <p className="font-semibold text-white">{institutionToDelete.name}</p>
                <p className="text-xs text-[#86868b] mt-0.5 font-mono">
                  {institutionToDelete.code}
                </p>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setInstitutionToDelete(null)}
                  className="px-4 py-2.5 rounded-full bg-white/[0.06] border border-white/10 hover:bg-white/12 text-xs sm:text-sm font-semibold text-[#86868b] hover:text-white transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeleteInstitution}
                  className="px-5 py-2.5 rounded-full bg-[#ff453a] hover:bg-[#ff5e54] text-white text-xs sm:text-sm font-bold transition-all cursor-pointer"
                >
                  Remove Institute
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
