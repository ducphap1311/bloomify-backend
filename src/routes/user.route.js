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
import { validate } from "../middlewares/validate.js";
// others
import {
  avatarUploadUrlBody,
  changePasswordBody,
  confirmAvatarBody,
  updateProfileBody,
} from "../validations/user.validation.js";

const userRouter = Router();

const passwordLimiter = createRateLimiter({
  msg: "Too many password change attempts, please try again in 15 minutes",
  keyGenerator: (req) => req.user.sub,
});

const avatarUploadLimiter = createRateLimiter({
  msg: "Too many avatar uploads, please try again in 15 minutes",
  keyGenerator: (req) => req.user.sub,
});

userRouter.use(checkAuth);
userRouter
  .route("/me")
  .get(getMe)
  .patch(validate({ body: updateProfileBody }), updateProfile);
userRouter
  .route("/me/avatar")
  .post(uploadAvatarFile, updateAvatar)
  .put(validate({ body: confirmAvatarBody }), confirmAvatar);
userRouter
  .route("/me/avatar/upload-url")
  .post(
    avatarUploadLimiter,
    validate({ body: avatarUploadUrlBody }),
    createAvatarUploadUrl,
  );
userRouter
  .route("/me/password")
  .patch(
    passwordLimiter,
    validate({ body: changePasswordBody }),
    changePassword,
  )
  .post(passwordLimiter, setPassword);

export default userRouter;
