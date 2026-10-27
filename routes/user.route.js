// libs
import { Router } from "express";
// controllers
import {
  changePassword,
  confirmAvatar,
  createAvatarUploadUrl,
  getMe,
  setPassword,
  updateAvatar,
  updateProfile,
} from "../controllers/user.controller.js";
// middlewares
import { checkAuth } from "../middlewares/auth.js";
import { uploadAvatarFile } from "../middlewares/upload.js";
import { createRateLimiter } from "../middlewares/rate-limit.js";

const userRouter = Router();

const passwordLimiter = createRateLimiter({
  msg: "Too many password change attempts, please try again in 15 minutes",
});

const avatarUploadLimiter = createRateLimiter({
  msg: "Too many avatar uploads, please try again in 15 minutes",
  keyGenerator: (req) => req.user.sub,
});

userRouter.use(checkAuth);
userRouter.route("/me").get(getMe).patch(updateProfile);
userRouter
  .route("/me/avatar")
  .post(uploadAvatarFile, updateAvatar)
  .put(confirmAvatar);
userRouter
  .route("/me/avatar/upload-url")
  .post(avatarUploadLimiter, createAvatarUploadUrl);
userRouter
  .route("/me/password")
  .patch(passwordLimiter, changePassword)
  .post(passwordLimiter, setPassword);

export default userRouter;
