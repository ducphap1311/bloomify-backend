// libs
import { Server } from "socket.io";
import jwt from "jsonwebtoken";
// services
import { getUserRole } from "../services/user.service.js";
// others
import connectDB from "../config/db.js";
import { allowedOrigins } from "../config/cors.js";
import {
  CHAT_ADMIN_ROOM,
  CHAT_NAMESPACE,
  CHAT_TYPING_THROTTLE_MS,
  CHAT_TYPING_TTL_MS,
  USER_ROLES,
} from "../constants/index.js";

let nsp = null;

const typingTimers = new Map();

const roomOfUser = (userId) => `user:${userId}`;

const adminCount = () => nsp?.adapter.rooms.get(CHAT_ADMIN_ROOM)?.size ?? 0;

export const isAdminOnline = () => adminCount() > 0;

export const emitToUser = (userId, event, payload) => {
  nsp?.to(roomOfUser(userId)).emit(event, payload);
};

export const emitToAdmins = (event, payload) => {
  nsp?.to(CHAT_ADMIN_ROOM).emit(event, payload);
};

const authenticate = async (socket, next) => {
  const token = socket.handshake.auth?.token;

  if (!token) return next(new Error("UNAUTHENTICATED"));

  let decoded;

  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch (error) {
    return next(
      new Error(
        error.name === "TokenExpiredError"
          ? "TOKEN_EXPIRED"
          : "UNAUTHENTICATED",
      ),
    );
  }

  try {
    await connectDB(process.env.MONGO_URI);

    const role = await getUserRole(decoded.sub);

    if (!role) return next(new Error("UNAUTHENTICATED"));

    socket.data = {
      userId: String(decoded.sub),
      role,
      exp: decoded.exp,
    };

    return next();
  } catch (error) {
    console.error("[chat] handshake failed:", error.message);

    return next(new Error("SERVICE_UNAVAILABLE"));
  }
};

const relayTyping = (direction, userId, isTyping) => {
  const key = `${direction}:${userId}`;
  const pending = typingTimers.get(key);

  if (pending) clearTimeout(pending);
  typingTimers.delete(key);

  const send = (value) =>
    direction === USER_ROLES.USER
      ? nsp.to(CHAT_ADMIN_ROOM).emit("typing", { userId, isTyping: value })
      : nsp.to(roomOfUser(userId)).emit("typing", { isTyping: value });

  send(isTyping);

  if (!isTyping) return;

  typingTimers.set(
    key,
    setTimeout(() => {
      typingTimers.delete(key);
      send(false);
    }, CHAT_TYPING_TTL_MS),
  );
};

const createTypingThrottle = () => {
  let typing = false;
  let typingAt = 0;

  return (isTyping) => {
    const now = Date.now();

    if (isTyping ? now - typingAt < CHAT_TYPING_THROTTLE_MS : !typing) {
      return false;
    }

    typing = isTyping;
    if (isTyping) typingAt = now;

    return true;
  };
};

const onConnection = (socket) => {
  const { userId, role, exp } = socket.data;
  const isAdmin = role === USER_ROLES.ADMIN;
  const adminsBefore = adminCount();
  const allowTyping = createTypingThrottle();

  socket.join(roomOfUser(userId));

  if (isAdmin) socket.join(CHAT_ADMIN_ROOM);

  socket.emit("presence", { isAdminOnline: isAdminOnline() });

  if (isAdmin && adminsBefore === 0) {
    socket.broadcast.emit("presence", { isAdminOnline: true });
  }

  const ttl = exp ? exp * 1000 - Date.now() : 0;
  const expiryTimer =
    ttl > 0
      ? setTimeout(() => {
          socket.emit("auth:expired");
          socket.disconnect(true);
        }, ttl)
      : null;

  socket.on("typing", (payload) => {
    const isTyping = payload?.isTyping === true;

    if (!isAdmin) {
      if (!allowTyping(isTyping)) return;

      return relayTyping(USER_ROLES.USER, userId, isTyping);
    }

    if (!payload?.userId) return;

    return relayTyping(USER_ROLES.ADMIN, String(payload.userId), isTyping);
  });

  socket.on("disconnect", () => {
    if (expiryTimer) clearTimeout(expiryTimer);

    if (isAdmin && adminCount() === 0) {
      nsp.emit("presence", { isAdminOnline: false });
    }
  });
};

export const initChatSocket = (httpServer) => {
  const io = new Server(httpServer, {
    cors: { origin: allowedOrigins, credentials: true },
  });

  nsp = io.of(CHAT_NAMESPACE);
  nsp.use(authenticate);
  nsp.on("connection", onConnection);

  return io;
};
