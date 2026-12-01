// libs
import * as z from "zod";
// others
import { requiredString } from "./common.validation.js";

const PASSWORDS_REQUIRED = "Current password and new password are required";

export const updateProfileBody = z.object({
  username: requiredString("Username is required"),
});

export const changePasswordBody = z.object({
  currentPassword: requiredString(PASSWORDS_REQUIRED),
  newPassword: requiredString(PASSWORDS_REQUIRED),
});
