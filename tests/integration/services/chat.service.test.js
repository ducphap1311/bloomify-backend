import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  getConversation,
  listConversations,
  listMessages,
  listUserMessages,
  markRead,
  markUserRead,
  sendAdminMessage,
  sendMessage,
} from "../../../src/services/chat.service.js";
import Conversation from "../../../src/models/conversation.model.js";
import Message from "../../../src/models/message.model.js";
import User from "../../../src/models/user.model.js";
import {
  emitToAdmins,
  emitToUser,
  isAdminOnline,
} from "../../../src/sockets/chat.socket.js";
import {
  CHAT_ERROR_CODES,
  CHAT_PAGE_MAX,
  CHAT_PAGE_SIZE,
} from "../../../src/constants/index.js";
import { createUser } from "../../helpers/factories.js";

vi.mock("../../../src/sockets/chat.socket.js", () => ({
  emitToAdmins: vi.fn(),
  emitToUser: vi.fn(),
  isAdminOnline: vi.fn(() => false),
}));

const send = async (userId, text = "hello") =>
  (await sendMessage(userId, { text, clientId: `client-${randomUUID()}` }))
    .message;

const reply = (userId, text = "reply") => sendAdminMessage(userId, { text });

const textsOf = (messages) => messages.map((message) => message.text);

const unreadTexts = async (userId, sender) =>
  textsOf(
    await Message.find({ userId, sender, readAt: null })
      .sort({ createdAt: 1, _id: 1 })
      .lean(),
  );

const resetEmits = () => {
  emitToUser.mockClear();
  emitToAdmins.mockClear();
};

describe("sendMessage", () => {
  it("stores the trimmed text and notifies the user and the admins", async () => {
    const user = await createUser();

    const result = await sendMessage(user._id, {
      text: "  hello  ",
      clientId: "client-1",
    });

    expect(result.created).toBe(true);
    expect(result.message).toEqual({
      _id: expect.any(String),
      userId: String(user._id),
      sender: "user",
      text: "hello",
      clientId: "client-1",
      createdAt: expect.any(String),
      readAt: null,
    });
    expect(emitToUser).toHaveBeenCalledWith(
      user._id,
      "message:new",
      result.message,
    );
    expect(emitToAdmins).toHaveBeenCalledWith("message:new", result.message);
    expect(
      String((await Conversation.findOne({ userId: user._id })).lastMessageId),
    ).toBe(result.message._id);
  });

  it("returns the original message for a repeated clientId without emitting again", async () => {
    const user = await createUser();
    const first = await sendMessage(user._id, {
      text: "hello",
      clientId: "client-1",
    });

    const second = await sendMessage(user._id, {
      text: "something else",
      clientId: "client-1",
    });

    expect(second).toEqual({ message: first.message, created: false });
    expect(await Message.countDocuments()).toBe(1);
    expect(emitToUser).toHaveBeenCalledTimes(1);
    expect(emitToAdmins).toHaveBeenCalledTimes(1);
  });

  it("lets different users reuse the same clientId", async () => {
    const [alice, bob] = [await createUser(), await createUser()];

    await sendMessage(alice._id, { text: "hi", clientId: "client-1" });
    const result = await sendMessage(bob._id, {
      text: "hi",
      clientId: "client-1",
    });

    expect(result.created).toBe(true);
    expect(await Message.countDocuments()).toBe(2);
  });

  it("does not move the conversation back when an older message is retried", async () => {
    const user = await createUser();
    await sendMessage(user._id, { text: "first", clientId: "client-1" });
    const latest = await send(user._id, "second");

    await sendMessage(user._id, { text: "first", clientId: "client-1" });

    const conversation = await Conversation.findOne({ userId: user._id });

    expect(String(conversation.lastMessageId)).toBe(latest._id);
    expect(await Conversation.countDocuments()).toBe(1);
  });
});

describe("listMessages", () => {
  it("pages backwards from the newest message", async () => {
    const user = await createUser();
    for (let i = 0; i < 5; i += 1) {
      await send(user._id, `m${i}`);
    }

    const newest = await listMessages(user._id, { limit: 3 });
    const older = await listMessages(user._id, {
      limit: 3,
      before: newest.messages[0]._id,
    });

    expect(textsOf(newest.messages)).toEqual(["m2", "m3", "m4"]);
    expect(newest.hasMore).toBe(true);
    expect(textsOf(older.messages)).toEqual(["m0", "m1"]);
    expect(older.hasMore).toBe(false);
  });

  it.each([
    [{}, CHAT_PAGE_SIZE],
    [{ limit: 0 }, CHAT_PAGE_SIZE],
    [{ limit: 1000 }, CHAT_PAGE_MAX],
  ])("clamps the page size for %j", async (options, expected) => {
    const user = await createUser();
    await Message.insertMany(
      Array.from({ length: CHAT_PAGE_MAX + 1 }, (_, i) => ({
        userId: user._id,
        sender: "user",
        text: `m${i}`,
      })),
    );

    const page = await listMessages(user._id, options);

    expect(page.messages).toHaveLength(expected);
    expect(page.hasMore).toBe(true);
  });

  it("returns only the user's own messages", async () => {
    const [alice, bob] = [await createUser(), await createUser()];
    await send(alice._id, "from alice");
    await send(bob._id, "from bob");

    const { messages } = await listMessages(alice._id);

    expect(textsOf(messages)).toEqual(["from alice"]);
  });

  it("rejects a cursor from another conversation", async () => {
    const [alice, bob] = [await createUser(), await createUser()];
    const bobMessage = await send(bob._id);

    await expect(
      listMessages(alice._id, { before: bobMessage._id }),
    ).rejects.toMatchObject({
      statusCode: 400,
      code: CHAT_ERROR_CODES.INVALID_CURSOR,
    });
  });
});

describe("getConversation", () => {
  it("counts unread admin messages and reports admin presence", async () => {
    const user = await createUser();
    await send(user._id, "question");
    await reply(user._id, "a1");
    await reply(user._id, "a2");
    isAdminOnline.mockReturnValue(true);

    await expect(getConversation(user._id)).resolves.toEqual({
      unreadCount: 2,
      isAdminOnline: true,
    });
  });
});

describe("markRead", () => {
  it("marks admin messages up to the cursor and tells the admins", async () => {
    const user = await createUser();
    await reply(user._id, "a1");
    const a2 = await reply(user._id, "a2");
    await reply(user._id, "a3");
    resetEmits();

    await markRead(user._id, a2._id);

    expect(await unreadTexts(user._id, "admin")).toEqual(["a3"]);
    expect(emitToAdmins).toHaveBeenCalledWith("message:read", {
      userId: String(user._id),
      lastReadMessageId: a2._id,
      readAt: expect.any(String),
    });
  });

  it("does not mark the user's own messages", async () => {
    const user = await createUser();
    await reply(user._id, "a1");
    const own = await send(user._id, "thanks");

    await markRead(user._id, own._id);

    expect(await unreadTexts(user._id, "admin")).toEqual([]);
    expect(await unreadTexts(user._id, "user")).toEqual(["thanks"]);
  });

  it("does not emit when there was nothing new to read", async () => {
    const user = await createUser();
    const a1 = await reply(user._id, "a1");
    await markRead(user._id, a1._id);
    resetEmits();

    await markRead(user._id, a1._id);

    expect(emitToAdmins).not.toHaveBeenCalled();
  });

  it("rejects a message id from another conversation", async () => {
    const [alice, bob] = [await createUser(), await createUser()];
    const bobReply = await reply(bob._id);

    await expect(markRead(alice._id, bobReply._id)).rejects.toMatchObject({
      statusCode: 400,
      code: CHAT_ERROR_CODES.INVALID_MESSAGE_ID,
    });
  });
});

describe("sendAdminMessage", () => {
  it("stores the reply, marks the user's messages read and notifies everyone", async () => {
    const user = await createUser();
    await send(user._id, "q1");
    const q2 = await send(user._id, "q2");
    resetEmits();

    const message = await sendAdminMessage(user._id, { text: "  answer " });

    expect(message).toMatchObject({
      userId: String(user._id),
      sender: "admin",
      text: "answer",
      readAt: null,
    });
    expect(message).not.toHaveProperty("clientId");
    expect(await unreadTexts(user._id, "user")).toEqual([]);
    expect(emitToUser).toHaveBeenCalledWith(user._id, "message:read", {
      lastReadMessageId: q2._id,
      readAt: expect.any(String),
    });
    expect(emitToUser).toHaveBeenCalledWith(user._id, "message:new", message);
    expect(emitToAdmins).toHaveBeenCalledWith("message:new", message);
  });

  it("does not emit a read receipt when the user has nothing unread", async () => {
    const user = await createUser();

    await reply(user._id);

    expect(emitToUser).not.toHaveBeenCalledWith(
      expect.anything(),
      "message:read",
      expect.anything(),
    );
  });

  it("reports NotFound for an unknown user", async () => {
    await expect(reply(new User()._id)).rejects.toMatchObject({
      statusCode: 404,
      message: "User not found",
    });
  });

  it("rejects empty text and stores nothing", async () => {
    const user = await createUser();

    await expect(reply(user._id, "   ")).rejects.toMatchObject({
      statusCode: 400,
      code: CHAT_ERROR_CODES.INVALID_TEXT,
    });
    expect(await Message.countDocuments()).toBe(0);
  });
});

describe("markUserRead", () => {
  it("marks the user's messages up to the cursor", async () => {
    const user = await createUser();
    await send(user._id, "q1");
    const q2 = await send(user._id, "q2");
    await send(user._id, "q3");
    resetEmits();

    await markUserRead(String(user._id), q2._id);

    expect(await unreadTexts(user._id, "user")).toEqual(["q3"]);
    expect(emitToUser).toHaveBeenCalledWith(user._id, "message:read", {
      lastReadMessageId: q2._id,
      readAt: expect.any(String),
    });
  });

  it("rejects a message id from another conversation", async () => {
    const [alice, bob] = [await createUser(), await createUser()];
    const bobMessage = await send(bob._id);

    await expect(markUserRead(alice._id, bobMessage._id)).rejects.toMatchObject(
      {
        statusCode: 400,
        code: CHAT_ERROR_CODES.INVALID_MESSAGE_ID,
      },
    );
  });
});

describe("listConversations", () => {
  it("lists the most recent conversation first with unread counts", async () => {
    const alice = await createUser({ username: "alice" });
    const bob = await createUser({ username: "bob" });
    await send(alice._id, "a1");
    await send(alice._id, "a2");
    await send(bob._id, "b1");
    await reply(bob._id, "hi bob");

    const conversations = await listConversations();

    expect(
      conversations.map((c) => [
        c.user.username,
        c.lastMessage.text,
        c.unreadCount,
      ]),
    ).toEqual([
      ["bob", "hi bob", 0],
      ["alice", "a2", 2],
    ]);
    expect(conversations[1]).toMatchObject({
      userId: String(alice._id),
      user: {
        _id: String(alice._id),
        email: alice.email,
        avatarUrl: null,
      },
    });
  });

  it("skips conversations of deleted users", async () => {
    const alice = await createUser();
    const bob = await createUser();
    await send(alice._id);
    await send(bob._id);
    await User.deleteOne({ _id: alice._id });

    const conversations = await listConversations();

    expect(conversations.map((c) => c.userId)).toEqual([String(bob._id)]);
  });
});

describe("listUserMessages", () => {
  it("lists the messages of the given user", async () => {
    const user = await createUser();
    await send(user._id, "hello");

    const { messages } = await listUserMessages(String(user._id));

    expect(textsOf(messages)).toEqual(["hello"]);
  });

  it("reports NotFound for an unknown user", async () => {
    await expect(listUserMessages(new User()._id)).rejects.toMatchObject({
      statusCode: 404,
    });
  });
});
