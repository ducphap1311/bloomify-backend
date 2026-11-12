import jwt from "jsonwebtoken";
import { describe, expect, it, vi } from "vitest";
import {
  changePassword,
  confirmAvatar,
  getMe,
  getUserRole,
  setPassword,
  updateAvatar,
  updateProfile,
} from "../../../src/services/user.service.js";
import {
  comparePassword,
  issueRefreshToken,
  signInUser,
} from "../../../src/services/auth.service.js";
import User from "../../../src/models/user.model.js";
import RefreshToken from "../../../src/models/refresh-token.model.js";
import { uploadAvatar } from "../../../src/integrations/cloudinary.js";
import {
  deleteFile,
  headFile,
  promoteFile,
  readFirstBytes,
} from "../../../src/integrations/s3.js";
import { IMAGE_SIGNATURE_BYTES } from "../../../src/utils/image.js";
import { hashToken } from "../../../src/utils/token.js";
import {
  PASSWORD_ALREADY_SET_CODE,
  PASSWORD_NOT_SET_CODE,
} from "../../../src/constants/index.js";
import {
  PASSWORD,
  createGoogleUser,
  createUser,
} from "../../helpers/factories.js";

vi.mock("../../../src/integrations/cloudinary.js", () => ({
  uploadAvatar: vi.fn(),
}));

vi.mock("../../../src/integrations/s3.js", () => ({
  createUploadUrl: vi.fn(),
  deleteFile: vi.fn(async () => {}),
  getPublicUrl: vi.fn((key) => `https://cdn.test/${key}`),
  headFile: vi.fn(),
  promoteFile: vi.fn(async () => {}),
  readFirstBytes: vi.fn(),
}));

const NEW_PASSWORD = "N3w-Passw0rd!";

const PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

const HEAD = { ETag: '"etag-1"', ContentType: "image/png" };

const passwordOf = async (userId) =>
  (await User.findById(userId).select("+password").lean()).password;

const tokenOf = (raw) => RefreshToken.findOne({ tokenHash: hashToken(raw) });

describe("getMe", () => {
  it("returns the profile without the password", async () => {
    const user = await createUser({ role: "admin" });

    const profile = await getMe(user._id);

    expect(profile).toEqual({
      _id: user._id,
      email: user.email,
      username: "tester",
      avatarUrl: null,
      plan: "free",
      role: "admin",
      googleLinked: false,
      hasPassword: true,
      createdAt: expect.any(Date),
    });
  });

  it("describes a Google account without a password", async () => {
    const user = await createGoogleUser();

    await expect(getMe(user._id)).resolves.toMatchObject({
      googleLinked: true,
      hasPassword: false,
    });
  });

  it("reports NotFound for an unknown user", async () => {
    await expect(getMe(new User()._id)).rejects.toMatchObject({
      statusCode: 404,
    });
  });
});

describe("getUserRole", () => {
  it("returns the stored role", async () => {
    const admin = await createUser({ role: "admin" });

    await expect(getUserRole(admin._id)).resolves.toBe("admin");
  });

  it("falls back to user when the role field is missing", async () => {
    const user = await createUser();
    await User.collection.updateOne(
      { _id: user._id },
      { $unset: { role: "" } },
    );

    await expect(getUserRole(user._id)).resolves.toBe("user");
  });

  it("returns null for an unknown user", async () => {
    await expect(getUserRole(new User()._id)).resolves.toBeNull();
  });
});

describe("updateProfile", () => {
  it("saves the trimmed username and returns a fresh token", async () => {
    const user = await createUser();

    const { user: profile, accessToken } = await updateProfile(user._id, {
      username: "  New Name  ",
    });

    expect(profile.username).toBe("New Name");
    expect(jwt.verify(accessToken, "test-jwt-secret").username).toBe(
      "New Name",
    );
    expect((await User.findById(user._id).lean()).username).toBe("New Name");
  });

  it("rejects a username longer than 50 characters", async () => {
    const user = await createUser();

    await expect(
      updateProfile(user._id, { username: "x".repeat(51) }),
    ).rejects.toMatchObject({ name: "ValidationError" });
  });

  it("reports NotFound for an unknown user", async () => {
    await expect(
      updateProfile(new User()._id, { username: "ghost" }),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("updateAvatar", () => {
  it("uploads the image and saves the new url", async () => {
    const user = await createUser();
    uploadAvatar.mockResolvedValue("https://res.cloudinary.test/avatar.png");

    const profile = await updateAvatar(user._id, { buffer: PNG });

    expect(uploadAvatar).toHaveBeenCalledWith(PNG, user._id);
    expect(profile.avatarUrl).toBe("https://res.cloudinary.test/avatar.png");
    expect((await User.findById(user._id).lean()).avatarUrl).toBe(
      "https://res.cloudinary.test/avatar.png",
    );
  });

  it("reports NotFound for an unknown user", async () => {
    await expect(
      updateAvatar(new User()._id, { buffer: PNG }),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(uploadAvatar).not.toHaveBeenCalled();
  });
});

describe("confirmAvatar", () => {
  const tmpKey = (userId, name = "new.png") => `tmp/avatars/${userId}/${name}`;

  it("rejects a key that has not been uploaded", async () => {
    const user = await createUser();
    headFile.mockResolvedValue(null);

    await expect(
      confirmAvatar(String(user._id), tmpKey(user._id)),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: "Avatar file has not been uploaded or has expired",
    });
    expect(readFirstBytes).not.toHaveBeenCalled();
  });

  it("deletes an upload that is not really an image", async () => {
    const user = await createUser();
    const key = tmpKey(user._id);
    headFile.mockResolvedValue(HEAD);
    readFirstBytes.mockResolvedValue(Buffer.from("<?php echo 'hi'; ?>"));

    await expect(confirmAvatar(String(user._id), key)).rejects.toMatchObject({
      statusCode: 400,
      message: "File must be a JPEG, PNG, GIF or WebP image",
    });
    expect(deleteFile).toHaveBeenCalledWith(key);
    expect(promoteFile).not.toHaveBeenCalled();
    expect((await User.findById(user._id).lean()).avatarKey).toBeNull();
  });

  it("promotes the upload and removes the previous avatar", async () => {
    const user = await createUser({ avatarKey: "avatars/old.png" });
    const key = tmpKey(user._id);
    headFile.mockResolvedValue(HEAD);
    readFirstBytes.mockResolvedValue(PNG);

    const profile = await confirmAvatar(String(user._id), key);

    const newKey = `avatars/${user._id}/new.png`;
    const stored = await User.findById(user._id).lean();

    expect(readFirstBytes).toHaveBeenCalledWith(
      key,
      IMAGE_SIGNATURE_BYTES,
      HEAD.ETag,
    );
    expect(promoteFile).toHaveBeenCalledWith(key, newKey, HEAD.ETag, {
      ContentType: "image/png",
      CacheControl: "public, max-age=31536000, immutable",
    });
    expect(stored.avatarKey).toBe(newKey);
    expect(stored.avatarUrl).toBe(`https://cdn.test/${newKey}`);
    expect(profile.avatarUrl).toBe(`https://cdn.test/${newKey}`);
    expect(deleteFile).toHaveBeenCalledWith("avatars/old.png");
  });

  it("does not delete anything when there was no previous avatar", async () => {
    const user = await createUser();
    headFile.mockResolvedValue(HEAD);
    readFirstBytes.mockResolvedValue(PNG);

    await confirmAvatar(String(user._id), tmpKey(user._id));

    expect(deleteFile).not.toHaveBeenCalled();
  });

  it("still succeeds when the previous avatar cannot be deleted", async () => {
    const user = await createUser({ avatarKey: "avatars/old.png" });
    headFile.mockResolvedValue(HEAD);
    readFirstBytes.mockResolvedValue(PNG);
    deleteFile.mockRejectedValueOnce(new Error("S3 is down"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await expect(
      confirmAvatar(String(user._id), tmpKey(user._id)),
    ).resolves.toHaveProperty("avatarUrl");
    expect(warn).toHaveBeenCalled();
  });

  it("reports NotFound for an unknown user before touching S3", async () => {
    const ghostId = String(new User()._id);

    await expect(confirmAvatar(ghostId, tmpKey(ghostId))).rejects.toMatchObject(
      { statusCode: 404 },
    );
    expect(headFile).not.toHaveBeenCalled();
  });
});

describe("changePassword", () => {
  it("changes the password and signs out every other session", async () => {
    const user = await createUser();
    const current = await issueRefreshToken(user._id);
    const other = await issueRefreshToken(user._id);

    await changePassword(
      user._id,
      { currentPassword: PASSWORD, newPassword: NEW_PASSWORD },
      current,
    );

    expect(
      await comparePassword(NEW_PASSWORD, await passwordOf(user._id)),
    ).toBe(true);
    expect((await tokenOf(current)).revokedAt).toBeNull();
    expect((await tokenOf(other)).revokedAt).not.toBeNull();
  });

  it("signs out every session when no current session is given", async () => {
    const user = await createUser();
    const token = await issueRefreshToken(user._id);

    await changePassword(user._id, {
      currentPassword: PASSWORD,
      newPassword: NEW_PASSWORD,
    });

    expect((await tokenOf(token)).revokedAt).not.toBeNull();
  });

  it("rejects a wrong current password and changes nothing", async () => {
    const user = await createUser();
    const token = await issueRefreshToken(user._id);
    const before = await passwordOf(user._id);

    await expect(
      changePassword(user._id, {
        currentPassword: "Wr0ng-pass!",
        newPassword: NEW_PASSWORD,
      }),
    ).rejects.toMatchObject({
      statusCode: 401,
      message: "Current password is incorrect",
    });
    expect(await passwordOf(user._id)).toBe(before);
    expect((await tokenOf(token)).revokedAt).toBeNull();
  });

  it("asks a Google account to set a password first", async () => {
    const user = await createGoogleUser();

    await expect(
      changePassword(user._id, {
        currentPassword: PASSWORD,
        newPassword: NEW_PASSWORD,
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
      code: PASSWORD_NOT_SET_CODE,
    });
  });

  it("rejects a weak new password", async () => {
    const user = await createUser();

    await expect(
      changePassword(user._id, {
        currentPassword: PASSWORD,
        newPassword: "weak",
      }),
    ).rejects.toMatchObject({ name: "ValidationError" });
  });

  it("reports NotFound for an unknown user", async () => {
    await expect(
      changePassword(new User()._id, {
        currentPassword: PASSWORD,
        newPassword: NEW_PASSWORD,
      }),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("setPassword", () => {
  it("lets a Google account sign in with the new password", async () => {
    const user = await createGoogleUser();

    await setPassword(user._id, NEW_PASSWORD);

    await expect(
      signInUser({ email: user.email, password: NEW_PASSWORD }),
    ).resolves.toHaveProperty("accessToken");
    expect((await User.findById(user._id).lean()).googleId).toBe(user.googleId);
  });

  it("refuses to overwrite an existing password", async () => {
    const user = await createUser();
    const before = await passwordOf(user._id);

    await expect(setPassword(user._id, NEW_PASSWORD)).rejects.toMatchObject({
      statusCode: 409,
      code: PASSWORD_ALREADY_SET_CODE,
    });
    expect(await passwordOf(user._id)).toBe(before);
  });

  it("reports NotFound for an unknown user", async () => {
    await expect(
      setPassword(new User()._id, NEW_PASSWORD),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});
