import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import {
  createRateLimiter,
  searchLimiter,
} from "../../../src/middlewares/rate-limit.js";

const appWith = (limiter) => {
  const app = express();

  app.use((req, res, next) => {
    req.user = { sub: req.get("x-user") ?? "anonymous" };
    next();
  });

  app.get("/", limiter, (req, res) =>
    res.status(req.query.fail ? 401 : 200).json({ ok: true }),
  );

  return app;
};

const hit = (app, { user, fail } = {}) => {
  const req = request(app).get(fail ? "/?fail=1" : "/");

  return user ? req.set("x-user", user) : req;
};

describe("createRateLimiter", () => {
  it("responds 429 with the default msg once the limit is exceeded", async () => {
    const app = appWith(createRateLimiter({ limit: 2 }));

    await hit(app).expect(200);
    await hit(app).expect(200);
    const res = await hit(app).expect(429);

    expect(res.body).toEqual({
      msg: "Too many requests, please try again later",
    });
  });

  it("sends RateLimit-* and Retry-After headers to the client", async () => {
    const app = appWith(createRateLimiter({ limit: 1, msg: "Slow down" }));

    const ok = await hit(app).expect(200);
    const blocked = await hit(app).expect(429);

    expect(ok.headers["ratelimit-limit"]).toBe("1");
    expect(ok.headers["ratelimit-remaining"]).toBe("0");
    expect(blocked.headers["retry-after"]).toBeDefined();
    expect(blocked.body).toEqual({ msg: "Slow down" });
  });

  it("responds with the body built for the blocked request", async () => {
    const app = appWith(
      createRateLimiter({
        limit: 1,
        keyGenerator: (req) => req.user.sub,
        body: (req) => ({ msg: `Slow down, ${req.user.sub}`, code: "LIMIT" }),
      }),
    );

    await hit(app, { user: "alice" }).expect(200);
    const res = await hit(app, { user: "alice" }).expect(429);

    expect(res.body).toEqual({ msg: "Slow down, alice", code: "LIMIT" });
  });

  it("sends no rate limit headers when headers is false", async () => {
    const app = appWith(createRateLimiter({ limit: 1, headers: false }));

    const ok = await hit(app).expect(200);
    const blocked = await hit(app).expect(429);

    expect(ok.headers["ratelimit-limit"]).toBeUndefined();
    expect(ok.headers["x-ratelimit-limit"]).toBeUndefined();
    expect(blocked.headers["retry-after"]).toBeUndefined();
  });

  it("does not count failed requests when skipFailedRequests is set", async () => {
    const app = appWith(
      createRateLimiter({ limit: 1, skipFailedRequests: true }),
    );

    await hit(app, { fail: true }).expect(401);
    await hit(app, { fail: true }).expect(401);
    await hit(app).expect(200);
    await hit(app).expect(429);
  });

  it("counts separately per keyGenerator key", async () => {
    const app = appWith(
      createRateLimiter({ limit: 1, keyGenerator: (req) => req.user.sub }),
    );

    await hit(app, { user: "a" }).expect(200);
    await hit(app, { user: "a" }).expect(429);
    await hit(app, { user: "b" }).expect(200);
  });

  it("does not count successful requests when skipSuccessfulRequests is on", async () => {
    const app = appWith(
      createRateLimiter({ limit: 2, skipSuccessfulRequests: true }),
    );

    for (let i = 0; i < 5; i++) await hit(app).expect(200);

    await hit(app, { fail: true }).expect(401);
    await hit(app, { fail: true }).expect(401);
    await hit(app, { fail: true }).expect(429);
  });
});

describe("searchLimiter", () => {
  it("allows each user 30 searches per minute", async () => {
    const app = appWith(searchLimiter);

    for (let i = 0; i < 30; i++) await hit(app, { user: "a" }).expect(200);

    const res = await hit(app, { user: "a" }).expect(429);

    expect(res.body).toEqual({ msg: "Too many searches, please slow down" });
    await hit(app, { user: "b" }).expect(200);
  });
});
