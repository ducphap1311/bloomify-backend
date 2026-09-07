// libs
import { Router } from "express";
import rateLimit from "express-rate-limit";
// controllers
import {
  changePassword,
  getMe,
  updateAvatar,
  updateProfile,
} from "../controllers/user.controller.js";
// middlewares
import { checkAuth } from "../middlewares/auth.js";
import { uploadAvatarFile } from "../middlewares/upload.js";

const userRouter = Router();

const passwordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
});

userRouter.use(checkAuth);
userRouter.route("/me").get(getMe).patch(updateProfile);
userRouter.route("/me/avatar").post(uploadAvatarFile, updateAvatar);
userRouter.route("/me/password").patch(passwordLimiter, changePassword);

export default userRouter;
