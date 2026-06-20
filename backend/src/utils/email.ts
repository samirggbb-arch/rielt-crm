import nodemailer from 'nodemailer'
import { logger } from './logger'

// SMTP-SEND-HARDENING-1 — accept SMTP_PASS (preferred) or SMTP_PASSWORD (alias) so a
// common env-naming mismatch doesn't silently disable email.
const smtpPassword = process.env.SMTP_PASS || process.env.SMTP_PASSWORD
const smtpPort = Number(process.env.SMTP_PORT) || 587

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.mailtrap.io',
  port: smtpPort,
  // Port 465 = implicit TLS (SMTPS) → secure:true. 587/others = STARTTLS → secure:false.
  secure: smtpPort === 465,
  auth: {
    user: process.env.SMTP_USER,
    pass: smtpPassword,
  },
  // SMTP-SEND-HARDENING-1 — bounded timeouts so a stalled SMTP server can never block
  // the process for minutes; a hung connection fails fast and the caller handles it.
  connectionTimeout: 8000,
  greetingTimeout: 8000,
  socketTimeout: 10000,
})

// AUTH-EMAIL-VERIFICATION-1 — true only when real SMTP credentials are present.
// When false, verification email sending is a safe no-op (never throws, never blocks
// signup) so the feature can ship flag-default-OFF before SMTP is configured.
export function isSmtpConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && smtpPassword)
}

// SMTP-SEND-HARDENING-1 — extract a safe, non-secret error category (e.g. ETIMEDOUT,
// ECONNECTION, EAUTH, ESOCKET) from a nodemailer error. Never includes secrets/PII.
function safeSmtpErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = (err as { code: unknown }).code
    if (typeof code === 'string' && code.length <= 40) return code
  }
  return 'unknown'
}

// AUTH-PASSWORD-RESET-AUDIT-AND-FIX-1 / SMTP-SEND-HARDENING-1 — send the reset link.
// Returns {delivered} and NEVER throws (caller fires it without awaiting), so a slow/
// missing/failing SMTP cannot block or break the (neutral) forgot-password response.
// The raw token (inside resetLink) is NEVER logged — only a safe status line.
export async function sendPasswordResetEmail(
  to: string,
  resetLink: string,
): Promise<{ delivered: boolean }> {
  if (!isSmtpConfigured()) {
    logger.warn('[email] SMTP not configured — reset email skipped (no token logged)')
    return { delivered: false }
  }
  try {
    await transporter.sendMail({
      from: `"Comisio" <${process.env.SMTP_FROM || 'noreply@comisio.ru'}>`,
      to,
      subject: 'Восстановление пароля Comisio',
      html: `
        <p>Вы запросили восстановление пароля в Comisio.</p>
        <p><a href="${resetLink}">Нажмите здесь, чтобы задать новый пароль</a></p>
        <p>Ссылка действительна 45 минут.</p>
        <p>Если вы не запрашивали восстановление — просто проигнорируйте это письмо.</p>
      `,
    })
    return { delivered: true }
  } catch (err) {
    logger.warn(`[email] reset email send failed (code=${safeSmtpErrorCode(err)}, no token logged)`)
    return { delivered: false }
  }
}

// AUTH-EMAIL-VERIFICATION-1 / SMTP-SEND-HARDENING-1 — send the email-confirmation link.
// Returns {delivered} and NEVER throws: a missing/failing/slow SMTP must never block or
// break signup (the caller fires this without awaiting). The raw token (inside verifyLink)
// is NEVER logged — only a safe, non-PII status line (no token logged).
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
  } catch (err) {
    // Delivery failure must not break signup; log a safe category only (no token, no PII).
    logger.warn(`[email] verification email send failed (code=${safeSmtpErrorCode(err)}, no token logged)`)
    return { delivered: false }
  }
}
