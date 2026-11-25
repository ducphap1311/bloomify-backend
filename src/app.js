// libs
import "dotenv/config";
import express from "express";
import cors from "cors";
import { fileURLToPath } from "url";
import cookieParser from "cookie-parser";
import morgan from "morgan";
// routes
import apiRouter from "./routes/index.js";
import { billingWebhookRouter } from "./routes/billing.route.js";
import docsRouter from "./routes/docs.route.js";
// middlewares
import { connectDatabase } from "./middlewares/connect-db.js";
import { errorHandler } from "./middlewares/error-handler.js";
import notFound from "./middlewares/not-found.js";
// others
import { corsOptions } from "./config/cors.js";

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

app.use(morgan(process.env.NODE_ENV === "production" ? "combined" : "dev"));
app.use(cookieParser());
app.use(cors(corsOptions));
app.use("/api-docs", docsRouter);
app.use(connectDatabase);

app.use("/api/v1/billing/webhook", billingWebhookRouter);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api/v1", apiRouter);
app.use(express.static(fileURLToPath(new URL("../public", import.meta.url))));

app.use(notFound);
app.use(errorHandler);

export default app;
