import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sendOtpEmail } from "../../src/integrations/mailer.js";
import { startServer } from "../helpers/server.js";

vi.mock("../../src/integrations/mailer.js", () => ({
  sendOtpEmail: vi.fn(),
  sendPaymentFailedEmail: vi.fn(),
}));

const PASSWORD = "Passw0rd!";
const NEW_PASSWORD = "N3w-Passw0rd!";

let server;

beforeAll(async () => {
  server = await startServer();
});

afterAll(() => server.close());

const signUp = (email, username = "alice") =>
  request(server.url)
    .post("/api/v1/auth/sign-up")
    .send({ username, email, password: PASSWORD });

const signIn = (client, email, password = PASSWORD) =>
  client.post("/api/v1/auth/sign-in").send({ email, password });

const refresh = (client) => client.post("/api/v1/auth/refresh");

describe("account journey", () => {
  it("signs up, edits the profile, changes the password across two devices and signs out", async () => {
    const email = `alice-${randomUUID()}@test.com`;
    const laptop = request.agent(server.url);
    const phone = request.agent(server.url);

    expect((await signUp(email)).status).toBe(201);

    const laptopSignIn = await signIn(laptop, email);
    expect(laptopSignIn.status).toBe(202);
    let token = laptopSignIn.body.accessToken;

    const me = await laptop
      .get("/api/v1/users/me")
      .set("Authorization", `Bearer ${token}`);
    expect(me.body.user).toMatchObject({
      email,
      username: "alice",
      plan: "free",
      hasPassword: true,
    });

    const renamed = await laptop
      .patch("/api/v1/users/me")
      .set("Authorization", `Bearer ${token}`)
      .send({ username: "Alice Nguyen" });
    expect(renamed.status).toBe(200);

    const refreshed = await refresh(laptop);
    expect(refreshed.status).toBe(201);
    token = refreshed.body.accessToken;

    expect((await signIn(phone, email)).status).toBe(202);

    const changed = await laptop
      .patch("/api/v1/users/me/password")
      .set("Authorization", `Bearer ${token}`)
      .send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD });
    expect(changed.status).toBe(200);

    expect((await refresh(phone)).status).toBe(401);
    expect((await refresh(laptop)).status).toBe(201);

    expect((await signIn(request(server.url), email)).status).toBe(401);
    expect((await signIn(phone, email, NEW_PASSWORD)).status).toBe(202);

    const signOut = await laptop.post("/api/v1/auth/sign-out");
    expect(signOut.status).toBe(200);
    expect((await refresh(laptop)).status).toBe(401);
    expect((await refresh(phone)).status).toBe(201);
  });

  it("recovers a forgotten password with the emailed OTP and signs out every device", async () => {
    const email = `bob-${randomUUID()}@test.com`;
    const laptop = request.agent(server.url);
    await signUp(email, "bob");
    await signIn(laptop, email);

    const forgot = await request(server.url)
      .post("/api/v1/auth/forgot-password")
      .send({ email });
    expect(forgot.status).toBe(200);

    const otp = sendOtpEmail.mock.calls[0][1];
    expect(sendOtpEmail).toHaveBeenCalledWith(email, otp);

    const verified = await request(server.url)
      .post("/api/v1/auth/verify-reset-otp")
      .send({ email, otp });
    expect(verified.status).toBe(200);

    const reset = await request(server.url)
      .post("/api/v1/auth/reset-password")
      .send({ resetToken: verified.body.resetToken, password: NEW_PASSWORD });
    expect(reset.status).toBe(200);

    expect((await refresh(laptop)).status).toBe(401);
    expect((await signIn(request(server.url), email)).status).toBe(401);
    expect(
      (await signIn(request(server.url), email, NEW_PASSWORD)).status,
    ).toBe(202);

    const reused = await request(server.url)
      .post("/api/v1/auth/reset-password")
      .send({ resetToken: verified.body.resetToken, password: PASSWORD });
    expect(reused.status).toBe(401);
  });
});
