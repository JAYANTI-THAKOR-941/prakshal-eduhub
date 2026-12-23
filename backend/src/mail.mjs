import nodemailer from 'nodemailer'
import { origins } from './config.mjs'

export const emailConfigured = () => Boolean(process.env.SMTP_URL && process.env.MAIL_FROM)

export async function sendWelcomeEmail(user, password) {
  if (!emailConfigured()) return 'unconfigured'

  try {
    const smtp = new URL(process.env.SMTP_URL)
    if (!['smtp:', 'smtps:'].includes(smtp.protocol)) return 'failed'
    for (const [key, value] of Object.entries({
      requireTLS: true, ignoreTLS: false, opportunisticTLS: false, 'tls.rejectUnauthorized': true,
      pool: false, logger: false, debug: false,
      connectionTimeout: 5000, greetingTimeout: 5000, dnsTimeout: 5000, socketTimeout: 10000,
    })) smtp.searchParams.set(key, String(value))

    const login = new URL('/login', origins[0])
    const role = user.role === 'student' ? 'student' : 'faculty member'
    const text = [
      `Hello ${user.name},`,
      `Welcome to Prakshal EduHub! Your ${role} account has been created.`,
      user.active ? 'Use these details to sign in.' : 'You can sign in once your branch administrator activates your account.',
      `Sign in\n${login.href}`,
      `Login email\n${user.email}`,
      `Temporary password\n${password}`,
      'To set a new password, select Forgot password on the sign-in page.',
      'Prakshal IT Academy',
    ].join('\n\n')

    const result = await nodemailer.createTransport(smtp.href).sendMail({
      from: process.env.MAIL_FROM,
      to: { address: user.email },
      subject: 'Welcome to Prakshal EduHub',
      text,
    })
    return result.accepted.length ? 'sent' : 'failed'
  } catch {
    return 'failed'
  }
}
