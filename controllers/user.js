// libs
import { StatusCodes } from "http-status-codes";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
// models
import { User } from "../models/User.js";
// errors
import { BadRequest } from "../errors/bad-request.js";
import { Unauthenticated } from "../errors/unauthenticated.js";

export const register = async (req, res) => {
  const user = await User.create(req.body);

  res.status(StatusCodes.CREATED).json({
    user: {
      username: user.username,
      email: user.email,
    },
  });
};

export const login = async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    throw new BadRequest("Please provide email and password");
  }

  const user = await User.findOne({ email: email });

  if (!user) {
    throw new Unauthenticated("Invalid credentials");
  }
  const isPasswordCorrect = await user.comparePassword(password);

  if (!isPasswordCorrect) {
    throw new Unauthenticated("Password is incorrect");
  }

  const token = user.createJWT();

  res.status(StatusCodes.ACCEPTED).json({ isLogin: true, token });
};
