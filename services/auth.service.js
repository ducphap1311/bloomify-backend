// libs
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
// models
import User from "../models/user.model.js";
import RefreshToken from "../models/refresh-token.js";
// errors
import { Unauthenticated } from "../errors/index.js";
// utils
import { generateRefreshToken, hashToken } from "../utils/auth.js";
// others
import { REFRESH_TTL_MS, SESSION_TTL_MS } from "../constants/index.js";

const comparePassword = async (password, userPassword) => {
  const isPasswordCorrect = await bcrypt.compare(password, userPassword);
  return isPasswordCorrect;
};

const createJWT = (userId, email) => {
  const token = jwt.sign(
    { sub: userId, email: email },
    process.env.JWT_SECRET,
    {
      expiresIn: "15m",
    },
  );

  return token;
};

const signInUser = async ({ email, password }) => {
  const user = await User.findOne({ email: email });

  if (!user) throw new Unauthenticated("Invalid credentials");

  const isPasswordCorrect = await comparePassword(password, user.password);

  if (!isPasswordCorrect) throw new Unauthenticated("Password is incorrect");

  const accessToken = await createJWT(user._id, user.email);
  const refreshRaw = await issueRefreshToken(user._id);

  return { accessToken, refreshRaw };
};

const rotateRefreshToken = async (rawOldToken) => {
  const oldHash = hashToken(rawOldToken);
  const stored = await RefreshToken.findOne({ tokenHash: oldHash });

  if (!stored) throw new Unauthenticated("Invalid refresh token");

  if (stored.revokedAt) {
    await RefreshToken.updateMany(
      {
        userId: stored.userId,
        revokeAt: null,
      },
      { revokedAt: new Date() },
    );
    throw new Unauthenticated("Token reuse detected");
  }

  if (stored.expiredAt < new Date()) throw new Unauthenticated("Token expired");
  if (stored.sessionExpiresAt < new Date(Date.now())) {
    stored.revokedAt = new Date();
    await stored.save();
    throw new Unauthenticated("Session expired");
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
    throw new Unauthenticated("User not found");
  }

  const accessToken = createJWT(user._id, user.email);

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

export {
  signInUser,
  issueRefreshToken,
  revokeRefreshToken,
  rotateRefreshToken,
};
