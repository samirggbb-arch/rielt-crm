import nodemailer from 'nodemailer'

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.mailtrap.io',
  port: Number(process.env.SMTP_PORT) || 587,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
})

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
