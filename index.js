// libs
import express from "express";
const app = express();
import dotenv from "dotenv";
import cors from "cors";
import { fileURLToPath } from "url";
// routes
import videoRouter from "./routes/videoRouter.js";
// errors
import notFound from "./errors/notFound.js";
// others
import connectDB from "./db/connectDB.js";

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

app.use("/api/v1/videos", videoRouter);
app.use(notFound);

// Only start a listener when run directly (e.g. `node index.js`),
// not when imported by a serverless platform.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = process.env.PORT || 5000;
  app.listen(port, () => console.log(`Server is listening on port ${port}`));
}

export default app;
