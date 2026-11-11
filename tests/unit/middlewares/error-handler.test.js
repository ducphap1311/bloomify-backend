import mongoose from "mongoose";
import multer from "multer";
import { describe, expect, it, vi } from "vitest";
import * as z from "zod";
import { errorHandler } from "../../../src/middlewares/error-handler.js";
import { BadRequest, NotFound } from "../../../src/errors/index.js";

const handle = (err) => {
  const res = {};
  res.status = vi.fn(() => res);
  res.json = vi.fn(() => res);

  errorHandler(err, {}, res, vi.fn());

  return res;
};

describe("errorHandler", () => {
  describe("CustomError", () => {
    it("responds with its status and msg, without code when none is set", () => {
      const res = handle(new NotFound("Playlist not found"));

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ msg: "Playlist not found" });
    });

    it("includes the code when the error has one", () => {
      const res = handle(new BadRequest("Too long", "INVALID_TEXT"));

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        msg: "Too long",
        code: "INVALID_TEXT",
      });
    });
  });

  describe("ZodError", () => {
    it("responds 400 with errors keyed by path and the first issue as msg", () => {
      const schema = z.object({
        email: z.string("Email is required"),
        profile: z.object({ age: z.number("Age must be a number") }),
      });

      const res = handle(schema.safeParse({ profile: {} }).error);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        msg: "Email is required",
        errors: {
          email: "Email is required",
          "profile.age": "Age must be a number",
        },
      });
    });

    it("uses the 'input' key for root-level issues", () => {
      const res = handle(z.string("Must be a string").safeParse(1).error);

      expect(res.json).toHaveBeenCalledWith({
        msg: "Must be a string",
        errors: { input: "Must be a string" },
      });
    });

    it("keeps only the first issue when a field has several", () => {
      const res = handle(
        new z.ZodError([
          { code: "custom", path: ["name"], message: "first" },
          { code: "custom", path: ["name"], message: "second" },
        ]),
      );

      expect(res.json).toHaveBeenCalledWith({
        msg: "first",
        errors: { name: "first" },
      });
    });
  });

  it("responds 400 with per-field errors for a Mongoose ValidationError", async () => {
    const Doc = mongoose.model(
      "ErrorHandlerDoc",
      new mongoose.Schema({
        title: { type: String, required: [true, "Title is required"] },
      }),
    );

    const res = handle(await new Doc({}).validate().catch((error) => error));

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      msg: "Title is required",
      errors: { title: "Title is required" },
    });
  });

  it("responds 400 with an invalid id message for a CastError", () => {
    const res = handle(new mongoose.Error.CastError("ObjectId", "abc", "_id"));

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ msg: "abc is not a valid id" });
  });

  describe("MulterError", () => {
    it("reports the avatar size limit when the file is too large", () => {
      const res = handle(new multer.MulterError("LIMIT_FILE_SIZE"));

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        msg: "Image must be 5MB or smaller",
      });
    });

    it("reports a generic upload error for other codes", () => {
      const res = handle(
        new multer.MulterError("LIMIT_UNEXPECTED_FILE", "avatar"),
      );

      expect(res.json).toHaveBeenCalledWith({
        msg: "Upload error: Unexpected field",
      });
    });
  });

  describe("duplicate key error (11000)", () => {
    it("responds 400 naming the duplicated field", () => {
      const res = handle({ code: 11000, keyValue: { email: "a@b.com" } });

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        msg: "a@b.com is already used",
        errors: { email: "a@b.com is already used" },
      });
    });

    it("detects the duplicate key error inside err.cause", () => {
      const err = new Error("wrapped", {
        cause: { code: 11000, keyValue: { name: "Chill" } },
      });

      expect(handle(err).json).toHaveBeenCalledWith({
        msg: "Chill is already used",
        errors: { name: "Chill is already used" },
      });
    });
  });

  describe("unknown errors", () => {
    it("responds 500 and includes the error outside production", () => {
      vi.stubEnv("NODE_ENV", "development");
      const err = new Error("boom");

      const res = handle(err);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({
        msg: "Something went wrong, try later!",
        err,
      });
    });

    it("hides error details in production", () => {
      vi.stubEnv("NODE_ENV", "production");

      const res = handle(new Error("secret detail"));

      expect(res.json).toHaveBeenCalledWith({
        msg: "Something went wrong, try later!",
      });
    });
  });
});
