import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import app from "../../../src/app.js";
import Playlist from "../../../src/models/playlist.model.js";
import Song from "../../../src/models/song.model.js";
import { PASSWORD_RULE_MESSAGE } from "../../../src/models/user.model.js";
import { getInnertube } from "../../../src/integrations/youtube.js";
import {
  CHAT_ERROR_CODES,
  FREE_LIMITS,
  INVALID_PASSWORD_CODE,
  PLAN_LIMIT_CODE,
} from "../../../src/constants/index.js";
import {
  bearer,
  createGoogleUser,
  createUser,
} from "../../helpers/factories.js";

vi.mock("../../../src/integrations/youtube.js", () => ({
  getInnertube: vi.fn(),
}));

const as = async (overrides) => {
  const user = await createUser(overrides);

  return { user, auth: bearer(user) };
};

describe("invalid ids", () => {
  it("reports a malformed id as 400", async () => {
    const { auth } = await as();

    const res = await request(app)
      .get("/api/v1/songs/abc")
      .set("Authorization", auth);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ msg: "abc is not a valid id" });
  });

  it("reports an unknown song", async () => {
    const { auth } = await as();

    const res = await request(app)
      .get(`/api/v1/songs/${new Song()._id}`)
      .set("Authorization", auth);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ msg: "Song does not exist" });
  });
});

describe("request body", () => {
  it.each([
    ["malformed JSON", '{"name": "Mix",', 400],
    ["a body over 100kb", JSON.stringify({ name: "x".repeat(200_000) }), 413],
  ])("rejects %s as a client error", async (_case, body, status) => {
    const { auth } = await as();

    const res = await request(app)
      .post("/api/v1/playlists")
      .set("Authorization", auth)
      .set("Content-Type", "application/json")
      .send(body);

    expect(res.status).toBe(status);
  });

  it("lists schema errors by field", async () => {
    const { auth } = await as();

    const res = await request(app)
      .post("/api/v1/playlists")
      .set("Authorization", auth)
      .send({ description: 42 });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      msg: "Playlist name is required",
      errors: {
        name: "Playlist name is required",
        description: "Description must be a string",
      },
    });
  });

  it("lists model validation errors by field", async () => {
    const { auth } = await as();

    const res = await request(app)
      .post("/api/v1/playlists")
      .set("Authorization", auth)
      .send({ name: "x".repeat(101) });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      msg: "Playlist name must be at most 100 characters",
      errors: { name: "Playlist name must be at most 100 characters" },
    });
  });

  it("ignores an ownerId sent in the body", async () => {
    const { user, auth } = await as();
    const victim = await createUser();

    const res = await request(app)
      .post("/api/v1/playlists")
      .set("Authorization", auth)
      .send({ name: "Mine", ownerId: String(victim._id) });

    expect(res.status).toBe(201);
    expect(res.body.playlist.ownerId).toBe(String(user._id));
    expect(await Playlist.countDocuments({ ownerId: victim._id })).toBe(0);
  });

  it("blocks a query operator in place of the email", async () => {
    await createUser();

    const res = await request(app)
      .post("/api/v1/auth/sign-in")
      .send({ email: { $ne: null }, password: "anything" });

    expect(res.status).toBe(400);
    expect(res.body.msg).toBe("Email and password are required");
  });
});

describe("query string", () => {
  it.each([
    ["/api/v1/songs/search?q=%20%20", "Query is required"],
    ["/api/v1/songs/search", "Query is required"],
    ["/api/v1/liked-songs?q=a&q=b", "q must be a single value"],
    ["/api/v1/history?page=1&page=2", "page must be a single value"],
  ])("GET %s responds 400 %j", async (path, msg) => {
    const { auth } = await as();

    const res = await request(app).get(path).set("Authorization", auth);

    expect(res.status).toBe(400);
    expect(res.body.msg).toBe(msg);
    expect(getInnertube).not.toHaveBeenCalled();
  });
});

describe("routes without a schema", () => {
  it("still rejects empty chat text in the service", async () => {
    const { auth } = await as();

    const res = await request(app)
      .post("/api/v1/chat/messages")
      .set("Authorization", auth)
      .send({ text: "   ", clientId: "client-1" });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      msg: "text must be between 1 and 1000 characters",
      code: CHAT_ERROR_CODES.INVALID_TEXT,
    });
  });

  it("handles a chat request that has no body at all", async () => {
    const { auth } = await as();

    const res = await request(app)
      .post("/api/v1/chat/messages")
      .set("Authorization", auth);

    expect(res.status).toBe(400);
    expect(res.body.code).toBe(CHAT_ERROR_CODES.INVALID_TEXT);
  });

  it("still rejects a weak password in setPassword", async () => {
    const user = await createGoogleUser();

    const res = await request(app)
      .post("/api/v1/users/me/password")
      .set("Authorization", bearer(user))
      .send({ newPassword: "weak" });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      msg: PASSWORD_RULE_MESSAGE,
      code: INVALID_PASSWORD_CODE,
    });
  });
});

describe("business errors", () => {
  it("responds 409 for a duplicate playlist name", async () => {
    const { auth } = await as();
    const create = () =>
      request(app)
        .post("/api/v1/playlists")
        .set("Authorization", auth)
        .send({ name: "Mix" });
    await create();

    const res = await create();

    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      msg: "You already have a playlist with this name",
    });
  });

  it("responds 403 with a code when the free plan limit is reached", async () => {
    const { user, auth } = await as();
    await Playlist.insertMany(
      Array.from({ length: FREE_LIMITS.PLAYLISTS }, (_, i) => ({
        ownerId: user._id,
        name: `Playlist ${i}`,
      })),
    );

    const res = await request(app)
      .post("/api/v1/playlists")
      .set("Authorization", auth)
      .send({ name: "One more" });

    expect(res.status).toBe(403);
    expect(res.body).toEqual({
      msg: `Free plan is limited to ${FREE_LIMITS.PLAYLISTS} playlists. Upgrade to create more.`,
      code: PLAN_LIMIT_CODE,
    });
  });
});

describe("unexpected errors", () => {
  it("responds 500 with the error details outside production", async () => {
    const { auth } = await as();
    getInnertube.mockRejectedValue(new Error("YouTube is down"));

    const res = await request(app)
      .get("/api/v1/songs/search?q=lofi")
      .set("Authorization", auth);

    expect(res.status).toBe(500);
    expect(res.body).toMatchObject({
      msg: "Something went wrong, try later!",
      err: expect.any(Object),
    });
  });

  it("hides the error details in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const { auth } = await as();
    getInnertube.mockRejectedValue(new Error("YouTube is down"));

    const res = await request(app)
      .get("/api/v1/songs/search?q=lofi")
      .set("Authorization", auth);

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ msg: "Something went wrong, try later!" });
  });
});
