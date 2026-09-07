// libs
import { Router } from "express";
// controllers
import {
  getMe,
  updateAvatar,
  updateProfile,
} from "../controllers/user.controller.js";
// middlewares
import { checkAuth } from "../middlewares/auth.js";
import { uploadAvatarFile } from "../middlewares/upload.js";

const userRouter = Router();

userRouter.use(checkAuth);
userRouter.route("/me").get(getMe).patch(updateProfile);
userRouter.route("/me/avatar").post(uploadAvatarFile, updateAvatar);

export default userRouter;
