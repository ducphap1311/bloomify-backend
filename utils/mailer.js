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
