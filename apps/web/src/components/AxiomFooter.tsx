"use client";

import React, { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  MessageSquare,
  Send,
  ShieldCheck,
  User,
  X
} from "lucide-react";
import { AxiomLogo } from "./AxiomLogo";
import { AppleLoader } from "./ui/AppleLoader";
import {
  changeAccountPassword,
  clearPasswordResetChallenge,
  completeLocalPasswordReset,
  evaluatePasswordStrength,
  requestPasswordReset,
  saveContactInquiry,
  verifyPasswordResetCode
} from "@/lib/accountSecurity";
import { isSupabaseConfigured } from "@/erp/supabase";

interface AxiomFooterProps {
  onStart: () => void;
  onHowItWorks?: () => void;
  onDownloadExe?: () => void;
  onOpenAdminErp?: () => void;
  wordmark?: string;
  wordmarkUppercase?: boolean;
  showDetails?: boolean;
  showWordmark?: boolean;
}

type SecurityTab = "change" | "forgot";
type ForgotStep = "request" | "verify" | "reset" | "done";

const SUPPORT_EMAIL = "support@axiom.edu";

function StrengthBars({ password }: { password: string }) {
  const strength = useMemo(() => evaluatePasswordStrength(password), [password]);
  if (!password) return null;

  const barColor =
    strength.score >= 4
      ? "bg-[#30d158]"
      : strength.score >= 2
        ? "bg-[#ff9f0a]"
        : "bg-[#ff453a]";

  return (
    <div className="flex flex-col gap-1.5 mt-1">
      <div className="grid grid-cols-4 gap-1.5">
        {[1, 2, 3, 4].map((step) => (
          <div
            key={step}
            className={`h-1 rounded-full transition-colors ${
              strength.score >= step ? barColor : "bg-white/10"
            }`}
          />
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#86868b]">
        <span>
          Strength: <span className="text-white font-medium">{strength.label}</span>
        </span>
        <span>
          {!strength.hasMinLength
            ? "Use at least 8 characters"
            : !strength.hasNumber
              ? "Add a number for better strength"
              : !strength.hasUpper
                ? "Add an uppercase letter"
                : "Strong password"}
        </span>
      </div>
    </div>
  );
}

export function AxiomFooter({
  onStart,
  onHowItWorks,
  onDownloadExe,
  onOpenAdminErp,
  wordmark = "AXIOM",
  wordmarkUppercase = true,
  showDetails = true,
  showWordmark = true
}: AxiomFooterProps) {
  const isLongWordmark = wordmark.length > 6;
  const [copiedEmail, setCopiedEmail] = useState(false);

  // Contact modal state
  const [showContactModal, setShowContactModal] = useState(false);
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactTopic, setContactTopic] = useState("General Inquiry");
  const [contactMessage, setContactMessage] = useState("");
  const [contactError, setContactError] = useState<string | null>(null);
  const [contactSuccess, setContactSuccess] = useState<string | null>(null);

  // Account Security modal state (Change / Forgot Password)
  const [showSecurityModal, setShowSecurityModal] = useState(false);
  const [securityTab, setSecurityTab] = useState<SecurityTab>("change");

  // Change password state
  const [cpEmail, setCpEmail] = useState("");
  const [cpCurrent, setCpCurrent] = useState("");
  const [cpNew, setCpNew] = useState("");
  const [cpConfirm, setCpConfirm] = useState("");
  const [cpShowPasswords, setCpShowPasswords] = useState(false);
  const [cpSubmitting, setCpSubmitting] = useState(false);
  const [cpError, setCpError] = useState<string | null>(null);
  const [cpSuccess, setCpSuccess] = useState<string | null>(null);

  // Forgot password state
  const [fpStep, setFpStep] = useState<ForgotStep>("request");
  const [fpEmail, setFpEmail] = useState("");
  const [fpCode, setFpCode] = useState("");
  const [fpPreviewCode, setFpPreviewCode] = useState<string | null>(null);
  const [fpNew, setFpNew] = useState("");
  const [fpConfirm, setFpConfirm] = useState("");
  const [fpShowPassword, setFpShowPassword] = useState(false);
  const [fpSubmitting, setFpSubmitting] = useState(false);
  const [fpError, setFpError] = useState<string | null>(null);
  const [fpMessage, setFpMessage] = useState<string | null>(null);

  const openSecurityModal = (tab: SecurityTab) => {
    setSecurityTab(tab);
    setCpError(null);
    setCpSuccess(null);
    setFpError(null);
    setFpMessage(null);
    if (tab === "forgot") {
      setFpStep("request");
      setFpCode("");
      setFpPreviewCode(null);
      setFpNew("");
      setFpConfirm("");
      clearPasswordResetChallenge();
    }
    setShowSecurityModal(true);
  };

  const closeSecurityModal = () => {
    setShowSecurityModal(false);
    clearPasswordResetChallenge();
  };

  const handleCopySupportEmail = async () => {
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleContactSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setContactError(null);
    setContactSuccess(null);
    try {
      saveContactInquiry({
        name: contactName,
        email: contactEmail,
        topic: contactTopic,
        message: contactMessage
      });
      setContactSuccess(
        "Message saved. Automated email delivery will activate once the backend mail service is connected."
      );
      setContactName("");
      setContactEmail("");
      setContactMessage("");
    } catch (err: unknown) {
      setContactError(err instanceof Error ? err.message : "Could not send message.");
    }
  };

  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCpError(null);
    setCpSuccess(null);

    if (cpNew !== cpConfirm) {
      setCpError("New passwords do not match.");
      return;
    }

    setCpSubmitting(true);
    try {
      const result = await changeAccountPassword({
        email: cpEmail,
        currentPassword: cpCurrent,
        newPassword: cpNew
      });
      setCpSuccess(result.message);
      setCpCurrent("");
      setCpNew("");
      setCpConfirm("");
    } catch (err: unknown) {
      setCpError(err instanceof Error ? err.message : "Could not update password.");
    } finally {
      setCpSubmitting(false);
    }
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setFpError(null);
    setFpMessage(null);
    setFpSubmitting(true);
    try {
      const result = await requestPasswordReset(fpEmail);
      setFpMessage(result.message);
      if (result.mode === "supabase") {
        setFpStep("done");
      } else {
        setFpPreviewCode(result.stagingPreviewCode || null);
        setFpStep("verify");
      }
    } catch (err: unknown) {
      setFpError(err instanceof Error ? err.message : "Could not start password reset.");
    } finally {
      setFpSubmitting(false);
    }
  };

  const handleVerifyResetCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setFpError(null);
    setFpSubmitting(true);
    try {
      await verifyPasswordResetCode({
        email: fpEmail,
        code: fpCode
      });
      setFpStep("reset");
    } catch (err: unknown) {
      setFpError(err instanceof Error ? err.message : "Invalid verification code.");
    } finally {
      setFpSubmitting(false);
    }
  };

  const handleCompleteReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setFpError(null);
    if (fpNew !== fpConfirm) {
      setFpError("Passwords do not match.");
      return;
    }
    setFpSubmitting(true);
    try {
      const message = await completeLocalPasswordReset({
        email: fpEmail,
        newPassword: fpNew
      });
      setFpMessage(message);
      setFpPreviewCode(null);
      setFpNew("");
      setFpConfirm("");
      setFpStep("done");
    } catch (err: unknown) {
      setFpError(err instanceof Error ? err.message : "Could not reset password.");
    } finally {
      setFpSubmitting(false);
    }
  };

  const currentYear = new Date().getFullYear();

  return (
    <>
      <footer className={`relative z-10 w-full overflow-hidden ${showDetails ? "mt-12 border-t border-white/[0.08] bg-gradient-to-b from-black via-[#060608] to-black" : "mt-8 bg-black"}`}>
        {/* Subtle Ambient Glow Behind Footer */}
        <div className="pointer-events-none absolute bottom-0 left-1/2 -translate-x-1/2 w-[90vw] max-w-[1400px] h-[300px] bg-gradient-to-t from-[#0071e3]/15 via-[#6366f1]/08 to-transparent blur-[120px] rounded-full" />

        {/* Main Footer Columns */}
        {showDetails && (
        <div className="relative z-10 w-full max-w-[1440px] mx-auto px-4 sm:px-10 lg:px-16 pt-14 pb-10">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10 lg:gap-8">
            {/* About App Column */}
            <div className="lg:col-span-5 flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <AxiomLogo className="h-9 w-9" />
                <div>
                  <span className="text-lg font-bold tracking-tight text-white">Axiom</span>
                  <span className="block text-[11px] font-medium uppercase tracking-wider text-[#86868b]">
                    Local-First Academic AI
                  </span>
                </div>
              </div>
              <p className="text-xs sm:text-sm text-[#86868b] leading-relaxed max-w-md">
                Axiom is an air-gapped, curriculum-aware learning and teaching platform. Powered by local Ollama models, LanceDB vector search, portable <code className="text-white/90 font-mono text-xs bg-white/[0.06] px-1.5 py-0.5 rounded border border-white/10">.rssh</code> course hubs, and a multi-tenant Institution Admin ERP.
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] font-medium">
                <span className="px-2.5 py-1 rounded-full bg-[#30d158]/10 border border-[#30d158]/25 text-[#30d158]">
                  Offline First
                </span>
                <span className="px-2.5 py-1 rounded-full bg-[#0071e3]/10 border border-[#0071e3]/25 text-[#38bdf8]">
                  Syllabus Grounded
                </span>
                <span className="px-2.5 py-1 rounded-full bg-white/[0.05] border border-white/10 text-white/75">
                  v2.4
                </span>
              </div>
            </div>

            {/* Platform Links */}
            <div className="lg:col-span-2 flex flex-col gap-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
                Platform
              </h3>
              <nav className="flex flex-col gap-2.5 text-xs sm:text-sm text-[#86868b]">
                <button
                  type="button"
                  onClick={onStart}
                  className="text-left hover:text-white transition-colors cursor-pointer"
                >
                  Get Started
                </button>
                <button
                  type="button"
                  onClick={onHowItWorks}
                  className="text-left hover:text-white transition-colors cursor-pointer"
                >
                  Architecture
                </button>
                <button
                  type="button"
                  onClick={onDownloadExe}
                  className="text-left hover:text-white transition-colors cursor-pointer"
                >
                  Download EXE
                </button>
                <button
                  type="button"
                  onClick={onOpenAdminErp}
                  className="text-left hover:text-white transition-colors cursor-pointer"
                >
                  Institution ERP
                </button>
              </nav>
            </div>

            {/* Account Security Column */}
            <div className="lg:col-span-2 flex flex-col gap-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
                Account Security
              </h3>
              <div className="flex flex-col gap-2.5 text-xs sm:text-sm text-[#86868b]">
                <button
                  type="button"
                  onClick={() => openSecurityModal("change")}
                  className="flex items-center gap-2 text-left hover:text-white transition-colors cursor-pointer"
                >
                  <KeyRound className="h-3.5 w-3.5 text-[#38bdf8] shrink-0" />
                  <span>Change Password</span>
                </button>
                <button
                  type="button"
                  onClick={() => openSecurityModal("forgot")}
                  className="flex items-center gap-2 text-left hover:text-white transition-colors cursor-pointer"
                >
                  <Lock className="h-3.5 w-3.5 text-[#ff9f0a] shrink-0" />
                  <span>Forgot Password</span>
                </button>
                <p className="text-[11px] text-[#86868b]/80 pt-1 leading-relaxed">
                  {isSupabaseConfigured
                    ? "Secured by Supabase Auth."
                    : "Works locally now; syncs to backend once connected."}
                </p>
              </div>
            </div>

            {/* Contact Column */}
            <div className="lg:col-span-3 flex flex-col gap-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
                Contact
              </h3>
              <p className="text-xs sm:text-sm text-[#86868b] leading-relaxed">
                Questions about deployment, institution onboarding, or curriculum packages? Reach out to our team.
              </p>
              <div className="flex flex-col gap-2 pt-1">
                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.08]">
                  <div className="flex items-center gap-2 min-w-0">
                    <Mail className="h-4 w-4 text-[#0071e3] shrink-0" />
                    <span className="text-xs sm:text-sm text-white truncate">{SUPPORT_EMAIL}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopySupportEmail}
                    className="p-1.5 rounded-lg text-[#86868b] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
                    title="Copy email"
                  >
                    {copiedEmail ? (
                      <Check className="h-3.5 w-3.5 text-[#30d158]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setContactError(null);
                    setContactSuccess(null);
                    setShowContactModal(true);
                  }}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 hover:border-white/20 text-xs sm:text-sm font-semibold text-white transition-all cursor-pointer"
                >
                  <MessageSquare className="h-4 w-4" />
                  <span>Send a Message</span>
                </button>
              </div>
            </div>
          </div>

          {/* Legal / Copyright Divider Row */}
          <div className="mt-12 pt-6 border-t border-white/[0.06] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-[#86868b]">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#30d158] shrink-0" />
              <span>Copyright {currentYear} Axiom Learning Systems. All rights reserved.</span>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <span>Zero-Telemetry Local Architecture</span>
              <span className="text-white/20">|</span>
              <span>BE Computer Engineering Project</span>
            </div>
          </div>
        </div>
        )}

        {/* Giant Premium Cropped Wordmark */}
        {showWordmark && (
        <div
          aria-hidden="true"
          className={`relative w-full overflow-hidden select-none pointer-events-none pt-4 sm:pt-6 flex items-end justify-center ${
            isLongWordmark
              ? "h-[18.5vw] sm:h-[16.5vw] lg:h-[15vw] min-h-[80px] max-h-[255px]"
              : "h-[19vw] sm:h-[17vw] lg:h-[15.5vw] min-h-[82px] max-h-[260px]"
          }`}
        >
          <span
            className={`block w-full text-center font-light whitespace-nowrap leading-[0.76] translate-y-[16%] sm:translate-y-[19%] bg-gradient-to-b from-white/75 via-white/35 to-white/[0.04] bg-clip-text text-transparent ${
              wordmarkUppercase ? "uppercase" : ""
            } ${
              isLongWordmark
                ? "tracking-[-0.025em] text-[21.5vw] sm:text-[20.5vw] lg:text-[19.5vw]"
                : "tracking-[0.04em] text-[26vw] sm:text-[24vw] lg:text-[22vw]"
            }`}
          >
            {wordmark}
          </span>
        </div>
        )}
      </footer>

      {/* ─── CONTACT MODAL ─── */}
      <AnimatePresence>
        {showContactModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setShowContactModal(false)}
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
                  <h2 className="text-xl font-bold text-white">Contact Axiom</h2>
                  <p className="text-xs sm:text-sm text-[#86868b] mt-1">
                    Send feedback, institution inquiries, or technical support requests.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowContactModal(false)}
                  className="p-2 rounded-xl text-[#86868b] hover:text-white hover:bg-white/[0.08] cursor-pointer"
                >
                  <X className="h-4.5 w-4.5" />
                </button>
              </div>

              <form onSubmit={handleContactSubmit} className="flex flex-col gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wider text-[#86868b]">
                      Your Name
                    </label>
                    <div className="relative flex items-center">
                      <User className="h-4 w-4 text-[#86868b] absolute left-3.5 pointer-events-none" />
                      <input
                        type="text"
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        placeholder="Full name"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-black/60 border border-white/10 text-sm text-white placeholder-[#86868b] outline-none focus:border-[#0071e3]"
                      />
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wider text-[#86868b]">
                      Email Address
                    </label>
                    <div className="relative flex items-center">
                      <Mail className="h-4 w-4 text-[#86868b] absolute left-3.5 pointer-events-none" />
                      <input
                        type="email"
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        placeholder="you@domain.edu"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-black/60 border border-white/10 text-sm text-white placeholder-[#86868b] outline-none focus:border-[#0071e3]"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wider text-[#86868b]">
                    Topic
                  </label>
                  <select
                    value={contactTopic}
                    onChange={(e) => setContactTopic(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-black/60 border border-white/10 text-sm text-white outline-none focus:border-[#0071e3]"
                  >
                    <option value="General Inquiry">General Inquiry</option>
                    <option value="Institution Onboarding">Institution Onboarding</option>
                    <option value="Technical Support">Technical Support</option>
                    <option value="Bug Report">Bug Report</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold uppercase tracking-wider text-[#86868b]">
                    Message
                  </label>
                  <textarea
                    rows={4}
                    value={contactMessage}
                    onChange={(e) => setContactMessage(e.target.value)}
                    placeholder="Write your message here"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-black/60 border border-white/10 text-sm text-white placeholder-[#86868b] outline-none focus:border-[#0071e3] resize-none"
                  />
                </div>

                {contactError && (
                  <div className="p-3 rounded-xl bg-[#ff453a]/10 border border-[#ff453a]/30 text-xs text-[#ff453a]">
                    {contactError}
                  </div>
                )}

                {contactSuccess && (
                  <div className="p-3 rounded-xl bg-[#30d158]/10 border border-[#30d158]/30 text-xs text-[#30d158] flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{contactSuccess}</span>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowContactModal(false)}
                    className="px-4 py-2.5 rounded-full bg-white/[0.06] border border-white/10 hover:bg-white/12 text-xs sm:text-sm font-semibold text-[#86868b] hover:text-white cursor-pointer"
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-white text-black text-xs sm:text-sm font-bold hover:bg-neutral-200 cursor-pointer"
                  >
                    <Send className="h-4 w-4" />
                    <span>Send Message</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ─── CHANGE PASSWORD / FORGOT PASSWORD MODAL ─── */}
      <AnimatePresence>
        {showSecurityModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
            onClick={closeSecurityModal}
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
                  <h2 className="text-xl font-bold text-white">Account Security</h2>
                  <p className="text-xs sm:text-sm text-[#86868b] mt-1">
                    {isSupabaseConfigured
                      ? "Changes apply directly to your Supabase Auth account."
                      : "Full client-side flow active. Backend email and DB sync connect once Supabase URL is added."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeSecurityModal}
                  className="p-2 rounded-xl text-[#86868b] hover:text-white hover:bg-white/[0.08] cursor-pointer"
                >
                  <X className="h-4.5 w-4.5" />
                </button>
              </div>

              {/* Animated Segmented Tabs */}
              <div className="relative grid grid-cols-2 p-1 rounded-xl bg-black border border-white/10">
                <button
                  type="button"
                  onClick={() => openSecurityModal("change")}
                  className={`relative z-10 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                    securityTab === "change" ? "text-white" : "text-[#86868b] hover:text-white"
                  }`}
                >
                  {securityTab === "change" && (
                    <motion.div
                      layoutId="footer-security-tab"
                      className="absolute inset-0 rounded-lg bg-[#1c1c1e] border border-white/10 z-[-1]"
                      transition={{ type: "spring", stiffness: 500, damping: 35 }}
                    />
                  )}
                  Change Password
                </button>
                <button
                  type="button"
                  onClick={() => openSecurityModal("forgot")}
                  className={`relative z-10 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                    securityTab === "forgot" ? "text-white" : "text-[#86868b] hover:text-white"
                  }`}
                >
                  {securityTab === "forgot" && (
                    <motion.div
                      layoutId="footer-security-tab"
                      className="absolute inset-0 rounded-lg bg-[#1c1c1e] border border-white/10 z-[-1]"
                      transition={{ type: "spring", stiffness: 500, damping: 35 }}
                    />
                  )}
                  Forgot Password
                </button>
              </div>

              <AnimatePresence mode="wait" initial={false}>
                {securityTab === "change" ? (
                  <motion.form
                    key="change-pw"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16 }}
                    onSubmit={handleChangePasswordSubmit}
                    className="flex flex-col gap-4"
                  >
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-semibold uppercase tracking-wider text-[#86868b]">
                        Account Email
                      </label>
                      <div className="relative flex items-center">
                        <Mail className="h-4 w-4 text-[#86868b] absolute left-3.5 pointer-events-none" />
                        <input
                          type="email"
                          value={cpEmail}
                          onChange={(e) => setCpEmail(e.target.value)}
                          placeholder="you@institution.edu"
                          autoComplete="username"
                          className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-black/60 border border-white/10 text-sm text-white placeholder-[#86868b] outline-none focus:border-[#0071e3]"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-semibold uppercase tracking-wider text-[#86868b]">
                        Current Password
                      </label>
                      <div className="relative flex items-center">
                        <Lock className="h-4 w-4 text-[#86868b] absolute left-3.5 pointer-events-none" />
                        <input
                          type={cpShowPasswords ? "text" : "password"}
                          value={cpCurrent}
                          onChange={(e) => setCpCurrent(e.target.value)}
                          placeholder="Enter current password"
                          autoComplete="current-password"
                          className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-black/60 border border-white/10 text-sm text-white placeholder-[#86868b] outline-none focus:border-[#0071e3]"
                        />
                        <button
                          type="button"
                          onClick={() => setCpShowPasswords(!cpShowPasswords)}
                          className="absolute right-3 text-[#86868b] hover:text-white cursor-pointer"
                        >
                          {cpShowPasswords ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-semibold uppercase tracking-wider text-[#86868b]">
                        New Password
                      </label>
                      <div className="relative flex items-center">
                        <KeyRound className="h-4 w-4 text-[#86868b] absolute left-3.5 pointer-events-none" />
                        <input
                          type={cpShowPasswords ? "text" : "password"}
                          value={cpNew}
                          onChange={(e) => setCpNew(e.target.value)}
                          placeholder="Minimum 8 characters"
                          autoComplete="new-password"
                          className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-black/60 border border-white/10 text-sm text-white placeholder-[#86868b] outline-none focus:border-[#0071e3]"
                        />
                      </div>
                      <StrengthBars password={cpNew} />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-semibold uppercase tracking-wider text-[#86868b]">
                        Confirm New Password
                      </label>
                      <div className="relative flex items-center">
                        <Lock className="h-4 w-4 text-[#86868b] absolute left-3.5 pointer-events-none" />
                        <input
                          type={cpShowPasswords ? "text" : "password"}
                          value={cpConfirm}
                          onChange={(e) => setCpConfirm(e.target.value)}
                          placeholder="Re-enter new password"
                          autoComplete="new-password"
                          className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-black/60 border border-white/10 text-sm text-white placeholder-[#86868b] outline-none focus:border-[#0071e3]"
                        />
                      </div>
                    </div>

                    {cpError && (
                      <div className="p-3 rounded-xl bg-[#ff453a]/10 border border-[#ff453a]/30 text-xs text-[#ff453a]">
                        {cpError}
                      </div>
                    )}

                    {cpSuccess && (
                      <div className="p-3 rounded-xl bg-[#30d158]/10 border border-[#30d158]/30 text-xs text-[#30d158] flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        <span>{cpSuccess}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={cpSubmitting}
                      className="w-full py-3 rounded-xl bg-[#0071e3] hover:bg-[#0077ed] text-white text-sm font-semibold transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      {cpSubmitting ? <AppleLoader size="sm" /> : <span>Update Password</span>}
                    </button>
                  </motion.form>
                ) : (
                  <motion.div
                    key={`forgot-${fpStep}`}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16 }}
                  >
                    {fpStep === "request" && (
                      <form onSubmit={handleRequestReset} className="flex flex-col gap-4">
                        <p className="text-xs sm:text-sm text-[#86868b]">
                          Enter your account email. We will issue a verification code (or send a reset link once Supabase Auth is live).
                        </p>
                        <div className="flex flex-col gap-1.5">
                          <label className="text-xs font-semibold uppercase tracking-wider text-[#86868b]">
                            Registered Email
                          </label>
                          <div className="relative flex items-center">
                            <Mail className="h-4 w-4 text-[#86868b] absolute left-3.5 pointer-events-none" />
                            <input
                              type="email"
                              value={fpEmail}
                              onChange={(e) => setFpEmail(e.target.value)}
                              placeholder="you@institution.edu"
                              autoComplete="username"
                              className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-black/60 border border-white/10 text-sm text-white placeholder-[#86868b] outline-none focus:border-[#0071e3]"
                            />
                          </div>
                        </div>

                        {fpError && (
                          <div className="p-3 rounded-xl bg-[#ff453a]/10 border border-[#ff453a]/30 text-xs text-[#ff453a]">
                            {fpError}
                          </div>
                        )}

                        <button
                          type="submit"
                          disabled={fpSubmitting}
                          className="w-full py-3 rounded-xl bg-[#ff9f0a] hover:bg-[#ffb020] text-black text-sm font-bold transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
                        >
                          {fpSubmitting ? <AppleLoader size="sm" /> : <span>Send Verification Code</span>}
                        </button>
                      </form>
                    )}

                    {fpStep === "verify" && (
                      <form onSubmit={handleVerifyResetCode} className="flex flex-col gap-4">
                        {fpPreviewCode && (
                          <div className="p-3.5 rounded-2xl bg-[#ff9f0a]/10 border border-[#ff9f0a]/30 text-xs text-[#ff9f0a]">
                            <span className="block font-semibold">Staging Preview Code (Email Offline)</span>
                            <span className="block font-mono text-lg text-white tracking-[0.28em] mt-1">
                              {fpPreviewCode}
                            </span>
                          </div>
                        )}

                        <div className="flex flex-col gap-1.5">
                          <label className="text-xs font-semibold uppercase tracking-wider text-[#86868b]">
                            6-Digit Verification Code
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            value={fpCode}
                            onChange={(e) => setFpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                            placeholder="000000"
                            className="w-full px-4 py-3 rounded-xl bg-black/60 border border-white/10 text-center font-mono text-lg tracking-[0.35em] text-white placeholder-[#86868b] outline-none focus:border-[#0071e3]"
                          />
                        </div>

                        {fpError && (
                          <div className="p-3 rounded-xl bg-[#ff453a]/10 border border-[#ff453a]/30 text-xs text-[#ff453a]">
                            {fpError}
                          </div>
                        )}

                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              setFpStep("request");
                              setFpError(null);
                            }}
                            className="px-4 py-3 rounded-xl bg-white/[0.06] border border-white/10 text-xs font-semibold text-[#86868b] hover:text-white cursor-pointer"
                          >
                            Back
                          </button>
                          <button
                            type="submit"
                            disabled={fpSubmitting}
                            className="flex-1 py-3 rounded-xl bg-[#0071e3] hover:bg-[#0077ed] text-white text-sm font-semibold transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
                          >
                            {fpSubmitting ? <AppleLoader size="sm" /> : <span>Verify Code</span>}
                          </button>
                        </div>
                      </form>
                    )}

                    {fpStep === "reset" && (
                      <form onSubmit={handleCompleteReset} className="flex flex-col gap-4">
                        <p className="text-xs text-[#30d158] flex items-center gap-1.5">
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                          <span>Code verified for {fpEmail}. Set a new password below.</span>
                        </p>

                        <div className="flex flex-col gap-1.5">
                          <label className="text-xs font-semibold uppercase tracking-wider text-[#86868b]">
                            New Password
                          </label>
                          <div className="relative flex items-center">
                            <KeyRound className="h-4 w-4 text-[#86868b] absolute left-3.5 pointer-events-none" />
                            <input
                              type={fpShowPassword ? "text" : "password"}
                              value={fpNew}
                              onChange={(e) => setFpNew(e.target.value)}
                              placeholder="Minimum 8 characters"
                              autoComplete="new-password"
                              className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-black/60 border border-white/10 text-sm text-white placeholder-[#86868b] outline-none focus:border-[#0071e3]"
                            />
                            <button
                              type="button"
                              onClick={() => setFpShowPassword(!fpShowPassword)}
                              className="absolute right-3 text-[#86868b] hover:text-white cursor-pointer"
                            >
                              {fpShowPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                          </div>
                          <StrengthBars password={fpNew} />
                        </div>

                        <div className="flex flex-col gap-1.5">
                          <label className="text-xs font-semibold uppercase tracking-wider text-[#86868b]">
                            Confirm New Password
                          </label>
                          <div className="relative flex items-center">
                            <Lock className="h-4 w-4 text-[#86868b] absolute left-3.5 pointer-events-none" />
                            <input
                              type={fpShowPassword ? "text" : "password"}
                              value={fpConfirm}
                              onChange={(e) => setFpConfirm(e.target.value)}
                              placeholder="Re-enter new password"
                              autoComplete="new-password"
                              className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-black/60 border border-white/10 text-sm text-white placeholder-[#86868b] outline-none focus:border-[#0071e3]"
                            />
                          </div>
                        </div>

                        {fpError && (
                          <div className="p-3 rounded-xl bg-[#ff453a]/10 border border-[#ff453a]/30 text-xs text-[#ff453a]">
                            {fpError}
                          </div>
                        )}

                        <button
                          type="submit"
                          disabled={fpSubmitting}
                          className="w-full py-3 rounded-xl bg-[#30d158] hover:bg-[#34e060] text-black text-sm font-bold transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
                        >
                          {fpSubmitting ? <AppleLoader size="sm" /> : <span>Reset Password</span>}
                        </button>
                      </form>
                    )}

                    {fpStep === "done" && (
                      <div className="flex flex-col items-center text-center gap-4 py-3">
                        <div className="h-12 w-12 rounded-2xl bg-[#30d158]/15 border border-[#30d158]/30 flex items-center justify-center">
                          <CheckCircle2 className="h-6 w-6 text-[#30d158]" />
                        </div>
                        <div>
                          <h3 className="text-lg font-bold text-white">Done</h3>
                          <p className="text-xs sm:text-sm text-[#86868b] mt-1">
                            {fpMessage || "Your password recovery request is complete."}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={closeSecurityModal}
                          className="px-6 py-2.5 rounded-full bg-white text-black text-sm font-bold hover:bg-neutral-200 cursor-pointer"
                        >
                          Close
                        </button>
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
