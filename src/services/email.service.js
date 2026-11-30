// others
import { getEmailQueue } from "../integrations/queue.js";
import {
  sendOtpEmail,
  sendPaymentFailedEmail,
} from "../integrations/mailer.js";
import { EMAIL_JOB_OPTIONS, EMAIL_JOBS } from "../constants/index.js";

const senders = {
  [EMAIL_JOBS.OTP]: ({ to, otp }) => sendOtpEmail(to, otp),
  [EMAIL_JOBS.PAYMENT_FAILED]: ({ to, nextAttemptAt }) =>
    sendPaymentFailedEmail(to, {
      nextAttemptAt: nextAttemptAt ? new Date(nextAttemptAt) : null,
    }),
};

export const sendEmailNow = async (type, data) => {
  const send = senders[type];

  if (!send) throw new Error(`Unknown email type "${type}"`);

  return send(data);
};

export const queueEmail = async (type, data) => {
  const queue = getEmailQueue();

  if (queue) {
    try {
      await queue.add(type, data, EMAIL_JOB_OPTIONS[type]);
      return;
    } catch (error) {
      console.warn(
        `[email] queue ${type} failed, sending now: ${error.message}`,
      );
    }
  }

  await sendEmailNow(type, data);
};
