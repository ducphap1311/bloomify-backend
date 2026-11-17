// models
import AssistantUsage from "../models/assistant-usage.model.js";
// errors
import { TooManyRequests } from "../errors/index.js";
// services
import { getUserPlan } from "./plan.service.js";
// others
import {
  ASSISTANT_DAILY_LIMIT_TIMEZONE,
  ASSISTANT_DAILY_LIMITS,
  PLAN_LIMIT_CODE,
  PLANS,
} from "../constants/index.js";

const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: ASSISTANT_DAILY_LIMIT_TIMEZONE,
  }).format(new Date());

const limitReached = (plan) => {
  const limit = ASSISTANT_DAILY_LIMITS[plan];

  if (plan !== PLANS.FREE) {
    return new TooManyRequests(
      `You have reached the limit of ${limit} questions per day, please try again tomorrow`,
    );
  }

  return new TooManyRequests(
    `You have used your ${limit} free questions for today. Upgrade to Premium to ask up to ${ASSISTANT_DAILY_LIMITS[PLANS.PREMIUM]} questions per day`,
    PLAN_LIMIT_CODE,
  );
};

export const consumeQuestion = async (userId) => {
  const plan = await getUserPlan(userId);
  const day = today();

  await AssistantUsage.updateOne(
    { userId, day },
    { $setOnInsert: { count: 0 } },
    { upsert: true },
  );

  const { modifiedCount } = await AssistantUsage.updateOne(
    { userId, day, count: { $lt: ASSISTANT_DAILY_LIMITS[plan] } },
    { $inc: { count: 1 } },
  );

  if (modifiedCount === 0) throw limitReached(plan);

  return day;
};

export const refundQuestion = async (userId, day) => {
  await AssistantUsage.updateOne(
    { userId, day, count: { $gt: 0 } },
    { $inc: { count: -1 } },
  );
};
