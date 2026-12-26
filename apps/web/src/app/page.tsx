import React, { useState, useEffect, useCallback } from "react";
import { WelcomeScreen } from "@/components/WelcomeScreen";
import { ArchitectureScreen } from "@/components/ArchitectureScreen";
import { DownloadScreen } from "@/components/DownloadScreen";
import { OnboardingStepper } from "@/components/OnboardingStepper";
import { SystemCheckScreen } from "@/components/SystemCheckScreen";
import { ModelRecommendationScreen } from "@/components/ModelRecommendationScreen";
import { RoleSelectionScreen } from "@/components/RoleSelectionScreen";
import { AuthScreen, AuthUser } from "@/components/AuthScreen";
import { PlatformAdminScreen } from "@/components/PlatformAdminScreen";
import { AcceptInviteScreen } from "@/components/AcceptInviteScreen";
import { WorkspaceSidebar } from "@/components/workspace/WorkspaceSidebar";
import { WorkspaceHeader, UnitItem } from "@/components/workspace/WorkspaceHeader";
import { StudentWorkspace, StudentTab } from "@/components/student/StudentWorkspace";
import { TeacherWorkspace, TeacherTab } from "@/components/teacher/TeacherWorkspace";
import { StudentWelcomeHub } from "@/components/student/StudentWelcomeHub";
import { TeacherWelcomeHub } from "@/components/teacher/TeacherWelcomeHub";
import { AdminWorkspace, AdminWelcomeHub, AdminTab, ErpPortalTransition } from "@/erp";
import { SubjectModal } from "@/components/modals/SubjectModal";
import { SpecsModal } from "@/components/modals/SpecsModal";
import { LogoutModal } from "@/components/modals/LogoutModal";
import { AIModelSettingsModal } from "@/components/modals/AIModelSettingsModal";
import { RSSHPackageViewerModal } from "@/components/modals/RSSHPackageViewerModal";
import {
  fetchSystemDiagnostics,
  requestModelRecommendation,
  fetchActiveSubjects,
  fetchCurriculum,
  generateAdaptiveQuiz,
  fetchPYQTrends,
  fetchCurrentAuthUser,
  initDesktopLocalToken,
  getAuthHeaders,
  logoutAuthSession,
  SystemDiagnostics,
  ModelRecommendation,
  CloudAiConfig,
  UnitDistributionItem,
  API_BASE_URL
} from "@/lib/api";
import { isSupabaseConfigured, supabase } from "@/erp/supabase";

type AppScreen = "welcome" | "architecture" | "download" | "onboarding" | "system_check" | "model_recommendation" | "role_selection" | "auth" | "admin_auth" | "meadmin" | "invite" | "workspace";
type Mode = "student" | "teacher" | "admin";

const SCREEN_PATHS: Record<AppScreen, string> = {
  welcome: "/home",
  architecture: "/learnmore",
  download: "/download",
  role_selection: "/role",
  auth: "/login",
  admin_auth: "/admin",
  meadmin: "/meadmin",
  invite: "/invite",
  onboarding: "/onboarding",
  system_check: "/system-check",
  model_recommendation: "/model-recommendation",
  workspace: "/workspace"
};

const PATH_TO_SCREEN: Record<string, AppScreen> = {
  "/": "welcome",
  "/home": "welcome",
  "/learnmore": "architecture",
  "/learn-more": "architecture",
  "/architecture": "architecture",
  "/download": "download",
  "/role": "role_selection",
  "/roles": "role_selection",
  "/login": "auth",
  "/auth": "auth",
  "/admin": "admin_auth",
  "/admin-login": "admin_auth",
  "/meadmin": "meadmin",
  "/invite": "invite",
  "/onboarding": "onboarding",
  "/system-check": "system_check",
  "/model-recommendation": "model_recommendation",
  "/workspace": "workspace"
};

function getInitialMode(initialScreen: AppScreen): Mode {
  if (initialScreen === "admin_auth") return "admin";
  if (typeof window !== "undefined") {
    try {
      const saved = sessionStorage.getItem("axiom_selected_role");
      if (saved === "teacher" || saved === "student") return saved;
    } catch {
      // ignore
    }
  }
  return "student";
}

function isFileProtocol(): boolean {
  return typeof window !== "undefined" && window.location.protocol === "file:";
}

function normalizePath(rawPath: string): string {
  const cleaned = rawPath.toLowerCase().replace(/\/+$/, "");
  return cleaned === "" ? "/" : cleaned;
}

function getScreenFromLocation(): AppScreen {
  if (typeof window === "undefined") return "welcome";
  const raw = isFileProtocol()
    ? window.location.hash.replace(/^#/, "").split("?")[0]
    : window.location.pathname;
  return PATH_TO_SCREEN[normalizePath(raw)] ?? "welcome";
}

function getInviteTokenFromLocation(): string {
  if (typeof window === "undefined") return "";
  if (isFileProtocol()) {
    const query = window.location.hash.split("?")[1] || "";
    return new URLSearchParams(query).get("token") || "";
  }
  return new URLSearchParams(window.location.search).get("token") || "";
}

function syncUrlForScreen(screen: AppScreen, replace = false): void {
  if (typeof window === "undefined") return;
  const targetPath = SCREEN_PATHS[screen];
  if (isFileProtocol()) {
    const targetHash = `#${targetPath}`;
    if (window.location.hash !== targetHash) {
      if (replace) {
        window.history.replaceState({ screen }, "", targetHash);
      } else {
        window.history.pushState({ screen }, "", targetHash);
      }
    }
    return;
  }
  if (window.location.pathname !== targetPath) {
    const url = `${targetPath}${window.location.search}${window.location.hash}`;
    if (replace) {
      window.history.replaceState({ screen }, "", url);
    } else {
      window.history.pushState({ screen }, "", url);
    }
  }
}

export default function Home() {
  // Navigation Screens (synchronized with URL path so reloads preserve the active page)
  const [currentScreen, setCurrentScreen] = useState<AppScreen>(() => getScreenFromLocation());
  const [inviteToken, setInviteToken] = useState<string>(() => getInviteTokenFromLocation());
  const [mode, setMode] = useState<Mode>(() => getInitialMode(getScreenFromLocation()));

  const navigateTo = useCallback((screen: AppScreen, options?: { replace?: boolean }) => {
    setCurrentScreen(screen);
    syncUrlForScreen(screen, options?.replace ?? false);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }, []);

  useEffect(() => {
    syncUrlForScreen(getScreenFromLocation(), true);
    const handleLocationChange = () => {
      const nextScreen = getScreenFromLocation();
      setCurrentScreen(nextScreen);
      if (nextScreen === "admin_auth") {
        setMode("admin");
        setPortalView("erp");
      } else if (nextScreen === "auth") {
        setMode(getInitialMode("auth"));
        setPortalView("workspace");
      }
    };
    window.addEventListener("popstate", handleLocationChange);
    if (isFileProtocol()) {
      window.addEventListener("hashchange", handleLocationChange);
    }
    return () => {
      window.removeEventListener("popstate", handleLocationChange);
      if (isFileProtocol()) {
        window.removeEventListener("hashchange", handleLocationChange);
      }
    };
  }, []);
  const [primaryRole, setPrimaryRole] = useState<"student" | "teacher">("student");
  const [portalView, setPortalView] = useState<"workspace" | "erp">("workspace");
  const [portalTransition, setPortalTransition] = useState<"to_erp" | "to_workspace" | null>(null);
  const [studentTab, setStudentTab] = useState<StudentTab>("chat");
  const [teacherTab, setTeacherTab] = useState<TeacherTab>("curriculum");
  const [adminTab, setAdminTab] = useState<AdminTab>("dashboard");
  const [authenticatedUser, setAuthenticatedUser] = useState<AuthUser | null>(null);

  // Welcome Hub View States (Always show welcome hub upon entering)
  const [studentInHub, setStudentInHub] = useState(true);
  const [teacherInHub, setTeacherInHub] = useState(true);
  const [adminInHub, setAdminInHub] = useState(true);

  // System Diagnostics State
  const [diagnostics, setDiagnostics] = useState<SystemDiagnostics | null>(null);
  const [scanStep, setScanStep] = useState(4);
  const [, setIsScanning] = useState(false);

  // Gemini & Cloud AI State
  const [geminiApiKey, setGeminiApiKey] = useState("");
  const [savedGeminiKey, setSavedGeminiKey] = useState<string | null>(null);
  const [recommendation, setRecommendation] = useState<ModelRecommendation | null>(null);
  const [selectedModel, setSelectedModel] = useState("qwen2.5-coder:7b");
  const [isRecommending, setIsRecommending] = useState(false);

  // ─── UNIFIED CLOUD AI ENGINE CONFIGURATION ───
  const [cloudConfig, setCloudConfig] = useState<CloudAiConfig>({
    mode: "hybrid",
    provider: "gemini",
    apiKey: "",
    model: "gemini-2.0-flash",
    isValid: false,
    providerName: "Google Gemini"
  });
  const [showAIModelModal, setShowAIModelModal] = useState(false);

  const [subjectsList, setSubjectsList] = useState<Array<{ name: string; code: string; units: number; docs: number; chunks: number; rssh: string }>>([]);

  // Active Subject & Unit Selection (starts empty until real subjects are loaded)
  const [activeSubject, setActiveSubject] = useState("");
  const [activeUnit, setActiveUnit] = useState("");
  const [isUnitDropdownOpen, setIsUnitDropdownOpen] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [showSubjectModal, setShowSubjectModal] = useState(false);
  const [showSpecsModal, setShowSpecsModal] = useState(false);
  const [showRSSHModal, setShowRSSHModal] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  useEffect(() => {
    if (!isMobileSidebarOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsMobileSidebarOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isMobileSidebarOpen]);

  // Dynamic Curriculum Units (queried live from subject.db via /packages/{id}/curriculum)
  const [curriculumUnits, setCurriculumUnits] = useState<UnitItem[]>([]);

  const loadSubjectCurriculum = async (subjectName: string) => {
    if (!subjectName.trim()) {
      setCurriculumUnits([]);
      setActiveUnit("");
      return;
    }
    const slug = subjectName.toLowerCase().replace(/\s+/g, "-");
    try {
      const data = await fetchCurriculum(slug);
      if (data && data.units && data.units.length > 0) {
        const mappedUnits: UnitItem[] = data.units.map((u, i) => {
          const topics = u.chapters && u.chapters.length > 0
            ? u.chapters.map((c) => c.title).join(", ")
            : u.description || "";
          const title = u.title.startsWith("Unit")
            ? u.title
            : `Unit ${u.unit_number || i + 1}: ${u.title}`;
          return {
            title,
            topics,
            chunks: u.chunks || 0
          };
        });
        setCurriculumUnits(mappedUnits);
        setActiveUnit(mappedUnits[0].title);
      } else {
        setCurriculumUnits([]);
        setActiveUnit("");
      }
    } catch {
      setCurriculumUnits([]);
      setActiveUnit("");
    }
  };

  const handleSelectSubject = (subjectName: string) => {
    setActiveSubject(subjectName);
    loadSubjectCurriculum(subjectName);

    const slug = subjectName.toLowerCase().replace(/\s+/g, "-");

    // Fetch dynamic PYQ trends for new subject
    fetchPYQTrends(slug)
      .then((data) => {
        if (data && data.high_probability_predictions && data.high_probability_predictions.length > 0) {
          setPyqTopics(data.high_probability_predictions.map((p: any) => ({
            topic: p.topic,
            frequency: p.recurrence_history || `${p.unit || "Core"} Focus`,
            weight: `${p.expected_marks || 10} Marks`,
            probability: Math.round((p.probability_score ?? 0.8) * 100),
            trend: (p.probability_score ?? 0) >= 0.85 ? "High Yield" : "Moderate"
          })));
        } else if (data && data.recurring_topics && data.recurring_topics.length > 0) {
          setPyqTopics(data.recurring_topics);
        }

        if (data && data.unit_distribution && data.unit_distribution.length > 0) {
          setUnitDistribution(data.unit_distribution);
        }
      })
      .catch(() => {});

    // Reset chat session with subject-specific welcome message (no fabricated sources or confidence before a query runs)
    setMessages([
      {
        role: "assistant",
        text: `Hello! I am your curriculum-grounded AI Tutor for **${subjectName}**.\n\nAll explanations are strictly bounded by your prescribed syllabus and mounted course package. What concept or problem would you like to explore?`
      }
    ]);
  };

  // ─── DESKTOP IPC SYNC ───
  useEffect(() => {
    // Native Electron desktop .rssh package open listener
    if (typeof window !== "undefined" && (window as any).axiomDesktop?.onMountRSSHPackage) {
      const unsubscribe = (window as any).axiomDesktop.onMountRSSHPackage(
        async (data: { filePath: string; fileName: string; sizeBytes?: number }) => {
          if (!data || !data.filePath || !data.fileName) return;
          const desktopApi = (window as any).axiomDesktop;
          if (typeof desktopApi.importRSSHFile !== "function") {
            setMessages((prev) => [
              ...prev,
              {
                role: "assistant",
                text: `Unable to import **${data.fileName}**: desktop IPC importer is unavailable. Please import the archive from the Course Hub.`
              }
            ]);
            return;
          }

          const result = await desktopApi.importRSSHFile(data.filePath, API_BASE_URL);
          if (!result?.ok || !result?.data?.subject) {
            setMessages((prev) => [
              ...prev,
              {
                role: "assistant",
                text: `Failed to import **${data.fileName}**: ${result?.error || "Package verification failed."}`
              }
            ]);
            return;
          }

          const manifest = result.data.subject;
          const subjectName = manifest.subject_name || data.fileName.replace(/\.(rssh|zip)$/i, "");
          const packageId = manifest.package_id || subjectName.toLowerCase().replace(/\s+/g, "-");
          const stats = manifest.stats || {};
          const newSubject = {
            name: subjectName,
            code: packageId.toUpperCase(),
            units: stats.units_count ?? 0,
            docs: stats.documents_count ?? 0,
            chunks: stats.chunks_count ?? 0,
            rssh: `${packageId}.rssh`
          };
          setSubjectsList((prev) => {
            const existingIdx = prev.findIndex(
              (s) => s.code === newSubject.code || s.rssh === newSubject.rssh
            );
            if (existingIdx >= 0) {
              const next = [...prev];
              next[existingIdx] = newSubject;
              return next;
            }
            return [newSubject, ...prev];
          });
          handleSelectSubject(subjectName);
        }
      );
      return () => {
        if (typeof unsubscribe === "function") unsubscribe();
      };
    }
  }, []);

  const [messages, setMessages] = useState<Array<{ role: "user" | "assistant"; text: string; ocrText?: string; sources?: string[]; confidence?: number }>>([]);
  const [inputQuery, setInputQuery] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  const samplePrompts = [
    "Explain the fundamental theorem and intuition of this unit",
    "What is the mathematical formulation and optimization bound?",
    "How does regularized penalty scaling prevent overfitting?",
    "Summarize the key exam review points from the prescribed textbook"
  ];



  // ─── QUIZ STATE (DYNAMIC) ───
  const [quizDifficulty, setQuizDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, number>>({});
  const [generatingQuiz, setGeneratingQuiz] = useState(false);
  const [quizQuestions, setQuizQuestions] = useState<any[]>([]);
  const [quizError, setQuizError] = useState<string | null>(null);

  const handleGenerateQuiz = async () => {
    setGeneratingQuiz(true);
    setQuizError(null);
    try {
      const res = await generateAdaptiveQuiz({
        subject_id: activeSubject.toLowerCase().replace(/\s+/g, "-"),
        unit_id: activeUnit,
        difficulty: quizDifficulty,
        questions_count: 4,
        cloud_api_key: cloudConfig.apiKey,
        cloud_provider: cloudConfig.provider,
        cloud_model: cloudConfig.model
      });
      if (res && res.questions && res.questions.length > 0) {
        const normalized = res.questions.map((q: any, idx: number) => {
          let options = q.options;
          let correct = q.correct ?? 0;
          if (options && !Array.isArray(options) && typeof options === "object") {
            const keys = ["A", "B", "C", "D"];
            const optKeys = Object.keys(options);
            const chosenKeys = keys.every((k) => k in options) ? keys : optKeys;
            options = chosenKeys.map((k) => options[k]);
            if (typeof q.correct_option === "string") {
              const mappedIdx = chosenKeys.indexOf(q.correct_option.toUpperCase());
              if (mappedIdx !== -1) correct = mappedIdx;
            }
          } else if (typeof q.correct_option === "string" && Array.isArray(options)) {
            const charCode = q.correct_option.toUpperCase().charCodeAt(0) - 65;
            if (charCode >= 0 && charCode < options.length) {
              correct = charCode;
            }
          }
          return {
            id: q.id || idx + 1,
            unit: q.unit_id || q.unit || activeUnit,
            difficulty: q.difficulty || "medium",
            question: q.question,
            options: options || [],
            correct: correct,
            explanation: q.explanation || "",
            source: q.page_reference ? `Page ${q.page_reference}` : (q.source || "Syllabus Grounding")
          };
        });
        setQuizQuestions(normalized);
        setSelectedAnswers({});
      }
    } catch (err: any) {
      setQuizQuestions([]);
      setSelectedAnswers({});
      setQuizError(
        err?.message ||
          "Unable to synthesize a quiz right now. Ensure apps/local-api and an AI model (local Ollama or Cloud API key) are running."
      );
    } finally {
      setGeneratingQuiz(false);
    }
  };

  // ─── TEACH-BACK STATE ───
  const [teachBackConcept, setTeachBackConcept] = useState("Overfitting & Regularization");
  const [teachBackInput, setTeachBackInput] = useState("");
  const [teachBackFeedback, setTeachBackFeedback] = useState<any>(null);
  const [evaluatingTeachBack, setEvaluatingTeachBack] = useState(false);

  // ─── PYQ STATE (DYNAMIC) ───
  const [pyqTopics, setPyqTopics] = useState<any[]>([]);
  const [unitDistribution, setUnitDistribution] = useState<UnitDistributionItem[]>([]);

  // ─── TEACHER MODE STATES ───
  const [bloomsTaxonomy, setBloomsTaxonomy] = useState({
    remember: 20,
    understand: 30,
    apply: 30,
    analyze: 20
  });
  const [examGenerated, setExamGenerated] = useState(false);
  const [generatingExam, setGeneratingExam] = useState(false);
  const [slideTopic, setSlideTopic] = useState("");
  const [isExporting, setIsExporting] = useState(false);
  const [exportComplete, setExportComplete] = useState(false);

  // Initial load
  useEffect(() => {
    async function initCheck() {
      await initDesktopLocalToken();
      try {
        const diag = await fetchSystemDiagnostics();
        setDiagnostics(diag);
      } catch {
        setDiagnostics(null);
      }

      // Load active packages from backend (never substitute fake subjects)
      try {
        const pkgs = await fetchActiveSubjects();
        if (pkgs && pkgs.subjects && pkgs.subjects.length > 0) {
          const mapped = pkgs.subjects.map((s) => ({
            name: s.subject_name || s.package_id,
            code: s.package_id.toUpperCase(),
            units: s.stats?.units_count ?? 0,
            docs: s.stats?.documents_count ?? 0,
            chunks: s.stats?.chunks_count ?? 0,
            rssh: `${s.package_id}.rssh`
          }));
          setSubjectsList(mapped);
          setActiveSubject((prev) => prev || mapped[0].name);
        } else {
          setSubjectsList([]);
        }
      } catch {
        setSubjectsList([]);
      }

      // Restore and verify any active local/offline auth session token
      try {
        const session = await fetchCurrentAuthUser();
        if (session?.user) {
          setAuthenticatedUser({
            name: session.user.name,
            email: session.user.email,
            role: session.user.role,
            idNumber: session.user.idNumber,
            department: session.user.department,
            provider: session.provider
          });
        } else if (isSupabaseConfigured && supabase) {
          const { data } = await supabase.auth.getUser();
          if (data?.user) {
            const savedRaw =
              localStorage.getItem("axiom_authenticated_user") ||
              sessionStorage.getItem("axiom_authenticated_user");
            if (savedRaw) {
              setAuthenticatedUser(JSON.parse(savedRaw));
            }
          }
        } else {
          localStorage.removeItem("axiom_authenticated_user");
          sessionStorage.removeItem("axiom_authenticated_user");
        }
      } catch {
        // Ignore session restore error when backend is offline
      }

      // Load saved Cloud AI config
      try {
        const saved = localStorage.getItem("axiom_cloud_config");
        if (saved) {
          const parsed = JSON.parse(saved);
          setCloudConfig(parsed);
          if (parsed.apiKey) {
            setGeminiApiKey(parsed.apiKey);
            setSavedGeminiKey(parsed.apiKey);
          }
        }
      } catch {
        // ignore
      }
    }
    initCheck();
  }, []);

  // Fetch dynamic curriculum units and PYQ trends when subject changes
  useEffect(() => {
    if (!activeSubject.trim()) {
      setCurriculumUnits([]);
      setActiveUnit("");
      setPyqTopics([]);
      setUnitDistribution([]);
      return;
    }
    loadSubjectCurriculum(activeSubject);

    const slug = activeSubject.toLowerCase().replace(/\s+/g, "-");
    fetchPYQTrends(slug)
      .then((data) => {
        if (data && data.high_probability_predictions && data.high_probability_predictions.length > 0) {
          setPyqTopics(data.high_probability_predictions.map((p: any) => ({
            topic: p.topic,
            frequency: p.recurrence_history || `${p.unit || "Core"} Focus`,
            weight: `${p.expected_marks || 10} Marks`,
            probability: Math.round((p.probability_score ?? 0.8) * 100),
            trend: (p.probability_score ?? 0) >= 0.85 ? "High Yield" : "Moderate"
          })));
        } else if (data && data.recurring_topics && data.recurring_topics.length > 0) {
          setPyqTopics(data.recurring_topics);
        } else {
          setPyqTopics([]);
        }

        setUnitDistribution(Array.isArray(data?.unit_distribution) ? data.unit_distribution : []);
      })
      .catch(() => {
        setPyqTopics([]);
        setUnitDistribution([]);
      });
  }, [activeSubject]);

  const handleSaveCloudConfig = (cfg: CloudAiConfig) => {
    setCloudConfig(cfg);
    try {
      localStorage.setItem("axiom_cloud_config", JSON.stringify(cfg));
    } catch {
      // ignore
    }
    if (cfg.apiKey) {
      setGeminiApiKey(cfg.apiKey);
      setSavedGeminiKey(cfg.apiKey);
    }
  };

  // Handle "Get Started" -> Opens Role Selection first
  const handleOpenRoleSelection = () => {
    navigateTo("role_selection");
  };

  // Handle Role Chosen -> Sets role and redirects to the dedicated login screen
  const handleRoleChosen = (selectedRole: Mode) => {
    setMode(selectedRole);
    setPortalView(selectedRole === "admin" ? "erp" : "workspace");
    if (selectedRole === "admin") {
      navigateTo("admin_auth");
      return;
    }
    try {
      sessionStorage.setItem("axiom_selected_role", selectedRole);
    } catch {
      // ignore
    }
    setPrimaryRole(selectedRole);
    navigateTo("auth");
  };

  // Handle Authentication Success -> Sets user and launches real Stepper calibration
  const handleAuthSuccess = async (user: AuthUser) => {
    setAuthenticatedUser(user);
    setMode(user.role);
    setPortalView(user.role === "admin" ? "erp" : "workspace");
    if (user.role === "teacher") {
      setPrimaryRole("teacher");
    } else if (user.role === "student") {
      setPrimaryRole("student");
    }

    // Launch real hardware diagnostics and recommendation scan for stepper
    setIsScanning(true);
    setScanStep(1);
    navigateTo("onboarding");

    try {
      const diag = await fetchSystemDiagnostics();
      setDiagnostics(diag);
      setScanStep(2);
    } catch {
      setScanStep(2);
    }

    try {
      setScanStep(3);
      const rec = await requestModelRecommendation();
      setRecommendation(rec);
      if (rec.recommended_model) setSelectedModel(rec.recommended_model);
    } catch {
      // Keep recommendation null when backend is unreachable rather than fabricating specs
    } finally {
      setScanStep(4);
      setIsScanning(false);
    }
  };

  // Handle Gemini API Key Analysis
  const handleAnalyzeWithGemini = async () => {
    setIsRecommending(true);
    try {
      const rec = await requestModelRecommendation(geminiApiKey);
      setRecommendation(rec);
      if (rec.recommended_model) {
        setSelectedModel(rec.recommended_model);
      }
      if (rec.gemini_api_key_valid) {
        setSavedGeminiKey(geminiApiKey.trim());
        handleSaveCloudConfig({
          mode: "hybrid",
          provider: "gemini",
          apiKey: geminiApiKey.trim(),
          model: "gemini-2.0-flash",
          isValid: true,
          providerName: "Google Gemini"
        });
      }
    } catch {
      // Fallback
    } finally {
      setIsRecommending(false);
    }
  };

  // Chat sender
  const handleSendMessage = async (queryText?: string, ocrContext?: string) => {
    const textToSend = queryText || inputQuery;
    const cleanOcr = ocrContext?.trim();
    if ((!textToSend.trim() && !cleanOcr) || isStreaming) return;

    const userMessage = textToSend.trim() || "Explain and solve the content extracted from the attached image using the course syllabus.";
    setInputQuery("");
    setMessages((prev) => [...prev, { role: "user", text: userMessage, ocrText: cleanOcr }]);
    setIsStreaming(true);

    try {
      const response = await fetch(`${API_BASE_URL}/chat/stream`, {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          subject_id: activeSubject.toLowerCase().replace(/\s+/g, "-"),
          message: userMessage,
          ocr_context: cleanOcr || undefined,
          unit_id: activeUnit,
          cloud_api_key: cloudConfig.apiKey,
          cloud_provider: cloudConfig.provider,
          cloud_model: cloudConfig.model
        })
      });

      if (!response.ok) throw new Error("Chat stream failed");

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let assistantAnswer = "";
      let streamSources: string[] = [];

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: "",
          sources: []
        }
      ]);

      while (reader) {
        const { done, value } = await reader.read();
        if (done) break;

        const textChunk = decoder.decode(value);
        const lines = textChunk.split("\n");

        for (const line of lines) {
          if (line.startsWith("data: ")) {
            try {
              const data = JSON.parse(line.slice(6));
              if (data.text) {
                assistantAnswer += data.text;
                setMessages((prev) => {
                  const updated = [...prev];
                  updated[updated.length - 1].text = assistantAnswer;
                  return updated;
                });
              }
              if (Array.isArray(data.sources)) {
                streamSources = data.sources;
                setMessages((prev) => {
                  const updated = [...prev];
                  updated[updated.length - 1].sources = streamSources;
                  return updated;
                });
              }
            } catch {
              // ignore malformed SSE chunk
            }
          }
        }
      }
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: `### Unable to Reach AI Tutor Backend\n\nThe local Axiom API server (${API_BASE_URL}) could not process **"${userMessage}"** for *${activeUnit}*.\n\n**Error**: ${err?.message || "Connection failed"}\n\nPlease verify that the FastAPI server and either local Ollama or a valid Cloud AI key are running, then try again.`,
          sources: [],
          confidence: 0
        }
      ]);
    } finally {
      setIsStreaming(false);
    }
  };

  // Evaluate Teach-Back
  const handleEvaluateTeachBack = async () => {
    if (!teachBackInput.trim()) return;
    setEvaluatingTeachBack(true);
    try {
      const res = await fetch(`${API_BASE_URL}/student/teach-back/evaluate`, {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          subject_id: activeSubject.toLowerCase().replace(/\s+/g, "-"),
          concept: teachBackConcept,
          student_explanation: teachBackInput,
          cloud_api_key: cloudConfig.apiKey,
          cloud_provider: cloudConfig.provider,
          cloud_model: cloudConfig.model
        })
      });
      if (!res.ok) {
        throw new Error(`Evaluation server returned ${res.status}`);
      }
      const data = await res.json();
      setTeachBackFeedback(data);
    } catch (err: any) {
      setTeachBackFeedback({
        concept: teachBackConcept,
        comprehension_score: 0,
        grade: "Evaluation Unavailable",
        strengths: [],
        missing_nuances: [
          `Unable to reach the local evaluation API (${err?.message || "network error"}). Please start apps/local-api and try again.`
        ],
        suggested_analogy: ""
      });
    } finally {
      setEvaluatingTeachBack(false);
    }
  };

  const copyToClipboard = (text: string, index: number) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-black text-[#f5f5f7] antialiased flex flex-col font-sans selection:bg-[#0071e3] selection:text-white">
      {/* ─── SCREEN 1: WELCOME ─── */}
      {currentScreen === "welcome" && (
        <WelcomeScreen
          onStart={handleOpenRoleSelection}
          onHowItWorks={() => navigateTo("architecture")}
          onDownloadExe={() => navigateTo("download")}
          onOpenAdminErp={() => handleRoleChosen("admin")}
        />
      )}

      {/* ─── SCREEN 1.2: REAL-TIME ARCHITECTURE & HOW IT WORKS ─── */}
      {currentScreen === "architecture" && (
        <ArchitectureScreen
          onBack={() => navigateTo("welcome")}
          onStart={handleOpenRoleSelection}
          onDownloadExe={() => navigateTo("download")}
          onOpenAdminErp={() => handleRoleChosen("admin")}
        />
      )}

      {/* ─── SCREEN 1.3: DOWNLOAD EXE (ELECTRON CONTAINER) ─── */}
      {currentScreen === "download" && (
        <DownloadScreen
          onBack={() => navigateTo("welcome")}
          onStart={handleOpenRoleSelection}
          onHowItWorks={() => navigateTo("architecture")}
          onOpenAdminErp={() => handleRoleChosen("admin")}
        />
      )}

      {/* ─── SCREEN 2: ROLE SELECTION (STUDENT & TEACHER ONLY) ─── */}
      {currentScreen === "role_selection" && (
        <RoleSelectionScreen
          onSelectRole={(selectedRole) => handleRoleChosen(selectedRole)}
          onBack={() => navigateTo("welcome")}
          onExitHome={() => navigateTo("welcome")}
        />
      )}

      {/* ─── SCREEN 2.5: STUDENT / TEACHER AUTHENTICATION ─── */}
      {currentScreen === "auth" && (
        <AuthScreen
          initialRole={mode === "admin" ? "student" : mode}
          onAuthSuccess={handleAuthSuccess}
          onBackToRoles={() => navigateTo("role_selection")}
          onExitHome={() => navigateTo("welcome")}
        />
      )}

      {/* ─── SCREEN 2.6: STANDALONE INSTITUTION ADMIN ERP LOGIN ─── */}
      {currentScreen === "admin_auth" && (
        <AuthScreen
          initialRole="admin"
          onAuthSuccess={handleAuthSuccess}
          onBackToRoles={() => navigateTo("welcome")}
          onExitHome={() => navigateTo("welcome")}
        />
      )}

      {/* ─── HIDDEN PLATFORM OWNER CONSOLE (/meadmin) ─── */}
      {currentScreen === "meadmin" && (
        <PlatformAdminScreen
          onExitHome={() => navigateTo("welcome")}
          onPreviewInvite={(token) => {
            setInviteToken(token);
            setCurrentScreen("invite");
            if (typeof window !== "undefined") {
              const encoded = encodeURIComponent(token);
              const nextUrl = isFileProtocol()
                ? `#/invite?token=${encoded}`
                : `/invite?token=${encoded}`;
              window.history.pushState({ screen: "invite" }, "", nextUrl);
              window.scrollTo({ top: 0, behavior: "auto" });
            }
          }}
        />
      )}

      {/* ─── INSTITUTION ADMIN INVITATION ACCEPTANCE (/invite?token=...) ─── */}
      {currentScreen === "invite" && (
        <AcceptInviteScreen
          token={inviteToken}
          onExitHome={() => navigateTo("welcome")}
          onGoToAdminLogin={() => handleRoleChosen("admin")}
        />
      )}

      {/* ─── SCREEN 3: GUIDED ONBOARDING STEPPER (CALIBRATION & ENVIRONMENT) ─── */}
      {currentScreen === "onboarding" && (
        <OnboardingStepper
          diagnostics={diagnostics}
          scanStep={scanStep}
          geminiApiKey={geminiApiKey}
          setGeminiApiKey={setGeminiApiKey}
          savedGeminiKey={savedGeminiKey}
          recommendation={recommendation}
          selectedModel={selectedModel}
          setSelectedModel={setSelectedModel}
          isRecommending={isRecommending}
          onAnalyzeGemini={handleAnalyzeWithGemini}
          mode={mode}
          setMode={setMode}
          onComplete={() => {
            if (mode === "teacher") {
              setPrimaryRole("teacher");
            } else if (mode === "student") {
              setPrimaryRole("student");
            }
            setPortalView(mode === "admin" ? "erp" : "workspace");
            setStudentInHub(true);
            setTeacherInHub(true);
            setAdminInHub(true);
            navigateTo("workspace");
          }}
          onBackToHome={() => navigateTo("role_selection")}
        />
      )}

      {/* ─── SCREEN 3.1: SYSTEM DIAGNOSTICS & HARDWARE SCAN (STANDALONE) ─── */}
      {currentScreen === "system_check" && (
        <SystemCheckScreen
          diagnostics={diagnostics}
          scanStep={scanStep}
          onBack={() => navigateTo("role_selection")}
          onContinue={() => navigateTo("model_recommendation")}
        />
      )}

      {/* ─── SCREEN 3.2: MODEL RECOMMENDATION & GEMINI SETUP (STANDALONE) ─── */}
      {currentScreen === "model_recommendation" && (
        <ModelRecommendationScreen
          diagnostics={diagnostics}
          geminiApiKey={geminiApiKey}
          setGeminiApiKey={setGeminiApiKey}
          savedGeminiKey={savedGeminiKey}
          recommendation={recommendation}
          selectedModel={selectedModel}
          setSelectedModel={setSelectedModel}
          isRecommending={isRecommending}
          onAnalyzeGemini={handleAnalyzeWithGemini}
          onBack={() => navigateTo("system_check")}
          onContinue={() => navigateTo("workspace")}
        />
      )}

      {/* ─── SCREEN 5: MAIN ROLE-SPECIFIC WORKSPACE ─── */}
      {currentScreen === "workspace" && (
        <div className="flex h-[100dvh] w-full overflow-hidden bg-black text-[#f5f5f7] antialiased">
          {/* Sidebar */}
          <WorkspaceSidebar
            mode={mode}
            portalView={portalView}
            studentTab={studentTab}
            setStudentTab={(tab) => {
              setStudentTab(tab);
              setStudentInHub(false);
            }}
            teacherTab={teacherTab}
            setTeacherTab={(tab) => {
              setTeacherTab(tab);
              setTeacherInHub(false);
            }}
            adminTab={adminTab}
            setAdminTab={(tab) => {
              setAdminTab(tab);
              setAdminInHub(false);
            }}
            diagnostics={diagnostics}
            onOpenSpecsModal={() => setShowSpecsModal(true)}
            onOpenLogoutConfirm={() => setShowLogoutConfirm(true)}
            onSwitchToErp={() => {
              setPortalTransition("to_erp");
            }}
            onReturnFromErp={() => {
              setPortalTransition("to_workspace");
            }}
            isMobileOpen={isMobileSidebarOpen}
            onCloseMobile={() => setIsMobileSidebarOpen(false)}
            authenticatedUser={authenticatedUser}
          />

          {/* Main Content Area */}
          <main className="flex-1 min-w-0 flex flex-col bg-black overflow-hidden">
            <WorkspaceHeader
              mode={mode}
              portalView={portalView}
              activeSubject={activeSubject}
              activeUnit={activeUnit}
              setActiveUnit={setActiveUnit}
              unitsList={curriculumUnits}
              isUnitDropdownOpen={isUnitDropdownOpen}
              setIsUnitDropdownOpen={setIsUnitDropdownOpen}
              selectedModel={selectedModel}
              onOpenSubjectModal={() => {
                if (mode === "student") {
                  setStudentInHub(true);
                } else if (mode === "teacher") {
                  setTeacherInHub(true);
                } else {
                  setAdminInHub(true);
                }
              }}
              cloudConfig={cloudConfig}
              onOpenAIModelModal={() => setShowAIModelModal(true)}
              isInHub={mode === "student" ? studentInHub : mode === "teacher" ? teacherInHub : adminInHub}
              onOpenRSSHViewer={() => setShowRSSHModal(true)}
              onSwitchToErp={() => {
                setPortalTransition("to_erp");
              }}
              onReturnFromErp={() => {
                setPortalTransition("to_workspace");
              }}
              onOpenMobileMenu={() => setIsMobileSidebarOpen(true)}
            />

            <div className="flex-1 overflow-y-auto p-4 sm:p-8 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
              {portalView === "erp" || mode === "admin" ? (
                mode === "admin" && adminInHub ? (
                  <AdminWelcomeHub
                    onEnterTab={(tab) => {
                      setAdminTab(tab);
                      setAdminInHub(false);
                    }}
                    onOpenLogoutConfirm={() => setShowLogoutConfirm(true)}
                  />
                ) : (
                  <AdminWorkspace
                    adminTab={adminTab}
                    setAdminTab={setAdminTab}
                  />
                )
              ) : mode === "student" ? (
                studentInHub ? (
                  <StudentWelcomeHub
                    subjectsList={subjectsList}
                    activeSubject={activeSubject}
                    onSelectSubject={handleSelectSubject}
                    onEnterWorkspace={() => setStudentInHub(false)}
                    onImportPackage={(newSubject) => {
                      setSubjectsList((prev) => {
                        if (prev.some((s) => s.name === newSubject.name)) return prev;
                        return [newSubject, ...prev];
                      });
                      handleSelectSubject(newSubject.name);
                    }}
                  />
                ) : (
                  <StudentWorkspace
                    activeTab={studentTab}
                    activeUnit={activeUnit}
                    selectedModel={selectedModel}
                    messages={messages}
                    inputQuery={inputQuery}
                    setInputQuery={setInputQuery}
                    isStreaming={isStreaming}
                    onSendMessage={handleSendMessage}
                    copiedIndex={copiedIndex}
                    onCopy={copyToClipboard}
                    samplePrompts={samplePrompts}
                    quizDifficulty={quizDifficulty}
                    setQuizDifficulty={setQuizDifficulty}
                    quizQuestions={quizQuestions}
                    selectedAnswers={selectedAnswers}
                    onSelectAnswer={(qId, optIdx) =>
                      setSelectedAnswers((prev) => ({ ...prev, [qId]: optIdx }))
                    }
                    onGenerateQuiz={handleGenerateQuiz}
                    generatingQuiz={generatingQuiz}
                    quizError={quizError}
                    teachBackConcept={teachBackConcept}
                    setTeachBackConcept={setTeachBackConcept}
                    teachBackInput={teachBackInput}
                    setTeachBackInput={setTeachBackInput}
                    teachBackFeedback={teachBackFeedback}
                    evaluatingTeachBack={evaluatingTeachBack}
                    onEvaluateTeachBack={handleEvaluateTeachBack}
                    pyqTopics={pyqTopics}
                    unitDistribution={unitDistribution}
                    subjectId={activeSubject.toLowerCase().replace(/\s+/g, "-")}
                    cloudConfig={cloudConfig}
                    onOpenAIModelModal={() => setShowAIModelModal(true)}
                  />
                )
              ) : (
                teacherInHub ? (
                  <TeacherWelcomeHub
                    subjectsList={subjectsList}
                    activeSubject={activeSubject}
                    onSelectSubject={handleSelectSubject}
                    onEnterWorkspace={(action) => {
                      if (action === "create") {
                        setTeacherTab("curriculum");
                      }
                      setTeacherInHub(false);
                    }}
                    onCreateNewSubject={(newSubj) => {
                      const slug = newSubj.name
                        .trim()
                        .toLowerCase()
                        .replace(/\s+/g, "-")
                        .replace(/[^a-z0-9-]/g, "");
                      setSubjectsList((prev) => [
                        ...prev,
                        {
                          name: newSubj.name,
                          code: newSubj.code,
                          units: newSubj.units,
                          docs: 0,
                          chunks: 0,
                          rssh: `${slug}.rssh`
                        }
                      ]);
                      setActiveSubject(newSubj.name);
                    }}
                  />
                ) : (
                  <TeacherWorkspace
                    activeTab={teacherTab}
                    activeSubject={activeSubject}
                    activeUnit={activeUnit}
                    bloomsTaxonomy={bloomsTaxonomy}
                    setBloomsTaxonomy={setBloomsTaxonomy}
                    examGenerated={examGenerated}
                    setExamGenerated={setExamGenerated}
                    generatingExam={generatingExam}
                    setGeneratingExam={setGeneratingExam}
                    slideTopic={slideTopic}
                    setSlideTopic={setSlideTopic}
                    isExporting={isExporting}
                    setIsExporting={setIsExporting}
                    exportComplete={exportComplete}
                    setExportComplete={setExportComplete}
                    cloudConfig={cloudConfig}
                    onOpenAIModelModal={() => setShowAIModelModal(true)}
                  />
                )
              )}
            </div>
          </main>

          {/* Modals */}
          <RSSHPackageViewerModal
            isOpen={showRSSHModal}
            onClose={() => setShowRSSHModal(false)}
            subjectId={activeSubject}
            subjectName={activeSubject}
          />

          <AIModelSettingsModal
            isOpen={showAIModelModal}
            onClose={() => setShowAIModelModal(false)}
            cloudConfig={cloudConfig}
            onSaveCloudConfig={handleSaveCloudConfig}
            selectedLocalModel={selectedModel}
          />

          <SubjectModal
            isOpen={showSubjectModal}
            onClose={() => setShowSubjectModal(false)}
            subjectsList={subjectsList}
            activeSubject={activeSubject}
            onSelectSubject={(name) => handleSelectSubject(name)}
            onImportPackage={(newSubject) => {
              setSubjectsList((prev) => {
                if (prev.some((s) => s.name === newSubject.name)) return prev;
                return [newSubject, ...prev];
              });
              handleSelectSubject(newSubject.name);
            }}
          />

          <SpecsModal
            isOpen={showSpecsModal}
            onClose={() => setShowSpecsModal(false)}
            diagnostics={diagnostics}
            selectedModel={selectedModel}
          />

          <LogoutModal
            isOpen={showLogoutConfirm}
            onClose={() => setShowLogoutConfirm(false)}
            onConfirm={async () => {
              setShowLogoutConfirm(false);
              if (isSupabaseConfigured && supabase) {
                await supabase.auth.signOut().catch(() => {});
              }
              await logoutAuthSession();
              try {
                localStorage.removeItem("axiom_authenticated_user");
                sessionStorage.removeItem("axiom_authenticated_user");
              } catch {
                // ignore
              }
              setAuthenticatedUser(null);
              setPortalView("workspace");
              setStudentInHub(true);
              setTeacherInHub(true);
              setAdminInHub(true);
              navigateTo("welcome", { replace: true });
            }}
          />

          {/* Fast Aesthetic Portal Transition Overlay */}
          {portalTransition === "to_erp" && (
            <ErpPortalTransition
              destination="erp"
              onComplete={() => {
                setPortalView("erp");
                setAdminInHub(false);
                setPortalTransition(null);
              }}
            />
          )}

          {portalTransition === "to_workspace" && (
            <ErpPortalTransition
              destination="workspace"
              onComplete={() => {
                setPortalView("workspace");
                setPortalTransition(null);
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}

