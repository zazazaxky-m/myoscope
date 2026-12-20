import { QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import axe from "axe-core";
import { createMemoryRouter, RouterProvider } from "react-router";
import { expect, vi } from "vitest";
import { makeQueryClient } from "../App";
import { ToastProvider } from "../components/ui/Toast";
import { AuthProvider } from "../lib/auth";
import type { Detection, Role, User } from "../lib/types";
import { routes } from "../routes";

export interface MockCall {
  method: string;
  url: string;
  body: unknown;
}

type Handler = (req: { method: string; url: URL; body: unknown }) => unknown | Response | undefined;

/** Fetch stub: handlers are tried in order; the first one returning a value answers. JSON by default. */
export function mockFetch(handlers: Handler[]) {
  const calls: MockCall[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input.toString(), "http://localhost");
    const method = (init?.method ?? "GET").toUpperCase();
    let body: unknown = undefined;
    if (typeof init?.body === "string") {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = init.body;
      }
    }
    calls.push({ method, url: url.pathname + url.search, body });
    for (const h of handlers) {
      const out = h({ method, url, body });
      if (out === undefined) continue;
      if (out instanceof Response) return out;
      return new Response(JSON.stringify(out), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return problem(404, "not_found");
  });
  vi.stubGlobal("fetch", fn);
  return { calls, fn };
}

export function problem(status: number, code: string, errors: { field: string; message: string }[] = []): Response {
  return new Response(JSON.stringify({ type: `urn:myoscope:problem:${code}`, title: "x", status, detail: "x", code, errors }), {
    status,
    headers: { "Content-Type": "application/problem+json" },
  });
}

export function makeUser(role: Role, over: Partial<User> = {}): User {
  return {
    id: role === "patient" ? "11111111-1111-4111-8111-111111111111" : role === "doctor" ? "22222222-2222-4222-8222-222222222222" : "33333333-3333-4333-8333-333333333333",
    email: `${role}@contoh.id`,
    role,
    full_name: role === "patient" ? "Budi Santoso" : role === "doctor" ? "dr. Sari Wulandari" : "Admin Klinik",
    phone: null,
    is_active: true,
    created_at: "2026-10-01T02:00:00Z",
    last_login_at: null,
    patient: role === "patient" ? { date_of_birth: "1975-04-02", sex: "male" } : null,
    doctor: role === "doctor" ? { str_number: "STR-1", specialization: "Sp.JP", institution: null } : null,
    consents: role === "patient" ? [{ purpose: "health_data_processing", policy_version: "2026-12-20", granted_at: "2026-10-01T02:00:00Z", withdrawn_at: null }] : null,
    ...over,
  };
}

/** Refresh handler: signed in as `user`, or anonymous when null. */
export function session(user: User | null): Handler {
  return ({ method, url }) => {
    if (method === "POST" && url.pathname === "/api/v1/auth/refresh") {
      if (!user) return problem(401, "refresh_token_invalid");
      return { access_token: "token-1", token_type: "Bearer", expires_in: 900, refresh_token: null, refresh_expires_in: 0, user };
    }
    if (method === "POST" && url.pathname === "/api/v1/auth/logout") return new Response(null, { status: 204 });
    return undefined;
  };
}

export function makeDetection(over: Partial<Detection> = {}): Detection {
  return {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    patient_id: "11111111-1111-4111-8111-111111111111",
    uploaded_by: "11111111-1111-4111-8111-111111111111",
    uploaded_by_role: "patient",
    status: "completed",
    failure_code: null,
    auscultation_site: "mitral",
    audio: { duration_sec: 12.0, sample_rate_hz: 4000, channels: 1, size_bytes: 96044, content_type: "audio/wav", container: "wav", codec: "pcm_s16le", sha256: "x" },
    prediction: {
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      label: "abnormal",
      probabilities: { normal: 0.0622, abnormal: 0.9123, poor_quality: 0.0255 },
      windows: [
        { index: 0, start_sec: 0, end_sec: 10.255, label: "abnormal", probabilities: { normal: 0.0781, abnormal: 0.894, poor_quality: 0.0279 } },
        { index: 1, start_sec: 1.745, end_sec: 12, label: "abnormal", probabilities: { normal: 0.0462, abnormal: 0.9306, poor_quality: 0.0232 } },
      ],
      model_name: "ast-heart-sounds-v1",
      model_version: "1.0.0",
      model_revision: "0c01accfde3dc2423b50cec89a9480e93c40c030",
      trigger: "upload",
      requested_by: null,
      inference_ms: 810,
      created_at: "2026-12-20T02:41:05Z",
    },
    verification: { status: "unverified", verification_id: null, verified_by: null, verified_at: null, doctor_label: null, prediction_id: null },
    doctor_note: null,
    prediction_job: null,
    audio_url: "/myoscope-audio/rec.wav?X-Amz-Signature=abc",
    audio_url_expires_at: "2026-12-20T02:46:00Z",
    created_at: "2026-12-20T02:41:00Z",
    updated_at: "2026-12-20T02:41:05Z",
    ...over,
  };
}

/** Render the real route table at `path`, with all app providers. */
export function renderApp(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const client = makeQueryClient();
  client.setDefaultOptions({ queries: { ...client.getDefaultOptions().queries, retry: false } });
  const utils = render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
  return { ...utils, router, client };
}

/** axe-core in jsdom. Colour contrast needs real layout, so it is checked in the browser instead. */
export async function expectNoAxeViolations(container: Element) {
  const result = await axe.run(container, {
    rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
    resultTypes: ["violations"],
  });
  const summary = result.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(" ")).join(", ")})`);
  expect(summary).toEqual([]);
}
