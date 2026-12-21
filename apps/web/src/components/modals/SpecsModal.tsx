import React from "react";
import { XCircle } from "lucide-react";
import type { SystemDiagnostics } from "@axiom/common";
import { AXIOM_COLORS, AXIOM_GLASS_PRESETS } from "@axiom/ui";

interface SpecsModalProps {
  isOpen: boolean;
  onClose: () => void;
  diagnostics: SystemDiagnostics | null;
  selectedModel: string;
}

export function SpecsModal({
  isOpen,
  onClose,
  diagnostics,
  selectedModel
}: SpecsModalProps) {
  if (!isOpen) return null;

  return (
    <div className={AXIOM_GLASS_PRESETS.modalOverlay}>
      <div className="apple-card w-full max-w-lg p-8 rounded-3xl border border-white/10 shadow-2xl flex flex-col gap-5">
        <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
          <h3 className="text-base font-semibold text-white">System Hardware Profile</h3>
          <button
            onClick={onClose}
            className="text-[#86868b] hover:text-white cursor-pointer"
          >
            <XCircle className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-col gap-3 text-sm">
          <div className="p-4 rounded-2xl bg-black border border-white/10 flex justify-between gap-4">
            <span className="text-[#86868b]">Operating System:</span>
            <span className="text-white font-mono text-right">{diagnostics?.hardware.os || "Unavailable"}</span>
          </div>
          <div className="p-4 rounded-2xl bg-black border border-white/10 flex justify-between gap-4">
            <span className="text-[#86868b]">Processor Cores:</span>
            <span className="text-white font-mono text-right">
              {diagnostics?.hardware.cpu_cores ? `${diagnostics.hardware.cpu_cores} Logical Cores` : "Unavailable"}
            </span>
          </div>
          <div className="p-4 rounded-2xl bg-black border border-white/10 flex justify-between gap-4">
            <span className="text-[#86868b]">System Memory (RAM):</span>
            <span className="text-white font-mono text-right">
              {diagnostics?.hardware.ram_total_gb ? `${diagnostics.hardware.ram_total_gb} GB` : "Unavailable"}
            </span>
          </div>
          <div className="p-4 rounded-2xl bg-black border border-white/10 flex justify-between gap-4">
            <span className="text-[#86868b]">Configured Local Model:</span>
            <span className="font-mono text-right" style={{ color: AXIOM_COLORS.accent.appleBlue }}>
              {selectedModel || "None configured"}
            </span>
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-full btn-apple-secondary text-xs cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
