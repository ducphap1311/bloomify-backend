import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { afterAll, afterEach, beforeAll, inject } from "vitest";
import connectDB from "../../src/config/db.js";

process.env.MONGO_URI = `${inject("mongoUri")}test_${randomUUID()}`;

beforeAll(async () => {
  await connectDB(process.env.MONGO_URI);
  await Promise.all(
    Object.values(mongoose.models).map((model) => model.init()),
  );
});

afterEach(async () => {
  await Promise.all(
    Object.values(mongoose.connection.collections).map((collection) =>
      collection.deleteMany({}),
    ),
  );
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
