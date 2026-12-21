"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  Database,
  Layers,
  FileCode,
  FolderTree,
  ShieldCheck,
  Download,
  CheckCircle2,
  Sparkles,
  Cpu,
  BookOpen,
  FileText,
  Binary
} from "lucide-react";
import { inspectRSSHPackage, RSSHInspectionData, API_BASE_URL } from "@/lib/api";
import { AppleLoader } from "../ui/AppleLoader";

interface RSSHPackageViewerModalProps {
  isOpen: boolean;
  onClose: () => void;
  subjectId: string;
  subjectName: string;
}

type ViewerTab = "overview" | "database" | "vectors" | "archive";

export function RSSHPackageViewerModal({
  isOpen,
  onClose,
  subjectId,
  subjectName
}: RSSHPackageViewerModalProps) {
  const [activeTab, setActiveTab] = useState<ViewerTab>("overview");
  const [inspection, setInspection] = useState<RSSHInspectionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedManifest, setCopiedManifest] = useState(false);

  const slug = subjectId.toLowerCase().replace(/\s+/g, "-");

  useEffect(() => {
    if (!isOpen) return;
    let isMounted = true;
    setLoading(true);
    setError(null);

    inspectRSSHPackage(slug)
      .then((data) => {
        if (isMounted) {
          setInspection(data);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (isMounted) {
          setInspection(null);
          setError(err?.message || `Unable to inspect package '${slug}'. Ensure the local API server is running and the package exists.`);
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, slug, subjectName]);

  if (!isOpen) return null;

  const handleCopyManifest = () => {
    if (inspection?.manifest) {
      navigator.clipboard.writeText(JSON.stringify(inspection.manifest, null, 2));
      setCopiedManifest(true);
      setTimeout(() => setCopiedManifest(false), 2000);
    }
  };

  const formatBytes = (bytes: number) => {
    if (!bytes || bytes === 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-xl animate-in fade-in duration-200">
      <div className="w-full max-w-4xl bg-[#161618] border border-white/20 rounded-3xl p-4 sm:p-7 shadow-2xl flex flex-col gap-5 sm:gap-6 max-h-[90dvh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-4 border-b border-white/[0.08]">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="h-10 w-10 sm:h-12 sm:w-12 rounded-2xl bg-[#0071e3]/10 border border-[#0071e3]/30 flex items-center justify-center text-[#0071e3] flex-shrink-0">
              <Database className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-white font-mono truncate max-w-full">
                  {inspection?.package_file || `${slug}-2026.rssh`}
                </h2>
                <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-[#30d158]/10 text-[#30d158] border border-[#30d158]/20 font-mono font-medium whitespace-nowrap">
                  <ShieldCheck className="h-3 w-3" />
                  Verified .rssh Package
                </span>
              </div>
              <p className="text-xs text-[#86868b] mt-0.5">
                Portable course container with SQLite relational schema, LanceDB vector indices, and syllabus grounding.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="h-8 w-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-[#86868b] hover:text-white cursor-pointer transition-all flex-shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="flex items-center gap-2 p-1 rounded-2xl bg-black/50 border border-white/[0.08] overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <button
            onClick={() => setActiveTab("overview")}
            className={`flex-none sm:flex-1 whitespace-nowrap py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              activeTab === "overview"
                ? "bg-[#27272a] text-white shadow-sm"
                : "text-[#86868b] hover:text-white"
            }`}
          >
            <FileCode className="h-4 w-4 text-[#0071e3] flex-shrink-0" />
            Manifest &amp; Seal
          </button>
          <button
            onClick={() => setActiveTab("database")}
            className={`flex-none sm:flex-1 whitespace-nowrap py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              activeTab === "database"
                ? "bg-[#27272a] text-white shadow-sm"
                : "text-[#86868b] hover:text-white"
            }`}
          >
            <Database className="h-4 w-4 text-[#30d158] flex-shrink-0" />
            Relational DB (subject.db)
          </button>
          <button
            onClick={() => setActiveTab("vectors")}
            className={`flex-none sm:flex-1 whitespace-nowrap py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              activeTab === "vectors"
                ? "bg-[#27272a] text-white shadow-sm"
                : "text-[#86868b] hover:text-white"
            }`}
          >
            <Cpu className="h-4 w-4 text-[#ff9f0a] flex-shrink-0" />
            Vector Index (LanceDB)
          </button>
          <button
            onClick={() => setActiveTab("archive")}
            className={`flex-none sm:flex-1 whitespace-nowrap py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              activeTab === "archive"
                ? "bg-[#27272a] text-white shadow-sm"
                : "text-[#86868b] hover:text-white"
            }`}
          >
            <FolderTree className="h-4 w-4 text-[#a855f7] flex-shrink-0" />
            Archive File Layout
          </button>
        </div>

        {/* Content Tabs */}
        {loading ? (
          <div className="h-64 flex flex-col items-center justify-center gap-3">
            <AppleLoader size="md" />
            <span className="text-xs text-[#86868b] font-mono">
              Unpacking .rssh archive headers and reading metadata...
            </span>
          </div>
        ) : error ? (
          <div className="p-6 rounded-2xl bg-[#ff453a]/10 border border-[#ff453a]/30 text-xs text-[#ff453a] flex flex-col gap-2">
            <span className="font-bold">Package Inspection Unavailable</span>
            <span>{error}</span>
          </div>
        ) : (
          <div className="flex flex-col gap-4 text-xs">
            {/* TAB 1: OVERVIEW & MANIFEST */}
            {activeTab === "overview" && inspection && (
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3.5 rounded-2xl bg-black/40 border border-white/[0.08]">
                    <span className="text-[11px] text-[#86868b] block mb-1">Subject Title</span>
                    <span className="text-xs font-bold text-white truncate block">
                      {inspection.subject_name}
                    </span>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-black/40 border border-white/[0.08]">
                    <span className="text-[11px] text-[#86868b] block mb-1">Academic Year</span>
                    <span className="text-xs font-mono font-bold text-[#0071e3] block">
                      {inspection.academic_year || "Unspecified"}
                    </span>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-black/40 border border-white/[0.08]">
                    <span className="text-[11px] text-[#86868b] block mb-1">Package Size</span>
                    <span className="text-xs font-mono font-bold text-[#30d158] block">
                      {formatBytes(inspection.total_size_bytes)}
                    </span>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-black/40 border border-white/[0.08]">
                    <span className="text-[11px] text-[#86868b] block mb-1">Syllabus Chunks</span>
                    <span className="text-xs font-mono font-bold text-[#ff9f0a] block">
                      {inspection.database.chunks_count || inspection.vectors.indexed_chunks} Chunks
                    </span>
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#86868b] uppercase tracking-wider">
                      Package Manifest (manifest.json)
                    </span>
                    <button
                      onClick={handleCopyManifest}
                      className="text-[11px] text-[#0071e3] hover:underline font-medium cursor-pointer flex items-center gap-1"
                    >
                      {copiedManifest ? "Copied!" : "Copy JSON"}
                    </button>
                  </div>
                  <pre className="p-4 rounded-2xl bg-black border border-white/10 text-[#f5f5f7] font-mono text-[11px] overflow-x-auto leading-relaxed max-h-56">
                    {JSON.stringify(inspection.manifest, null, 2)}
                  </pre>
                </div>
              </div>
            )}

            {/* TAB 2: RELATIONAL DATABASE (subject.db) */}
            {activeTab === "database" && inspection && (
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#86868b] uppercase tracking-wider">
                    Syllabus Units in SQLite Schema ({inspection.database.units.length})
                  </span>
                  <span className="text-[11px] text-[#30d158] font-mono">
                    Schema: subject.db (WAL Mode)
                  </span>
                </div>

                <div className="flex flex-col gap-2">
                  {inspection.database.units.map((unit) => (
                    <div
                      key={unit.id || unit.unit_number}
                      className="p-3.5 rounded-2xl bg-black/40 border border-white/[0.08] flex items-center justify-between"
                    >
                      <div className="flex items-center gap-3">
                        <div className="h-8 w-8 rounded-xl bg-white/5 flex items-center justify-center font-mono font-bold text-white">
                          U{unit.unit_number}
                        </div>
                        <div>
                          <span className="font-bold text-white block">{unit.title}</span>
                          <span className="text-[11px] text-[#86868b]">
                            {unit.description || "Course syllabus unit module."}
                          </span>
                        </div>
                      </div>
                      <span className="text-[11px] px-2 py-0.5 rounded bg-[#0071e3]/10 text-[#0071e3] font-mono">
                        Active Unit
                      </span>
                    </div>
                  ))}
                </div>

                <div className="flex flex-col gap-2 pt-2 border-t border-white/[0.08]">
                  <span className="text-xs font-semibold text-[#86868b] uppercase tracking-wider">
                    Ingested Reference Documents ({inspection.database.documents.length})
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {inspection.database.documents.map((doc) => (
                      <div
                        key={doc.id || doc.filename}
                        className="p-3 rounded-xl bg-black/40 border border-white/[0.08] flex items-center justify-between"
                      >
                        <div className="flex items-center gap-2.5 truncate">
                          <FileText className="h-4 w-4 text-[#0071e3] flex-shrink-0" />
                          <span className="text-white truncate font-medium">{doc.filename}</span>
                        </div>
                        <span className="text-[10px] font-mono text-[#86868b] flex-shrink-0 ml-2">
                          {doc.chunk_count} Chunks
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: VECTOR INDEX (LANCEDB) */}
            {activeTab === "vectors" && inspection && (
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-4 rounded-2xl bg-black/40 border border-white/[0.08] flex flex-col gap-1">
                    <span className="text-[11px] text-[#86868b]">Vector Storage Engine</span>
                    <span className="text-xs font-bold text-white">{inspection.vectors.engine}</span>
                  </div>
                  <div className="p-4 rounded-2xl bg-black/40 border border-white/[0.08] flex flex-col gap-1">
                    <span className="text-[11px] text-[#86868b]">Embedding Dimensions</span>
                    <span className="text-xs font-mono font-bold text-[#0071e3]">
                      {inspection.vectors.dimensions}-dim Float32
                    </span>
                  </div>
                  <div className="p-4 rounded-2xl bg-black/40 border border-white/[0.08] flex flex-col gap-1">
                    <span className="text-[11px] text-[#86868b]">Distance Metric</span>
                    <span className="text-xs font-bold text-[#30d158]">
                      {inspection.vectors.metric}
                    </span>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-black border border-white/10 flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">Dense Vector Retrieval Pipeline</span>
                    <span className="text-[11px] font-mono text-[#30d158]">Ready for RAG Querying</span>
                  </div>
                  <p className="text-[11px] text-[#86868b] leading-relaxed">
                    Student queries are converted into {inspection.vectors.dimensions}-dimensional embeddings locally and matched via Cosine KNN search against pre-computed LanceDB vectors inside the <span className="font-mono text-white">.rssh</span> package.
                  </p>
                </div>
              </div>
            )}

            {/* TAB 4: ARCHIVE FILE LAYOUT */}
            {activeTab === "archive" && inspection && (
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#86868b] uppercase tracking-wider">
                    Internal Package Archive Tree ({inspection.archive_tree.length} files)
                  </span>
                  <span className="text-[11px] text-[#86868b] font-mono">
                    Total: {formatBytes(inspection.total_size_bytes)}
                  </span>
                </div>

                <div className="p-3 rounded-2xl bg-black border border-white/10 flex flex-col gap-1.5 font-mono text-[11px]">
                  {inspection.archive_tree.map((f, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between p-2 rounded-lg bg-white/[0.02] hover:bg-white/[0.05] transition-colors"
                    >
                      <div className="flex items-center gap-2 text-white truncate">
                        {f.type === "database" ? (
                          <Database className="h-3.5 w-3.5 text-[#30d158]" />
                        ) : f.type === "json" ? (
                          <FileCode className="h-3.5 w-3.5 text-[#0071e3]" />
                        ) : f.type === "vector" ? (
                          <Cpu className="h-3.5 w-3.5 text-[#ff9f0a]" />
                        ) : (
                          <FileText className="h-3.5 w-3.5 text-[#86868b]" />
                        )}
                        <span className="truncate">{f.path}</span>
                      </div>
                      <span className="text-[#86868b] flex-shrink-0 ml-4">
                        {formatBytes(f.size_bytes)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Footer Actions */}
        <div className="pt-3 border-t border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-[11px] text-[#86868b] font-mono">
            Format: RSSH 1.0 (Relational Syllabus &amp; Synthetic Hypergraph)
          </div>
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl btn-apple-secondary text-xs cursor-pointer"
            >
              Close Inspector
            </button>
            <a
              href={`${API_BASE_URL}/packages/download/${slug}`}
              target="_blank"
              rel="noreferrer"
              download={`${slug}.rssh`}
              className="px-5 py-2 rounded-xl btn-apple-primary text-xs font-medium cursor-pointer flex items-center gap-1.5"
            >
              <Download className="h-3.5 w-3.5" />
              Download .rssh Package
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
