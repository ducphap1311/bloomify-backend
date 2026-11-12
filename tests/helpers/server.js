import http from "node:http";
import { io as connect } from "socket.io-client";
import app from "../../src/app.js";
import { initChatSocket } from "../../src/sockets/chat.socket.js";

export const startServer = async () => {
  const server = http.createServer(app);
  const io = initChatSocket(server);

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => io.close(),
  };
};

export const waitFor = (socket, event, timeoutMs = 3000) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Timed out waiting for "${event}"`)),
      timeoutMs,
    );

    socket.once(event, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });

export const chatSocket = (url, token) =>
  connect(`${url}/chat`, {
    auth: { token },
    autoConnect: false,
    reconnection: false,
    transports: ["websocket"],
  });

export const openChat = async (url, token) => {
  const socket = chatSocket(url, token);
  const presence = waitFor(socket, "presence");

  socket.connect();

  return { socket, presence: await presence };
};
