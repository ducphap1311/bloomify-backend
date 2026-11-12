import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import app from "../../../src/app.js";
import RefreshToken from "../../../src/models/refresh-token.model.js";
import User from "../../../src/models/user.model.js";
import { issueRefreshToken } from "../../../src/services/auth.service.js";
import { uploadAvatar } from "../../../src/integrations/cloudinary.js";
import { createUploadUrl } from "../../../src/integrations/s3.js";
import { hashToken } from "../../../src/utils/token.js";
import {
  AVATAR_MAX_BYTES,
  PASSWORD_ALREADY_SET_CODE,
} from "../../../src/constants/index.js";
import {
  PASSWORD,
  bearer,
  createGoogleUser,
  createUser,
} from "../../helpers/factories.js";

vi.mock("../../../src/integrations/cloudinary.js", () => ({
  uploadAvatar: vi.fn(async () => "https://res.cloudinary.test/avatar.png"),
}));

vi.mock("../../../src/integrations/s3.js", () => ({
  createUploadUrl: vi.fn(async () => ({
    url: "https://s3.test/upload",
    fields: { key: "k" },
  })),
  deleteFile: vi.fn(),
  getPublicUrl: vi.fn(),
  headFile: vi.fn(),
  promoteFile: vi.fn(),
  readFirstBytes: vi.fn(),
}));

const NEW_PASSWORD = "N3w-Passw0rd!";

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64),
]);

const revokedOf = async (raw) =>
  (await RefreshToken.findOne({ tokenHash: hashToken(raw) }).lean()).revokedAt;

const uploadAs = async (attach) => {
  const user = await createUser();
  const req = request(app)
    .post("/api/v1/users/me/avatar")
    .set("Authorization", bearer(user));

  return { user, res: await attach(req) };
};

describe("GET /users/me", () => {
  it("returns the profile without the password hash", async () => {
    const user = await createUser();

    const res = await request(app)
      .get("/api/v1/users/me")
      .set("Authorization", bearer(user));

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({
      _id: String(user._id),
      email: user.email,
      hasPassword: true,
      googleLinked: false,
    });
    expect(res.body.user).not.toHaveProperty("password");
  });
});

describe("PATCH /users/me", () => {
  it("renames the user and returns a fresh access token", async () => {
    const user = await createUser();

    const res = await request(app)
      .patch("/api/v1/users/me")
      .set("Authorization", bearer(user))
      .send({ username: "Renamed" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      user: expect.objectContaining({ username: "Renamed" }),
      accessToken: expect.any(String),
    });
  });

  it("rejects an empty username", async () => {
    const user = await createUser();

    const res = await request(app)
      .patch("/api/v1/users/me")
      .set("Authorization", bearer(user))
      .send({ username: "" });

    expect(res.status).toBe(400);
    expect(res.body.msg).toBe("Username is required");
  });
});

describe("POST /users/me/avatar", () => {
  it("uploads a real image", async () => {
    const { user, res } = await uploadAs((req) =>
      req.attach("avatar", PNG, {
        filename: "me.png",
        contentType: "image/png",
      }),
    );

    expect(res.status).toBe(200);
    expect(res.body.user.avatarUrl).toBe(
      "https://res.cloudinary.test/avatar.png",
    );
    expect(uploadAvatar).toHaveBeenCalledWith(
      expect.any(Buffer),
      String(user._id),
    );
  });

  it("rejects a file that does not claim to be an image", async () => {
    const { res } = await uploadAs((req) =>
      req.attach("avatar", Buffer.from("hello"), {
        filename: "notes.txt",
        contentType: "text/plain",
      }),
    );

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ msg: "File must be an image" });
  });

  it("rejects an image larger than 5MB", async () => {
    const { res } = await uploadAs((req) =>
      req.attach("avatar", Buffer.alloc(AVATAR_MAX_BYTES + 1), {
        filename: "huge.png",
        contentType: "image/png",
      }),
    );

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ msg: "Image must be 5MB or smaller" });
  });

  it("rejects a file whose bytes are not an image", async () => {
    const { res } = await uploadAs((req) =>
      req.attach("avatar", Buffer.from("<?php system($_GET['c']); ?>"), {
        filename: "shell.png",
        contentType: "image/png",
      }),
    );

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      msg: "File must be a JPEG, PNG, GIF or WebP image",
    });
    expect(uploadAvatar).not.toHaveBeenCalled();
  });

  it("rejects a file sent under another field name", async () => {
    const { res } = await uploadAs((req) =>
      req.attach("file", PNG, { filename: "me.png", contentType: "image/png" }),
    );

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ msg: "Upload error: Unexpected field" });
  });

  it("rejects a request without a file", async () => {
    const { res } = await uploadAs((req) => req);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ msg: "avatar file is required" });
  });
});

describe("POST /users/me/avatar/upload-url", () => {
  it("returns a presigned upload for an allowed type", async () => {
    const user = await createUser();

    const res = await request(app)
      .post("/api/v1/users/me/avatar/upload-url")
      .set("Authorization", bearer(user))
      .send({ contentType: "image/png" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      url: "https://s3.test/upload",
      fields: { key: "k" },
      key: expect.stringMatching(`^tmp/avatars/${user._id}/`),
    });
  });

  it("rejects an SVG upload", async () => {
    const user = await createUser();

    const res = await request(app)
      .post("/api/v1/users/me/avatar/upload-url")
      .set("Authorization", bearer(user))
      .send({ contentType: "image/svg+xml" });

    expect(res.status).toBe(400);
    expect(createUploadUrl).not.toHaveBeenCalled();
  });
});

describe("PUT /users/me/avatar", () => {
  it("rejects a key from another user's folder", async () => {
    const user = await createUser();
    const other = await createUser();

    const res = await request(app)
      .put("/api/v1/users/me/avatar")
      .set("Authorization", bearer(user))
      .send({ key: `tmp/avatars/${other._id}/a.png` });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ msg: "Invalid avatar key" });
  });
});

describe("PATCH /users/me/password", () => {
  it("keeps the session from the cookie and signs out the others", async () => {
    const user = await createUser();
    const current = await issueRefreshToken(user._id);
    const other = await issueRefreshToken(user._id);

    const res = await request(app)
      .patch("/api/v1/users/me/password")
      .set("Authorization", bearer(user))
      .set("Cookie", `refreshToken=${current}`)
      .send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ msg: "Password has been changed" });
    expect(await revokedOf(current)).toBeNull();
    expect(await revokedOf(other)).not.toBeNull();
  });

  it("rejects a wrong current password", async () => {
    const user = await createUser();

    const res = await request(app)
      .patch("/api/v1/users/me/password")
      .set("Authorization", bearer(user))
      .send({ currentPassword: "Wr0ng-pass!", newPassword: NEW_PASSWORD });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ msg: "Current password is incorrect" });
  });
});

describe("POST /users/me/password", () => {
  it("sets a first password for a Google account", async () => {
    const user = await createGoogleUser();

    const res = await request(app)
      .post("/api/v1/users/me/password")
      .set("Authorization", bearer(user))
      .send({ newPassword: NEW_PASSWORD });

    expect(res.status).toBe(204);
    expect(
      (await User.findById(user._id).select("+password").lean()).password,
    ).toEqual(expect.any(String));
  });

  it("refuses to overwrite an existing password", async () => {
    const user = await createUser();

    const res = await request(app)
      .post("/api/v1/users/me/password")
      .set("Authorization", bearer(user))
      .send({ newPassword: NEW_PASSWORD });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe(PASSWORD_ALREADY_SET_CODE);
  });
});
