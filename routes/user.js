// libs
import { Router } from "express";
// controllers
import { login, register } from "../controllers/user.js";

const userRouter = Router();

userRouter.route("/register").post(register);
userRouter.route("/login").post(login);

export default userRouter;
