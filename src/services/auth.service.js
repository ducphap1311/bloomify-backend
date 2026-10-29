// libs
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
// models
import User from "../models/user.model.js";
import RefreshToken from "../models/refresh-token.model.js";
// errors
import { Unauthenticated } from "../errors/index.js";
// integrations
import { verifyGoogleCredential } from "../integrations/google.js";
// utils
import { generateRefreshToken, hashToken } from "../utils/token.js";
// others
import { REFRESH_TTL_MS, SESSION_TTL_MS } from "../constants/index.js";

const DUMMY_PASSWORD_HASH =
  "$2b$10$mFNb3SU0WsW1nM8YrsaG8eVdFgQdftMSly9/dVxylEnEUQT4sgj8S";

const comparePassword = async (password, userPassword) => {
  const isPasswordCorrect = await bcrypt.compare(password, userPassword);
  return isPasswordCorrect;
};

const createJWT = ({ _id, email, username, plan, role }) =>
  jwt.sign({ sub: _id, email, username, plan, role }, process.env.JWT_SECRET, {
    expiresIn: "15m",
  });

const signUpUser = ({ username, email, password }) =>
  User.create({ username, email, password });

const signInUser = async ({ email, password }) => {
  const user = await User.findOne({ email: email }).select("+password");

  const isPasswordCorrect = await comparePassword(
    password,
    user?.password ?? DUMMY_PASSWORD_HASH,
  );

  if (!user || !isPasswordCorrect) {
    throw new Unauthenticated("Email or password is incorrect");
  }

  const accessToken = createJWT(user);
  const refreshRaw = await issueRefreshToken(user._id);

  return { accessToken, refreshRaw };
};

const rotateRefreshToken = async (rawOldToken) => {
  const oldHash = hashToken(rawOldToken);
  const stored = await RefreshToken.findOne({ tokenHash: oldHash });

  if (!stored) throw new Unauthenticated("Invalid or expired session");

  if (stored.revokedAt) {
    await RefreshToken.updateMany(
      {
        userId: stored.userId,
        revokedAt: null,
      },
      { revokedAt: new Date() },
    );
    throw new Unauthenticated("Invalid or expired session");
  }

  if (stored.expiredAt < new Date())
    throw new Unauthenticated("Invalid or expired session");
  if (stored.sessionExpiresAt < new Date(Date.now())) {
    stored.revokedAt = new Date();
    await stored.save();
    throw new Unauthenticated("Invalid or expired session");
  }
  const { raw: newRaw, hash: newHash } = generateRefreshToken();

  await RefreshToken.create({
    userId: stored.userId,
    tokenHash: newHash,
    expiredAt: new Date(
      Math.min(
        Date.now() + REFRESH_TTL_MS,
        new Date(stored.sessionExpiresAt).getTime(),
      ),
    ),
    sessionExpiresAt: stored.sessionExpiresAt,
  });

  stored.revokedAt = new Date();
  stored.replacedBy = newHash;
  await stored.save();

  const user = await User.findById(stored.userId);
  if (!user) {
    throw new Unauthenticated("Invalid or expired session");
  }

  const accessToken = createJWT(user);

  return { user, newRaw, accessToken };
};

const revokeRefreshToken = async (rawToken) => {
  await RefreshToken.updateOne(
    {
      tokenHash: hashToken(rawToken),
      revokedAt: null,
    },
    { revokedAt: new Date() },
  );
};

const issueRefreshToken = async (userId) => {
  const { raw, hash } = generateRefreshToken();

  await RefreshToken.create({
    userId,
    tokenHash: hash,
    expiredAt: new Date(Date.now() + REFRESH_TTL_MS),
    sessionExpiresAt: new Date(Date.now() + SESSION_TTL_MS),
  });

  return raw;
};

const usernameFromGoogle = ({ name, email }) =>
  (name?.trim() || email.split("@")[0]).slice(0, 50);

const signInWithGooglePayload = async ({ sub, email, name, picture }) => {
  const normalizedEmail = email.toLowerCase();

  let user = await User.findOne({ googleId: sub });
  let linked = false;

  if (!user) {
    user = await User.findOne({ email: normalizedEmail });

    if (user) {
      user.googleId = sub;
      user.avatarUrl ??= picture ?? null;
      await user.save();
      linked = true;
    }
  }

  if (!user) {
    try {
      user = await User.create({
        username: usernameFromGoogle({ name, email: normalizedEmail }),
        email: normalizedEmail,
        googleId: sub,
        avatarUrl: picture ?? null,
      });
    } catch (error) {
      if (error.code !== 11000 && error.cause?.code !== 11000) throw error;

      user = await User.findOne({ googleId: sub });

      if (!user) throw error;
    }
  }

  const accessToken = createJWT(user);
  const refreshRaw = await issueRefreshToken(user._id);

  return { user, accessToken, refreshRaw, linked };
};

const signInWithGoogle = async (credential) =>
  signInWithGooglePayload(await verifyGoogleCredential(credential));

export {
  comparePassword,
  createJWT,
  signUpUser,
  signInUser,
  signInWithGoogle,
  signInWithGooglePayload,
  issueRefreshToken,
  revokeRefreshToken,
  rotateRefreshToken,
};
