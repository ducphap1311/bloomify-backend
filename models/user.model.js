// libs
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
// others
import { PLANS, USER_ROLES } from "../constants/index.js";

const { Schema } = mongoose;

const validateEmail = (email) => {
  let emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  return emailRegex.test(email);
};

export const isValidPassword = (password) => {
  const passwordRegex =
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;
  return passwordRegex.test(password);
};

export const PASSWORD_RULE_MESSAGE =
  "Password contains at least 8 characters, including 1 number, 1 uppercase, 1 lowercase, 1 special character";

const userSchema = new Schema(
  {
    username: {
      type: String,
      required: [true, "User name is required"],
      trim: true,
      maxlength: [50, "Username must be at most 50 characters"],
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      trim: true,
      lowercase: true,
      unique: [true, "Email is unique"],
      validate: [validateEmail, "Email address is invalid"],
    },
    password: {
      type: String,
      trim: true,
      select: false,
      minLength: [8, "Password must be at least 8 characters"],
      validate: {
        validator: isValidPassword,
        message: PASSWORD_RULE_MESSAGE,
      },
      required: [
        function () {
          return !this.googleId;
        },
        "Password is required",
      ],
    },
    avatarUrl: {
      type: String,
      default: null,
    },
    avatarKey: {
      type: String,
      default: null,
    },
    plan: {
      type: String,
      enum: Object.values(PLANS),
      default: PLANS.FREE,
    },
    role: {
      type: String,
      enum: Object.values(USER_ROLES),
      default: USER_ROLES.USER,
    },
    stripeCustomerId: {
      type: String,
      unique: true,
      sparse: true,
    },
    googleId: {
      type: String,
      unique: true,
      sparse: true,
    },
  },
  {
    timestamps: true,
  },
);

userSchema.pre("save", async function () {
  if (!this.isModified("password") || !this.password) return;

  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

const User = mongoose.model("User", userSchema);

export default User;
