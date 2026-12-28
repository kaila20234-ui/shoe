import nodemailer from 'nodemailer';
import { logger } from './logger.js';

let transporter;

export async function sendMail({ to, subject, html, preview }) {
  const smtpHost = process.env.SMTP_HOST?.trim();
  const mailFrom = process.env.MAIL_FROM?.trim();
  if (!smtpHost && !mailFrom) {
    if (process.env.NODE_ENV === 'production') {
      console.warn('Email delivery skipped because SMTP_HOST and MAIL_FROM are not configured');
      return;
    }
    console.info(`Mail to ${to}: ${subject}`);
    if (process.env.NODE_ENV === 'development' && preview) console.info(`Email preview: ${preview}`);
    return;
  }
  if (!smtpHost || !mailFrom) {
    throw new Error('SMTP_HOST and MAIL_FROM must both be configured to send email');
  }
  try {
    if (!transporter) {
      transporter = nodemailer.createTransport({
        host: smtpHost,
        port: Number(process.env.SMTP_PORT || 587),
        secure: Number(process.env.SMTP_PORT || 587) === 465,
        auth: process.env.SMTP_USER ? {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        } : undefined,
      });
    }
    await transporter.sendMail({ from: mailFrom, to, subject, html });
    console.info('Email accepted by SMTP server');
  } catch (error) {
    logger.error('Unable to send email.', error);
    throw error;
  }
}
