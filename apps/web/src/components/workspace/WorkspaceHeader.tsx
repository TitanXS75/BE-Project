import React, { useRef, useEffect, useState } from "react";
import {
  FolderOpen,
  ChevronDown,
  Check,
  Zap,
  Cpu,
  Database,
  SlidersHorizontal,
  ShieldCheck,
  Menu,
} from "lucide-react";
import { CloudAiConfig } from "@/lib/api";

export interface UnitItem {
  title: string;
  topics: string;
  chunks: number;
}

interface WorkspaceHeaderProps {
  mode: "student" | "teacher" | "admin";
  portalView?: "workspace" | "erp";
  activeSubject: string;
  activeUnit: string;
  setActiveUnit: (unit: string) => void;
  unitsList: UnitItem[];
  isUnitDropdownOpen: boolean;
  setIsUnitDropdownOpen: (open: boolean) => void;
  selectedModel: string;
  onOpenSubjectModal: () => void;
  cloudConfig: CloudAiConfig;
  onOpenAIModelModal: () => void;
  isInHub?: boolean;
  onOpenRSSHViewer?: () => void;
  onSwitchToErp?: () => void;
  onReturnFromErp?: () => void;
  onOpenMobileMenu?: () => void;
}

export function WorkspaceHeader({
  mode,
  portalView = "workspace",
  activeSubject,
  activeUnit,
  setActiveUnit,
  unitsList,
  isUnitDropdownOpen,
  setIsUnitDropdownOpen,
  selectedModel,
  onOpenSubjectModal,
  cloudConfig,
  onOpenAIModelModal,
  isInHub = false,
  onOpenRSSHViewer,
  onSwitchToErp,
  onReturnFromErp,
  onOpenMobileMenu,
}: WorkspaceHeaderProps) {
  const dropdownRef = useRef<HTMLDivElement>(null);
  const actionsMenuRef = useRef<HTMLDivElement>(null);
  const [isActionsMenuOpen, setIsActionsMenuOpen] = useState(false);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsUnitDropdownOpen(false);
      }
      if (actionsMenuRef.current && !actionsMenuRef.current.contains(event.target as Node)) {
        setIsActionsMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [setIsUnitDropdownOpen]);

  const isCloudActive = cloudConfig.mode === "cloud" || (cloudConfig.mode === "hybrid" && cloudConfig.isValid);

  const getRoleTitle = () => {
    if (mode === "student") {
      return portalView === "erp" ? "Student ERP Portal" : "Student Workspace";
    }
    if (mode === "teacher") {
      return portalView === "erp" ? "Teacher ERP Portal" : "Teacher Studio";
    }
    return "Institution Admin ERP";
  };

  return (
    <header className="relative flex-shrink-0 h-16 border-b border-white/[0.08] px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-3 bg-black/80 backdrop-blur-xl z-40">
      <div className="flex items-center gap-2 sm:gap-3 text-sm min-w-0 flex-1">
        {onOpenMobileMenu && (
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className="md:hidden h-9 w-9 rounded-xl bg-[#161618]/90 hover:bg-[#202023] border border-white/[0.12] text-white flex items-center justify-center flex-shrink-0 cursor-pointer transition-colors"
          >
            <Menu className="h-4 w-4" />
          </button>
        )}

        <div className="flex items-center gap-2 min-w-0">
          <span className="h-2 w-2 rounded-full bg-[#30d158] animate-pulse flex-shrink-0" />
          <span className="text-white font-semibold truncate">{getRoleTitle()}</span>
        </div>

        <span className="text-[#86868b] hidden sm:inline">/</span>

        {portalView === "erp" || mode === "admin" ? (
          <span className="text-[#86868b] text-xs font-medium hidden sm:flex items-center gap-1.5 min-w-0">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 flex-shrink-0" />
            <span className="truncate">Institutional Records Active</span>
          </span>
        ) : isInHub ? (
          <span className="text-[#86868b] text-xs font-medium hidden sm:inline truncate">
            {mode === "student" ? "Choose Course Package" : "Course Authoring Hub"}
          </span>
        ) : (
          <>
            <button
              onClick={onOpenSubjectModal}
              className="text-[#0071e3] hover:underline font-medium cursor-pointer hidden sm:inline truncate max-w-[160px] lg:max-w-[240px]"
            >
              {activeSubject || "Select Subject"}
            </button>

            {activeUnit && unitsList.length > 0 && (
              <>
                <span className="text-[#86868b] hidden sm:inline">/</span>

                <div className="relative min-w-0" ref={dropdownRef}>
                  <button
                    onClick={() => setIsUnitDropdownOpen(!isUnitDropdownOpen)}
                    className="px-2.5 sm:px-3.5 py-1.5 rounded-xl bg-[#161618]/90 hover:bg-[#202023] border border-white/[0.12] hover:border-white/20 text-xs text-white font-medium flex items-center gap-1.5 sm:gap-2.5 transition-all cursor-pointer shadow-lg shadow-black/40 max-w-full"
                  >
                    <span className="font-semibold text-white whitespace-nowrap">{activeUnit.split(":")[0]}</span>
                    <span className="hidden lg:inline text-[#86868b] font-normal truncate max-w-[200px]">
                      {activeUnit.split(":")[1] || activeUnit}
                    </span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 text-[#86868b] flex-shrink-0 transition-transform duration-200 ${
                        isUnitDropdownOpen ? "rotate-180 text-white" : ""
                      }`}
                    />
                  </button>

                  {isUnitDropdownOpen && (
                    <div className="fixed left-4 right-4 top-[4.25rem] sm:absolute sm:left-0 sm:right-auto sm:top-auto sm:mt-2 sm:w-[min(24rem,calc(100vw-2rem))] rounded-2xl bg-[#121214]/95 backdrop-blur-2xl p-2 border border-white/[0.12] shadow-2xl shadow-black/80 z-50 flex flex-col gap-1 ring-1 ring-white/5 animate-in fade-in zoom-in-95 duration-150 max-h-96 overflow-y-auto">
                      <div className="px-3 py-2 text-[10px] font-semibold text-[#86868b] uppercase tracking-wider border-b border-white/[0.08] flex items-center justify-between">
                        <span>Syllabus Units ({unitsList.length})</span>
                        <span className="text-[#0071e3] font-mono">Live Grounding</span>
                      </div>
                      {unitsList.map((unitObj, idx) => {
                        const isSelected = activeUnit === unitObj.title;
                        return (
                          <button
                            key={idx}
                            onClick={() => {
                              setActiveUnit(unitObj.title);
                              setIsUnitDropdownOpen(false);
                            }}
                            className={`w-full text-left p-3 rounded-xl text-xs flex items-center justify-between transition-all cursor-pointer border ${
                              isSelected
                                ? "bg-[#0071e3]/15 border-[#0071e3]/40 text-white font-semibold shadow-sm"
                                : "border-transparent text-[#a1a1a6] hover:bg-white/[0.06] hover:border-white/[0.08] hover:text-white"
                            }`}
                          >
                            <div className="flex flex-col gap-0.5">
                              <span className="font-medium text-white">{unitObj.title}</span>
                              <span className="text-[11px] text-[#86868b] truncate max-w-[270px]">
                                {unitObj.topics}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 flex-shrink-0 ml-2">
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-black/60 border border-white/[0.08] text-[#86868b]">
                                {unitObj.chunks} Chunks
                              </span>
                              {isSelected && <Check className="h-4 w-4 text-[#0071e3]" />}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </div>

      {/* Top Right Workspace Menu */}
      <div className="relative flex-shrink-0" ref={actionsMenuRef}>
        <button
          onClick={() => setIsActionsMenuOpen(!isActionsMenuOpen)}
          aria-label="Open workspace menu"
          className="px-2.5 sm:px-3.5 py-1.5 rounded-xl bg-[#161618]/90 hover:bg-[#202023] border border-white/[0.12] hover:border-white/20 text-xs text-white font-medium flex items-center gap-1.5 sm:gap-2 transition-all cursor-pointer shadow-lg shadow-black/40"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-[#0071e3] flex-shrink-0" />
          <span className="hidden sm:inline">Workspace Menu</span>
          <ChevronDown
            className={`h-3.5 w-3.5 text-[#86868b] transition-transform duration-200 ${
              isActionsMenuOpen ? "rotate-180 text-white" : ""
            }`}
          />
        </button>

        {isActionsMenuOpen && (
          <div className="absolute right-0 mt-2 w-[min(20rem,calc(100vw-2rem))] rounded-2xl bg-[#121214]/95 backdrop-blur-2xl p-2 border border-white/[0.12] shadow-2xl shadow-black/80 z-50 flex flex-col gap-1 ring-1 ring-white/5 animate-in fade-in zoom-in-95 duration-150">
            {/* PORTAL SECTION */}
            <div className="px-3 py-2 text-[10px] font-semibold text-[#86868b] uppercase tracking-wider border-b border-white/[0.08] flex items-center justify-between">
              <span>Portals</span>
              <span className="text-[10px] text-emerald-400 font-mono">
                {portalView === "erp" || mode === "admin" ? "ERP Portal Active" : "Learning Workspace"}
              </span>
            </div>

            {/* Switch to ERP Option (When in Learning Workspace) */}
            {portalView !== "erp" && mode !== "admin" && onSwitchToErp && (
              <button
                onClick={() => {
                  setIsActionsMenuOpen(false);
                  onSwitchToErp();
                }}
                className="w-full text-left p-2.5 rounded-xl text-xs flex items-center gap-3 bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] hover:border-white/[0.15] transition-all cursor-pointer group"
              >
                <div className="h-8 w-8 rounded-lg bg-black/60 border border-white/10 flex items-center justify-center flex-shrink-0 text-[#0071e3]">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <div className="flex flex-col">
                  <div className="flex items-center gap-1.5 font-bold text-white">
                    <span>Switch to ERP Portal</span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-white/10 text-[#0071e3] font-semibold">ERP</span>
                  </div>
                  <span className="text-[11px] text-[#86868b] leading-tight mt-0.5">
                    Admissions, attendance, routine &amp; grades
                  </span>
                </div>
              </button>
            )}

            {/* Return from ERP Option (When in ERP Mode) */}
            {(portalView === "erp" || mode === "admin") && onReturnFromErp && (
              <button
                onClick={() => {
                  setIsActionsMenuOpen(false);
                  onReturnFromErp();
                }}
                className="w-full text-left p-2.5 rounded-xl text-xs flex items-center gap-3 bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] hover:border-white/[0.15] transition-all cursor-pointer group"
              >
                <div className="h-8 w-8 rounded-lg bg-black/60 border border-white/10 flex items-center justify-center flex-shrink-0 text-[#0071e3]">
                  <FolderOpen className="h-4 w-4" />
                </div>
                <div className="flex flex-col">
                  <span className="font-bold text-white">
                    {mode === "teacher" ? "Return to Authoring Studio" : mode === "student" ? "Return to Learning Workspace" : "Return to Welcome Hub"}
                  </span>
                  <span className="text-[11px] text-[#86868b] leading-tight mt-0.5">
                    Back to active curriculum &amp; AI tools
                  </span>
                </div>
              </button>
            )}

            <div className="px-3 py-2 text-[11px] font-semibold text-[#86868b] uppercase tracking-wider border-b border-white/[0.08] mt-1 flex items-center justify-between">
              <span>Tools &amp; Configuration</span>
              <span className="text-[10px] text-[#30d158] font-mono">
                {isCloudActive ? "Cloud AI" : "Local Engine"}
              </span>
            </div>

            {/* 1. Course Library */}
            <button
              onClick={() => {
                setIsActionsMenuOpen(false);
                onOpenSubjectModal();
              }}
              className="w-full text-left p-2.5 rounded-xl text-xs flex items-center gap-3 text-[#a1a1a6] hover:bg-white/[0.06] hover:text-white transition-all cursor-pointer"
            >
              <div className="h-8 w-8 rounded-lg bg-[#0071e3]/10 border border-[#0071e3]/20 flex items-center justify-center flex-shrink-0 text-[#0071e3]">
                <FolderOpen className="h-4 w-4" />
              </div>
              <div className="flex flex-col">
                <span className="font-medium text-white">Course Library</span>
                <span className="text-[11px] text-[#86868b]">Switch subject &amp; view mounted packages</span>
              </div>
            </button>

            {/* 2. AI Inference Engine & Cloud Keys */}
            <button
              onClick={() => {
                setIsActionsMenuOpen(false);
                onOpenAIModelModal();
              }}
              className="w-full text-left p-2.5 rounded-xl text-xs flex items-center gap-3 text-[#a1a1a6] hover:bg-white/[0.06] hover:text-white transition-all cursor-pointer"
            >
              <div className="h-8 w-8 rounded-lg bg-[#30d158]/10 border border-[#30d158]/20 flex items-center justify-center flex-shrink-0 text-[#30d158]">
                {isCloudActive ? <Zap className="h-4 w-4" /> : <Cpu className="h-4 w-4" />}
              </div>
              <div className="flex flex-col flex-1">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-white">AI Inference &amp; API Keys</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-[#0071e3] font-semibold">
                    {isCloudActive ? "Cloud" : "Local"}
                  </span>
                </div>
                <span className="text-[11px] text-[#86868b] truncate max-w-[180px]">
                  {isCloudActive ? cloudConfig.model || cloudConfig.providerName : selectedModel}
                </span>
              </div>
            </button>

            {/* 3. .rssh Package Viewer */}
            {onOpenRSSHViewer && (
              <button
                onClick={() => {
                  setIsActionsMenuOpen(false);
                  onOpenRSSHViewer();
                }}
                className="w-full text-left p-2.5 rounded-xl text-xs flex items-center gap-3 text-[#a1a1a6] hover:bg-white/[0.06] hover:text-white transition-all cursor-pointer"
              >
                <div className="h-8 w-8 rounded-lg bg-[#ff9f0a]/10 border border-[#ff9f0a]/20 flex items-center justify-center flex-shrink-0 text-[#ff9f0a]">
                  <Database className="h-4 w-4" />
                </div>
                <div className="flex flex-col">
                  <span className="font-medium text-white">.rssh Package Inspector</span>
                  <span className="text-[11px] text-[#86868b]">Inspect SQLite DB, vector index &amp; archive</span>
                </div>
              </button>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
