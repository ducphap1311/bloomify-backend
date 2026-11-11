import mongoose from "mongoose";
import { describe, expect, it, vi } from "vitest";
import {
  changePassword,
  confirmAvatar,
  createAvatarUpload,
  setPassword,
  updateAvatar,
  updateProfile,
} from "../../../src/services/user.service.js";
import { PASSWORD_RULE_MESSAGE } from "../../../src/models/user.model.js";
import { uploadAvatar } from "../../../src/integrations/cloudinary.js";
import { createUploadUrl, headFile } from "../../../src/integrations/s3.js";
import {
  AVATAR_MAX_BYTES,
  INVALID_PASSWORD_CODE,
} from "../../../src/constants/index.js";

vi.mock("../../../src/integrations/cloudinary.js", () => ({
  uploadAvatar: vi.fn(),
}));

vi.mock("../../../src/integrations/s3.js", () => ({
  createUploadUrl: vi.fn(),
  deleteFile: vi.fn(),
  getPublicUrl: vi.fn(),
  headFile: vi.fn(),
  promoteFile: vi.fn(),
  readFirstBytes: vi.fn(),
}));

const userId = new mongoose.Types.ObjectId().toString();
const otherUserId = new mongoose.Types.ObjectId().toString();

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

describe("createAvatarUpload", () => {
  it.each(["image/svg+xml", "text/html", "toString", "__proto__"])(
    "rejects the content type %s",
    async (contentType) => {
      await expect(
        createAvatarUpload(userId, contentType),
      ).rejects.toMatchObject(
        badRequest("File must be a JPEG, PNG, GIF or WebP image"),
      );
      expect(createUploadUrl).not.toHaveBeenCalled();
    },
  );

  it("creates a presigned upload inside the user's own temp folder", async () => {
    createUploadUrl.mockResolvedValue({
      url: "https://s3/upload",
      fields: { key: "k" },
    });

    const result = await createAvatarUpload(userId, "image/png");

    expect(result.key).toMatch(
      new RegExp(`^tmp/avatars/${userId}/[0-9a-f-]{36}\\.png$`),
    );
    expect(createUploadUrl).toHaveBeenCalledWith(
      result.key,
      "image/png",
      AVATAR_MAX_BYTES,
    );
    expect(result).toMatchObject({
      url: "https://s3/upload",
      fields: { key: "k" },
    });
  });
});

describe("confirmAvatar", () => {
  it.each([
    ["is not a string", 123],
    ["belongs to another user", `tmp/avatars/${otherUserId}/a.png`],
    ["is outside the temp folder", `avatars/${userId}/a.png`],
    ["only shares the userId prefix", `tmp/avatars/${userId}x/a.png`],
  ])("rejects a key that %s", async (_case, key) => {
    await expect(confirmAvatar(userId, key)).rejects.toMatchObject(
      badRequest("Invalid avatar key"),
    );
    expect(headFile).not.toHaveBeenCalled();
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
