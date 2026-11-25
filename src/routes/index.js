// libs
import { Router } from "express";
// routes
import authRouter from "./auth.route.js";
import songRouter from "./song.route.js";
import likedSongRouter from "./liked-song.route.js";
import playlistRouter from "./playlist.route.js";
import historyRouter from "./history.route.js";
import userRouter from "./user.route.js";
import billingRouter from "./billing.route.js";
import chatRouter from "./chat.route.js";
import assistantRouter from "./assistant.route.js";

export const apiRoutes = [
  { path: "/auth", router: authRouter },
  { path: "/songs", router: songRouter },
  { path: "/liked-songs", router: likedSongRouter },
  { path: "/playlists", router: playlistRouter },
  { path: "/history", router: historyRouter },
  { path: "/users", router: userRouter },
  { path: "/billing", router: billingRouter },
  { path: "/chat", router: chatRouter },
  { path: "/assistant", router: assistantRouter },
];

const apiRouter = Router();

for (const { path, router } of apiRoutes) {
  apiRouter.use(path, router);
}

export default apiRouter;
