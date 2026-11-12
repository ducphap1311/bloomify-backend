import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import User from "../../src/models/user.model.js";
import { createJWT } from "../../src/services/auth.service.js";
import { createUser } from "../helpers/factories.js";
import {
  chatSocket,
  openChat,
  startServer,
  waitFor,
} from "../helpers/server.js";

vi.mock("../../src/constants/chat.js", async (importOriginal) => ({
  ...(await importOriginal()),
  CHAT_TYPING_TTL_MS: 200,
}));

let server;

beforeAll(async () => {
  server = await startServer();
});

afterAll(() => server.close());

const api = (user) => ({
  post: (path, body) =>
    request(server.url)
      .post(path)
      .set("Authorization", `Bearer ${createJWT(user)}`)
      .send(body),
  get: (path) =>
    request(server.url)
      .get(path)
      .set("Authorization", `Bearer ${createJWT(user)}`),
});

const connectError = async (token) => {
  const socket = chatSocket(server.url, token);
  const error = waitFor(socket, "connect_error");

  socket.connect();

  try {
    return (await error).message;
  } finally {
    socket.close();
  }
};

describe("chat handshake", () => {
  it("rejects a socket without a token", async () => {
    expect(await connectError(undefined)).toBe("UNAUTHENTICATED");
  });

  it("rejects a token signed with another secret", async () => {
    const token = jwt.sign({ sub: "x" }, "another-secret");

    expect(await connectError(token)).toBe("UNAUTHENTICATED");
  });

  it("tells the client that its token has expired", async () => {
    const user = await createUser();
    const token = jwt.sign({ sub: String(user._id) }, "test-jwt-secret", {
      expiresIn: -10,
    });

    expect(await connectError(token)).toBe("TOKEN_EXPIRED");
  });

  it("rejects the token of a deleted user", async () => {
    const user = await createUser();
    const token = createJWT(user);
    await User.deleteOne({ _id: user._id });

    expect(await connectError(token)).toBe("UNAUTHENTICATED");
  });
});

describe("chat journey", () => {
  it("lets a user and an admin talk in real time", async () => {
    const user = await createUser({ username: "alice" });
    const admin = await createUser({ role: "admin" });
    const userId = String(user._id);

    const alice = await openChat(server.url, createJWT(user));
    expect(alice.presence).toEqual({ isAdminOnline: false });

    const aliceSeesAdmin = waitFor(alice.socket, "presence");
    const support = await openChat(server.url, createJWT(admin));
    expect(support.presence).toEqual({ isAdminOnline: true });
    expect(await aliceSeesAdmin).toEqual({ isAdminOnline: true });

    const supportGetsMessage = waitFor(support.socket, "message:new");
    const aliceGetsEcho = waitFor(alice.socket, "message:new");
    const sent = await api(user).post("/api/v1/chat/messages", {
      text: "Hi, I need help",
      clientId: "client-1",
    });
    expect(sent.status).toBe(201);
    expect(await supportGetsMessage).toMatchObject({
      _id: sent.body._id,
      userId,
      sender: "user",
      text: "Hi, I need help",
    });
    expect((await aliceGetsEcho)._id).toBe(sent.body._id);

    const typingOn = waitFor(support.socket, "typing");
    alice.socket.emit("typing", { isTyping: true });
    expect(await typingOn).toEqual({ userId, isTyping: true });
    expect(await waitFor(support.socket, "typing")).toEqual({
      userId,
      isTyping: false,
    });

    const aliceSeesTyping = waitFor(alice.socket, "typing");
    support.socket.emit("typing", { userId, isTyping: true });
    expect(await aliceSeesTyping).toEqual({ isTyping: true });

    const aliceGetsReceipt = waitFor(alice.socket, "message:read");
    const aliceGetsReply = waitFor(alice.socket, "message:new");
    const reply = await api(admin).post(
      `/api/v1/chat/admin/conversations/${userId}/messages`,
      { text: "Sure, what is wrong?" },
    );
    expect(reply.status).toBe(201);
    expect(await aliceGetsReceipt).toEqual({
      lastReadMessageId: sent.body._id,
      readAt: expect.any(String),
    });
    expect(await aliceGetsReply).toMatchObject({
      _id: reply.body._id,
      sender: "admin",
    });

    const supportGetsReceipt = waitFor(support.socket, "message:read");
    const read = await api(user).post("/api/v1/chat/read", {
      lastMessageId: reply.body._id,
    });
    expect(read.status).toBe(204);
    expect(await supportGetsReceipt).toEqual({
      userId,
      lastReadMessageId: reply.body._id,
      readAt: expect.any(String),
    });

    const aliceSeesAdminLeave = waitFor(alice.socket, "presence");
    support.socket.disconnect();
    expect(await aliceSeesAdminLeave).toEqual({ isAdminOnline: false });

    const conversation = await api(user).get("/api/v1/chat/conversation");
    expect(conversation.body).toEqual({ unreadCount: 0, isAdminOnline: false });

    alice.socket.disconnect();
  });

  it("disconnects the socket when the access token expires", async () => {
    const user = await createUser();
    const token = jwt.sign({ sub: String(user._id) }, "test-jwt-secret", {
      expiresIn: 2,
    });
    const { socket } = await openChat(server.url, token);

    const expired = waitFor(socket, "auth:expired");
    const disconnected = waitFor(socket, "disconnect");

    await expired;
    expect(await disconnected).toBe("io server disconnect");
  });
});
