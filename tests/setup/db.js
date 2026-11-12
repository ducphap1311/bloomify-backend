import "dotenv/config";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { afterAll, beforeAll, inject, vi } from "vitest";
import connectDB from "../../src/config/db.js";

vi.mock("morgan", () => ({
  default: () => (_req, _res, next) => next(),
}));

process.env.MONGO_URI = `${inject("mongoUri")}test_${randomUUID()}`;

beforeAll(async () => {
  await connectDB(process.env.MONGO_URI);
  await Promise.all(
    Object.values(mongoose.models).map((model) => model.init()),
  );
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
