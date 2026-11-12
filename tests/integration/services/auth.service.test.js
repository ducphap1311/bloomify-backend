import jwt from "jsonwebtoken";
import { describe, expect, it, vi } from "vitest";
import {
  comparePassword,
  issueRefreshToken,
  revokeRefreshToken,
  rotateRefreshToken,
  signInUser,
  signInWithGoogle,
  signInWithGooglePayload,
  signUpUser,
} from "../../../src/services/auth.service.js";
import User from "../../../src/models/user.model.js";
import RefreshToken from "../../../src/models/refresh-token.model.js";
import { verifyGoogleCredential } from "../../../src/integrations/google.js";
import { hashToken } from "../../../src/utils/token.js";
import {
  REFRESH_TTL_MS,
  SESSION_TTL_MS,
} from "../../../src/constants/index.js";
import {
  DAY_MS,
  PASSWORD,
  backdate,
  createGoogleUser,
  createUser,
} from "../../helpers/factories.js";

vi.mock("../../../src/integrations/google.js", () => ({
  verifyGoogleCredential: vi.fn(),
}));

const SESSION_ERROR = {
  statusCode: 401,
  message: "Invalid or expired session",
};

const SIGN_IN_ERROR = {
  statusCode: 401,
  message: "Email or password is incorrect",
};

const tokenOf = (raw) => RefreshToken.findOne({ tokenHash: hashToken(raw) });

const expectAround = (date, expectedMs) => {
  expect(Math.abs(date.getTime() - expectedMs)).toBeLessThan(5000);
};

describe("signUpUser", () => {
  it("stores a bcrypt hash instead of the plain password", async () => {
    const user = await signUpUser({
      username: "new user",
      email: "New@Test.com",
      password: PASSWORD,
    });

    const stored = await User.findById(user._id).select("+password").lean();

    expect(stored.email).toBe("new@test.com");
    expect(stored.password).not.toBe(PASSWORD);
    expect(await comparePassword(PASSWORD, stored.password)).toBe(true);
  });

  it("rejects an email that is already used", async () => {
    const user = await createUser();

    await expect(
      signUpUser({ username: "x", email: user.email, password: PASSWORD }),
    ).rejects.toMatchObject({
      message: "Email is unique",
      cause: { code: 11000 },
    });
  });
});

describe("signInUser", () => {
  it("returns an access token with the user's claims", async () => {
    const user = await createUser({ role: "admin", plan: "premium" });

    const { accessToken } = await signInUser({
      email: user.email,
      password: PASSWORD,
    });

    expect(jwt.verify(accessToken, "test-jwt-secret")).toMatchObject({
      sub: String(user._id),
      email: user.email,
      username: user.username,
      plan: "premium",
      role: "admin",
    });
  });

  it("stores only the hash of the refresh token", async () => {
    const user = await createUser();
    const before = Date.now();

    const { refreshRaw } = await signInUser({
      email: user.email,
      password: PASSWORD,
    });

    const stored = await tokenOf(refreshRaw);

    expect(await RefreshToken.exists({ tokenHash: refreshRaw })).toBeNull();
    expect(stored.userId).toEqual(user._id);
    expect(stored.revokedAt).toBeNull();
    expectAround(stored.expiredAt, before + REFRESH_TTL_MS);
    expectAround(stored.sessionExpiresAt, before + SESSION_TTL_MS);
  });

  it("rejects a wrong password", async () => {
    const user = await createUser();

    await expect(
      signInUser({ email: user.email, password: "Wr0ng-pass!" }),
    ).rejects.toMatchObject(SIGN_IN_ERROR);
  });

  it("rejects an unknown email with the same error as a wrong password", async () => {
    await expect(
      signInUser({ email: "nobody@test.com", password: PASSWORD }),
    ).rejects.toMatchObject(SIGN_IN_ERROR);
  });

  it("rejects a Google account that has no password yet", async () => {
    const user = await createGoogleUser();

    await expect(
      signInUser({ email: user.email, password: PASSWORD }),
    ).rejects.toMatchObject(SIGN_IN_ERROR);
  });
});

describe("rotateRefreshToken", () => {
  it("issues a new token and revokes the old one", async () => {
    const user = await createUser();
    const oldRaw = await issueRefreshToken(user._id);
    const oldToken = await tokenOf(oldRaw);

    const result = await rotateRefreshToken(oldRaw);

    const old = await tokenOf(oldRaw);
    const next = await tokenOf(result.newRaw);

    expect(result.user._id).toEqual(user._id);
    expect(jwt.verify(result.accessToken, "test-jwt-secret").sub).toBe(
      String(user._id),
    );
    expect(old.revokedAt).not.toBeNull();
    expect(old.replacedBy).toBe(hashToken(result.newRaw));
    expect(next.revokedAt).toBeNull();
    expect(next.sessionExpiresAt).toEqual(oldToken.sessionExpiresAt);
  });

  it("never extends a token past the end of its session", async () => {
    const user = await createUser();
    const raw = await issueRefreshToken(user._id);
    const sessionEnd = new Date(Date.now() + DAY_MS);
    await backdate(RefreshToken, (await tokenOf(raw))._id, {
      sessionExpiresAt: sessionEnd,
    });

    const { newRaw } = await rotateRefreshToken(raw);

    expect((await tokenOf(newRaw)).expiredAt).toEqual(sessionEnd);
  });

  it("revokes every session of the user when a revoked token is reused", async () => {
    const user = await createUser();
    const other = await createUser();
    const stolenRaw = await issueRefreshToken(user._id);
    const { newRaw } = await rotateRefreshToken(stolenRaw);
    const secondDeviceRaw = await issueRefreshToken(user._id);
    const otherRaw = await issueRefreshToken(other._id);

    await expect(rotateRefreshToken(stolenRaw)).rejects.toMatchObject(
      SESSION_ERROR,
    );

    expect((await tokenOf(newRaw)).revokedAt).not.toBeNull();
    expect((await tokenOf(secondDeviceRaw)).revokedAt).not.toBeNull();
    expect((await tokenOf(otherRaw)).revokedAt).toBeNull();
  });

  it("keeps the other sessions when a signed-out token is presented again", async () => {
    const user = await createUser();
    const signedOutRaw = await issueRefreshToken(user._id);
    const activeRaw = await issueRefreshToken(user._id);
    await revokeRefreshToken(signedOutRaw);

    await expect(rotateRefreshToken(signedOutRaw)).rejects.toMatchObject(
      SESSION_ERROR,
    );

    expect((await tokenOf(activeRaw)).revokedAt).toBeNull();
  });

  it("rejects an unknown token", async () => {
    await expect(rotateRefreshToken("not-a-real-token")).rejects.toMatchObject(
      SESSION_ERROR,
    );
  });

  it("rejects an expired token", async () => {
    const user = await createUser();
    const raw = await issueRefreshToken(user._id);
    await backdate(RefreshToken, (await tokenOf(raw))._id, {
      expiredAt: new Date(Date.now() - 1000),
    });

    await expect(rotateRefreshToken(raw)).rejects.toMatchObject(SESSION_ERROR);
  });

  it("revokes a token whose session has ended", async () => {
    const user = await createUser();
    const raw = await issueRefreshToken(user._id);
    await backdate(RefreshToken, (await tokenOf(raw))._id, {
      sessionExpiresAt: new Date(Date.now() - 1000),
    });

    await expect(rotateRefreshToken(raw)).rejects.toMatchObject(SESSION_ERROR);
    expect((await tokenOf(raw)).revokedAt).not.toBeNull();
  });

  it("rejects the token of a deleted user", async () => {
    const user = await createUser();
    const raw = await issueRefreshToken(user._id);
    await User.deleteOne({ _id: user._id });

    await expect(rotateRefreshToken(raw)).rejects.toMatchObject(SESSION_ERROR);
  });
});

describe("revokeRefreshToken", () => {
  it("revokes the given token only", async () => {
    const user = await createUser();
    const raw = await issueRefreshToken(user._id);
    const otherRaw = await issueRefreshToken(user._id);

    await revokeRefreshToken(raw);

    expect((await tokenOf(raw)).revokedAt).not.toBeNull();
    expect((await tokenOf(otherRaw)).revokedAt).toBeNull();
  });

  it("does nothing for an unknown token", async () => {
    await expect(revokeRefreshToken("unknown")).resolves.toBeUndefined();
  });
});

describe("signInWithGooglePayload", () => {
  const payload = (overrides = {}) => ({
    sub: "google-sub-1",
    email: "Google.User@Test.com",
    name: "Google User",
    picture: "https://img.test/google.png",
    ...overrides,
  });

  it("creates a new user from the Google profile", async () => {
    const result = await signInWithGooglePayload(payload());

    expect(result.linked).toBe(false);
    expect(result.user).toMatchObject({
      username: "Google User",
      email: "google.user@test.com",
      googleId: "google-sub-1",
      avatarUrl: "https://img.test/google.png",
    });
    expect(await tokenOf(result.refreshRaw)).not.toBeNull();
    expect(jwt.verify(result.accessToken, "test-jwt-secret").sub).toBe(
      String(result.user._id),
    );
  });

  it.each([
    ["missing", undefined],
    ["blank", "   "],
  ])(
    "uses the email prefix as username when the name is %s",
    async (_case, name) => {
      const { user } = await signInWithGooglePayload(payload({ name }));

      expect(user.username).toBe("google.user");
    },
  );

  it("cuts a long name down to 50 characters", async () => {
    const { user } = await signInWithGooglePayload(
      payload({ name: "n".repeat(80) }),
    );

    expect(user.username).toBe("n".repeat(50));
  });

  it("signs in an existing Google user without linking again", async () => {
    const first = await signInWithGooglePayload(payload());

    const second = await signInWithGooglePayload(
      payload({ name: "Renamed", picture: "https://img.test/new.png" }),
    );

    expect(second.linked).toBe(false);
    expect(second.user._id).toEqual(first.user._id);
    expect(await User.countDocuments()).toBe(1);
  });

  it("links Google to an account with the same email and keeps its avatar", async () => {
    const existing = await createUser({
      email: "google.user@test.com",
      avatarUrl: "https://img.test/mine.png",
    });

    const result = await signInWithGooglePayload(payload());

    const stored = await User.findById(existing._id).select("+password");

    expect(result.linked).toBe(true);
    expect(result.user._id).toEqual(existing._id);
    expect(stored.googleId).toBe("google-sub-1");
    expect(stored.avatarUrl).toBe("https://img.test/mine.png");
    expect(await comparePassword(PASSWORD, stored.password)).toBe(true);
  });

  it("fills in the Google avatar when the linked account has none", async () => {
    await createUser({ email: "google.user@test.com" });

    const { user } = await signInWithGooglePayload(payload());

    expect(user.avatarUrl).toBe("https://img.test/google.png");
  });

  it.each([
    ["on the error", (error) => Object.assign(error, { code: 11000 })],
    [
      "on the cause",
      (error) => Object.assign(error, { cause: { code: 11000 } }),
    ],
  ])(
    "recovers from a concurrent sign-up with a duplicate key %s",
    async (_case, decorate) => {
      const create = User.create.bind(User);
      vi.spyOn(User, "create").mockImplementationOnce(async (doc) => {
        await create(doc);
        throw decorate(new Error("E11000 duplicate key"));
      });

      const result = await signInWithGooglePayload(payload());

      expect(result.user.googleId).toBe("google-sub-1");
      expect(await User.countDocuments()).toBe(1);
    },
  );

  it("rethrows a duplicate key error when the user still cannot be found", async () => {
    vi.spyOn(User, "create").mockRejectedValueOnce(
      Object.assign(new Error("E11000 duplicate key"), { code: 11000 }),
    );

    await expect(signInWithGooglePayload(payload())).rejects.toMatchObject({
      code: 11000,
    });
  });
});

describe("signInWithGoogle", () => {
  it("signs in with the verified Google payload", async () => {
    verifyGoogleCredential.mockResolvedValue({
      sub: "google-sub-2",
      email: "verified@test.com",
      name: "Verified",
    });

    const { user } = await signInWithGoogle("credential-token");

    expect(verifyGoogleCredential).toHaveBeenCalledWith("credential-token");
    expect(user.email).toBe("verified@test.com");
  });

  it("creates nothing when the credential is rejected", async () => {
    verifyGoogleCredential.mockRejectedValue(
      Object.assign(new Error("Invalid Google credential"), {
        statusCode: 401,
      }),
    );

    await expect(signInWithGoogle("bad")).rejects.toMatchObject({
      statusCode: 401,
    });
    expect(await User.countDocuments()).toBe(0);
  });
});
