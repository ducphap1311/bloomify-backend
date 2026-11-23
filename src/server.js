// libs
import http from "node:http";
// services
import { prepareKnowledge } from "./services/knowledge.service.js";
// others
import app from "./app.js";
import { initChatSocket } from "./sockets/chat.socket.js";

const port = process.env.PORT || 5000;
const server = http.createServer(app);

initChatSocket(server);

server.listen(port, () => {
  console.log(`Server is listening on port ${port}`);
  prepareKnowledge();
});
