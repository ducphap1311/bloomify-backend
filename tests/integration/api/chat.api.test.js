import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../../../src/app.js";
import User from "../../../src/models/user.model.js";
import { CHAT_ERROR_CODES } from "../../../src/constants/index.js";
import { bearer, createUser } from "../../helpers/factories.js";

const sendAs = (user, body) =>
  request(app)
    .post("/api/v1/chat/messages")
    .set("Authorization", bearer(user))
    .send(body);

describe("user chat", () => {
  it("responds 201 for a new message and 200 for a retried one", async () => {
    const user = await createUser();

    const first = await sendAs(user, { text: "hello", clientId: "client-1" });
    const retry = await sendAs(user, { text: "hello", clientId: "client-1" });

    expect(first.status).toBe(201);
    expect(retry.status).toBe(200);
    expect(retry.body._id).toBe(first.body._id);
  });

  it("pages the messages with limit and before", async () => {
    const user = await createUser();
    await sendAs(user, { text: "first", clientId: "c-1" });
    await sendAs(user, { text: "second", clientId: "c-2" });

    const newest = await request(app)
      .get("/api/v1/chat/messages?limit=1")
      .set("Authorization", bearer(user));
    const older = await request(app)
      .get(
        `/api/v1/chat/messages?limit=1&before=${newest.body.messages[0]._id}`,
      )
      .set("Authorization", bearer(user));

    expect(newest.status).toBe(200);
    expect(newest.body).toMatchObject({
      messages: [{ text: "second" }],
      hasMore: true,
    });
    expect(older.body).toMatchObject({
      messages: [{ text: "first" }],
      hasMore: false,
    });
  });

  it("rejects an invalid cursor", async () => {
    const user = await createUser();

    const res = await request(app)
      .get("/api/v1/chat/messages?before=not-an-id")
      .set("Authorization", bearer(user));

    expect(res.status).toBe(400);
    expect(res.body.code).toBe(CHAT_ERROR_CODES.INVALID_CURSOR);
  });
});

describe("admin chat", () => {
  it("lets an admin reply and the user read the reply", async () => {
    const user = await createUser();
    const admin = await createUser({ role: "admin" });
    await sendAs(user, { text: "help", clientId: "c-1" });

    const reply = await request(app)
      .post(`/api/v1/chat/admin/conversations/${user._id}/messages`)
      .set("Authorization", bearer(admin))
      .send({ text: "how can I help?" });
    const before = await request(app)
      .get("/api/v1/chat/conversation")
      .set("Authorization", bearer(user));
    const read = await request(app)
      .post("/api/v1/chat/read")
      .set("Authorization", bearer(user))
      .send({ lastMessageId: reply.body._id });
    const after = await request(app)
      .get("/api/v1/chat/conversation")
      .set("Authorization", bearer(user));

    expect(reply.status).toBe(201);
    expect(reply.body).toMatchObject({ sender: "admin" });
    expect(before.body).toEqual({ unreadCount: 1, isAdminOnline: false });
    expect(read.status).toBe(204);
    expect(after.body.unreadCount).toBe(0);
  });

  it("lists conversations for the admin", async () => {
    const user = await createUser({ username: "asker" });
    const admin = await createUser({ role: "admin" });
    await sendAs(user, { text: "help", clientId: "c-1" });

    const res = await request(app)
      .get("/api/v1/chat/admin/conversations")
      .set("Authorization", bearer(admin));

    expect(res.status).toBe(200);
    expect(res.body.conversations).toMatchObject([
      { user: { username: "asker" }, unreadCount: 1 },
    ]);
  });

  it("marks the user's messages read with 204", async () => {
    const user = await createUser();
    const admin = await createUser({ role: "admin" });
    const sent = await sendAs(user, { text: "help", clientId: "c-1" });

    const res = await request(app)
      .post(`/api/v1/chat/admin/conversations/${user._id}/read`)
      .set("Authorization", bearer(admin))
      .send({ lastMessageId: sent.body._id });

    expect(res.status).toBe(204);
  });

  it.each([
    ["a malformed id", "not-an-id"],
    ["an unknown id", String(new User()._id)],
  ])("responds 404 for %s", async (_case, userId) => {
    const admin = await createUser({ role: "admin" });

    const res = await request(app)
      .get(`/api/v1/chat/admin/conversations/${userId}/messages`)
      .set("Authorization", bearer(admin));

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ msg: "User not found" });
  });
});
