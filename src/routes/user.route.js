// libs
import { Router } from "express";
// controllers
import {
  changePassword,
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
  changePasswordBody,
  updateProfileBody,
} from "../validations/user.validation.js";

const userRouter = Router();

const passwordLimiter = createRateLimiter({
  msg: "Too many password change attempts, please try again in 15 minutes",
  keyGenerator: (req) => req.user.sub,
});

userRouter.use(checkAuth);
userRouter
  .route("/me")
  .get(getMe)
  .patch(validate({ body: updateProfileBody }), updateProfile);
userRouter.route("/me/avatar").post(uploadAvatarFile, updateAvatar);
userRouter
  .route("/me/password")
  .patch(
    passwordLimiter,
    validate({ body: changePasswordBody }),
    changePassword,
  )
  .post(passwordLimiter, setPassword);

export default userRouter;
