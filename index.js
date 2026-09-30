// libs
import "dotenv/config";
import http from "node:http";
import express from "express";
import cors from "cors";
import { fileURLToPath } from "url";
import cookieParser from "cookie-parser";
import morgan from "morgan";
// routes
import songRouter from "./routes/song.route.js";
import authRouter from "./routes/auth.route.js";
import likedSongRouter from "./routes/liked-song.route.js";
import playlistRouter from "./routes/playlist.route.js";
import historyRouter from "./routes/history.route.js";
import userRouter from "./routes/user.route.js";
import billingRouter from "./routes/billing.route.js";
import chatRouter from "./routes/chat.route.js";
// middlewares
import { errorHandler } from "./middlewares/error-handler.js";
import notFound from "./middlewares/not-found.js";
// controllers
import { stripeWebhook } from "./controllers/billing.controller.js";
// others
import connectDB from "./config/db.js";
import { initChatSocket } from "./sockets/chat.socket.js";
import { allowedOrigins } from "./constants/index.js";

const app = express();

app.disable("x-powered-by");

app.use(morgan(process.env.NODE_ENV === "production" ? "combined" : "dev"));

app.use(cookieParser());
app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
    exposedHeaders: [
      "Retry-After",
      "RateLimit-Policy",
      "RateLimit-Limit",
      "RateLimit-Remaining",
      "RateLimit-Reset",
    ],
  }),
);
app.use("/api/v1/billing/webhook", express.raw({ type: "application/json" }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(async (req, res, next) => {
  try {
    await connectDB(process.env.MONGO_URI);
    next();
  } catch (error) {
    next(error);
  }
});

app.post("/api/v1/billing/webhook", stripeWebhook);
app.use("/api/v1/auth", authRouter);
app.use("/api/v1/songs", songRouter);
app.use("/api/v1/liked-songs", likedSongRouter);
app.use("/api/v1/playlists", playlistRouter);
app.use("/api/v1/history", historyRouter);
app.use("/api/v1/users", userRouter);
app.use("/api/v1/billing", billingRouter);
app.use("/api/v1/chat", chatRouter);
app.use(express.static(fileURLToPath(new URL("./public", import.meta.url))));

app.use(notFound);
app.use(errorHandler);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = process.env.PORT || 5000;
  const server = http.createServer(app);

  initChatSocket(server);

  server.listen(port, () => console.log(`Server is listening on port ${port}`));
}

export default app;
