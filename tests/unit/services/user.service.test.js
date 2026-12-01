import mongoose from "mongoose";
import { describe, expect, it, vi } from "vitest";
import {
  changePassword,
  setPassword,
  updateAvatar,
  updateProfile,
} from "../../../src/services/user.service.js";
import { PASSWORD_RULE_MESSAGE } from "../../../src/models/user.model.js";
import { uploadAvatar } from "../../../src/integrations/cloudinary.js";
import { INVALID_PASSWORD_CODE } from "../../../src/constants/index.js";

vi.mock("../../../src/integrations/cloudinary.js", () => ({
  uploadAvatar: vi.fn(),
}));

const userId = new mongoose.Types.ObjectId().toString();

const badRequest = (message, extra = {}) => ({
  statusCode: 400,
  message,
  ...extra,
});

describe("updateProfile", () => {
  it.each([
    ["is only whitespace", "   "],
    ["is not a string", 123],
  ])("rejects a username that %s", async (_case, username) => {
    await expect(updateProfile(userId, { username })).rejects.toMatchObject(
      badRequest("Username is required"),
    );
  });
});

describe("updateAvatar", () => {
  it("reports an error when no file is given", async () => {
    await expect(updateAvatar(userId, undefined)).rejects.toMatchObject(
      badRequest("avatar file is required"),
    );
  });

  it("rejects non-image content and does not upload it", async () => {
    const file = { buffer: Buffer.from("definitely not an image") };

    await expect(updateAvatar(userId, file)).rejects.toMatchObject(
      badRequest("File must be a JPEG, PNG, GIF or WebP image"),
    );
    expect(uploadAvatar).not.toHaveBeenCalled();
  });
});

describe("changePassword", () => {
  it.each([
    ["currentPassword is missing", { newPassword: "Passw0rd!" }],
    ["newPassword is missing", { currentPassword: "Passw0rd!" }],
  ])("reports an error when %s", async (_case, body) => {
    await expect(changePassword(userId, body)).rejects.toMatchObject(
      badRequest("Current password and new password are required"),
    );
  });

  it("rejects a new password equal to the current one", async () => {
    await expect(
      changePassword(userId, {
        currentPassword: "Passw0rd!",
        newPassword: "Passw0rd!",
      }),
    ).rejects.toMatchObject(
      badRequest("New password must be different from current password"),
    );
  });
});

describe("setPassword", () => {
  it.each([
    ["is weak", "123"],
    ["is not a string", 12345678],
    ["is missing", undefined],
  ])(
    "rejects a password that %s with INVALID_PASSWORD",
    async (_case, value) => {
      await expect(setPassword(userId, value)).rejects.toMatchObject(
        badRequest(PASSWORD_RULE_MESSAGE, { code: INVALID_PASSWORD_CODE }),
      );
    },
  );
});
