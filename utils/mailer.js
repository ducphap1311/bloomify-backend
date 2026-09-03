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
    subject: "Mã OTP đặt lại mật khẩu",
    html: `
      <div style="font-family: system-ui, sans-serif; max-width: 480px">
        <h2>Đặt lại mật khẩu</h2>
        <p>Mã OTP của bạn:</p>
        <p style="font-size: 32px; font-weight: 700; letter-spacing: 6px; margin: 16px 0">
          ${otp}
        </p>
        <p>Mã hết hạn sau <b>5 phút</b>. Nếu bạn không yêu cầu, hãy bỏ qua email này.</p>
      </div>
    `,
  });
