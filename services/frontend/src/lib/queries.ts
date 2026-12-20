import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, query } from "./api";
import type { Detection, DetectionFilters, ModelsResponse, Page, Prediction, Stats, User, Verification } from "./types";

const D = "/api/v1/detections";
const A = "/api/v1/auth";

export const keys = {
  detections: ["detections"] as const,
  detectionList: (f: DetectionFilters) => ["detections", "list", f] as const,
  detection: (id: string) => ["detections", "one", id] as const,
  predictions: (id: string, latest?: string) => ["detections", "predictions", id, latest ?? "none"] as const,
  verifications: (id: string, current?: string) => ["detections", "verifications", id, current ?? "none"] as const,
  stats: (patientId?: string) => ["detections", "stats", patientId ?? "all"] as const,
  patients: ["patients"] as const,
  users: (role: string) => ["users", role] as const,
};

// ------------------------------------------------------------------ detections

export function useDetections(filters: DetectionFilters) {
  return useQuery({
    queryKey: keys.detectionList(filters),
    queryFn: ({ signal }) => api<Page<Detection>>(`${D}${query({ ...filters })}`, { signal }),
    placeholderData: keepPreviousData,
    // Pending recordings become results without a reload.
    refetchInterval: (q) => (q.state.data?.items.some((d) => d.status === "pending") ? 5000 : false),
  });
}

export function useDetection(id: string) {
  return useQuery({
    queryKey: keys.detection(id),
    queryFn: ({ signal }) => api<Detection>(`${D}/${id}`, { signal }),
    refetchInterval: (q) => {
      const d = q.state.data;
      return d && (d.status === "pending" || d.prediction_job?.status === "queued" || d.prediction_job?.status === "running") ? 5000 : false;
    },
    // A new presigned audio URL comes with each fetch; avoid refetching just for focus changes.
    refetchOnWindowFocus: false,
  });
}

/** `latest` (the newest prediction id) is part of the key so a finished re-analysis refetches the list. */
export function usePredictions(id: string, latest: string | undefined, enabled = true) {
  return useQuery({
    queryKey: keys.predictions(id, latest),
    queryFn: ({ signal }) => api<Prediction[]>(`${D}/${id}/predictions`, { signal }),
    enabled,
  });
}

export function useVerifications(id: string, current: string | undefined, enabled = true) {
  return useQuery({
    queryKey: keys.verifications(id, `${current ?? "none"}`),
    queryFn: ({ signal }) => api<Verification[]>(`${D}/${id}/verifications`, { signal }),
    enabled,
  });
}

export function useStats(patientId?: string) {
  return useQuery({
    queryKey: keys.stats(patientId),
    queryFn: ({ signal }) => api<Stats>(`${D}/stats${query({ patient_id: patientId })}`, { signal }),
  });
}

export interface ReviewInput {
  verification_status?: "verified" | "unverified";
  doctor_label?: string;
  doctor_note?: string;
}

export function useReview(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ReviewInput) => api<Detection>(`${D}/${id}`, { method: "PATCH", json: input }),
    onSuccess: (d) => {
      qc.setQueryData(keys.detection(id), d);
      void qc.invalidateQueries({ queryKey: keys.detections });
    },
  });
}

export function useRepredict(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<Detection>(`${D}/${id}/repredict`, { method: "POST" }),
    onSuccess: (d) => {
      qc.setQueryData(keys.detection(id), d);
      void qc.invalidateQueries({ queryKey: keys.detections });
    },
  });
}

export function useDeleteDetection() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<void>(`${D}/${id}`, { method: "DELETE" }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: keys.detections }),
  });
}

export function useLabels() {
  return useQuery({
    queryKey: ["labels"],
    queryFn: ({ signal }) => api<{ code: string }[]>("/api/v1/labels", { signal }),
    staleTime: 10 * 60 * 1000,
  });
}

export function useModels(enabled = true) {
  return useQuery({
    queryKey: ["models"],
    queryFn: ({ signal }) => api<ModelsResponse>("/api/v1/models", { signal }),
    enabled,
    retry: false,
  });
}

// ------------------------------------------------------------------ people

/** Names for the patient ids shown on screen (doctor and admin only). */
export function usePatientsByIds(ids: string[], enabled = true) {
  const unique = [...new Set(ids)].sort();
  return useQuery({
    queryKey: [...keys.patients, "ids", unique],
    queryFn: ({ signal }) => api<Page<User>>(`${A}/patients${query({ ids: unique.join(","), limit: 100 })}`, { signal }),
    enabled: enabled && unique.length > 0,
    staleTime: 60 * 1000,
    select: (page) => new Map(page.items.map((u) => [u.id, u])),
  });
}

export function usePatientSearch(q: string, limit = 20, offset = 0) {
  return useQuery({
    queryKey: [...keys.patients, "search", q, limit, offset],
    queryFn: ({ signal }) => api<Page<User>>(`${A}/patients${query({ q, limit, offset })}`, { signal }),
    placeholderData: keepPreviousData,
  });
}

export function usePatient(id: string | undefined) {
  return useQuery({
    queryKey: [...keys.patients, "one", id],
    queryFn: ({ signal }) => api<User>(`${A}/patients/${id}`, { signal }),
    enabled: Boolean(id),
  });
}

export function useAdminUsers(role: "doctors" | "patients", q: string, active: string, offset: number) {
  return useQuery({
    queryKey: [...keys.users(role), q, active, offset],
    queryFn: ({ signal }) =>
      api<Page<User>>(`${A}/admin/${role}${query({ q, active: active || undefined, limit: 20, offset })}`, { signal }),
    placeholderData: keepPreviousData,
  });
}

export function useSaveUser(role: "doctors" | "patients") {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: Record<string, unknown> }) =>
      id
        ? api<User>(`${A}/admin/${role}/${id}`, { method: "PATCH", json: body })
        : api<User>(`${A}/admin/${role}`, { method: "POST", json: body }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: keys.users(role) }),
  });
}

export function useDeactivateUser(role: "doctors" | "patients") {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<void>(`${A}/admin/${role}/${id}`, { method: "DELETE" }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: keys.users(role) }),
  });
}
