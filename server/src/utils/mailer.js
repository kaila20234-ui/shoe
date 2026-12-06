import nodemailer from 'nodemailer';

let transporter;

export async function sendMail({ to, subject, html, preview }) {
  if (!process.env.SMTP_HOST || !process.env.MAIL_FROM) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('SMTP_HOST and MAIL_FROM must be configured to send email');
    }
    console.info(`Mail to ${to}: ${subject}`);
    if (process.env.NODE_ENV === 'development' && preview) console.info(`Email preview: ${preview}`);
    return;
  }
  try {
    if (!transporter) {
      transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT || 587),
        secure: Number(process.env.SMTP_PORT || 587) === 465,
        auth: process.env.SMTP_USER ? {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        } : undefined,
      });
    }
    await transporter.sendMail({ from: process.env.MAIL_FROM, to, subject, html });
  } catch (error) {
    console.error('Unable to send email:', error);
    throw error;
  }
}
