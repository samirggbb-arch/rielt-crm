import nodemailer from 'nodemailer'
import { logger } from './logger'

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.mailtrap.io',
  port: Number(process.env.SMTP_PORT) || 587,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
})

// AUTH-EMAIL-VERIFICATION-1 — true only when real SMTP credentials are present.
// When false, verification email sending is a safe no-op (never throws, never blocks
// signup) so the feature can ship flag-default-OFF before SMTP is configured.
export function isSmtpConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS)
}

export async function sendPasswordResetEmail(to: string, resetLink: string) {
  await transporter.sendMail({
    from: `"RieltCRM" <${process.env.SMTP_FROM || 'noreply@rieltcrm.ru'}>`,
    to,
    subject: 'Сброс пароля RieltCRM',
    html: `
      <p>Вы запросили сброс пароля.</p>
      <p><a href="${resetLink}">Нажмите здесь для сброса пароля</a></p>
      <p>Ссылка действительна 24 часа.</p>
      <p>Если вы не запрашивали сброс — проигнорируйте это письмо.</p>
    `,
  })
}

// AUTH-EMAIL-VERIFICATION-1 — send the email-confirmation link. Returns {delivered}
// instead of throwing: a missing/failing SMTP must NEVER block signup. The raw token
// (inside verifyLink) is NEVER logged — only a safe, non-PII status line.
export async function sendEmailVerificationEmail(
  to: string,
  verifyLink: string,
  ttlMinutes: number,
): Promise<{ delivered: boolean }> {
  if (!isSmtpConfigured()) {
    logger.warn('[email] SMTP not configured — verification email skipped (no token logged)')
    return { delivered: false }
  }
  try {
    await transporter.sendMail({
      from: `"Comisio" <${process.env.SMTP_FROM || 'noreply@comisio.ru'}>`,
      to,
      subject: 'Подтверждение email — Comisio',
      html: `
        <p>Добро пожаловать в Comisio!</p>
        <p>Подтвердите свой email, чтобы активировать аккаунт:</p>
        <p><a href="${verifyLink}">Подтвердить email</a></p>
        <p>Ссылка действительна ${ttlMinutes} минут.</p>
        <p>Если вы не регистрировались в Comisio — просто проигнорируйте это письмо.</p>
        <p>Нужна помощь? Напишите в поддержку.</p>
      `,
    })
    return { delivered: true }
  } catch {
    // Delivery failure must not break signup; log a safe message (no token, no PII detail).
    logger.warn('[email] verification email send failed (no token logged)')
    return { delivered: false }
  }
}
