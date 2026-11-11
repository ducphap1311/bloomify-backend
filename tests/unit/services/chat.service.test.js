import mongoose from "mongoose";
import { describe, expect, it, vi } from "vitest";
import {
  listMessages,
  listUserMessages,
  markRead,
  markUserRead,
  sendAdminMessage,
  sendMessage,
} from "../../../src/services/chat.service.js";
import { emitToAdmins, emitToUser } from "../../../src/sockets/chat.socket.js";
import {
  CHAT_ERROR_CODES,
  CHAT_TEXT_MAX,
} from "../../../src/constants/index.js";

vi.mock("../../../src/sockets/chat.socket.js", () => ({
  emitToAdmins: vi.fn(),
  emitToUser: vi.fn(),
  isAdminOnline: vi.fn(() => false),
}));

const userId = new mongoose.Types.ObjectId().toString();

const INVALID_TEXT = {
  statusCode: 400,
  code: CHAT_ERROR_CODES.INVALID_TEXT,
  message: `text must be between 1 and ${CHAT_TEXT_MAX} characters`,
};

const INVALID_CLIENT_ID = {
  statusCode: 400,
  code: CHAT_ERROR_CODES.INVALID_CLIENT_ID,
};

describe("sendMessage", () => {
  it.each([
    ["is not a string", 123],
    ["is empty", ""],
    ["is only whitespace", "   "],
    ["exceeds the limit", "a".repeat(CHAT_TEXT_MAX + 1)],
  ])("rejects text that %s", async (_case, text) => {
    await expect(
      sendMessage(userId, { text, clientId: "client-1" }),
    ).rejects.toMatchObject(INVALID_TEXT);
  });

  it("accepts text at the limit after trimming, then validates clientId", async () => {
    const text = `  ${"a".repeat(CHAT_TEXT_MAX)}  `;

    await expect(sendMessage(userId, { text })).rejects.toMatchObject(
      INVALID_CLIENT_ID,
    );
  });

  it.each([
    ["is missing", undefined],
    ["is not a string", 123],
    ["is only whitespace", "   "],
    ["is longer than 64 characters", "x".repeat(65)],
  ])("rejects a clientId that %s", async (_case, clientId) => {
    await expect(
      sendMessage(userId, { text: "hi", clientId }),
    ).rejects.toMatchObject(INVALID_CLIENT_ID);
  });

  it("does not emit anything when the input is invalid", async () => {
    await expect(sendMessage(userId, { text: "" })).rejects.toThrow();

    expect(emitToUser).not.toHaveBeenCalled();
    expect(emitToAdmins).not.toHaveBeenCalled();
  });
});

describe("invalid message cursors", () => {
  it("listMessages reports INVALID_CURSOR when before is not an ObjectId", async () => {
    await expect(
      listMessages(userId, { before: "not-an-id" }),
    ).rejects.toMatchObject({
      statusCode: 400,
      code: CHAT_ERROR_CODES.INVALID_CURSOR,
    });
  });

  it("markRead reports INVALID_MESSAGE_ID when lastMessageId is not an ObjectId", async () => {
    await expect(markRead(userId, "not-an-id")).rejects.toMatchObject({
      statusCode: 400,
      code: CHAT_ERROR_CODES.INVALID_MESSAGE_ID,
    });
  });
});

describe("admin APIs with an invalid userId", () => {
  it.each([
    ["listUserMessages", () => listUserMessages("not-an-id")],
    ["sendAdminMessage", () => sendAdminMessage("not-an-id", { text: "hi" })],
    ["markUserRead", () => markUserRead("not-an-id", userId)],
  ])("%s responds NotFound", async (_name, call) => {
    await expect(call()).rejects.toMatchObject({
      statusCode: 404,
      message: "User not found",
    });
  });
});
