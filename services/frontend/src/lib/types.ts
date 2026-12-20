// Shapes of the Myoscope API (OpenAPI: /api/v1/docs/openapi.json, /api/v1/auth/docs/openapi.json). JSON fields are snake_case.

export type Role = "admin" | "doctor" | "patient";

export interface ConsentOut {
  purpose: string;
  policy_version: string;
  granted_at: string;
  withdrawn_at: string | null;
}

export interface User {
  id: string;
  email: string;
  role: Role;
  full_name: string;
  phone: string | null;
  is_active: boolean;
  created_at: string;
  last_login_at: string | null;
  patient: { date_of_birth: string | null; sex: "male" | "female" | null } | null;
  doctor: { str_number: string | null; specialization: string | null; institution: string | null } | null;
  consents: ConsentOut[] | null;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  refresh_token: string | null;
  refresh_expires_in: number;
  user: User;
}

export interface Page<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export type Probabilities = Record<string, number>;

export interface PredictionWindow {
  index: number;
  start_sec: number;
  end_sec: number;
  label: string;
  probabilities: Probabilities;
}

export interface Prediction {
  id: string;
  label: string;
  probabilities: Probabilities;
  windows: PredictionWindow[] | null;
  model_name: string;
  model_version: string;
  model_revision: string | null;
  trigger: "upload" | "retry" | "repredict";
  requested_by: string | null;
  inference_ms: number;
  created_at: string;
}

export interface Verification {
  status: "verified" | "unverified";
  verification_id: string | null;
  verified_by: string | null;
  verified_at: string | null;
  doctor_label: string | null;
  prediction_id: string | null;
}

export type DetectionStatus = "pending" | "completed" | "failed";

export interface Detection {
  id: string;
  patient_id: string;
  uploaded_by: string;
  uploaded_by_role: "patient" | "doctor";
  status: DetectionStatus;
  failure_code: string | null;
  auscultation_site: string | null;
  audio: {
    duration_sec: number;
    sample_rate_hz: number;
    channels: number;
    size_bytes: number;
    content_type: string;
    container: string;
    codec: string;
    sha256: string;
  };
  prediction: Prediction | null;
  verification: Verification;
  doctor_note: { text: string; updated_by: string; updated_at: string } | null;
  prediction_job: {
    status: "queued" | "running" | "succeeded" | "failed";
    trigger: "upload" | "repredict";
    attempts: number;
    max_attempts: number;
    next_attempt_at: string | null;
    last_error_code: string | null;
  } | null;
  audio_url: string | null;
  audio_url_expires_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Stats {
  total: number;
  by_label: Record<string, number>;
  normal: number;
  abnormal: number;
  verified: number;
  unverified: number;
  pending: number;
  failed: number;
  latest: { id: string; status: DetectionStatus; label: string | null; created_at: string } | null;
}

export interface ModelInfo {
  name: string;
  version: string;
  labels: string[];
  license: string;
  commercial_use_allowed: boolean;
  sample_rate: number;
  description: string;
  source: { kind: string; repo_id: string; revision: string; url: string } | null;
  active: boolean;
  state: "loading" | "ready" | "failed" | "inactive";
  window_sec: number | null;
}

export interface ModelsResponse {
  active_model: string;
  deployment_purpose: "research" | "commercial";
  models: ModelInfo[];
}

export interface DetectionFilters {
  patient_id?: string;
  verification_status?: "verified" | "unverified";
  status?: DetectionStatus;
  label?: string;
  limit?: number;
  offset?: number;
}
