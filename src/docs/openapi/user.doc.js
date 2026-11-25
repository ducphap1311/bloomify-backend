// others
import {
  error,
  errors,
  fromZod,
  json,
  jsonBody,
  noContent,
  ref,
} from "./helpers.js";
import {
  avatarUploadUrlBody,
  changePasswordBody,
  confirmAvatarBody,
  updateProfileBody,
} from "../../validations/user.validation.js";
import { PASSWORD_RULE_MESSAGE } from "../../models/user.model.js";
import {
  AVATAR_MAX_BYTES,
  INVALID_PASSWORD_CODE,
  PASSWORD_ALREADY_SET_CODE,
  PASSWORD_NOT_SET_CODE,
  PRESIGNED_UPLOAD_TTL_SECONDS,
} from "../../constants/index.js";

const tags = ["Users"];
const avatarMaxMb = AVATAR_MAX_BYTES / 1024 / 1024;

const userResponse = (description) =>
  json(description, {
    type: "object",
    properties: { user: ref("User") },
  });

export const userPaths = {
  "/users/me": {
    get: {
      tags,
      summary: "Get my profile",
      responses: {
        200: userResponse("My profile"),
        ...errors(401, 404),
      },
    },
    patch: {
      tags,
      summary: "Update my profile",
      description: "Returns a new accessToken because it carries the username.",
      requestBody: jsonBody(fromZod(updateProfileBody)),
      responses: {
        200: json("Updated", {
          type: "object",
          properties: {
            user: ref("User"),
            accessToken: { type: "string" },
          },
        }),
        ...errors(400, 401, 404),
      },
    },
  },
  "/users/me/avatar": {
    post: {
      tags,
      summary: "Upload an avatar through the server",
      description: `JPEG, PNG, GIF or WebP, up to ${avatarMaxMb}MB.`,
      requestBody: {
        required: true,
        content: {
          "multipart/form-data": {
            schema: {
              type: "object",
              properties: {
                avatar: { type: "string", format: "binary" },
              },
              required: ["avatar"],
            },
          },
        },
      },
      responses: {
        200: userResponse("Avatar updated"),
        ...errors(400, 401, 404),
      },
    },
    put: {
      tags,
      summary: "Confirm an avatar uploaded straight to storage",
      description:
        "Step 3 of the direct upload: send the key from /users/me/avatar/upload-url after the upload succeeds.",
      requestBody: jsonBody(fromZod(confirmAvatarBody)),
      responses: {
        200: userResponse("Avatar updated"),
        400: error(
          "Invalid key, file not uploaded or expired, or not an image",
        ),
        ...errors(401, 404),
      },
    },
  },
  "/users/me/avatar/upload-url": {
    post: {
      tags,
      summary: "Get a presigned URL to upload an avatar",
      description: `Step 1 of the direct upload. Step 2: POST multipart/form-data to url with every field from fields, then the file last (up to ${avatarMaxMb}MB). The URL expires after ${PRESIGNED_UPLOAD_TTL_SECONDS / 60} minutes.`,
      requestBody: jsonBody(fromZod(avatarUploadUrlBody)),
      responses: {
        200: json("Upload target", {
          type: "object",
          properties: {
            url: { type: "string" },
            fields: {
              type: "object",
              additionalProperties: { type: "string" },
            },
            key: { type: "string" },
          },
        }),
        ...errors(400, 401, 429),
      },
    },
  },
  "/users/me/password": {
    patch: {
      tags,
      summary: "Change my password",
      description: `${PASSWORD_RULE_MESSAGE}. Signs out every other session.`,
      requestBody: jsonBody(fromZod(changePasswordBody)),
      responses: {
        200: json("Changed", {
          type: "object",
          properties: { msg: { type: "string" } },
        }),
        400: error(
          `Invalid input, same password, or no password yet (code ${PASSWORD_NOT_SET_CODE})`,
        ),
        401: error("Missing access token, or current password is incorrect"),
        ...errors(404, 429),
      },
    },
    post: {
      tags,
      summary: "Set a password on a Google-only account",
      description: PASSWORD_RULE_MESSAGE,
      requestBody: jsonBody({
        type: "object",
        properties: { newPassword: { type: "string" } },
        required: ["newPassword"],
      }),
      responses: {
        204: noContent("Password set"),
        400: error(`Weak password (code ${INVALID_PASSWORD_CODE})`),
        409: error(
          `Already has a password (code ${PASSWORD_ALREADY_SET_CODE})`,
        ),
        ...errors(401, 404, 429),
      },
    },
  },
};
