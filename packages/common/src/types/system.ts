export type CloudProvider =
  | "gemini"
  | "openai"
  | "anthropic"
  | "groq"
  | "deepseek"
  | "openrouter";

export interface CloudAiConfig {
  mode: "cloud" | "local" | "hybrid";
  provider: CloudProvider;
  apiKey: string;
  model: string;
  isValid: boolean;
  providerName: string;
}

export interface OllamaDiagnostics {
  installed: boolean;
  running: boolean;
  connected: boolean;
  status: "running" | "installed_not_running" | "not_installed";
  version: string | null;
  installed_models: string[];
  models_count?: number;
  executable_path?: string | null;
  url: string;
  message?: string;
}

export interface SystemDiagnostics {
  python: {
    installed: boolean;
    version: string;
    executable: string;
    status: string;
  };
  hardware: {
    os: string;
    cpu_cores: number | null;
    ram_total_gb: number | null;
    ram_available_gb: number | null;
    gpu: string;
  };
  ollama: OllamaDiagnostics;
  storage: {
    app_data_path: string;
    subjects_count: number;
  };
}

export interface ModelRecommendation {
  recommended_model: string;
  display_name: string;
  reason: string;
  speed_rating: string;
  ram_detected_gb: number | null;
  cpu_cores_detected: number | null;
  gemini_api_key_valid: boolean;
  gemini_consultation_used: boolean;
  alternatives: Array<{
    model: string;
    name: string;
    ram_req: string;
    best_for: string;
  }>;
}
