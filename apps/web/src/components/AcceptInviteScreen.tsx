"use client";

import React, { useMemo, useState } from "react";
import { motion } from "motion/react";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronLeft,
  Eye,
  EyeOff,
  Lock,
  Mail,
  MapPin,
  ShieldCheck,
  User
} from "lucide-react";
import { PlatformInstitution, PlatformStore } from "@/lib/platformStore";
import { AppleLoader } from "./ui/AppleLoader";

interface AcceptInviteScreenProps {
  token: string;
  onExitHome: () => void;
  onGoToAdminLogin: () => void;
}

export function AcceptInviteScreen({
  token,
  onExitHome,
  onGoToAdminLogin
}: AcceptInviteScreenProps) {
  const initialInstitution = useMemo<PlatformInstitution | null>(
    () => PlatformStore.getInstitutionByInviteToken(token),
    [token]
  );

  const [institution, setInstitution] = useState<PlatformInstitution | null>(initialInstitution);
  const [adminName, setAdminName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(initialInstitution?.inviteStatus === "accepted");

  const handleConfirmInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!adminName.trim()) {
      setErrorMsg("Please enter the institute administrator name.");
      return;
    }
    if (password.length < 8) {
      setErrorMsg("Please create a password with at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const updated = await PlatformStore.acceptInstitutionInvite({
        token,
        adminName,
        password
      });
      setInstitution(updated);
      setAccepted(true);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Could not accept invitation.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full bg-black text-[#f5f5f7] flex flex-col relative overflow-x-hidden antialiased">
      {/* Ambient Lighting */}
      <div className="pointer-events-none fixed -top-40 left-1/2 -translate-x-1/2 w-[900px] h-[440px] bg-[#30d158]/12 blur-[160px] rounded-full" />
      <div className="pointer-events-none fixed bottom-0 right-0 w-[520px] h-[340px] bg-[#0071e3]/12 blur-[160px] rounded-full" />

      <header className="relative z-10 w-full px-4 sm:px-8 lg:px-10 py-5 flex items-center justify-between border-b border-white/[0.08] bg-black/50 backdrop-blur-xl">
        <button
          type="button"
          onClick={onExitHome}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#161618]/90 hover:bg-[#1c1c1e] text-xs sm:text-sm font-medium text-[#86868b] hover:text-white border border-white/10 transition-all cursor-pointer"
        >
          <ChevronLeft className="h-4 w-4" />
          <span>Home</span>
        </button>

        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold uppercase tracking-wider bg-[#30d158]/15 text-[#30d158] border border-[#30d158]/30">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>Institution Invitation</span>
        </span>
      </header>

      <main className="relative z-10 flex-1 w-full flex items-center justify-center p-4 sm:p-8">
        {!institution ? (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="w-full max-w-lg rounded-3xl bg-[#161618]/95 border border-white/10 p-8 sm:p-10 text-center flex flex-col items-center gap-4 shadow-2xl"
          >
            <div className="h-14 w-14 rounded-2xl bg-[#ff453a]/15 border border-[#ff453a]/30 flex items-center justify-center">
              <AlertTriangle className="h-7 w-7 text-[#ff453a]" />
            </div>
            <h1 className="text-2xl font-bold text-white">Invitation Not Found</h1>
            <p className="text-sm text-[#86868b] leading-relaxed">
              This invitation link is invalid, expired, or belongs to a different browser session in staging mode. Ask the Axiom platform owner to resend your invite link.
            </p>
            <button
              type="button"
              onClick={onExitHome}
              className="mt-2 px-6 py-2.5 rounded-full bg-white text-black text-sm font-bold hover:bg-neutral-200 transition-all cursor-pointer"
            >
              Return Home
            </button>
          </motion.div>
        ) : accepted ? (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="w-full max-w-lg rounded-3xl bg-[#161618]/95 border border-white/10 p-8 sm:p-10 text-center flex flex-col items-center gap-5 shadow-2xl"
          >
            <div className="h-16 w-16 rounded-2xl bg-[#30d158]/15 border border-[#30d158]/30 flex items-center justify-center">
              <CheckCircle2 className="h-8 w-8 text-[#30d158]" />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                Institution Activated
              </h1>
              <p className="text-sm text-[#86868b] mt-2 leading-relaxed">
                <span className="text-white font-semibold">{institution.name}</span> is confirmed and your institute password has been created.
              </p>
            </div>
            <div className="w-full rounded-2xl bg-black/50 border border-white/[0.08] p-4 text-left text-xs flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#86868b]">Institution Code</span>
                <span className="font-mono text-white">{institution.code}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#86868b]">Admin Email</span>
                <span className="text-white truncate">{institution.contactEmail}</span>
              </div>
              {institution.adminName && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#86868b]">Administrator</span>
                  <span className="text-white">{institution.adminName}</span>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={onGoToAdminLogin}
              className="w-full py-3.5 px-6 rounded-xl bg-[#30d158] hover:bg-[#34e060] text-black text-sm sm:text-base font-bold transition-all shadow-lg cursor-pointer"
            >
              Go to Institution Admin Login
            </button>
          </motion.div>
        ) : (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="w-full max-w-5xl rounded-3xl bg-[#161618]/95 border border-white/10 overflow-hidden grid grid-cols-1 lg:grid-cols-12 shadow-2xl"
          >
            {/* Left Invitation Summary */}
            <section className="lg:col-span-5 bg-[#0e0e10] border-b lg:border-b-0 lg:border-r border-white/[0.08] p-7 sm:p-9 flex flex-col justify-between gap-6">
              <div className="flex flex-col gap-5">
                <div className="h-12 w-12 rounded-2xl bg-[#30d158]/15 border border-[#30d158]/30 flex items-center justify-center">
                  <Building2 className="h-6 w-6 text-[#30d158]" />
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#30d158]">
                    You Are Invited
                  </p>
                  <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1.5 leading-snug">
                    {institution.name}
                  </h1>
                  <p className="text-sm text-[#86868b] mt-2.5 leading-relaxed">
                    Your email has been invited to register and manage <span className="text-white font-medium">{institution.name}</span> on Axiom. Confirm this invitation and create your institution password to activate your portal.
                  </p>
                </div>

                <div className="rounded-2xl bg-black/50 border border-white/[0.08] p-4 flex flex-col gap-2.5 text-xs">
                  <div className="flex items-center gap-2 text-[#86868b]">
                    <Mail className="h-3.5 w-3.5 shrink-0 text-[#38bdf8]" />
                    <span className="text-white break-all">{institution.contactEmail}</span>
                  </div>
                  <div className="flex items-center gap-2 text-[#86868b]">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#30d158]" />
                    <span>Code: <span className="font-mono text-white">{institution.code}</span></span>
                  </div>
                  {institution.location && (
                    <div className="flex items-center gap-2 text-[#86868b]">
                      <MapPin className="h-3.5 w-3.5 shrink-0" />
                      <span>{institution.location}</span>
                    </div>
                  )}
                </div>
              </div>

              <p className="text-[11px] text-[#86868b]">
                Once activated, students and teachers from {institution.name} can join under your institution during Sign Up.
              </p>
            </section>

            {/* Right Confirm & Password Form */}
            <section className="lg:col-span-7 p-7 sm:p-10 flex flex-col justify-center">
              <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                Confirm &amp; Create Institute Password
              </h2>
              <p className="text-xs sm:text-sm text-[#86868b] mt-1.5">
                Set up the administrator password for {institution.contactEmail}.
              </p>

              <form onSubmit={handleConfirmInvite} className="mt-6 flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wider text-[#86868b]">
                    Administrator Name
                  </label>
                  <div className="relative flex items-center">
                    <User className="h-4 w-4 text-[#86868b] absolute left-3.5 pointer-events-none" />
                    <input
                      type="text"
                      value={adminName}
                      onChange={(e) => setAdminName(e.target.value)}
                      placeholder="Full name of institute admin"
                      className="w-full pl-10 pr-4 py-3 rounded-xl bg-black/60 border border-white/10 text-sm text-white placeholder-[#86868b] outline-none focus:border-[#30d158] transition-all"
                      autoFocus
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wider text-[#86868b]">
                    Create Institute Password
                  </label>
                  <div className="relative flex items-center">
                    <Lock className="h-4 w-4 text-[#86868b] absolute left-3.5 pointer-events-none" />
                    <input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 8 characters"
                      autoComplete="new-password"
                      className="w-full pl-10 pr-10 py-3 rounded-xl bg-black/60 border border-white/10 text-sm text-white placeholder-[#86868b] outline-none focus:border-[#30d158] transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 text-[#86868b] hover:text-white transition-colors cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wider text-[#86868b]">
                    Confirm Password
                  </label>
                  <div className="relative flex items-center">
                    <Lock className="h-4 w-4 text-[#86868b] absolute left-3.5 pointer-events-none" />
                    <input
                      type={showPassword ? "text" : "password"}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      autoComplete="new-password"
                      className="w-full pl-10 pr-4 py-3 rounded-xl bg-black/60 border border-white/10 text-sm text-white placeholder-[#86868b] outline-none focus:border-[#30d158] transition-all"
                    />
                  </div>
                </div>

                {errorMsg && (
                  <div className="p-3 rounded-xl bg-[#ff453a]/10 border border-[#ff453a]/30 text-xs text-[#ff453a]">
                    {errorMsg}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full mt-2 py-3.5 px-6 rounded-xl bg-[#30d158] hover:bg-[#34e060] text-black text-sm sm:text-base font-bold transition-all shadow-lg active:scale-[0.99] cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {submitting ? (
                    <AppleLoader size="sm" />
                  ) : (
                    <span>Confirm &amp; Activate Institute</span>
                  )}
                </button>
              </form>
            </section>
          </motion.div>
        )}
      </main>
    </div>
  );
}
