import React, { useState } from "react";
import {
  GraduationCap,
  BookOpen,
  ShieldCheck,
  Layers,
  Sparkles,
  UserCheck,
  TrendingUp,
  Upload,
  FileText,
  Presentation,
  Package,
  Laptop,
  LogOut,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  Building2,
  Users,
  CalendarCheck,
  Award,
  Clock,
  Megaphone,
  Calendar,
  FileQuestion,
  Menu,
  X,
} from "lucide-react";
import { AxiomLogo } from "../AxiomLogo";
import { StudentTab } from "../student/StudentWorkspace";
import { TeacherTab } from "../teacher/TeacherWorkspace";
import { AdminTab } from "@/erp";
import { SystemDiagnostics, CloudAiConfig } from "@/lib/api";

interface WorkspaceSidebarProps {
  mode: "student" | "teacher" | "admin";
  portalView?: "workspace" | "erp";
  studentTab: StudentTab;
  setStudentTab: (tab: StudentTab) => void;
  teacherTab: TeacherTab;
  setTeacherTab: (tab: TeacherTab) => void;
  adminTab?: AdminTab;
  setAdminTab?: (tab: AdminTab) => void;
  activeSubject?: string;
  onOpenSubjectModal?: () => void;
  diagnostics: SystemDiagnostics | null;
  onOpenSpecsModal: () => void;
  onOpenLogoutConfirm: () => void;
  cloudConfig?: CloudAiConfig;
  onOpenAIModelModal?: () => void;
  selectedModel?: string;
  onSwitchToErp?: () => void;
  onReturnFromErp?: () => void;
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
  authenticatedUser?: {
    name: string;
    email: string;
    idNumber?: string;
    role: "student" | "teacher" | "admin";
  } | null;
}

export function WorkspaceSidebar({
  mode,
  portalView = "workspace",
  studentTab,
  setStudentTab,
  teacherTab,
  setTeacherTab,
  adminTab = "dashboard",
  setAdminTab,
  diagnostics,
  onOpenSpecsModal,
  onOpenLogoutConfirm,
  onSwitchToErp,
  onReturnFromErp,
  isMobileOpen = false,
  onCloseMobile,
  authenticatedUser = null,
}: WorkspaceSidebarProps) {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const effectiveCollapsed = isCollapsed && !isMobileOpen;

  const closeOnMobile = () => {
    if (isMobileOpen && onCloseMobile) {
      onCloseMobile();
    }
  };

  const getRoleHeader = () => {
    if (mode === "student") {
      return {
        title: "Student Workspace",
        subtitle: portalView === "erp" ? "Learner Profile • ERP Active" : "Learner Profile • Active",
        icon: <GraduationCap className="h-5 w-5" />,
        badgeBg: "bg-[#0071e3]/20 text-[#0071e3]",
        iconBg: "bg-[#0071e3]/15 text-[#0071e3] border-[#0071e3]/20",
      };
    }
    if (mode === "teacher") {
      return {
        title: "Teacher Studio",
        subtitle: portalView === "erp" ? "Faculty Profile • ERP Active" : "Faculty Profile • Active",
        icon: <BookOpen className="h-5 w-5" />,
        badgeBg: "bg-[#ff9f0a]/20 text-[#ff9f0a]",
        iconBg: "bg-[#ff9f0a]/15 text-[#ff9f0a] border-[#ff9f0a]/20",
      };
    }
    return {
      title: "Institution Admin",
      subtitle: "Enterprise ERP • Active",
      icon: <ShieldCheck className="h-5 w-5" />,
      badgeBg: "bg-emerald-500/20 text-emerald-400",
      iconBg: "bg-emerald-500/15 text-emerald-400 border-emerald-500/20",
    };
  };

  const roleInfo = getRoleHeader();
  const ramText = diagnostics?.hardware.ram_total_gb ? `${diagnostics.hardware.ram_total_gb} GB RAM` : null;
  const coresText = diagnostics?.hardware.cpu_cores ? `${diagnostics.hardware.cpu_cores} Cores` : null;
  const hardwareSummary = [ramText, coresText].filter(Boolean).join(" • ") || "Hardware Unknown";
  const specsTitle = ramText ? `Specs (${ramText})` : "Specs (Hardware Unknown)";

  return (
    <>
      {/* Mobile Drawer Backdrop */}
      {isMobileOpen && (
        <div
          aria-hidden="true"
          onClick={onCloseMobile}
          className="fixed inset-0 z-[45] bg-black/70 backdrop-blur-sm md:hidden animate-in fade-in duration-200"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 w-[min(20rem,calc(100vw-3rem))] border-r border-white/[0.08] bg-[#121214] flex flex-col justify-between transition-all duration-300 ease-in-out md:relative md:inset-auto md:z-20 md:flex-shrink-0 md:translate-x-0 md:visible ${
          isMobileOpen ? "translate-x-0 visible shadow-2xl shadow-black/80" : "-translate-x-full invisible"
        } ${effectiveCollapsed ? "md:w-[72px]" : "md:w-72 lg:w-80"}`}
      >
        {/* Desktop Edge Toggle */}
        <button
          onClick={() => setIsCollapsed(!isCollapsed)}
          title={isCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
          className="hidden md:flex absolute top-1/2 -translate-y-1/2 -right-3.5 z-20 h-7 w-7 rounded-full bg-[#1c1c1e] hover:bg-[#2c2c2e] text-[#86868b] hover:text-white border border-white/20 items-center justify-center cursor-pointer shadow-xl transition-all hover:scale-105"
        >
          {isCollapsed ? (
            <ChevronRight className="h-3.5 w-3.5" />
          ) : (
            <ChevronLeft className="h-3.5 w-3.5" />
          )}
        </button>

        <div className={`flex flex-col gap-4 overflow-y-auto flex-1 min-h-0 ${effectiveCollapsed ? "p-3 items-center" : "p-5"}`}>
          {/* Brand Header */}
          <div className={`flex items-center ${effectiveCollapsed ? "justify-center" : "justify-between px-2"}`}>
            <div className="flex items-center gap-3 min-w-0">
              <AxiomLogo className="h-9 w-9 flex-shrink-0" />
              {!effectiveCollapsed && (
                <div className="min-w-0">
                  <h1 className="font-bold text-sm text-white tracking-tight">AXIOM</h1>
                  <p className="text-xs text-[#86868b] truncate">Curriculum Intelligence</p>
                </div>
              )}
            </div>
            {!effectiveCollapsed && onCloseMobile && (
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="md:hidden h-8 w-8 rounded-full bg-white/5 hover:bg-white/10 text-[#86868b] hover:text-white flex items-center justify-center cursor-pointer flex-shrink-0 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Role Card */}
          {effectiveCollapsed ? (
          <div
            title={roleInfo.title}
            className={`h-11 w-11 rounded-2xl flex items-center justify-center shadow-sm cursor-default border ${roleInfo.iconBg}`}
          >
            {roleInfo.icon}
          </div>
        ) : (
          <div className="p-3.5 rounded-2xl bg-[#1c1c1e] border border-white/[0.08] flex items-center justify-between shadow-sm">
            <div className="flex items-center gap-3">
              <div className={`h-9 w-9 rounded-xl flex items-center justify-center border ${roleInfo.iconBg}`}>
                {roleInfo.icon}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-white truncate">
                    {authenticatedUser?.name || roleInfo.title}
                  </span>
                </div>
                <p className="text-[11px] text-[#86868b] truncate">
                  {authenticatedUser
                    ? authenticatedUser.idNumber || authenticatedUser.email
                    : roleInfo.subtitle}
                </p>
              </div>
            </div>
            <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold capitalize ${roleInfo.badgeBg}`}>
              {mode}
            </span>
          </div>
        )}

        {/* Navigation Menu Links */}
        <div className={`flex flex-col gap-1.5 ${effectiveCollapsed ? "items-center w-full mt-2" : "mt-1"}`}>
          {!effectiveCollapsed && (
            <span className="text-[11px] font-semibold text-[#86868b] uppercase tracking-wider px-2 mb-1">
              {portalView === "erp" || mode === "admin"
                ? mode === "student"
                  ? "Student ERP Records"
                  : mode === "teacher"
                  ? "Faculty ERP Portal"
                  : "Enterprise Administration"
                : mode === "student"
                ? "Student Learning Tools"
                : "Instructor Authoring Studio"}
            </span>
          )}

          {/* ─── ERP VIEW (For Student, Teacher, or Admin in ERP Portal) ─── */}
          {portalView === "erp" || mode === "admin" ? (
            <>
              {/* Return to Learning/Authoring Workspace Button (When Student or Teacher is in ERP) */}
              {mode !== "admin" && onReturnFromErp && (
                <button
                  onClick={() => { onReturnFromErp(); closeOnMobile(); }}
                  title={mode === "teacher" ? "Return to Authoring Studio" : "Return to Learning Workspace"}
                  className={`flex items-center rounded-2xl transition-all cursor-pointer mb-1 ${
                    effectiveCollapsed
                      ? "h-11 w-11 justify-center bg-[#0071e3]/15 text-[#0071e3] border border-[#0071e3]/30 hover:bg-[#0071e3]/25 shadow-sm"
                      : "w-full gap-3 px-3.5 py-2.5 text-xs font-semibold bg-[#0071e3]/15 text-[#0071e3] border border-[#0071e3]/30 hover:bg-[#0071e3]/25 shadow-sm"
                  }`}
                >
                  <Sparkles className="h-4 w-4 text-[#0071e3] flex-shrink-0" />
                  {!effectiveCollapsed && (
                    <span>{mode === "teacher" ? "Return to Authoring Studio" : "Return to Learning Tools"}</span>
                  )}
                </button>
              )}

              {setAdminTab && (
                <>
                  <button
                    onClick={() => { setAdminTab("dashboard"); closeOnMobile(); }}
                    title="ERP Overview"
                    className={`flex items-center rounded-2xl transition-all cursor-pointer ${
                      effectiveCollapsed
                        ? `h-11 w-11 justify-center ${
                            adminTab === "dashboard"
                              ? "bg-[#1c1c1e] text-white shadow-sm border border-white/10"
                              : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                          }`
                        : `w-full gap-3 px-3.5 py-2.5 text-xs font-medium ${
                            adminTab === "dashboard"
                              ? "bg-[#1c1c1e] text-white font-semibold shadow-sm border border-white/10"
                              : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                          }`
                    }`}
                  >
                    <LayoutDashboard className="h-4 w-4 text-[#0071e3] flex-shrink-0" />
                    {!effectiveCollapsed && <span>ERP Dashboard</span>}
                  </button>

                  <button
                    onClick={() => { setAdminTab("academic"); closeOnMobile(); }}
                    title="Academic Structure"
                    className={`flex items-center rounded-2xl transition-all cursor-pointer ${
                      effectiveCollapsed
                        ? `h-11 w-11 justify-center ${
                            adminTab === "academic"
                              ? "bg-[#1c1c1e] text-white shadow-sm border border-white/10"
                              : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                          }`
                        : `w-full gap-3 px-3.5 py-2.5 text-xs font-medium ${
                            adminTab === "academic"
                              ? "bg-[#1c1c1e] text-white font-semibold shadow-sm border border-white/10"
                              : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                          }`
                    }`}
                  >
                    <Building2 className="h-4 w-4 text-[#ff9f0a] flex-shrink-0" />
                    {!effectiveCollapsed && <span>Academic &amp; Classes</span>}
                  </button>

                  <button
                    onClick={() => { setAdminTab("students"); closeOnMobile(); }}
                    title="Student Roster"
                    className={`flex items-center rounded-2xl transition-all cursor-pointer ${
                      effectiveCollapsed
                        ? `h-11 w-11 justify-center ${
                            adminTab === "students"
                              ? "bg-[#1c1c1e] text-white shadow-sm border border-white/10"
                              : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                          }`
                        : `w-full gap-3 px-3.5 py-2.5 text-xs font-medium ${
                            adminTab === "students"
                              ? "bg-[#1c1c1e] text-white font-semibold shadow-sm border border-white/10"
                              : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                          }`
                    }`}
                  >
                    <GraduationCap className="h-4 w-4 text-[#30d158] flex-shrink-0" />
                    {!effectiveCollapsed && <span>Student Directory</span>}
                  </button>

                  <button
                    onClick={() => { setAdminTab("teachers"); closeOnMobile(); }}
                    title="Faculty Directory"
                    className={`flex items-center rounded-2xl transition-all cursor-pointer ${
                      effectiveCollapsed
                        ? `h-11 w-11 justify-center ${
                            adminTab === "teachers"
                              ? "bg-[#1c1c1e] text-white shadow-sm border border-white/10"
                              : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                          }`
                        : `w-full gap-3 px-3.5 py-2.5 text-xs font-medium ${
                            adminTab === "teachers"
                              ? "bg-[#1c1c1e] text-white font-semibold shadow-sm border border-white/10"
                              : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                          }`
                    }`}
                  >
                    <Users className="h-4 w-4 text-[#38bdf8] flex-shrink-0" />
                    {!effectiveCollapsed && <span>Faculty Directory</span>}
                  </button>

                  <button
                    onClick={() => { setAdminTab("attendance"); closeOnMobile(); }}
                    title="Attendance Tracker"
                    className={`flex items-center rounded-2xl transition-all cursor-pointer ${
                      effectiveCollapsed
                        ? `h-11 w-11 justify-center ${
                            adminTab === "attendance"
                              ? "bg-[#1c1c1e] text-white shadow-sm border border-white/10"
                              : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                          }`
                        : `w-full gap-3 px-3.5 py-2.5 text-xs font-medium ${
                            adminTab === "attendance"
                              ? "bg-[#1c1c1e] text-white font-semibold shadow-sm border border-white/10"
                              : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                          }`
                    }`}
                  >
                    <CalendarCheck className="h-4 w-4 text-[#a855f7] flex-shrink-0" />
                    {!effectiveCollapsed && <span>Attendance Tracker</span>}
                  </button>

                  <button
                    onClick={() => { setAdminTab("exams"); closeOnMobile(); }}
                    title="Exam &amp; Grade Center"
                    className={`flex items-center rounded-2xl transition-all cursor-pointer ${
                      effectiveCollapsed
                        ? `h-11 w-11 justify-center ${
                            adminTab === "exams"
                              ? "bg-[#1c1c1e] text-white shadow-sm border border-white/10"
                              : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                          }`
                        : `w-full gap-3 px-3.5 py-2.5 text-xs font-medium ${
                            adminTab === "exams"
                              ? "bg-[#1c1c1e] text-white font-semibold shadow-sm border border-white/10"
                              : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                          }`
                    }`}
                  >
                    <Award className="h-4 w-4 text-[#ff9f0a] flex-shrink-0" />
                    {!effectiveCollapsed && <span>Exams &amp; Grading</span>}
                  </button>

                  <button
                    onClick={() => { setAdminTab("timetable"); closeOnMobile(); }}
                    title="Timetable Scheduler"
                    className={`flex items-center rounded-2xl transition-all cursor-pointer ${
                      effectiveCollapsed
                        ? `h-11 w-11 justify-center ${
                            adminTab === "timetable"
                              ? "bg-[#1c1c1e] text-white shadow-sm border border-white/10"
                              : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                          }`
                        : `w-full gap-3 px-3.5 py-2.5 text-xs font-medium ${
                            adminTab === "timetable"
                              ? "bg-[#1c1c1e] text-white font-semibold shadow-sm border border-white/10"
                              : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                          }`
                    }`}
                  >
                    <Clock className="h-4 w-4 text-[#0071e3] flex-shrink-0" />
                    {!effectiveCollapsed && <span>Timetable Routines</span>}
                  </button>

                  <button
                    onClick={() => { setAdminTab("notices"); closeOnMobile(); }}
                    title="Notice Board"
                    className={`flex items-center rounded-2xl transition-all cursor-pointer ${
                      effectiveCollapsed
                        ? `h-11 w-11 justify-center ${
                            adminTab === "notices"
                              ? "bg-[#1c1c1e] text-white shadow-sm border border-white/10"
                              : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                          }`
                        : `w-full gap-3 px-3.5 py-2.5 text-xs font-medium ${
                            adminTab === "notices"
                              ? "bg-[#1c1c1e] text-white font-semibold shadow-sm border border-white/10"
                              : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                          }`
                    }`}
                  >
                    <Megaphone className="h-4 w-4 text-[#ec4899] flex-shrink-0" />
                    {!effectiveCollapsed && <span>Notice Board</span>}
                  </button>

                  <button
                    onClick={() => { setAdminTab("events"); closeOnMobile(); }}
                    title="Calendar Events"
                    className={`flex items-center rounded-2xl transition-all cursor-pointer ${
                      effectiveCollapsed
                        ? `h-11 w-11 justify-center ${
                            adminTab === "events"
                              ? "bg-[#1c1c1e] text-white shadow-sm border border-white/10"
                              : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                          }`
                        : `w-full gap-3 px-3.5 py-2.5 text-xs font-medium ${
                            adminTab === "events"
                              ? "bg-[#1c1c1e] text-white font-semibold shadow-sm border border-white/10"
                              : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                          }`
                    }`}
                  >
                    <Calendar className="h-4 w-4 text-[#38bdf8] flex-shrink-0" />
                    {!effectiveCollapsed && <span>Calendar Events</span>}
                  </button>
                </>
              )}
            </>
          ) : mode === "student" ? (
            /* ─── STUDENT LEARNING TOOLS ─── */
            <>
              <button
                onClick={() => { setStudentTab("chat"); closeOnMobile(); }}
                title="Grounded AI Tutor"
                className={`flex items-center rounded-2xl transition-all cursor-pointer ${
                  effectiveCollapsed
                    ? `h-11 w-11 justify-center ${
                        studentTab === "chat"
                          ? "bg-[#1c1c1e] text-white shadow-sm border border-white/10"
                          : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                      }`
                    : `w-full gap-3 px-3.5 py-2.5 text-xs font-medium ${
                        studentTab === "chat"
                          ? "bg-[#1c1c1e] text-white font-semibold shadow-sm border border-white/10"
                          : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                      }`
                }`}
              >
                <Sparkles className="h-4 w-4 text-[#0071e3] flex-shrink-0" />
                {!effectiveCollapsed && <span>Grounded AI Tutor</span>}
              </button>

              <button
                onClick={() => { setStudentTab("quizzes"); closeOnMobile(); }}
                title="Adaptive Quizzes"
                className={`flex items-center rounded-2xl transition-all cursor-pointer ${
                  effectiveCollapsed
                    ? `h-11 w-11 justify-center ${
                        studentTab === "quizzes"
                          ? "bg-[#1c1c1e] text-white shadow-sm border border-white/10"
                          : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                      }`
                    : `w-full gap-3 px-3.5 py-2.5 text-xs font-medium ${
                        studentTab === "quizzes"
                          ? "bg-[#1c1c1e] text-white font-semibold shadow-sm border border-white/10"
                          : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                      }`
                }`}
              >
                <FileQuestion className="h-4 w-4 text-[#30d158] flex-shrink-0" />
                {!effectiveCollapsed && <span>Adaptive Quizzes</span>}
              </button>


              <button
                onClick={() => { setStudentTab("teachback"); closeOnMobile(); }}
                title="Feynman Teach-Back"
                className={`flex items-center rounded-2xl transition-all cursor-pointer ${
                  effectiveCollapsed
                    ? `h-11 w-11 justify-center ${
                        studentTab === "teachback"
                          ? "bg-[#1c1c1e] text-white shadow-sm border border-white/10"
                          : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                      }`
                    : `w-full gap-3 px-3.5 py-2.5 text-xs font-medium ${
                        studentTab === "teachback"
                          ? "bg-[#1c1c1e] text-white font-semibold shadow-sm border border-white/10"
                          : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                      }`
                }`}
              >
                <UserCheck className="h-4 w-4 text-[#0071e3] flex-shrink-0" />
                {!effectiveCollapsed && <span>Feynman Teach-Back</span>}
              </button>

              <button
                onClick={() => { setStudentTab("pyq"); closeOnMobile(); }}
                title="PYQ Trend Analyzer"
                className={`flex items-center rounded-2xl transition-all cursor-pointer ${
                  effectiveCollapsed
                    ? `h-11 w-11 justify-center ${
                        studentTab === "pyq"
                          ? "bg-[#1c1c1e] text-white shadow-sm border border-white/10"
                          : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                      }`
                    : `w-full gap-3 px-3.5 py-2.5 text-xs font-medium ${
                        studentTab === "pyq"
                          ? "bg-[#1c1c1e] text-white font-semibold shadow-sm border border-white/10"
                          : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                      }`
                }`}
              >
                <TrendingUp className="h-4 w-4 text-[#ff9f0a] flex-shrink-0" />
                {!effectiveCollapsed && <span>PYQ Trend Analyzer</span>}
              </button>

              <button
                onClick={() => { setStudentTab("study_plan"); closeOnMobile(); }}
                title="Adaptive Study Plan"
                className={`flex items-center rounded-2xl transition-all cursor-pointer ${
                  effectiveCollapsed
                    ? `h-11 w-11 justify-center ${
                        studentTab === "study_plan"
                          ? "bg-[#1c1c1e] text-white shadow-sm border border-white/10"
                          : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                      }`
                    : `w-full gap-3 px-3.5 py-2.5 text-xs font-medium ${
                        studentTab === "study_plan"
                          ? "bg-[#1c1c1e] text-white font-semibold shadow-sm border border-white/10"
                          : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                      }`
                }`}
              >
                <CalendarCheck className="h-4 w-4 text-[#38bdf8] flex-shrink-0" />
                {!effectiveCollapsed && <span>Adaptive Study Plan</span>}
              </button>

              {/* Quick ERP Switcher Button for Student */}
              {onSwitchToErp && (
                <button
                  onClick={() => { onSwitchToErp(); closeOnMobile(); }}
                  title="Open ERP Records"
                  className={`flex items-center rounded-2xl transition-all cursor-pointer mt-2 border border-white/10 hover:border-white/20 bg-white/[0.03] hover:bg-white/[0.07] ${
                    effectiveCollapsed
                      ? "h-11 w-11 justify-center text-[#86868b] hover:text-white"
                      : "w-full gap-3 px-3.5 py-2 text-xs font-medium text-[#86868b] hover:text-white"
                  }`}
                >
                  <ShieldCheck className="h-4 w-4 text-emerald-400 flex-shrink-0" />
                  {!effectiveCollapsed && (
                    <div className="flex items-center justify-between w-full">
                      <span>ERP Records</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 font-semibold">Portal</span>
                    </div>
                  )}
                </button>
              )}
            </>
          ) : (
            /* ─── TEACHER STUDIO TOOLS ─── */
            <>
              <button
                onClick={() => { setTeacherTab("curriculum"); closeOnMobile(); }}
                title="Document & .rssh Ingestion"
                className={`flex items-center rounded-2xl transition-all cursor-pointer ${
                  effectiveCollapsed
                    ? `h-11 w-11 justify-center ${
                        teacherTab === "curriculum"
                          ? "bg-[#1c1c1e] text-white shadow-sm border border-white/10"
                          : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                      }`
                    : `w-full gap-3 px-3.5 py-2.5 text-xs font-medium ${
                        teacherTab === "curriculum"
                          ? "bg-[#1c1c1e] text-white font-semibold shadow-sm border border-white/10"
                          : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                      }`
                }`}
              >
                <Upload className="h-4 w-4 text-[#0071e3] flex-shrink-0" />
                {!effectiveCollapsed && <span>Document &amp; .rssh Ingestion</span>}
              </button>

              <button
                onClick={() => { setTeacherTab("exam_builder"); closeOnMobile(); }}
                title="Exam Blueprint Builder"
                className={`flex items-center rounded-2xl transition-all cursor-pointer ${
                  effectiveCollapsed
                    ? `h-11 w-11 justify-center ${
                        teacherTab === "exam_builder"
                          ? "bg-[#1c1c1e] text-white shadow-sm border border-white/10"
                          : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                      }`
                    : `w-full gap-3 px-3.5 py-2.5 text-xs font-medium ${
                        teacherTab === "exam_builder"
                          ? "bg-[#1c1c1e] text-white font-semibold shadow-sm border border-white/10"
                          : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                      }`
                }`}
              >
                <FileText className="h-4 w-4 text-[#ff9f0a] flex-shrink-0" />
                {!effectiveCollapsed && <span>Exam Blueprint Builder</span>}
              </button>

              <button
                onClick={() => { setTeacherTab("slides"); closeOnMobile(); }}
                title="Lecture Slides (.pptx)"
                className={`flex items-center rounded-2xl transition-all cursor-pointer ${
                  effectiveCollapsed
                    ? `h-11 w-11 justify-center ${
                        teacherTab === "slides"
                          ? "bg-[#1c1c1e] text-white shadow-sm border border-white/10"
                          : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                      }`
                    : `w-full gap-3 px-3.5 py-2.5 text-xs font-medium ${
                        teacherTab === "slides"
                          ? "bg-[#1c1c1e] text-white font-semibold shadow-sm border border-white/10"
                          : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                      }`
                }`}
              >
                <Presentation className="h-4 w-4 text-[#30d158] flex-shrink-0" />
                {!effectiveCollapsed && <span>Lecture Slides (.pptx)</span>}
              </button>

              <button
                onClick={() => { setTeacherTab("export"); closeOnMobile(); }}
                title="Export .rssh Package"
                className={`flex items-center rounded-2xl transition-all cursor-pointer ${
                  effectiveCollapsed
                    ? `h-11 w-11 justify-center ${
                        teacherTab === "export"
                          ? "bg-[#1c1c1e] text-white shadow-sm border border-white/10"
                          : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                      }`
                    : `w-full gap-3 px-3.5 py-2.5 text-xs font-medium ${
                        teacherTab === "export"
                          ? "bg-[#1c1c1e] text-white font-semibold shadow-sm border border-white/10"
                          : "text-[#86868b] hover:bg-white/[0.04] hover:text-white"
                      }`
                }`}
              >
                <Package className="h-4 w-4 text-[#0071e3] flex-shrink-0" />
                {!effectiveCollapsed && <span>Export .rssh Package</span>}
              </button>

              {/* Quick ERP Switcher Button for Teacher */}
              {onSwitchToErp && (
                <button
                  onClick={() => { onSwitchToErp(); closeOnMobile(); }}
                  title="Open ERP Records"
                  className={`flex items-center rounded-2xl transition-all cursor-pointer mt-2 border border-white/10 hover:border-white/20 bg-white/[0.03] hover:bg-white/[0.07] ${
                    effectiveCollapsed
                      ? "h-11 w-11 justify-center text-[#86868b] hover:text-white"
                      : "w-full gap-3 px-3.5 py-2 text-xs font-medium text-[#86868b] hover:text-white"
                  }`}
                >
                  <ShieldCheck className="h-4 w-4 text-emerald-400 flex-shrink-0" />
                  {!effectiveCollapsed && (
                    <div className="flex items-center justify-between w-full">
                      <span>ERP Records</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 font-semibold">Portal</span>
                    </div>
                  )}
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Bottom Status & Logout Bar */}
      <div className={`border-t border-white/[0.08] bg-black flex flex-col gap-2 ${effectiveCollapsed ? "p-2.5 items-center" : "p-4"}`}>
        <button
          onClick={() => { onOpenSpecsModal(); closeOnMobile(); }}
          title={effectiveCollapsed ? specsTitle : undefined}
          className={`text-left flex items-center text-xs text-[#86868b] hover:text-white transition-colors cursor-pointer rounded-xl hover:bg-white/[0.04] ${
            effectiveCollapsed ? "h-10 w-10 justify-center" : "w-full justify-between p-2"
          }`}
        >
          <span className="flex items-center gap-2">
            <Laptop className="h-4 w-4 text-[#0071e3] flex-shrink-0" />
            {!effectiveCollapsed && (
              <span>{hardwareSummary}</span>
            )}
          </span>
          {!effectiveCollapsed && <span className="text-[#0071e3] font-medium">Specs</span>}
        </button>

        <button
          onClick={() => { onOpenLogoutConfirm(); closeOnMobile(); }}
          title={effectiveCollapsed ? "Log Out / Exit Session" : undefined}
          className={`rounded-xl bg-white/5 hover:bg-white/10 text-xs text-[#86868b] hover:text-white transition-all flex items-center justify-center cursor-pointer ${
            effectiveCollapsed ? "h-10 w-10" : "w-full py-2 px-3 gap-2"
          }`}
        >
          <LogOut className="h-3.5 w-3.5 flex-shrink-0" />
          {!effectiveCollapsed && <span>Log Out / Exit Session</span>}
        </button>
      </div>
      </aside>
    </>
  );
}
