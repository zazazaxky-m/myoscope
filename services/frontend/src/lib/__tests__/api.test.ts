import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, api, configureApi, query } from "../api";
import { errorMessage, fieldErrors } from "../errors";
import { precheck } from "../upload";
import { mockFetch, problem } from "../../test/utils";

afterEach(() => {
  vi.unstubAllGlobals();
  configureApi({ getToken: () => null, refresh: async () => false });
});

describe("api", () => {
  it("sends the bearer token and parses JSON", async () => {
    const { calls, fn } = mockFetch([() => ({ ok: true })]);
    configureApi({ getToken: () => "abc", refresh: async () => false });
    await expect(api("/api/v1/x")).resolves.toEqual({ ok: true });
    expect(calls[0]?.method).toBe("GET");
    const init = fn.mock.calls[0]?.[1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer abc");
  });

  it("refreshes once on 401 and retries", async () => {
    let token = "old";
    const { calls } = mockFetch([
      ({ url }) => (url.pathname === "/api/v1/x" && calls.length === 1 ? problem(401, "unauthorized") : undefined),
      () => ({ ok: token }),
    ]);
    configureApi({ getToken: () => token, refresh: async () => ((token = "new"), true) });
    await expect(api("/api/v1/x")).resolves.toEqual({ ok: "new" });
    expect(calls).toHaveLength(2);
  });

  it("turns problem+json into ApiError with the stable code", async () => {
    mockFetch([() => problem(422, "validation_error", [{ field: "phone", message: "bad" }])]);
    const err = await api("/api/v1/x", { json: {} }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe("validation_error");
    expect(errorMessage(err)).toBe("Periksa kembali isian yang ditandai.");
    expect(fieldErrors(err)).toEqual({ phone: "Gunakan format nomor seperti +6281234567890." });
  });

  it("maps gateway errors without JSON", async () => {
    mockFetch([() => new Response("<html>413</html>", { status: 413 })]);
    const err = (await api("/api/v1/x").catch((e: unknown) => e)) as ApiError;
    expect(err.code).toBe("file_too_large");
    expect(errorMessage(err)).toContain("20 MB");
  });

  it("builds query strings without empty values", () => {
    expect(query({ a: 1, b: "", c: undefined, d: "x y" })).toBe("?a=1&d=x+y");
    expect(query({})).toBe("");
  });
});

describe("upload precheck", () => {
  const file = (size: number, type: string) => new File([new Uint8Array(size)], "a", { type });
  it("rejects empty, too large and non-audio files before sending", () => {
    expect(precheck(file(0, "audio/wav"))).toBe("audio_empty");
    expect(precheck(file(20 * 1024 * 1024 + 1, "audio/wav"))).toBe("file_too_large");
    expect(precheck(file(10, "image/png"))).toBe("audio_not_decodable");
    expect(precheck(file(10, "audio/x-m4a"))).toBeNull();
    expect(precheck(file(10, ""))).toBeNull();
  });
});
