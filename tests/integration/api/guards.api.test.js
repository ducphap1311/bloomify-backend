import request from "supertest";
import jwt from "jsonwebtoken";
import { describe, expect, it } from "vitest";
import app from "../../../src/app.js";
import { bearer, createUser } from "../../helpers/factories.js";

const ID = "64b7f0c2a1b2c3d4e5f60718";

const PROTECTED_ROUTES = [
  ["get", "/api/v1/songs/search?q=lofi"],
  ["get", `/api/v1/songs/${ID}`],
  ["get", "/api/v1/liked-songs"],
  ["post", "/api/v1/liked-songs"],
  ["delete", `/api/v1/liked-songs/${ID}`],
  ["patch", "/api/v1/liked-songs/reorder"],
  ["get", "/api/v1/playlists"],
  ["post", "/api/v1/playlists"],
  ["get", `/api/v1/playlists/${ID}`],
  ["delete", `/api/v1/playlists/${ID}`],
  ["post", `/api/v1/playlists/${ID}/songs`],
  ["delete", `/api/v1/playlists/${ID}/songs/${ID}`],
  ["patch", `/api/v1/playlists/${ID}/songs/reorder`],
  ["get", `/api/v1/playlists/${ID}/songs/search?q=lofi`],
  ["get", "/api/v1/history"],
  ["post", "/api/v1/history"],
  ["delete", "/api/v1/history"],
  ["get", "/api/v1/users/me"],
  ["patch", "/api/v1/users/me"],
  ["post", "/api/v1/users/me/avatar"],
  ["put", "/api/v1/users/me/avatar"],
  ["post", "/api/v1/users/me/avatar/upload-url"],
  ["patch", "/api/v1/users/me/password"],
  ["post", "/api/v1/users/me/password"],
  ["post", "/api/v1/billing/checkout-session"],
  ["get", `/api/v1/billing/checkout-session/cs_test`],
  ["get", "/api/v1/billing/subscription"],
  ["post", "/api/v1/billing/portal-session"],
  ["post", "/api/v1/billing/cancel"],
  ["get", "/api/v1/chat/conversation"],
  ["get", "/api/v1/chat/messages"],
  ["post", "/api/v1/chat/messages"],
  ["post", "/api/v1/chat/read"],
  ["get", "/api/v1/chat/admin/conversations"],
  ["get", `/api/v1/chat/admin/conversations/${ID}/messages`],
  ["post", `/api/v1/chat/admin/conversations/${ID}/messages`],
  ["post", `/api/v1/chat/admin/conversations/${ID}/read`],
];

const ADMIN_ROUTES = PROTECTED_ROUTES.filter(([, path]) =>
  path.startsWith("/api/v1/chat/admin"),
);

describe("authentication guard", () => {
  it.each(PROTECTED_ROUTES)(
    "%s %s responds 401 without a token",
    async (method, path) => {
      const res = await request(app)[method](path);

      expect(res.status).toBe(401);
      expect(res.body).toEqual({ msg: "Invalid credentials" });
    },
  );

  it.each([
    ["a malformed token", "Bearer not-a-jwt"],
    [
      "a token signed with another secret",
      `Bearer ${jwt.sign({ sub: ID }, "another-secret")}`,
    ],
    [
      "an expired token",
      `Bearer ${jwt.sign({ sub: ID }, "test-jwt-secret", { expiresIn: -10 })}`,
    ],
    ["only the Bearer keyword", "Bearer"],
  ])("rejects %s", async (_case, authorization) => {
    const res = await request(app)
      .get("/api/v1/users/me")
      .set("Authorization", authorization);

    expect(res.status).toBe(401);
  });

  it("lets a valid token through", async () => {
    const user = await createUser();

    const res = await request(app)
      .get("/api/v1/users/me")
      .set("Authorization", bearer(user));

    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(user.email);
  });
});

describe("admin guard", () => {
  it.each(ADMIN_ROUTES)(
    "%s %s responds 403 for a regular user",
    async (method, path) => {
      const user = await createUser();

      const res = await request(app)
        [method](path)
        .set("Authorization", bearer(user));

      expect(res.status).toBe(403);
      expect(res.body).toEqual({ msg: "Admin only" });
    },
  );

  it("checks the role in the database, not the role inside the token", async () => {
    const user = await createUser();
    const forged = bearer({ ...user.toObject(), role: "admin" });

    const res = await request(app)
      .get("/api/v1/chat/admin/conversations")
      .set("Authorization", forged);

    expect(res.status).toBe(403);
  });

  it("lets an admin through", async () => {
    const admin = await createUser({ role: "admin" });

    const res = await request(app)
      .get("/api/v1/chat/admin/conversations")
      .set("Authorization", bearer(admin));

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ conversations: [] });
  });
});

describe("unknown routes", () => {
  it.each([
    ["get", "/api/v1/nothing-here"],
    ["post", "/api/v1/auth/unknown"],
    ["get", "/totally/unknown"],
  ])("%s %s responds 404", async (method, path) => {
    const res = await request(app)[method](path);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ msg: "Url not found!" });
  });
});
