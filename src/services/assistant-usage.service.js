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
  ASSISTANT_PLAYLIST_DAILY_LIMITS,
  PLAN_LIMIT_CODE,
  PLANS,
} from "../constants/index.js";

const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: ASSISTANT_DAILY_LIMIT_TIMEZONE,
  }).format(new Date());

const questionLimitReached = (plan) => {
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

const playlistLimitReached = (plan) => {
  const limit = ASSISTANT_PLAYLIST_DAILY_LIMITS[plan];

  if (plan !== PLANS.FREE) {
    return new TooManyRequests(
      `Premium is limited to ${limit} playlist requests per day. Please try again tomorrow.`,
    );
  }

  return new TooManyRequests(
    `Free plan is limited to ${limit} playlist requests per day. Upgrade to Premium for ${ASSISTANT_PLAYLIST_DAILY_LIMITS[PLANS.PREMIUM]} per day.`,
    PLAN_LIMIT_CODE,
  );
};

const consume = async (userId, field, limits, limitReached) => {
  const plan = await getUserPlan(userId);
  const day = today();

  await AssistantUsage.updateOne(
    { userId, day },
    { $setOnInsert: { count: 0, playlistCount: 0 } },
    { upsert: true },
  );

  const { modifiedCount } = await AssistantUsage.updateOne(
    { userId, day, [field]: { $not: { $gte: limits[plan] } } },
    { $inc: { [field]: 1 } },
  );

  if (modifiedCount === 0) throw limitReached(plan);

  return day;
};

const refund = async (userId, day, field) => {
  await AssistantUsage.updateOne(
    { userId, day, [field]: { $gt: 0 } },
    { $inc: { [field]: -1 } },
  );
};

export const consumeQuestion = (userId) =>
  consume(userId, "count", ASSISTANT_DAILY_LIMITS, questionLimitReached);

export const refundQuestion = (userId, day) => refund(userId, day, "count");

export const consumePlaylistRequest = (userId) =>
  consume(
    userId,
    "playlistCount",
    ASSISTANT_PLAYLIST_DAILY_LIMITS,
    playlistLimitReached,
  );

export const refundPlaylistRequest = (userId, day) =>
  refund(userId, day, "playlistCount");
