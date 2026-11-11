import { describe, expect, it } from "vitest";
import {
  avatarUploadUrlBody,
  changePasswordBody,
  confirmAvatarBody,
  updateProfileBody,
} from "../../../src/validations/user.validation.js";

const messageOf = (schema, data) =>
  schema.safeParse(data).error?.issues[0]?.message;

describe("avatarUploadUrlBody", () => {
  it.each(["image/jpeg", "image/png", "image/webp", "image/gif"])(
    "accepts %s",
    (contentType) => {
      expect(avatarUploadUrlBody.parse({ contentType })).toEqual({
        contentType,
      });
    },
  );

  it.each(["image/svg+xml", "text/html", "application/pdf", undefined])(
    "rejects %s",
    (contentType) => {
      expect(messageOf(avatarUploadUrlBody, { contentType })).toBe(
        "File must be a JPEG, PNG, GIF or WebP image",
      );
    },
  );
});

describe("changePasswordBody", () => {
  it.each([
    ["currentPassword is missing", { newPassword: "Passw0rd!" }],
    ["newPassword is empty", { currentPassword: "Passw0rd!", newPassword: "" }],
  ])("reports an error when %s", (_case, data) => {
    expect(messageOf(changePasswordBody, data)).toBe(
      "Current password and new password are required",
    );
  });
});

describe("updateProfileBody", () => {
  it("reports an error when the username is empty", () => {
    expect(messageOf(updateProfileBody, { username: "" })).toBe(
      "Username is required",
    );
  });
});

describe("confirmAvatarBody", () => {
  it("reports an error when the key is missing", () => {
    expect(messageOf(confirmAvatarBody, {})).toBe("Invalid avatar key");
  });
});
