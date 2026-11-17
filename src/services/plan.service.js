// models
import User from "../models/user.model.js";
// errors
import { Forbidden, NotFound } from "../errors/index.js";
// others
import { FREE_LIMITS, PLAN_LIMIT_CODE, PLANS } from "../constants/index.js";

export const getUserPlan = async (userId) => {
  const user = await User.findById(userId).select("plan").lean();

  if (!user) throw new NotFound("User not found");

  return user.plan ?? PLANS.FREE;
};

export const getLimits = async (userId) =>
  (await getUserPlan(userId)) === PLANS.PREMIUM ? null : FREE_LIMITS;

export const planLimitError = (msg) => new Forbidden(msg, PLAN_LIMIT_CODE);
