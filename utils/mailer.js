// libs
import nodemailer from "nodemailer";

let transporter;

const getTransporter = () => {
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT ?? 465);

    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
  }

  return transporter;
};

const sendMail = async ({ to, subject, html }) =>
  getTransporter().sendMail({
    from: process.env.MAIL_FROM ?? `"Bloomify" <${process.env.SMTP_USER}>`,
    to,
    subject,
    html,
  });

const billingUrl = () => {
  const base = process.env.CLIENT_URL?.replace(/\/$/, "");

  return base ? base + "/settings/billing" : null;
};

const button = (url, label) =>
  url
    ? `<p style="margin: 24px 0">
        <a href="${url}" style="background: #111; color: #fff; padding: 12px 20px; border-radius: 8px; text-decoration: none">
          ${label}
        </a>
      </p>`
    : "";

export const sendPaymentFailedEmail = async (to, { nextAttemptAt } = {}) => {
  const url = billingUrl();

  return sendMail({
    to,
    subject: "We couldn't process your Premium payment",
    html: `
      <div style="font-family: system-ui, sans-serif; max-width: 480px">
        <h2>Your payment didn't go through</h2>
        <p>We tried to charge your card for Bloomify Premium and it was declined.</p>
        <p><b>Your Premium features are still active for now.</b> Update your card to keep them.</p>
        ${
          nextAttemptAt
            ? "<p>We'll try again on <b>" +
              nextAttemptAt.toDateString() +
              "</b>.</p>"
            : ""
        }
        ${button(url, "Update payment method")}
        <p style="color: #666; font-size: 13px">If you've already fixed this, you can ignore this email.</p>
      </div>
    `,
  });
};

export const sendOtpEmail = async (to, otp) =>
  sendMail({
    to,
    subject: "Your password reset code",
    html: `
      <div style="font-family: system-ui, sans-serif; max-width: 480px">
        <h2>Reset your password</h2>
        <p>Your OTP code:</p>
        <p style="font-size: 32px; font-weight: 700; letter-spacing: 6px; margin: 16px 0">
          ${otp}
        </p>
        <p>This code expires in <b>5 minutes</b>. If you didn't request it, you can safely ignore this email.</p>
      </div>
    `,
  });
