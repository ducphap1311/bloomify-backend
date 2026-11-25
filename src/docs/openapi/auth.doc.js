// others
import { error, errors, fromZod, json, jsonBody } from "./helpers.js";
import {
  forgotPasswordBody,
  googleSignInBody,
  resetPasswordBody,
  signInBody,
  signUpBody,
  verifyResetOtpBody,
} from "../../validations/auth.validation.js";
import { PASSWORD_RULE_MESSAGE } from "../../models/user.model.js";
import { REFRESH_COOKIE } from "../../constants/index.js";

const tags = ["Auth"];
const publicRoute = [];
const refreshRoute = [{ refreshCookie: [] }];

const setsRefreshCookie = {
  "Set-Cookie": {
    description: `httpOnly cookie ${REFRESH_COOKIE}, used by /auth/refresh`,
    schema: { type: "string" },
  },
};

const accessToken = { type: "string", description: "JWT for bearerAuth" };

export const authPaths = {
  "/auth/sign-up": {
    post: {
      tags,
      summary: "Create an account",
      description: PASSWORD_RULE_MESSAGE,
      security: publicRoute,
      requestBody: jsonBody(fromZod(signUpBody)),
      responses: {
        201: json("Account created", {
          type: "object",
          properties: {
            user: {
              type: "object",
              properties: {
                username: { type: "string" },
                email: { type: "string" },
              },
            },
          },
        }),
        400: error("Invalid input, or the email is already used"),
        ...errors(429),
      },
    },
  },
  "/auth/sign-in": {
    post: {
      tags,
      summary: "Sign in with email and password",
      security: publicRoute,
      requestBody: jsonBody(fromZod(signInBody)),
      responses: {
        202: {
          ...json("Signed in", {
            type: "object",
            properties: { email: { type: "string" }, accessToken },
          }),
          headers: setsRefreshCookie,
        },
        401: error("Email or password is incorrect"),
        429: error("Too many failed attempts"),
        ...errors(400),
      },
    },
  },
  "/auth/google": {
    post: {
      tags,
      summary: "Sign in with Google",
      description:
        "linked is true when an existing email account was linked to Google.",
      security: publicRoute,
      requestBody: jsonBody(fromZod(googleSignInBody)),
      responses: {
        202: {
          ...json("Signed in", {
            type: "object",
            properties: {
              email: { type: "string" },
              accessToken,
              linked: { type: "boolean" },
            },
          }),
          headers: setsRefreshCookie,
        },
        401: error("Invalid Google credential"),
        503: error("Google sign-in is not configured"),
        ...errors(400, 429),
      },
    },
  },
  "/auth/refresh": {
    post: {
      tags,
      summary: "Get a new access token",
      description: "Rotates the refresh cookie on every call.",
      security: refreshRoute,
      responses: {
        201: {
          ...json("New access token", {
            type: "object",
            properties: { accessToken },
          }),
          headers: setsRefreshCookie,
        },
        401: error("Invalid or expired session"),
      },
    },
  },
  "/auth/sign-out": {
    post: {
      tags,
      summary: "Sign out",
      description: "Revokes the refresh token and clears the cookie.",
      security: refreshRoute,
      responses: {
        200: json("Signed out", {
          type: "object",
          properties: { msg: { type: "string", example: "Logged out" } },
        }),
        401: error("Invalid or expired session"),
      },
    },
  },
  "/auth/forgot-password": {
    post: {
      tags,
      summary: "Email a password reset OTP",
      description: "Always answers 200, even if the email does not exist.",
      security: publicRoute,
      requestBody: jsonBody(fromZod(forgotPasswordBody)),
      responses: {
        200: json("Request accepted", {
          type: "object",
          properties: { msg: { type: "string" } },
        }),
        ...errors(400, 429),
      },
    },
  },
  "/auth/verify-reset-otp": {
    post: {
      tags,
      summary: "Exchange the OTP for a reset token",
      security: publicRoute,
      requestBody: jsonBody(fromZod(verifyResetOtpBody)),
      responses: {
        200: json("OTP is correct", {
          type: "object",
          properties: { resetToken: { type: "string" } },
        }),
        401: error("Invalid or expired OTP, or too many attempts"),
        ...errors(400, 429),
      },
    },
  },
  "/auth/reset-password": {
    post: {
      tags,
      summary: "Set a new password with the reset token",
      description: PASSWORD_RULE_MESSAGE,
      security: publicRoute,
      requestBody: jsonBody(fromZod(resetPasswordBody)),
      responses: {
        200: json("Password reset", {
          type: "object",
          properties: { msg: { type: "string" } },
        }),
        401: error("Invalid or expired reset token"),
        ...errors(400),
      },
    },
  },
};
