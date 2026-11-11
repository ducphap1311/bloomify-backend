import jwt from "jsonwebtoken";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkAuth } from "../../../src/middlewares/auth.js";
import { Unauthenticated } from "../../../src/errors/index.js";

const SECRET = "unit-test-secret";

const requestWith = (authorization) => ({
  headers: authorization ? { authorization } : {},
});

describe("checkAuth", () => {
  beforeEach(() => {
    vi.stubEnv("JWT_SECRET", SECRET);
  });

  it("sets req.user from the token payload and calls next", () => {
    const token = jwt.sign({ sub: "user-1", role: "user" }, SECRET, {
      expiresIn: "15m",
    });
    const req = requestWith(`Bearer ${token}`);
    const next = vi.fn();

    checkAuth(req, {}, next);

    expect(next).toHaveBeenCalledOnce();
    expect(req.user).toMatchObject({ sub: "user-1", role: "user" });
  });

  it.each([
    ["the Authorization header is missing", undefined],
    ["the header only contains 'Bearer'", "Bearer"],
    ["the token is not a JWT", "Bearer not-a-jwt"],
    [
      "the token is signed with another secret",
      `Bearer ${jwt.sign({ sub: "user-1" }, "other-secret")}`,
    ],
    [
      "the token has expired",
      `Bearer ${jwt.sign(
        { sub: "user-1", exp: Math.floor(Date.now() / 1000) - 60 },
        SECRET,
      )}`,
    ],
  ])("throws Unauthenticated when %s", (_case, authorization) => {
    const next = vi.fn();

    expect(() => checkAuth(requestWith(authorization), {}, next)).toThrow(
      new Unauthenticated("Invalid credentials"),
    );
    expect(next).not.toHaveBeenCalled();
  });
});
