import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import app from "../../../src/app.js";
import { PASSWORD, bearer, createUser } from "../../helpers/factories.js";

vi.mock("../../../src/integrations/mailer.js", () => ({
  sendOtpEmail: vi.fn(),
  sendPaymentFailedEmail: vi.fn(),
}));

const repeat = async (times, send) => {
  const statuses = [];

  for (let i = 0; i < times; i += 1) {
    statuses.push((await send(i)).status);
  }

  return statuses;
};

describe("sign-in limiter", () => {
  it("blocks after 10 failed attempts and ignores successful ones", async () => {
    const user = await createUser();
    const signIn = (password) =>
      request(app)
        .post("/api/v1/auth/sign-in")
        .send({ email: user.email, password });

    const successes = await repeat(3, () => signIn(PASSWORD));
    const failures = await repeat(10, () => signIn("Wr0ng-pass!"));
    const blocked = await signIn(PASSWORD);

    expect(successes).toEqual([202, 202, 202]);
    expect(failures).toEqual(Array(10).fill(401));
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({
      msg: "Too many failed sign-in attempts, please try again in 15 minutes",
    });
    expect(blocked.headers["retry-after"]).toBeDefined();
  });
});

describe("sign-up limiter", () => {
  it("counts every attempt, even invalid ones", async () => {
    const attempts = await repeat(10, () =>
      request(app).post("/api/v1/auth/sign-up").send({}),
    );

    const blocked = await request(app).post("/api/v1/auth/sign-up").send({});

    expect(attempts).toEqual(Array(10).fill(400));
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({
      msg: "Too many sign-up attempts, please try again in 1 hour",
    });
  });
});

describe("forgot-password limiter", () => {
  it("blocks the 11th reset request", async () => {
    const send = (i) =>
      request(app)
        .post("/api/v1/auth/forgot-password")
        .send({ email: `nobody-${i}@test.com` });

    const attempts = await repeat(10, send);
    const blocked = await send(10);

    expect(attempts).toEqual(Array(10).fill(200));
    expect(blocked.status).toBe(429);
  });
});

describe("chat limiter", () => {
  it("limits each user to 30 messages per minute", async () => {
    const chatty = await createUser();
    const quiet = await createUser();
    const send = (user, i) =>
      request(app)
        .post("/api/v1/chat/messages")
        .set("Authorization", bearer(user))
        .send({ text: `message ${i}`, clientId: `client-${i}` });

    const attempts = await repeat(30, (i) => send(chatty, i));
    const blocked = await send(chatty, 30);
    const other = await send(quiet, 0);

    expect(attempts.every((status) => status === 201)).toBe(true);
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({
      msg: "Too many messages, please slow down",
    });
    expect(other.status).toBe(201);
  });
});

describe("billing limiter", () => {
  it("shares one budget of 20 requests across billing actions", async () => {
    const user = await createUser();
    const actions = [
      () =>
        request(app)
          .post("/api/v1/billing/checkout-session")
          .set("Authorization", bearer(user))
          .send({ cycle: "weekly" }),
      () =>
        request(app)
          .post("/api/v1/billing/portal-session")
          .set("Authorization", bearer(user)),
      () =>
        request(app)
          .post("/api/v1/billing/cancel")
          .set("Authorization", bearer(user)),
    ];

    const attempts = await repeat(20, (i) => actions[i % 3]());
    const blocked = await actions[0]();

    expect(attempts).not.toContain(429);
    expect(blocked.status).toBe(429);
  });
});
