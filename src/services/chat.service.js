// libs
import mongoose from "mongoose";
// models
import Conversation from "../models/conversation.model.js";
import Message from "../models/message.model.js";
import User from "../models/user.model.js";
// errors
import { BadRequest, NotFound } from "../errors/index.js";
// sockets
import {
  emitToAdmins,
  emitToUser,
  isAdminOnline,
} from "../sockets/chat.socket.js";
// others
import {
  CHAT_CLIENT_ID_MAX,
  CHAT_CONVERSATIONS_MAX,
  CHAT_ERROR_CODES,
  CHAT_PAGE_MAX,
  CHAT_PAGE_SIZE,
  CHAT_SENDERS,
  CHAT_TEXT_MAX,
} from "../constants/index.js";

const toMessage = (doc) => ({
  _id: String(doc._id),
  userId: String(doc.userId),
  sender: doc.sender,
  text: doc.text,
  createdAt: doc.createdAt?.toISOString() ?? null,
  readAt: doc.readAt ? doc.readAt.toISOString() : null,
  ...(doc.clientId != null && { clientId: doc.clientId }),
});

const isDuplicateKey = (error) =>
  error?.code === 11000 || error?.cause?.code === 11000;

const parseText = (value) => {
  const text = typeof value === "string" ? value.trim() : "";

  if (!text || text.length > CHAT_TEXT_MAX) {
    throw new BadRequest(
      `text must be between 1 and ${CHAT_TEXT_MAX} characters`,
      CHAT_ERROR_CODES.INVALID_TEXT,
    );
  }

  return text;
};

const parseClientId = (value) => {
  const invalid =
    typeof value !== "string" ||
    !value.trim() ||
    value.length > CHAT_CLIENT_ID_MAX;

  if (invalid) {
    throw new BadRequest(
      `clientId is required and must be at most ${CHAT_CLIENT_ID_MAX} characters`,
      CHAT_ERROR_CODES.INVALID_CLIENT_ID,
    );
  }

  return value;
};

const findInConversation = async (userId, messageId, field, code) => {
  const cursor = mongoose.isValidObjectId(messageId)
    ? await Message.findOne({ _id: messageId, userId })
        .select("_id createdAt")
        .lean()
    : null;

  if (!cursor) {
    throw new BadRequest(
      `${field} must be the _id of a message in this conversation`,
      code,
    );
  }

  return cursor;
};

const strictlyBefore = (cursor) => ({
  $or: [
    { createdAt: { $lt: cursor.createdAt } },
    { createdAt: cursor.createdAt, _id: { $lt: cursor._id } },
  ],
});

const atOrBefore = (cursor) => ({
  $or: [
    { createdAt: { $lt: cursor.createdAt } },
    { createdAt: cursor.createdAt, _id: { $lte: cursor._id } },
  ],
});

const NEWEST_FIRST = { createdAt: -1, _id: -1 };

const touchConversation = async (message) => {
  try {
    await Conversation.updateOne(
      {
        userId: message.userId,
        $or: [
          { lastMessageAt: { $lt: message.createdAt } },
          {
            lastMessageAt: message.createdAt,
            lastMessageId: { $lt: message._id },
          },
        ],
      },
      {
        $set: {
          lastMessageId: message._id,
          lastMessageAt: message.createdAt,
        },
      },
      { upsert: true },
    );
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
  }
};

const ensureUser = async (userId) => {
  const user = mongoose.isValidObjectId(userId)
    ? await User.findById(userId).select("_id").lean()
    : null;

  if (!user) throw new NotFound("User not found");

  return user._id;
};

const getConversation = async (userId) => ({
  unreadCount: await Message.countDocuments({
    userId,
    sender: CHAT_SENDERS.ADMIN,
    readAt: null,
  }),
  isAdminOnline: isAdminOnline(),
});

const listMessages = async (userId, { before, limit } = {}) => {
  const safeLimit = Math.min(
    Math.max(Number(limit) || CHAT_PAGE_SIZE, 1),
    CHAT_PAGE_MAX,
  );

  const cursor = before
    ? await findInConversation(
        userId,
        before,
        "before",
        CHAT_ERROR_CODES.INVALID_CURSOR,
      )
    : null;

  const rows = await Message.find({
    userId,
    ...(cursor && strictlyBefore(cursor)),
  })
    .sort(NEWEST_FIRST)
    .limit(safeLimit + 1)
    .lean();

  return {
    messages: rows.slice(0, safeLimit).reverse().map(toMessage),
    hasMore: rows.length > safeLimit,
  };
};

const sendMessage = async (userId, { text, clientId }) => {
  const safeText = parseText(text);
  const safeClientId = parseClientId(clientId);

  let doc;

  try {
    doc = await Message.create({
      userId,
      sender: CHAT_SENDERS.USER,
      text: safeText,
      clientId: safeClientId,
    });
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;

    const existing = await Message.findOne({
      userId,
      clientId: safeClientId,
    }).lean();

    if (!existing) throw error;

    await touchConversation(existing);

    return { message: toMessage(existing), created: false };
  }

  await touchConversation(doc);

  const message = toMessage(doc);

  emitToUser(userId, "message:new", message);
  emitToAdmins("message:new", message);

  return { message, created: true };
};

const markRead = async (userId, lastMessageId) => {
  const cursor = await findInConversation(
    userId,
    lastMessageId,
    "lastMessageId",
    CHAT_ERROR_CODES.INVALID_MESSAGE_ID,
  );

  const filter = {
    userId,
    sender: CHAT_SENDERS.ADMIN,
    readAt: null,
    ...atOrBefore(cursor),
  };

  const readAt = new Date();
  const result = await Message.updateMany(filter, { readAt });

  if (result.modifiedCount === 0) return;

  emitToAdmins("message:read", {
    userId: String(userId),
    lastReadMessageId: String(lastMessageId),
    readAt: readAt.toISOString(),
  });
};

const markUserMessagesRead = async (userId, cursor) => {
  const filter = {
    userId,
    sender: CHAT_SENDERS.USER,
    readAt: null,
    ...(cursor && atOrBefore(cursor)),
  };

  const newest = await Message.findOne(filter)
    .sort(NEWEST_FIRST)
    .select("_id")
    .lean();

  if (!newest) return;

  const readAt = new Date();

  await Message.updateMany(filter, { readAt });

  emitToUser(userId, "message:read", {
    lastReadMessageId: String(newest._id),
    readAt: readAt.toISOString(),
  });
};

const listConversations = async () => {
  const conversations = await Conversation.find()
    .sort({ lastMessageAt: -1, lastMessageId: -1 })
    .limit(CHAT_CONVERSATIONS_MAX)
    .populate("userId", "username email avatarUrl")
    .populate("lastMessageId")
    .lean();

  const rows = conversations.filter((row) => row.userId && row.lastMessageId);

  const unread = await Message.aggregate([
    {
      $match: {
        userId: { $in: rows.map((row) => row.userId._id) },
        sender: CHAT_SENDERS.USER,
        readAt: null,
      },
    },
    { $group: { _id: "$userId", count: { $sum: 1 } } },
  ]);

  const unreadByUserId = new Map(
    unread.map((row) => [String(row._id), row.count]),
  );

  return rows.map(({ userId: user, lastMessageId: lastMessage }) => ({
    userId: String(user._id),
    user: {
      _id: String(user._id),
      username: user.username,
      email: user.email,
      avatarUrl: user.avatarUrl ?? null,
    },
    lastMessage: toMessage(lastMessage),
    unreadCount: unreadByUserId.get(String(user._id)) ?? 0,
  }));
};

const listUserMessages = async (userId, options) =>
  listMessages(await ensureUser(userId), options);

const sendAdminMessage = async (userId, { text }) => {
  const ownerId = await ensureUser(userId);
  const safeText = parseText(text);

  const doc = await Message.create({
    userId: ownerId,
    sender: CHAT_SENDERS.ADMIN,
    text: safeText,
  });

  await touchConversation(doc);
  await markUserMessagesRead(ownerId);

  const message = toMessage(doc);

  emitToUser(ownerId, "message:new", message);
  emitToAdmins("message:new", message);

  return message;
};

const markUserRead = async (userId, lastMessageId) => {
  const ownerId = await ensureUser(userId);

  const cursor = await findInConversation(
    ownerId,
    lastMessageId,
    "lastMessageId",
    CHAT_ERROR_CODES.INVALID_MESSAGE_ID,
  );

  await markUserMessagesRead(ownerId, cursor);
};

export {
  getConversation,
  listConversations,
  listMessages,
  listUserMessages,
  markRead,
  markUserRead,
  sendAdminMessage,
  sendMessage,
};
