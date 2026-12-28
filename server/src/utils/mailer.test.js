import assert from 'node:assert/strict';
import nodemailer from 'nodemailer';
import { test } from 'node:test';
import { sendMail } from './mailer.js';

function isolateMailEnvironment(t) {
  const keys = ['NODE_ENV', 'SMTP_HOST', 'MAIL_FROM'];
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  t.after(() => {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  });
  process.env.NODE_ENV = 'development';
  delete process.env.SMTP_HOST;
  delete process.env.MAIL_FROM;
}

test('development without SMTP logs a preview instead of claiming SMTP delivery', async (t) => {
  isolateMailEnvironment(t);
  const info = t.mock.method(console, 'info', () => {});

  await sendMail({
    to: 'customer@example.com',
    subject: 'Verify your account',
    html: '<p>Verify</p>',
    preview: 'http://localhost:5173/verify-email',
  });

  assert.equal(info.mock.callCount(), 2);
  assert.match(info.mock.calls[0].arguments[0], /Mail to customer@example\.com/);
  assert.match(info.mock.calls[1].arguments[0], /Email preview:/);
});

test('production without SMTP skips email delivery with a clear warning', async (t) => {
  isolateMailEnvironment(t);
  process.env.NODE_ENV = 'production';
  const warning = t.mock.method(console, 'warn', () => {});

  await sendMail({
    to: 'customer@example.com',
    subject: 'Verify your account',
    html: '<p>Verify</p>',
  });

  assert.equal(warning.mock.callCount(), 1);
  assert.match(warning.mock.calls[0].arguments[0], /Email delivery skipped because SMTP_HOST and MAIL_FROM are not configured/);
});

test('partial SMTP configuration fails rather than silently skipping email delivery', async (t) => {
  isolateMailEnvironment(t);
  process.env.SMTP_HOST = 'smtp.example.com';
  const info = t.mock.method(console, 'info', () => {});

  await assert.rejects(
    sendMail({ to: 'customer@example.com', subject: 'Test', html: '<p>Test</p>' }),
    /SMTP_HOST and MAIL_FROM must both be configured/,
  );
  assert.equal(info.mock.callCount(), 0);
});

test('SMTP delivery success is logged only after the provider accepts the message', async (t) => {
  isolateMailEnvironment(t);
  const info = t.mock.method(console, 'info', () => {});
  const createTransport = t.mock.method(nodemailer, 'createTransport', () => ({
    async sendMail() {
      return { accepted: ['customer@example.com'] };
    },
  }));
  process.env.SMTP_HOST = 'smtp.example.com';
  process.env.MAIL_FROM = 'Shoe Store <no-reply@example.com>';

  await sendMail({ to: 'customer@example.com', subject: 'Test', html: '<p>Test</p>' });

  assert.equal(createTransport.mock.callCount(), 1);
  assert.equal(info.mock.calls[0].arguments[0], 'Email accepted by SMTP server');
});
