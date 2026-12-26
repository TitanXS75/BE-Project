"use client";

import React, { useState } from "react";
import { Download, Monitor, CheckCircle2, Shield, HardDrive, Terminal, Info, AlertCircle } from "lucide-react";
import { AxiomLogo } from "./AxiomLogo";
import { AxiomFooter } from "./AxiomFooter";

interface DownloadScreenProps {
  onBack: () => void;
  onStart: () => void;
  onHowItWorks?: () => void;
  onOpenAdminErp?: () => void;
}

const INSTALLER_PATH = "/Axiom-Setup-1.0.0.exe";

export function DownloadScreen({ onBack, onStart, onHowItWorks, onOpenAdminErp }: DownloadScreenProps) {
  const [checking, setChecking] = useState(false);
  const [downloadReady, setDownloadReady] = useState(false);
  const [installerError, setInstallerError] = useState<string | null>(null);

  const handleStartDownload = async () => {
    setChecking(true);
    setDownloadReady(false);
    setInstallerError(null);

    try {
      const res = await fetch(INSTALLER_PATH, { method: "HEAD" });
      const contentType = res.headers.get("content-type") || "";
      const isBinary =
        res.ok &&
        !contentType.includes("text/html") &&
        !contentType.includes("text/plain");

      if (!isBinary) {
        setInstallerError(
          "No compiled Windows installer (.exe) artifact is hosted in this build. Run 'npm run package:desktop' locally to build apps/desktop/dist/Axiom-Setup-1.0.0.exe, or launch the web workspace below."
        );
        return;
      }

      const element = document.createElement("a");
      element.href = INSTALLER_PATH;
      element.download = "Axiom-Setup-1.0.0.exe";
      document.body.appendChild(element);
      element.click();
      document.body.removeChild(element);
      setDownloadReady(true);
    } catch {
      setInstallerError(
        "Unable to locate a packaged Windows installer artifact. Run 'npm run package:desktop' locally to generate the Electron installer, or continue in the web workspace."
      );
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-black text-[#f5f5f7] flex flex-col justify-between pt-6 relative overflow-x-hidden antialiased selection:bg-[#0071e3] selection:text-white">
      {/* Ambient background glow */}
      <div className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[900px] h-[450px] bg-[#0071e3]/15 blur-[160px] rounded-full" />
      <div className="pointer-events-none absolute bottom-10 right-10 w-[600px] h-[350px] bg-[#30d158]/08 blur-[150px] rounded-full" />
      <div className="pointer-events-none absolute top-1/2 left-10 w-[500px] h-[350px] bg-[#8b5cf6]/08 blur-[150px] rounded-full" />

      <div className="w-full px-4 sm:px-10 lg:px-16 relative z-10 flex flex-col flex-1">
      {/* Top Header - Expanded Full Width */}
      <header className="w-full max-w-[1440px] mx-auto flex items-center justify-between gap-2 z-10 pb-6 border-b border-white/[0.08]">
        <button
          onClick={onBack}
          className="px-3.5 sm:px-4 py-2 rounded-full bg-white/[0.06] border border-white/10 hover:bg-white/12 text-xs sm:text-sm font-semibold text-[#86868b] hover:text-white transition-all cursor-pointer shadow-sm hover:scale-[1.02] active:scale-[0.98] shrink-0"
        >
          Back to Home
        </button>

        <div className="hidden sm:flex items-center gap-2.5 min-w-0">
          <AxiomLogo className="h-7 w-7 flex-shrink-0" />
          <span className="text-base font-bold tracking-tight text-white truncate">AXIOM DESKTOP</span>
        </div>

        <button
          onClick={onStart}
          className="px-4 sm:px-6 py-2 sm:py-2.5 rounded-full bg-white text-black text-xs sm:text-sm font-semibold shadow-lg hover:bg-neutral-200 hover:scale-[1.02] active:scale-[0.98] transition-all cursor-pointer shrink-0"
        >
          Web Setup
        </button>
      </header>

      {/* Main Content Area - Expanded Full Width */}
      <main className="w-full max-w-[1440px] mx-auto py-8 z-10 flex flex-col gap-8 flex-1">
        {/* Title */}
        <div className="text-center max-w-4xl mx-auto">
          <h1 className="text-3xl sm:text-5xl md:text-6xl font-bold tracking-tight text-white leading-tight">
            Download Axiom for Desktop
          </h1>
          <p className="text-xs sm:text-sm md:text-base text-[#86868b] mt-3 leading-relaxed max-w-3xl mx-auto">
            Standalone, air-gapped executable container with embedded local AI inference, LanceDB vectors, and instant <code className="text-white bg-[#1c1c1e] px-2 py-0.5 rounded font-mono text-xs border border-white/10">.rssh</code> file associations.
          </p>
        </div>

        {/* Primary Download Card - Expanded Full Width */}
        <div className="apple-card p-5 sm:p-10 rounded-3xl border border-white/10 shadow-2xl flex flex-col gap-5 w-full">
          <div className="flex flex-col lg:flex-row items-center justify-between gap-6 sm:gap-8 w-full">
            <div className="flex flex-col sm:flex-row items-center sm:items-start text-center sm:text-left gap-4 sm:gap-6">
              <div className="h-16 w-16 sm:h-24 sm:w-24 rounded-2xl sm:rounded-3xl bg-[#1c1c1e] border border-white/10 flex items-center justify-center text-[#0071e3] shadow-inner shrink-0">
                <Monitor className="h-8 w-8 sm:h-12 sm:w-12" />
              </div>
              <div>
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
                  <h3 className="text-xl sm:text-3xl font-bold text-white tracking-tight">
                    Windows Installer (.exe)
                  </h3>
                  <span className="text-xs font-bold uppercase px-2.5 py-0.5 rounded-full bg-[#30d158]/20 text-[#30d158] border border-[#30d158]/30">
                    v1.0.0-beta
                  </span>
                </div>
                <p className="text-xs sm:text-base text-[#86868b] mt-1.5">
                  For Windows 10 &amp; 11 (64-bit) • Standalone Electron Package
                </p>
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 sm:gap-3 mt-2.5 sm:mt-3 text-xs sm:text-sm text-[#86868b] font-mono">
                  <span>Target: x64 NSIS Setup</span>
                  <span>•</span>
                  <span>Build Command: npm run package:desktop</span>
                </div>
              </div>
            </div>

            <div className="flex flex-col items-center lg:items-end gap-2.5 w-full lg:w-auto shrink-0">
              <button
                onClick={handleStartDownload}
                disabled={checking}
                className="w-full sm:w-auto px-10 py-4 rounded-full bg-white text-black text-base font-semibold shadow-xl hover:bg-neutral-200 hover:scale-[1.02] active:scale-[0.98] transition-all cursor-pointer flex items-center justify-center gap-3 disabled:opacity-60"
              >
                {checking ? (
                  <>
                    <div className="h-5 w-5 border-2 border-black/20 border-t-black rounded-full animate-spin" />
                    <span>Checking Artifact...</span>
                  </>
                ) : (
                  <>
                    <Download className="h-5 w-5" />
                    <span>Download .exe</span>
                  </>
                )}
              </button>

              {downloadReady && (
                <span className="text-xs text-[#30d158] font-medium flex items-center gap-1.5 mt-1">
                  <CheckCircle2 className="h-4 w-4" /> Installer download started.
                </span>
              )}
            </div>
          </div>

          {installerError && (
            <div className="p-4 rounded-2xl bg-[#ff9f0a]/10 border border-[#ff9f0a]/30 text-[#ff9f0a] text-xs sm:text-sm flex items-start gap-3">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{installerError}</span>
            </div>
          )}
        </div>

        {/* Feature Grid - Expanded Full Width */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 w-full text-left">
          <div className="p-6 rounded-3xl bg-[#161618] border border-white/[0.08] flex flex-col justify-between shadow-xl">
            <div>
              <div className="flex items-center gap-3 mb-3">
                <div className="h-10 w-10 rounded-2xl bg-[#0071e3]/10 border border-[#0071e3]/20 flex items-center justify-center text-[#0071e3]">
                  <Shield className="h-5 w-5" />
                </div>
                <h4 className="text-base font-bold text-white">100% Offline Runtime</h4>
              </div>
              <p className="text-xs sm:text-sm text-[#86868b] leading-relaxed">
                No internet connection required. Runs models locally through embedded Ollama engine without data leaks.
              </p>
            </div>
            <div className="mt-4 pt-3 border-t border-white/[0.06] text-xs font-mono text-[#0071e3]">
              Private • Air-Gapped
            </div>
          </div>

          <div className="p-6 rounded-3xl bg-[#161618] border border-white/[0.08] flex flex-col justify-between shadow-xl">
            <div>
              <div className="flex items-center gap-3 mb-3">
                <div className="h-10 w-10 rounded-2xl bg-[#30d158]/10 border border-[#30d158]/20 flex items-center justify-center text-[#30d158]">
                  <HardDrive className="h-5 w-5" />
                </div>
                <h4 className="text-base font-bold text-white">.rssh File Association</h4>
              </div>
              <p className="text-xs sm:text-sm text-[#86868b] leading-relaxed">
                Double-click any `.rssh` course package file to instantly mount and open syllabus workspaces.
              </p>
            </div>
            <div className="mt-4 pt-3 border-t border-white/[0.06] text-xs font-mono text-[#30d158]">
              Instant Syllabus Mount
            </div>
          </div>

          <div className="p-6 rounded-3xl bg-[#161618] border border-white/[0.08] flex flex-col justify-between shadow-xl">
            <div>
              <div className="flex items-center gap-3 mb-3">
                <div className="h-10 w-10 rounded-2xl bg-[#ff9f0a]/10 border border-[#ff9f0a]/20 flex items-center justify-center text-[#ff9f0a]">
                  <Terminal className="h-5 w-5" />
                </div>
                <h4 className="text-base font-bold text-white">Hardware Accelerated</h4>
              </div>
              <p className="text-xs sm:text-sm text-[#86868b] leading-relaxed">
                Auto-detects NVIDIA CUDA, AMD ROCm, or Intel graphics for ultra-fast local inference.
              </p>
            </div>
            <div className="mt-4 pt-3 border-t border-white/[0.06] text-xs font-mono text-[#ff9f0a]">
              Direct GPU Pipeline
            </div>
          </div>
        </div>

        {/* System Requirements & Verification - Expanded Full Width */}
        <div className="p-6 sm:p-7 rounded-3xl bg-[#121214] border border-white/[0.08] w-full text-xs sm:text-sm shadow-xl">
          <div className="flex items-center gap-2 mb-4">
            <Info className="h-4 w-4 text-[#0071e3]" />
            <span className="font-bold text-white text-xs sm:text-sm uppercase tracking-wider">
              System Specifications &amp; Requirements
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-[#86868b]">
            <div className="p-4 rounded-2xl bg-black/50 border border-white/[0.04]">
              <span className="block text-[11px] uppercase font-bold text-[#86868b] mb-1">OS</span>
              <span className="font-medium text-white text-sm">Windows 10 / 11 64-bit</span>
            </div>
            <div className="p-4 rounded-2xl bg-black/50 border border-white/[0.04]">
              <span className="block text-[11px] uppercase font-bold text-[#86868b] mb-1">RAM</span>
              <span className="font-medium text-white text-sm">8 GB min (16 GB rec)</span>
            </div>
            <div className="p-4 rounded-2xl bg-black/50 border border-white/[0.04]">
              <span className="block text-[11px] uppercase font-bold text-[#86868b] mb-1">Storage</span>
              <span className="font-medium text-white text-sm">2.5 GB free space</span>
            </div>
            <div className="p-4 rounded-2xl bg-black/50 border border-white/[0.04]">
              <span className="block text-[11px] uppercase font-bold text-[#86868b] mb-1">Processor</span>
              <span className="font-medium text-white text-sm">Intel i5 / Ryzen 5+</span>
            </div>
          </div>
        </div>
      </main>
      </div>

      {/* Full-Bleed Cropped Axiom.exe Wordmark */}
      <AxiomFooter
        showDetails={false}
        wordmark="Axiom.exe"
        wordmarkUppercase={false}
        onStart={onStart}
        onHowItWorks={onHowItWorks}
        onDownloadExe={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        onOpenAdminErp={onOpenAdminErp}
      />
    </div>
  );
}
