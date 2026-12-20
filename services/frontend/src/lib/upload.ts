import { ApiError, currentToken, refreshToken } from "./api";
import type { Detection } from "./types";

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
export const ACCEPTED_AUDIO = "audio/*,.wav,.mp3,.m4a,.aac,.flac,.ogg,.oga,.opus,.webm,.amr,.caf,.aif,.aiff";

export interface UploadOptions {
  patientId?: string;
  auscultationSite?: string;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

/** Quick client-side check for instant feedback. The server decides (duration, format). */
export function precheck(file: File): string | null {
  if (file.size === 0) return "audio_empty";
  if (file.size > MAX_UPLOAD_BYTES) return "file_too_large";
  if (file.type && !file.type.startsWith("audio/") && !file.type.startsWith("video/") && file.type !== "application/octet-stream") {
    return "audio_not_decodable";
  }
  return null;
}

function sendOnce(file: File, opts: UploadOptions): Promise<{ status: number; body: unknown }> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append("file", file);
    if (opts.patientId) form.append("patient_id", opts.patientId);
    if (opts.auscultationSite) form.append("auscultation_site", opts.auscultationSite);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/v1/detections");
    const token = currentToken();
    if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.setRequestHeader("Accept", "application/json");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) opts.onProgress?.(e.loaded / e.total);
    };
    xhr.onload = () => {
      let body: unknown = null;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        // gateway error pages are not JSON
      }
      resolve({ status: xhr.status, body });
    };
    xhr.onerror = () => reject(new ApiError(0, "network_error", "Network error"));
    xhr.onabort = () => reject(new DOMException("Aborted", "AbortError"));
    opts.signal?.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(form);
  });
}

/** Upload with progress (fetch has no upload progress). Retries once after a token refresh. */
export async function uploadRecording(file: File, opts: UploadOptions = {}): Promise<Detection> {
  let res = await sendOnce(file, opts);
  if (res.status === 401 && (await refreshToken())) {
    res = await sendOnce(file, opts);
  }
  if (res.status >= 200 && res.status < 300) return res.body as Detection;
  const body = (res.body ?? {}) as { code?: string; detail?: string; errors?: { field: string; message: string }[] };
  const fallback = res.status === 413 ? "file_too_large" : res.status === 429 ? "rate_limited" : res.status >= 500 ? "server_error" : "http_error";
  throw new ApiError(res.status, body.code ?? fallback, body.detail ?? "", body.errors ?? []);
}
