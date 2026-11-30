export const EMAIL_QUEUE = "email";

export const EMAIL_JOBS = {
  OTP: "otp",
  PAYMENT_FAILED: "payment-failed",
};

export const EMAIL_JOB_OPTIONS = {
  [EMAIL_JOBS.OTP]: {
    attempts: 3,
    backoff: { type: "exponential", delay: 5 * 1000 },
  },
  [EMAIL_JOBS.PAYMENT_FAILED]: {
    attempts: 5,
    backoff: { type: "exponential", delay: 60 * 1000 },
  },
};

export const EMAIL_JOB_CLEANUP = {
  removeOnComplete: true,
  removeOnFail: { age: 7 * 24 * 60 * 60, count: 1000 },
};

export const EMAIL_WORKER_CONCURRENCY = 3;
