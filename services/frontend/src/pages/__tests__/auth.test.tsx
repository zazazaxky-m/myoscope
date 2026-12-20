import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { expectNoAxeViolations, makeUser, mockFetch, problem, renderApp, session } from "../../test/utils";
import { safeNext } from "../LoginPage";

afterEach(() => vi.unstubAllGlobals());

describe("safeNext", () => {
  it("only allows same-site paths of the user's own area", () => {
    expect(safeNext("/pasien/hasil/1", "patient")).toBe("/pasien/hasil/1");
    expect(safeNext("/dokter", "patient")).toBe("/pasien");
    expect(safeNext("//evil.example", "doctor")).toBe("/dokter");
    expect(safeNext("https://evil.example", "admin")).toBe("/admin");
    expect(safeNext("/admin\\..", "admin")).toBe("/admin");
    expect(safeNext(null, "doctor")).toBe("/dokter");
  });
});

describe("login", () => {
  it("signs a patient in with the cookie transport and opens the patient home", async () => {
    const patient = makeUser("patient");
    const { calls } = mockFetch([
      session(null),
      ({ method, url }) =>
        method === "POST" && url.pathname === "/api/v1/auth/login"
          ? { access_token: "t", token_type: "Bearer", expires_in: 900, refresh_token: null, refresh_expires_in: 0, user: patient }
          : undefined,
      ({ url }) => (url.pathname === "/api/v1/detections/stats" ? { total: 0, by_label: {}, normal: 0, abnormal: 0, verified: 0, unverified: 0, pending: 0, failed: 0, latest: null } : undefined),
      ({ url }) => (url.pathname === "/api/v1/detections" ? { items: [], total: 0, limit: 5, offset: 0 } : undefined),
    ]);
    const { container, router } = renderApp("/masuk");
    await screen.findByRole("heading", { name: "Masuk ke Myoscope" });
    await expectNoAxeViolations(container);

    await userEvent.type(screen.getByLabelText("Email"), "patient@contoh.id");
    await userEvent.type(screen.getByLabelText("Kata sandi"), "Kuat-Sekali-2026");
    await userEvent.click(screen.getByRole("button", { name: "Masuk" }));

    await screen.findByRole("heading", { name: "Halo, Budi" });
    expect(router.state.location.pathname).toBe("/pasien");
    const login = calls.find((c) => c.url === "/api/v1/auth/login");
    expect(login?.body).toEqual({ email: "patient@contoh.id", password: "Kuat-Sekali-2026", refresh_token_transport: "cookie" });
  });

  it("shows the Indonesian message for wrong credentials", async () => {
    mockFetch([session(null), ({ url }) => (url.pathname === "/api/v1/auth/login" ? problem(401, "invalid_credentials") : undefined)]);
    renderApp("/masuk");
    await userEvent.type(await screen.findByLabelText("Email"), "a@b.id");
    await userEvent.type(screen.getByLabelText("Kata sandi"), "salah-salah-salah");
    await userEvent.click(screen.getByRole("button", { name: "Masuk" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Email atau kata sandi salah.");
  });

  it("sends anonymous visitors of a protected page to the login page and back", async () => {
    mockFetch([session(null)]);
    const { router } = renderApp("/dokter/rekaman?pasien=1");
    await screen.findByRole("heading", { name: "Masuk ke Myoscope" });
    expect(router.state.location.pathname).toBe("/masuk");
    expect(router.state.location.search).toBe(`?next=${encodeURIComponent("/dokter/rekaman?pasien=1")}`);
  });

  it("keeps users in their own area", async () => {
    mockFetch([
      session(makeUser("patient")),
      ({ url }) => (url.pathname === "/api/v1/detections/stats" ? { total: 0, by_label: {}, normal: 0, abnormal: 0, verified: 0, unverified: 0, pending: 0, failed: 0, latest: null } : undefined),
      ({ url }) => (url.pathname === "/api/v1/detections" ? { items: [], total: 0, limit: 5, offset: 0 } : undefined),
    ]);
    const { router } = renderApp("/admin");
    await screen.findByRole("heading", { name: "Halo, Budi" });
    expect(router.state.location.pathname).toBe("/pasien");
  });
});

describe("session restore", () => {
  it("does not sign the user out when the refresh is rate limited once", async () => {
    let first = true;
    const stats = { total: 0, by_label: {}, normal: 0, abnormal: 0, verified: 0, unverified: 0, pending: 0, failed: 0, latest: null };
    const ok = session(makeUser("patient"));
    mockFetch([
      (req) => {
        if (req.url.pathname === "/api/v1/auth/refresh" && first) {
          first = false;
          return new Response("<html>429</html>", { status: 429 });
        }
        return ok(req);
      },
      ({ url }) => (url.pathname === "/api/v1/detections/stats" ? stats : undefined),
      ({ url }) => (url.pathname === "/api/v1/detections" ? { items: [], total: 0, limit: 5, offset: 0 } : undefined),
    ]);
    const { router } = renderApp("/pasien");
    await screen.findByRole("heading", { name: "Halo, Budi" }, { timeout: 4000 });
    expect(router.state.location.pathname).toBe("/pasien");
  });
});

describe("logout", () => {
  it("returns to the sign-in page without a leftover next= and says so", async () => {
    const d = { total: 0, by_label: {}, normal: 0, abnormal: 0, verified: 0, unverified: 0, pending: 0, failed: 0, latest: null };
    const { calls } = mockFetch([
      session(makeUser("patient")),
      ({ url }) => (url.pathname === "/api/v1/detections/stats" ? d : undefined),
      ({ url }) => (url.pathname === "/api/v1/detections" ? { items: [], total: 0, limit: 20, offset: 0 } : undefined),
    ]);
    const { router } = renderApp("/pasien/riwayat");
    await screen.findByRole("heading", { name: "Riwayat", level: 1 });
    // Desktop sidebar and phone top bar both have one; only one is visible at a time.
    await userEvent.click(screen.getAllByRole("button", { name: "Keluar" })[0]!);
    await screen.findByRole("heading", { name: "Masuk ke Myoscope" });
    expect(router.state.location.pathname).toBe("/masuk");
    expect(router.state.location.search).toBe("");
    expect(screen.getByText("Anda sudah keluar.")).toBeInTheDocument();
    expect(calls.some((c) => c.method === "POST" && c.url === "/api/v1/auth/logout")).toBe(true);
  });
});

describe("register", () => {
  it("requires health-data consent and sends it with the account", async () => {
    const patient = makeUser("patient");
    const { calls } = mockFetch([
      session(null),
      ({ url }) => (url.pathname === "/api/v1/auth/register" ? new Response(JSON.stringify(patient), { status: 201 }) : undefined),
      ({ url }) =>
        url.pathname === "/api/v1/auth/login"
          ? { access_token: "t", token_type: "Bearer", expires_in: 900, refresh_token: null, refresh_expires_in: 0, user: patient }
          : undefined,
      ({ url }) => (url.pathname === "/api/v1/detections/stats" ? { total: 0, by_label: {}, normal: 0, abnormal: 0, verified: 0, unverified: 0, pending: 0, failed: 0, latest: null } : undefined),
      ({ url }) => (url.pathname === "/api/v1/detections" ? { items: [], total: 0, limit: 5, offset: 0 } : undefined),
    ]);
    const { container } = renderApp("/daftar");
    await userEvent.type(await screen.findByLabelText("Nama lengkap"), "Budi Santoso");
    await userEvent.type(screen.getByLabelText("Email"), "budi@contoh.id");
    await userEvent.type(screen.getByLabelText("Kata sandi"), "Kuat-Sekali-2026");
    await userEvent.click(screen.getByRole("button", { name: "Buat akun" }));
    expect(await screen.findByText("Persetujuan ini wajib untuk memakai Myoscope.")).toBeInTheDocument();
    expect(calls.some((c) => c.url === "/api/v1/auth/register")).toBe(false);
    await expectNoAxeViolations(container);

    await userEvent.click(screen.getByRole("checkbox", { name: /pemrosesan data kesehatan/ }));
    await userEvent.click(screen.getByRole("button", { name: "Buat akun" }));
    await screen.findByRole("heading", { name: "Halo, Budi" });
    const reg = calls.find((c) => c.url === "/api/v1/auth/register");
    expect(reg?.body).toMatchObject({
      email: "budi@contoh.id",
      full_name: "Budi Santoso",
      consents: { health_data_processing: true, research_participation: false },
    });
  });
});

describe("landing", () => {
  it("states what the AI cannot do and has no accessibility violations", async () => {
    mockFetch([session(null)]);
    const { container } = renderApp("/");
    await screen.findByRole("heading", { level: 1 });
    expect(screen.getByText(/AI tidak mendeteksi serangan jantung/)).toBeInTheDocument();
    expect(screen.getAllByText("Hasil AI adalah alat bantu, bukan diagnosis medis. Konsultasikan dengan dokter.").length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.getAllByRole("link", { name: /Masuk/ }).length).toBeGreaterThan(0));
    await expectNoAxeViolations(container);
  });
});
