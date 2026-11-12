import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import app from "../../../src/app.js";
import RefreshToken from "../../../src/models/refresh-token.model.js";
import { PASSWORD_RULE_MESSAGE } from "../../../src/models/user.model.js";
import { Unauthenticated } from "../../../src/errors/index.js";
import { verifyGoogleCredential } from "../../../src/integrations/google.js";
import { sendOtpEmail } from "../../../src/integrations/mailer.js";
import { hashToken } from "../../../src/utils/token.js";
import { PASSWORD, createUser } from "../../helpers/factories.js";

vi.mock("../../../src/integrations/google.js", () => ({
  verifyGoogleCredential: vi.fn(),
}));

vi.mock("../../../src/integrations/mailer.js", () => ({
  sendOtpEmail: vi.fn(),
  sendPaymentFailedEmail: vi.fn(),
}));

const NEW_PASSWORD = "N3w-Passw0rd!";

const SESSION_ERROR = { msg: "Invalid or expired session" };

const refreshCookieOf = (res) =>
  (res.headers["set-cookie"] ?? []).find((cookie) =>
    cookie.startsWith("refreshToken="),
  );

const cookieValue = (cookie) => cookie.split(";")[0].split("=")[1];

const withCookie = (value) => `refreshToken=${value}`;

const signIn = (client, email, password = PASSWORD) =>
  client.post("/api/v1/auth/sign-in").send({ email, password });

const storedToken = (cookie) =>
  RefreshToken.findOne({ tokenHash: hashToken(cookieValue(cookie)) }).lean();

describe("POST /auth/sign-up", () => {
  it("creates the account without returning the password", async () => {
    const res = await request(app).post("/api/v1/auth/sign-up").send({
      username: "new user",
      email: "New@Test.com",
      password: PASSWORD,
    });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      user: { username: "new user", email: "new@test.com" },
    });
  });

  it("reports an email that is already used", async () => {
    const user = await createUser();

    const res = await request(app).post("/api/v1/auth/sign-up").send({
      username: "copycat",
      email: user.email,
      password: PASSWORD,
    });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      msg: `${user.email} is already used`,
      errors: { email: `${user.email} is already used` },
    });
  });

  it("reports every missing field", async () => {
    const res = await request(app).post("/api/v1/auth/sign-up").send({});

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      msg: "User name is required",
      errors: {
        username: "User name is required",
        email: "Email is required",
        password: "Password is required",
      },
    });
  });

  it("reports a weak password with the model rule", async () => {
    const res = await request(app).post("/api/v1/auth/sign-up").send({
      username: "weak",
      email: "weak@test.com",
      password: "weakpassword",
    });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      msg: PASSWORD_RULE_MESSAGE,
      errors: { password: PASSWORD_RULE_MESSAGE },
    });
  });
});

describe("POST /auth/sign-in", () => {
  it("returns an access token and sets an HttpOnly refresh cookie", async () => {
    const user = await createUser();

    const res = await signIn(request(app), user.email);

    const cookie = refreshCookieOf(res);

    expect(res.status).toBe(202);
    expect(res.body).toEqual({
      email: user.email,
      accessToken: expect.any(String),
    });
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/Path=\//);
    expect(cookie).toMatch(/Max-Age=604800/);
    expect(await storedToken(cookie)).not.toBeNull();
  });

  it("normalizes the email before looking up the user", async () => {
    const user = await createUser();

    const res = await signIn(request(app), `  ${user.email.toUpperCase()} `);

    expect(res.status).toBe(202);
  });

  it("rejects a wrong password without setting a cookie", async () => {
    const user = await createUser();

    const res = await signIn(request(app), user.email, "Wr0ng-pass!");

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ msg: "Email or password is incorrect" });
    expect(refreshCookieOf(res)).toBeUndefined();
  });

  it("rejects an unknown email with 401 like a wrong password", async () => {
    const res = await signIn(request(app), "nobody@test.com");

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ msg: "Email or password is incorrect" });
  });

  it("rejects a request without a password", async () => {
    const res = await request(app)
      .post("/api/v1/auth/sign-in")
      .send({ email: "a@test.com" });

    expect(res.status).toBe(400);
    expect(res.body.msg).toBe("Email and password are required");
  });
});

describe("POST /auth/refresh", () => {
  it("rotates the refresh cookie and returns a new access token", async () => {
    const user = await createUser();
    const agent = request.agent(app);
    const oldCookie = refreshCookieOf(await signIn(agent, user.email));

    const res = await agent.post("/api/v1/auth/refresh");

    const newCookie = refreshCookieOf(res);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ accessToken: expect.any(String) });
    expect(cookieValue(newCookie)).not.toBe(cookieValue(oldCookie));
    expect((await storedToken(oldCookie)).revokedAt).not.toBeNull();
  });

  it("ends the whole session when an old cookie is replayed", async () => {
    const user = await createUser();
    const agent = request.agent(app);
    const oldCookie = refreshCookieOf(await signIn(agent, user.email));
    await agent.post("/api/v1/auth/refresh");

    const replay = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Cookie", withCookie(cookieValue(oldCookie)));

    expect(replay.status).toBe(401);
    expect(replay.body).toEqual(SESSION_ERROR);
    expect(refreshCookieOf(replay)).toMatch(
      /^refreshToken=;.*Expires=Thu, 01 Jan 1970/,
    );
    expect((await agent.post("/api/v1/auth/refresh")).status).toBe(401);
  });

  it("rejects a request without a cookie", async () => {
    const res = await request(app).post("/api/v1/auth/refresh");

    expect(res.status).toBe(401);
    expect(res.body).toEqual(SESSION_ERROR);
  });
});

describe("POST /auth/sign-out", () => {
  it("revokes the session and clears the cookie", async () => {
    const user = await createUser();
    const agent = request.agent(app);
    const cookie = refreshCookieOf(await signIn(agent, user.email));

    const res = await agent.post("/api/v1/auth/sign-out");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ msg: "Logged out" });
    expect(refreshCookieOf(res)).toMatch(/^refreshToken=;/);
    expect((await storedToken(cookie)).revokedAt).not.toBeNull();
    expect(
      (
        await request(app)
          .post("/api/v1/auth/refresh")
          .set("Cookie", withCookie(cookieValue(cookie)))
      ).status,
    ).toBe(401);
  });

  it("rejects a request without a cookie", async () => {
    const res = await request(app).post("/api/v1/auth/sign-out");

    expect(res.status).toBe(401);
  });
});

describe("POST /auth/google", () => {
  it("signs in with a verified Google credential", async () => {
    verifyGoogleCredential.mockResolvedValue({
      sub: "google-sub-1",
      email: "google@test.com",
      name: "Google User",
    });

    const res = await request(app)
      .post("/api/v1/auth/google")
      .send({ credential: "google-id-token" });

    expect(res.status).toBe(202);
    expect(res.body).toEqual({
      email: "google@test.com",
      accessToken: expect.any(String),
      linked: false,
    });
    expect(refreshCookieOf(res)).toMatch(/HttpOnly/);
    expect(verifyGoogleCredential).toHaveBeenCalledWith("google-id-token");
  });

  it("requires a credential", async () => {
    const res = await request(app).post("/api/v1/auth/google").send({});

    expect(res.status).toBe(400);
    expect(res.body.msg).toBe("credential is required");
    expect(verifyGoogleCredential).not.toHaveBeenCalled();
  });

  it("rejects a credential that Google does not accept", async () => {
    verifyGoogleCredential.mockRejectedValue(
      new Unauthenticated("Invalid Google credential"),
    );

    const res = await request(app)
      .post("/api/v1/auth/google")
      .send({ credential: "forged" });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ msg: "Invalid Google credential" });
  });
});

describe("password reset", () => {
  it("answers the same way whether or not the email exists", async () => {
    const user = await createUser();

    const unknown = await request(app)
      .post("/api/v1/auth/forgot-password")
      .send({ email: "nobody@test.com" });
    const known = await request(app)
      .post("/api/v1/auth/forgot-password")
      .send({ email: user.email });

    expect(unknown.status).toBe(200);
    expect(known.status).toBe(200);
    expect(known.body).toEqual(unknown.body);
    expect(sendOtpEmail).toHaveBeenCalledTimes(1);
  });

  it("resets the password with the emailed OTP", async () => {
    const user = await createUser();
    await request(app)
      .post("/api/v1/auth/forgot-password")
      .send({ email: user.email });
    const otp = sendOtpEmail.mock.calls[0][1];

    const verified = await request(app)
      .post("/api/v1/auth/verify-reset-otp")
      .send({ email: user.email, otp });
    const reset = await request(app)
      .post("/api/v1/auth/reset-password")
      .send({ resetToken: verified.body.resetToken, password: NEW_PASSWORD });

    expect(verified.status).toBe(200);
    expect(reset.status).toBe(200);
    expect(reset.body).toEqual({ msg: "Password has been reset" });
    expect((await signIn(request(app), user.email, NEW_PASSWORD)).status).toBe(
      202,
    );
  });

  it("rejects a wrong OTP", async () => {
    const user = await createUser();
    await request(app)
      .post("/api/v1/auth/forgot-password")
      .send({ email: user.email });
    const otp = sendOtpEmail.mock.calls[0][1];

    const res = await request(app)
      .post("/api/v1/auth/verify-reset-otp")
      .send({ email: user.email, otp: otp === "000000" ? "111111" : "000000" });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ msg: "Invalid or expired OTP" });
  });
});
