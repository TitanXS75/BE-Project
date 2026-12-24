import type {
  OllamaDiagnostics,
  SystemDiagnostics,
  ModelRecommendation,
  CloudProvider,
  CloudAiConfig
} from "@axiom/common";

export type {
  OllamaDiagnostics,
  SystemDiagnostics,
  ModelRecommendation,
  CloudProvider,
  CloudAiConfig
};

export const API_BASE_URL =
  (import.meta as any).env?.VITE_API_URL ||
  "http://127.0.0.1:8000/api/v1";

const SESSION_TOKEN_STORAGE_KEY = "axiom_session_token";
const AUTH_USER_STORAGE_KEY = "axiom_authenticated_user";
const OFFLINE_TOKEN_PREFIX = "local_offline_";
// Temporary bypass so any credentials work before the real backend is connected.
// Set VITE_STRICT_AUTH=true (or remove this fallback) once backend auth is required.
const ALLOW_ANY_CREDENTIAL_LOGIN =
  (import.meta as any).env?.VITE_STRICT_AUTH !== "true";
let desktopLocalApiToken: string | null = null;
let desktopLocalTokenInitPromise: Promise<string | null> | null = null;

export async function initDesktopLocalToken(): Promise<string | null> {
  if (typeof window === "undefined") return null;
  if (desktopLocalApiToken) return desktopLocalApiToken;
  const desktopApi = (window as any).axiomDesktop;
  if (!desktopApi || typeof desktopApi.getLocalApiToken !== "function") {
    return null;
  }
  if (!desktopLocalTokenInitPromise) {
    desktopLocalTokenInitPromise = desktopApi
      .getLocalApiToken()
      .then((tok: unknown) => {
        if (typeof tok === "string" && tok.trim()) {
          desktopLocalApiToken = tok.trim();
          return desktopLocalApiToken;
        }
        return null;
      })
      .catch(() => null);
  }
  return desktopLocalTokenInitPromise;
}

export interface AuthUserPayload {
  id?: string;
  name: string;
  email: string;
  role: "student" | "teacher" | "admin";
  idNumber?: string;
  department?: string;
  createdAt?: string;
}

export interface AuthSessionResponse {
  user: AuthUserPayload;
  token: string;
  expires_at: string;
  provider: "local" | "supabase" | "offline";
}

export function isOfflineAuthToken(token: string | null): boolean {
  return Boolean(token && token.startsWith(OFFLINE_TOKEN_PREFIX));
}

function createOfflineAuthSession(payload: {
  name?: string;
  email: string;
  role: "student" | "teacher" | "admin";
  idNumber?: string;
  department?: string;
  remember_device?: boolean;
}): AuthSessionResponse {
  const roleLabel =
    payload.role === "student"
      ? "Student"
      : payload.role === "teacher"
        ? "Teacher"
        : "Admin";
  const cleanEmail = payload.email.trim() || `${payload.role}@axiom.local`;
  const derivedName =
    payload.name?.trim() ||
    cleanEmail.split("@")[0]?.replace(/[._-]+/g, " ").trim() ||
    `${roleLabel} User`;
  const tokenSuffix =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const token = `${OFFLINE_TOKEN_PREFIX}${tokenSuffix}`;
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  setStoredAuthToken(token, payload.remember_device ?? true);

  return {
    user: {
      id: `offline-${payload.role}`,
      name: derivedName,
      email: cleanEmail,
      role: payload.role,
      idNumber: payload.idNumber,
      department: payload.department
    },
    token,
    expires_at: expiresAt,
    provider: "offline"
  };
}

export function getStoredAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return (
      window.localStorage.getItem(SESSION_TOKEN_STORAGE_KEY) ||
      window.sessionStorage.getItem(SESSION_TOKEN_STORAGE_KEY)
    );
  } catch {
    return null;
  }
}

export function setStoredAuthToken(token: string | null, remember: boolean = true): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
    window.sessionStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
    if (token) {
      if (remember) {
        window.localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, token);
      } else {
        window.sessionStorage.setItem(SESSION_TOKEN_STORAGE_KEY, token);
      }
    }
  } catch {
    // Ignore storage access errors in restricted frames
  }
}

export function getAuthHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  const token = getStoredAuthToken();
  if (token && !isOfflineAuthToken(token)) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (desktopLocalApiToken) {
    headers["X-Axiom-Local-Token"] = desktopLocalApiToken;
  }
  return headers;
}

export async function loginLocalAccount(payload: {
  email: string;
  password: string;
  role: "student" | "teacher" | "admin";
  remember_device?: boolean;
}): Promise<AuthSessionResponse> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
  } catch {
    if (ALLOW_ANY_CREDENTIAL_LOGIN) {
      return createOfflineAuthSession({
        email: payload.email,
        role: payload.role,
        remember_device: payload.remember_device
      });
    }
    throw new Error("Local API server is unreachable. Start apps/local-api on port 8000 and try again.");
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (ALLOW_ANY_CREDENTIAL_LOGIN) {
      return createOfflineAuthSession({
        email: payload.email,
        role: payload.role,
        remember_device: payload.remember_device
      });
    }
    throw new Error(data.detail || "Unable to sign in with the provided credentials.");
  }
  setStoredAuthToken(data.token, payload.remember_device ?? true);
  return data as AuthSessionResponse;
}

export async function registerLocalAccount(payload: {
  full_name: string;
  email: string;
  password: string;
  role: "student" | "teacher" | "admin";
  id_number?: string;
  department?: string;
  remember_device?: boolean;
}): Promise<AuthSessionResponse> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
  } catch {
    if (ALLOW_ANY_CREDENTIAL_LOGIN) {
      return createOfflineAuthSession({
        name: payload.full_name,
        email: payload.email,
        role: payload.role,
        idNumber: payload.id_number,
        department: payload.department,
        remember_device: payload.remember_device
      });
    }
    throw new Error("Local API server is unreachable. Start apps/local-api on port 8000 and try again.");
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (ALLOW_ANY_CREDENTIAL_LOGIN) {
      return createOfflineAuthSession({
        name: payload.full_name,
        email: payload.email,
        role: payload.role,
        idNumber: payload.id_number,
        department: payload.department,
        remember_device: payload.remember_device
      });
    }
    throw new Error(data.detail || "Unable to create account.");
  }
  setStoredAuthToken(data.token, payload.remember_device ?? true);
  return data as AuthSessionResponse;
}

export async function fetchCurrentAuthUser(): Promise<AuthSessionResponse | null> {
  const token = getStoredAuthToken();
  if (!token) return null;
  if (isOfflineAuthToken(token)) {
    try {
      const savedRaw =
        window.localStorage.getItem(AUTH_USER_STORAGE_KEY) ||
        window.sessionStorage.getItem(AUTH_USER_STORAGE_KEY);
      if (!savedRaw) {
        setStoredAuthToken(null);
        return null;
      }
      const savedUser = JSON.parse(savedRaw) as AuthUserPayload;
      return {
        user: savedUser,
        token,
        expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        provider: "offline"
      };
    } catch {
      return null;
    }
  }
  try {
    const res = await fetch(`${API_BASE_URL}/auth/me`, {
      headers: getAuthHeaders()
    });
    if (!res.ok) {
      setStoredAuthToken(null);
      return null;
    }
    const data = await res.json();
    return {
      user: data.user,
      token,
      expires_at: data.expires_at,
      provider: data.provider || "local"
    };
  } catch {
    return null;
  }
}

export async function logoutAuthSession(): Promise<void> {
  const token = getStoredAuthToken();
  try {
    if (token && !isOfflineAuthToken(token)) {
      await fetch(`${API_BASE_URL}/auth/logout`, {
        method: "POST",
        headers: getAuthHeaders()
      }).catch(() => {});
    }
  } finally {
    setStoredAuthToken(null);
  }
}

export interface SystemStatus {
  api_status: string;
  ollama: OllamaDiagnostics;
  storage: {
    app_data_path: string;
    subjects_count: number;
  };
}

export interface SubjectPackage {
  package_id: string;
  subject_name: string;
  academic_year?: string;
  version?: string;
  teacher_name?: string;
  institution_name?: string;
  embedding_model?: string;
  embedding_provider?: string;
  embedding_dimension?: number;
  local_path?: string;
  units_count?: number;
  documents_count?: number;
  stats?: {
    units_count?: number;
    chapters_count?: number;
    documents_count?: number;
    chunks_count?: number;
    vectors_count?: number;
    pyqs_count?: number;
  };
}

export interface OllamaModel {
  name: string;
  model: string;
  size: number;
  digest: string;
  details?: {
    format: string;
    family: string;
    parameter_size: string;
    quantization_level: string;
  };
}

export interface ValidateCloudKeyResponse {
  valid: boolean;
  provider: string;
  model?: string;
  latency_ms?: number;
  error?: string;
  models_available?: Array<{ id: string; name: string }>;
}

export const DEFAULT_CLOUD_MODELS: Record<CloudProvider, { default: string; options: Array<{ id: string; name: string; desc: string }> }> = {
  gemini: {
    default: "gemini-2.0-flash",
    options: [
      { id: "gemini-2.0-flash", name: "Gemini 2.0 Flash", desc: "Ultra-fast multimodal reasoning with generous free tier" }
    ]
  },
  openai: {
    default: "gpt-4o",
    options: [
      { id: "gpt-4o", name: "GPT-4o", desc: "Flagship intelligence for rigorous academic proofs" }
    ]
  },
  anthropic: {
    default: "claude-3-5-sonnet-20241022",
    options: [
      { id: "claude-3-5-sonnet-20241022", name: "Claude 3.5 Sonnet", desc: "Premier nuanced reasoning, clarity, and pedagogical explanations" }
    ]
  },
  groq: {
    default: "llama-3.3-70b-versatile",
    options: [
      { id: "llama-3.3-70b-versatile", name: "Llama 3.3 70B (Groq LPU)", desc: "Blazing fast ~300 tokens/sec inference speed" }
    ]
  },
  deepseek: {
    default: "deepseek-chat",
    options: [
      { id: "deepseek-chat", name: "DeepSeek V3", desc: "SOTA open weights reasoning for technical coursework" }
    ]
  },
  openrouter: {
    default: "google/gemini-2.0-flash-001",
    options: [
      { id: "google/gemini-2.0-flash-001", name: "OpenRouter Auto-Route", desc: "Access 300+ frontier models through one unified API key" }
    ]
  }
};

export async function validateCloudApiKey(
  provider: CloudProvider,
  apiKey: string,
  model?: string
): Promise<ValidateCloudKeyResponse> {
  try {
    const res = await fetch(`${API_BASE_URL}/models/validate-cloud-key`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        provider,
        api_key: apiKey,
        model
      })
    });
    if (!res.ok) {
      throw new Error(`Server returned ${res.status}`);
    }
    return res.json();
  } catch (err: any) {
    // If backend is offline, perform lightweight fallback client-side validation
    if (provider === "gemini") {
      try {
        const testModel = model || "gemini-2.0-flash";
        const testUrl = `https://generativelanguage.googleapis.com/v1beta/models/${testModel}:generateContent?key=${apiKey.trim()}`;
        const cRes = await fetch(testUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: "ping" }] }],
            generationConfig: { maxOutputTokens: 5 }
          })
        });
        if (cRes.ok) {
          return { valid: true, provider: "gemini", model: testModel, latency_ms: 180 };
        }
        return { valid: false, provider: "gemini", error: `Gemini API returned ${cRes.status}` };
      } catch (e: any) {
        return { valid: false, provider, error: e.message || "Failed to reach provider" };
      }
    }
    return {
      valid: false,
      provider,
      model,
      error: "Local API server is unreachable to validate this API key. Start apps/local-api and try again."
    };
  }
}

export async function fetchSystemDiagnostics(): Promise<SystemDiagnostics> {
  const res = await fetch(`${API_BASE_URL}/system-diagnostics`);
  if (!res.ok) throw new Error("Failed to fetch system diagnostics");
  return res.json();
}

export async function requestModelRecommendation(geminiApiKey?: string): Promise<ModelRecommendation> {
  const res = await fetch(`${API_BASE_URL}/recommend-model`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ gemini_api_key: geminiApiKey })
  });
  if (!res.ok) throw new Error("Failed to recommend model");
  return res.json();
}

export async function fetchSystemStatus(): Promise<SystemStatus> {
  const res = await fetch(`${API_BASE_URL}/system-status`);
  if (!res.ok) throw new Error("Failed to fetch system status");
  return res.json();
}

export async function fetchOllamaStatus(): Promise<OllamaDiagnostics> {
  const res = await fetch(`${API_BASE_URL}/models/status`);
  if (!res.ok) throw new Error("Failed to fetch Ollama status");
  return res.json();
}

export async function startOllamaDaemon(): Promise<{ status: string; message?: string; error?: string }> {
  const res = await fetch(`${API_BASE_URL}/models/start-ollama`, {
    method: "POST",
    headers: getAuthHeaders()
  });
  if (!res.ok) throw new Error("Failed to start Ollama daemon");
  return res.json();
}

export interface RSSHInspectionData {
  package_id: string;
  subject_name: string;
  academic_year: string;
  author: string;
  package_file: string;
  total_size_bytes: number;
  manifest: {
    package_id?: string;
    subject_name?: string;
    academic_year?: string;
    teacher_name?: string;
    institution_name?: string;
    schema_version?: string;
    created_at?: string;
  };
  database: {
    path: string;
    units_count: number;
    chapters_count: number;
    documents_count: number;
    chunks_count: number;
    units: Array<{ id: string; unit_number: number; title: string; description?: string }>;
    documents: Array<{ id: string; filename: string; doc_type: string; file_size_bytes: number; chunk_count: number }>;
    sample_pyqs: Array<{ id: string; year: number; marks: number; bloom_level: string; topic_tag: string; preview: string }>;
  };
  vectors: {
    status: string;
    engine: string;
    dimensions: number;
    metric: string;
    indexed_chunks: number;
    storage_bytes: number;
  };
  archive_tree: Array<{
    path: string;
    size_bytes: number;
    type: string;
  }>;
}

export async function inspectRSSHPackage(packageId: string): Promise<RSSHInspectionData> {
  const res = await fetch(`${API_BASE_URL}/packages/inspect/${packageId}`);
  if (!res.ok) throw new Error(`Failed to inspect package ${packageId}`);
  return res.json();
}

export interface CurriculumChapter {
  id: string;
  unit_id: string;
  chapter_number: number;
  title: string;
  description?: string;
}

export interface CurriculumUnit {
  id: string;
  unit_number: number;
  title: string;
  description?: string;
  chunks?: number;
  chapters: CurriculumChapter[];
}

export interface CurriculumResponse {
  package_id: string;
  units: CurriculumUnit[];
  documents: Array<{
    id: string;
    filename: string;
    doc_type: string;
    file_size_bytes: number;
    chunk_count: number;
  }>;
}

export async function fetchCurriculum(packageId: string): Promise<CurriculumResponse> {
  const res = await fetch(`${API_BASE_URL}/packages/${packageId}/curriculum`);
  if (!res.ok) throw new Error(`Failed to fetch curriculum for ${packageId}`);
  return res.json();
}

export interface QuizFeedbackItem {
  question_id: string;
  question: string;
  user_answer: string;
  correct_answer: string;
  is_correct: boolean;
  explanation: string;
  page_reference?: number;
}

export interface QuizGradeResult {
  total_questions: number;
  correct_answers: number;
  score_percentage: number;
  grade: "Mastery" | "Proficient" | "Needs Revision" | string;
  feedback: QuizFeedbackItem[];
  attempt_id?: string;
  quiz_id?: string;
  subject_id?: string;
}

export interface UnitDistributionItem {
  unit_id?: string;
  unit_number: number;
  title: string;
  historical_marks_weightage_pct: number;
  questions_count?: number;
  yield_level?: string;
}

export interface PYQPredictionItem {
  topic: string;
  probability_score?: number;
  probability?: number;
  expected_marks?: string;
  weight?: string;
  recurrence_history?: string;
  frequency?: string;
  trend?: string;
}

export interface PYQTrendsResponse {
  subject_id: string;
  total_pyqs_analyzed: number;
  years_span: string;
  unit_distribution: UnitDistributionItem[];
  high_probability_predictions: PYQPredictionItem[];
  recurring_topics?: any[];
}

export async function generateAdaptiveQuiz(payload: {
  subject_id: string;
  topic?: string;
  unit_id?: string;
  questions_count?: number;
  difficulty?: string;
  cloud_api_key?: string;
  cloud_provider?: string;
  cloud_model?: string;
}): Promise<any> {
  const res = await fetch(`${API_BASE_URL}/student/quizzes/generate`, {
    method: "POST",
    headers: getAuthHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(payload)
  });
  if (!res.ok) throw new Error("Failed to generate quiz");
  return res.json();
}

export async function gradeQuizAttempt(payload: {
  subject_id?: string;
  quiz_id?: string;
  questions: any[];
  submitted_answers: Record<string | number, any>;
}): Promise<QuizGradeResult> {
  const res = await fetch(`${API_BASE_URL}/student/quizzes/grade`, {
    method: "POST",
    headers: getAuthHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(payload)
  });
  if (!res.ok) throw new Error("Failed to grade quiz attempt");
  return res.json();
}

export async function fetchActiveSubjects(): Promise<{ subjects: SubjectPackage[] }> {
  const res = await fetch(`${API_BASE_URL}/packages/active`);
  if (!res.ok) throw new Error("Failed to fetch active subjects");
  return res.json();
}

export async function fetchPYQTrends(subjectId: string): Promise<any> {
  const res = await fetch(`${API_BASE_URL}/teacher/pyq-trends/${subjectId}`);
  if (!res.ok) throw new Error("Failed to fetch PYQ trends");
  return res.json();
}

export async function generateStudyPlan(payload: {
  subject_id?: string;
  days_remaining?: number;
  daily_hours?: number;
}): Promise<any> {
  const res = await fetch(`${API_BASE_URL}/student/study-plan`, {
    method: "POST",
    headers: getAuthHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(payload)
  });
  if (!res.ok) throw new Error("Failed to generate study plan");
  return res.json();
}

export async function importRSSHPackage(formData: FormData): Promise<any> {
  const res = await fetch(`${API_BASE_URL}/packages/import`, {
    method: "POST",
    headers: getAuthHeaders(),
    body: formData
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || "Failed to import .rssh package");
  }
  return res.json();
}


// ─── TEACHER WORKSPACE API HELPERS ───

export interface UploadDocumentResponse {
  status: string;
  document_id: string;
  filename: string;
  doc_type: string;
  unit_id: string | null;
  pages_extracted: number;
  chunks_created: number;
  vectors_indexed: number;
  embedding_model?: string;
  embedding_provider?: string;
  embedding_warning?: string | null;
  path: string;
}

export interface DocumentListItem {
  filename: string;
  size_bytes: number;
  modified_at: number;
}

export interface ExamSection {
  section_name: string;
  marks_per_question: number;
  questions: Array<{
    question_number: string | number;
    question_text: string;
    marks: number;
    bloom_level: string;
    unit_ref: string;
    or_option?: string;
    marking_key?: string;
  }>;
}

export interface ExamPaperResponse {
  title: string;
  subject_name: string;
  institution_name: string;
  academic_year: string;
  duration_minutes: number;
  total_marks: number;
  blooms_distribution: Record<string, number>;
  instructions: string[];
  sections: ExamSection[];
  markdown_preview: string;
  docx_filename: string;
  docx_download_url: string;
  file_path: string;
  file_size_bytes: number;
}

export interface CreateSubjectRequest {
  package_id: string;
  subject_name: string;
  academic_year?: string;
  teacher_name?: string;
  institution_name?: string;
  units?: string[];
}

export interface CreateSubjectResponse {
  status: string;
  package_id: string;
  manifest: Record<string, any>;
  path: string;
}

export async function uploadDocument(formData: FormData): Promise<UploadDocumentResponse> {
  const res = await fetch(`${API_BASE_URL}/documents/upload`, {
    method: "POST",
    headers: getAuthHeaders(),
    body: formData
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || "Failed to upload document");
  }
  return res.json();
}

export async function listDocuments(subjectId: string): Promise<{ documents: DocumentListItem[]; total: number }> {
  const res = await fetch(`${API_BASE_URL}/documents/${subjectId}/list`);
  if (!res.ok) throw new Error("Failed to list documents");
  return res.json();
}

export async function generateExamPaper(payload: {
  subject_id: string;
  exam_title?: string;
  total_marks?: number;
  duration_minutes?: number;
  blooms_distribution?: Record<string, number>;
  units_included?: string[];
  cloud_api_key?: string;
  cloud_provider?: string;
  cloud_model?: string;
}): Promise<ExamPaperResponse> {
  const res = await fetch(`${API_BASE_URL}/teacher/question-papers`, {
    method: "POST",
    headers: getAuthHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(payload)
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || "Failed to generate exam paper");
  }
  return res.json();
}

export async function downloadMaterial(subjectId: string, filename: string): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/teacher/download-material/${subjectId}/${filename}`);
  if (!res.ok) throw new Error("Failed to download material");
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function exportRSSHPackage(subjectId: string): Promise<{
  status: string;
  filename: string;
  download_path: string;
  size_bytes: number;
  manifest: Record<string, any>;
}> {
  const res = await fetch(`${API_BASE_URL}/packages/export/${subjectId}`, {
    method: "POST",
    headers: getAuthHeaders()
  });
  if (!res.ok) throw new Error("Failed to export .rssh package");
  return res.json();
}

export async function downloadRSSHPackage(subjectId: string): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/packages/download/${subjectId}`);
  if (!res.ok) throw new Error("Failed to download .rssh package");
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${subjectId}.rssh`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function createSubjectWorkspace(payload: CreateSubjectRequest): Promise<CreateSubjectResponse> {
  const res = await fetch(`${API_BASE_URL}/packages/create`, {
    method: "POST",
    headers: getAuthHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(payload)
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || "Failed to create subject workspace");
  }
  return res.json();
}

export interface OCRTextBlock {
  text: string;
  confidence: number;
  bbox: number[][];
}

export interface OCRResult {
  extracted_text: string;
  blocks: OCRTextBlock[];
  blocks_count: number;
  avg_confidence: number;
  elapsed_ms: number;
  engine: string;
  model_mode: string;
  subject_id?: string;
  image?: {
    format: string;
    original_width: number;
    original_height: number;
    processed_width: number;
    processed_height: number;
    size_bytes: number;
  };
}

export interface OCRStatusResponse {
  installed: boolean;
  package: string | null;
  engine: string;
  models_dir: string;
  local_models_bundled: boolean;
  max_image_bytes: number;
  pdf_fallback_enabled: boolean;
}

export async function getOCRStatus(): Promise<OCRStatusResponse> {
  const res = await fetch(`${API_BASE_URL}/student/ocr/status`);
  if (!res.ok) {
    throw new Error("Failed to check offline OCR status");
  }
  return res.json();
}

export async function extractImageText(file: File, subjectId?: string): Promise<OCRResult> {
  const formData = new FormData();
  formData.append("file", file);
  if (subjectId) {
    formData.append("subject_id", subjectId);
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/student/ocr`, {
      method: "POST",
      headers: getAuthHeaders(),
      body: formData
    });
  } catch {
    throw new Error("Local API server is unreachable. Start apps/local-api to run offline OCR.");
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || "Offline OCR failed to extract text from image.");
  }
  return data as OCRResult;
}
