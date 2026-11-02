// libs
import * as z from "zod";
// validations
import { requiredString } from "./common.validation.js";
// others
import { AVATAR_CONTENT_TYPES } from "../constants/index.js";

const PASSWORDS_REQUIRED = "Current password and new password are required";

export const updateProfileBody = z.object({
  username: requiredString("Username is required"),
});

export const confirmAvatarBody = z.object({
  key: requiredString("Invalid avatar key"),
});

export const avatarUploadUrlBody = z.object({
  contentType: z.enum(
    Object.keys(AVATAR_CONTENT_TYPES),
    "File must be a JPEG, PNG, GIF or WebP image",
  ),
});

export const changePasswordBody = z.object({
  currentPassword: requiredString(PASSWORDS_REQUIRED),
  newPassword: requiredString(PASSWORDS_REQUIRED),
});
