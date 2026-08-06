// libs
import express from "express";
import dotenv from "dotenv";
import cors from "cors";
import { fileURLToPath } from "url";
import cookieParser from "cookie-parser";
// routes
import songRouter from "./routes/song.route.js";
import userRouter from "./routes/user.route.js";
// errors
import notFound from "./errors/notFound.js";
// middlewares
import { errorHandler } from "./middlewares/error-handler.js";
// configs
import connectDB from "./config/db.js";

const app = express();
dotenv.config();

app.use(cookieParser());
app.use(
  cors({
    origin: process.env.ALLOWED_ORIGINS?.split(",") ?? [
      "http://localhost:3000",
    ],
    credentials: true,
  }),
);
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

app.use("/api/v1/songs", songRouter);
app.use("/api/v1/auth", userRouter);

app.use(notFound);
app.use(errorHandler);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = process.env.PORT || 5000;
  app.listen(port, () => console.log(`Server is listening on port ${port}`));
}

export default app;
