// libs
import * as z from "zod";
// validations
import { requiredString } from "./common.validation.js";

const SIGN_IN_REQUIRED = "Email and password are required";
const OTP_REQUIRED = "Email and OTP are required";
const RESET_REQUIRED = "Reset token and new password are required";

const normalizedEmail = (message) =>
  z.string(message).trim().toLowerCase().min(1, message);

export const signUpBody = z.object({
  username: z.string("User name is required"),
  email: z.string("Email is required"),
  password: z.string("Password is required"),
});

export const signInBody = z.object({
  email: normalizedEmail(SIGN_IN_REQUIRED),
  password: requiredString(SIGN_IN_REQUIRED),
});

export const googleSignInBody = z.object({
  credential: requiredString("credential is required"),
});

export const forgotPasswordBody = z.object({
  email: normalizedEmail("Email is required"),
});

export const verifyResetOtpBody = z.object({
  email: normalizedEmail(OTP_REQUIRED),
  otp: requiredString(OTP_REQUIRED),
});

export const resetPasswordBody = z.object({
  resetToken: requiredString(RESET_REQUIRED),
  password: requiredString(RESET_REQUIRED),
});
