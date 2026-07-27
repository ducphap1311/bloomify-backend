// libs
import express from "express";
import dotenv from "dotenv";
import cors from "cors";
import { fileURLToPath } from "url";
// routes
import songRouter from "./routes/songRouter.js";
// errors
import notFound from "./errors/notFound.js";
import { errorHandler } from "./errors/errorHandler.js";
// configs
import connectDB from "./configs/connectDB.js";

const app = express();
dotenv.config();

app.use(
  cors({
    origin: "*",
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
app.use(notFound);
app.use(errorHandler);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = process.env.PORT || 5000;
  app.listen(port, () => console.log(`Server is listening on port ${port}`));
}

export default app;
