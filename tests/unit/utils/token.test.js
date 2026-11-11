import crypto from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  clearRefreshCookie,
  generateOtp,
  generateRefreshToken,
  hashToken,
  setRefreshCookie,
} from "../../../src/utils/token.js";
import {
  REFRESH_COOKIE,
  REFRESH_TTL_MS,
} from "../../../src/constants/index.js";

describe("generateRefreshToken", () => {
  it("returns an 80-char hex raw token and its sha256 hash", () => {
    const { raw, hash } = generateRefreshToken();

    expect(raw).toMatch(/^[0-9a-f]{80}$/);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).toBe(hashToken(raw));
  });

  it("generates a different token on every call", () => {
    expect(generateRefreshToken().raw).not.toBe(generateRefreshToken().raw);
  });
});

describe("hashToken", () => {
  it("returns a deterministic sha256 hex digest", () => {
    expect(hashToken("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});

describe("generateOtp", () => {
  it("always returns exactly 6 digits", () => {
    expect(generateOtp()).toMatch(/^\d{6}$/);
  });

  it("pads small random numbers with leading zeros", () => {
    const randomInt = vi.spyOn(crypto, "randomInt").mockReturnValue(42);

    expect(generateOtp()).toBe("000042");
    expect(randomInt).toHaveBeenCalledWith(0, 1_000_000);
  });
});

describe("refresh cookie", () => {
  it("setRefreshCookie sets an httpOnly cookie with the refresh token TTL", () => {
    const res = { cookie: vi.fn() };

    setRefreshCookie(res, "raw-token");

    expect(res.cookie).toHaveBeenCalledWith(
      REFRESH_COOKIE,
      "raw-token",
      expect.objectContaining({
        httpOnly: true,
        path: "/",
        maxAge: REFRESH_TTL_MS,
      }),
    );
  });

  it("clearRefreshCookie clears the cookie on the same path without maxAge", () => {
    const res = { clearCookie: vi.fn() };

    clearRefreshCookie(res);

    const [name, options] = res.clearCookie.mock.calls[0];

    expect(name).toBe(REFRESH_COOKIE);
    expect(options).toMatchObject({ httpOnly: true, path: "/" });
    expect(options.maxAge).toBeUndefined();
  });
});
