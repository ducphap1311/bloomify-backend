import { describe, expect, it, vi } from "vitest";
import {
  queueEmail,
  sendEmailNow,
} from "../../../src/services/email.service.js";
import { getEmailQueue } from "../../../src/integrations/queue.js";
import {
  sendOtpEmail,
  sendPaymentFailedEmail,
} from "../../../src/integrations/mailer.js";
import { EMAIL_JOB_OPTIONS, EMAIL_JOBS } from "../../../src/constants/index.js";

vi.mock("../../../src/integrations/queue.js", () => ({
  getEmailQueue: vi.fn(),
}));

vi.mock("../../../src/integrations/mailer.js", () => ({
  sendOtpEmail: vi.fn(),
  sendPaymentFailedEmail: vi.fn(),
}));

const OTP = { to: "user@example.com", otp: "123456" };

describe("sendEmailNow", () => {
  it("sends the OTP email", async () => {
    await sendEmailNow(EMAIL_JOBS.OTP, OTP);

    expect(sendOtpEmail).toHaveBeenCalledWith("user@example.com", "123456");
  });

  it("turns the next attempt from JSON back into a date", async () => {
    await sendEmailNow(EMAIL_JOBS.PAYMENT_FAILED, {
      to: "user@example.com",
      nextAttemptAt: "2026-12-01T00:00:00.000Z",
    });

    expect(sendPaymentFailedEmail).toHaveBeenCalledWith("user@example.com", {
      nextAttemptAt: new Date("2026-12-01T00:00:00.000Z"),
    });
  });

  it("keeps a missing next attempt as null", async () => {
    await sendEmailNow(EMAIL_JOBS.PAYMENT_FAILED, {
      to: "user@example.com",
      nextAttemptAt: null,
    });

    expect(sendPaymentFailedEmail).toHaveBeenCalledWith("user@example.com", {
      nextAttemptAt: null,
    });
  });

  it("rejects an unknown email type", async () => {
    await expect(sendEmailNow("welcome", OTP)).rejects.toThrow(
      'Unknown email type "welcome"',
    );
  });
});

describe("queueEmail", () => {
  it("sends the email right away when there is no queue", async () => {
    getEmailQueue.mockReturnValueOnce(null);

    await queueEmail(EMAIL_JOBS.OTP, OTP);

    expect(sendOtpEmail).toHaveBeenCalledWith("user@example.com", "123456");
  });

  it("adds a job with the options of its type instead of sending", async () => {
    const queue = { add: vi.fn().mockResolvedValue({ id: "1" }) };
    getEmailQueue.mockReturnValueOnce(queue);

    await queueEmail(EMAIL_JOBS.OTP, OTP);

    expect(queue.add).toHaveBeenCalledWith(
      EMAIL_JOBS.OTP,
      OTP,
      EMAIL_JOB_OPTIONS[EMAIL_JOBS.OTP],
    );
    expect(sendOtpEmail).not.toHaveBeenCalled();
  });

  it("sends the email right away and warns when adding the job fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const queue = {
      add: vi.fn().mockRejectedValue(new Error("Command timeout")),
    };
    getEmailQueue.mockReturnValueOnce(queue);

    await queueEmail(EMAIL_JOBS.OTP, OTP);

    expect(sendOtpEmail).toHaveBeenCalledWith("user@example.com", "123456");
    expect(warn).toHaveBeenCalledWith(
      "[email] queue otp failed, sending now: Command timeout",
    );
  });

  it("throws when sending right away fails", async () => {
    getEmailQueue.mockReturnValueOnce(null);
    sendOtpEmail.mockRejectedValueOnce(new Error("SMTP down"));

    await expect(queueEmail(EMAIL_JOBS.OTP, OTP)).rejects.toThrow("SMTP down");
  });
});
