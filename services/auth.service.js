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

// Hash that cua mot chuoi ngau nhien, khong bao gio khop. Chi dung de ton
// dung luong thoi gian bcrypt nhu mot lan so sanh that (cost 10, khop model).
const DUMMY_PASSWORD_HASH =
  "$2b$10$mFNb3SU0WsW1nM8YrsaG8eVdFgQdftMSly9/dVxylEnEUQT4sgj8S";

const comparePassword = async (password, userPassword) => {
  const isPasswordCorrect = await bcrypt.compare(password, userPassword);
  return isPasswordCorrect;
};

const createJWT = ({ _id, email, username }) =>
  jwt.sign({ sub: _id, email, username }, process.env.JWT_SECRET, {
    expiresIn: "15m",
  });

const signInUser = async ({ email, password }) => {
  const user = await User.findOne({ email: email });

  // Van chay bcrypt ca khi email khong ton tai, neu khong thi nhanh do tra ve
  // ngay (~60ms) con nhanh kia mat ~260ms => attacker do thoi gian la biet
  // email nao da dang ky, du message da giong nhau.
  const isPasswordCorrect = await comparePassword(
    password,
    user?.password ?? DUMMY_PASSWORD_HASH,
  );

  // Gop 2 nhanh lam mot message: khong tiet lo email co ton tai hay khong.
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
        revokeAt: null,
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

export {
  comparePassword,
  createJWT,
  signInUser,
  issueRefreshToken,
  revokeRefreshToken,
  rotateRefreshToken,
};
