// libs
import { Router } from "express";
// controllers
import {
  getConversation,
  getMessages,
  getUserMessages,
  listConversations,
  markRead,
  markUserRead,
  sendAdminMessage,
  sendMessage,
} from "../controllers/chat.controller.js";
// middlewares
import { checkAuth } from "../middlewares/auth.js";
import { createRateLimiter } from "../middlewares/rate-limit.js";
import { requireAdmin } from "../middlewares/require-admin.js";

const chatRouter = Router();

const sendLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  limit: 30,
  keyGenerator: (req) => req.user.sub,
  msg: "Too many messages, please slow down",
});

chatRouter.use(checkAuth);

chatRouter.route("/conversation").get(getConversation);
chatRouter.route("/messages").get(getMessages).post(sendLimiter, sendMessage);
chatRouter.route("/read").post(markRead);

chatRouter.use("/admin", requireAdmin);
chatRouter.route("/admin/conversations").get(listConversations);
chatRouter
  .route("/admin/conversations/:userId/messages")
  .get(getUserMessages)
  .post(sendAdminMessage);
chatRouter.route("/admin/conversations/:userId/read").post(markUserRead);

export default chatRouter;
