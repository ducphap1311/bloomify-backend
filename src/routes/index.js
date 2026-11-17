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

const apiRouter = Router();

apiRouter.use("/auth", authRouter);
apiRouter.use("/songs", songRouter);
apiRouter.use("/liked-songs", likedSongRouter);
apiRouter.use("/playlists", playlistRouter);
apiRouter.use("/history", historyRouter);
apiRouter.use("/users", userRouter);
apiRouter.use("/billing", billingRouter);
apiRouter.use("/chat", chatRouter);
apiRouter.use("/assistant", assistantRouter);

export default apiRouter;
