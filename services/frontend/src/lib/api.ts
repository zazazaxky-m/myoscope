// Minimal fetch wrapper: JSON in/out, bearer token, one retry after a silent token refresh,
// and RFC 9457 problem details turned into ApiError with the server's stable `code`.

export interface FieldError {
  field: string;
  message: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly errors: FieldError[];

  constructor(status: number, code: string, detail: string, errors: FieldError[] = []) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.errors = errors;
  }
}

interface ApiHooks {
  getToken: () => string | null;
  /** Called once on a 401; resolves true when a new access token is available. */
  refresh: () => Promise<boolean>;
}

let hooks: ApiHooks = { getToken: () => null, refresh: async () => false };

export function configureApi(next: ApiHooks): void {
  hooks = next;
}

export function currentToken(): string | null {
  return hooks.getToken();
}

export async function refreshToken(): Promise<boolean> {
  return hooks.refresh();
}

export interface RequestOptions {
  method?: string;
  json?: unknown;
  body?: BodyInit;
  signal?: AbortSignal;
  /** false for public endpoints (login, register): no token, no refresh on 401. */
  auth?: boolean;
}

export async function toApiError(res: Response): Promise<ApiError> {
  let body: Record<string, unknown> = {};
  try {
    body = (await res.json()) as Record<string, unknown>;
  } catch {
    // not JSON (e.g. gateway 413/429 pages)
  }
  const fallback =
    res.status === 413 ? "file_too_large" : res.status === 429 ? "rate_limited" : res.status >= 500 ? "server_error" : "http_error";
  return new ApiError(
    res.status,
    typeof body.code === "string" ? body.code : fallback,
    typeof body.detail === "string" ? body.detail : res.statusText,
    Array.isArray(body.errors) ? (body.errors as FieldError[]) : [],
  );
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = options.json !== undefined || options.body ? "POST" : "GET", json, body, signal, auth = true } = options;

  const send = () => {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (json !== undefined) headers["Content-Type"] = "application/json";
    const token = auth ? hooks.getToken() : null;
    if (token) headers.Authorization = `Bearer ${token}`;
    return fetch(path, {
      method,
      headers,
      body: json !== undefined ? JSON.stringify(json) : body,
      credentials: "same-origin",
      signal,
    });
  };

  let res: Response;
  try {
    res = await send();
    if (res.status === 401 && auth && (await hooks.refresh())) {
      res = await send();
    }
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ApiError(0, "network_error", "Network error");
  }
  if (!res.ok) throw await toApiError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export function query(params: Record<string, string | number | undefined | null>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") q.set(k, String(v));
  }
  const s = q.toString();
  return s ? `?${s}` : "";
}
