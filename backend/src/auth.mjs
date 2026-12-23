import { Router } from 'express'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { randomBytes, createHash } from 'node:crypto'
import { rateLimit } from 'express-rate-limit'
import nodemailer from 'nodemailer'
import { z } from 'zod'
import { HttpError, demo, origins, production, roles } from './config.mjs'
import { User, Branch, Session, AuditLog, objectId } from './models.mjs'
import { emailConfigured } from './mail.mjs'

export const emailSchema = z.email().max(254).transform(value => value.toLowerCase())
export const passwordSchema = z.string().min(12).refine(value => Buffer.byteLength(value) <= 72, 'Password must use at most 72 bytes')
const accessAge = 15 * 60 * 1000
const sessionAge = 7 * 24 * 60 * 60 * 1000
const cookies = { httpOnly: true, secure: production, sameSite: 'lax', path: '/api' }
const hash = token => createHash('sha256').update(token).digest('hex')
const secret = () => process.env.JWT_SECRET
const signOptions = { algorithm: 'HS256', issuer: 'prakshal-eduhub', audience: 'eduhub-web' }
const authLimit = rateLimit({ limit: 30, windowMs: 15 * 60 * 1000, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many attempts. Please try again later.' } })
export const publicUser = user => ({
  _id: String(user._id), name: user.name, email: user.email, role: user.role, branch: String(user.branch),
  code: user.code, photo: user.photo, phone: user.phone, specialization: user.specialization,
})
export const audit = (req, action, target, detail) => AuditLog.create({ branch: req.branch, actor: req.user?._id, action, target: String(target || ''), detail })
export const allow = (...accepted) => (req, res, next) => accepted.includes(req.user.role) ? next() : next(new HttpError(403, 'You do not have permission for this action.'))
export const tokenUser = async token => {
  try {
    const payload = jwt.verify(token, secret(), { algorithms: [signOptions.algorithm], issuer: signOptions.issuer, audience: signOptions.audience })
    if (!objectId(payload.sub) || !objectId(payload.sid)) return null
    const session = await Session.exists({ _id: payload.sid, user: payload.sub, expires: { $gt: new Date() } })
    const user = session && await User.findOne({ _id: payload.sub, active: true }).lean()
    return user && { user, session: payload.sid }
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) return null
    throw error
  }
}
export const authenticate = async (req, res, next) => {
  const auth = await tokenUser(req.cookies.edu_access)
  if (!auth) throw new HttpError(401, 'Please sign in to continue.')
  req.user = auth.user
  req.session = auth.session
  req.branch = req.user.branch
  if (req.user.role === 'superAdmin' && req.get('x-eduhub-branch')) {
    const selected = req.get('x-eduhub-branch')
    if (!objectId(selected) || !await Branch.exists({ _id: selected, active: true })) throw new HttpError(404, 'Branch not found.')
    req.branch = selected
  }
  if (!await Branch.exists({ _id: req.branch, active: true })) throw new HttpError(403, 'This branch is inactive.')
  next()
}
const setCookies = (res, user, session, refresh) => {
  const access = jwt.sign({ sid: String(session._id) }, secret(), { ...signOptions, subject: String(user._id), expiresIn: accessAge / 1000 })
  res.cookie('edu_access', access, { ...cookies, maxAge: accessAge })
  res.cookie('edu_refresh', String(session._id) + '.' + refresh, { ...cookies, maxAge: Math.max(0, session.expires - Date.now()) })
}
const newSession = async (req, res, user) => {
  const refresh = randomBytes(32).toString('base64url')
  const session = await Session.create({ user: user._id, hash: hash(refresh), expires: new Date(Date.now() + sessionAge), agent: req.get('user-agent')?.slice(0, 300) })
  setCookies(res, user, session, refresh)
  res.json(publicUser(user))
}
const clear = res => { res.clearCookie('edu_access', cookies); res.clearCookie('edu_refresh', cookies) }
const refreshParts = req => {
  const [sid, token] = String(req.cookies.edu_refresh || '').split('.')
  return objectId(sid) && /^[\w-]{43}$/.test(token || '') ? [sid, token] : []
}
let dummyPassword
export const authRoutes = Router()
authRoutes.get('/config', (req, res) => res.json({ demo, registration: Boolean(process.env.REGISTRATION_OPEN === 'true'), email: emailConfigured() }))
authRoutes.post('/login', authLimit, async (req, res) => {
  const { email, password } = z.object({ email: emailSchema, password: z.string().min(1).max(150) }).parse(req.body)
  const user = await User.findOne({ email }).select('+password')
  dummyPassword ||= await bcrypt.hash(randomBytes(24).toString('hex'), 12)
  const valid = await bcrypt.compare(password, user?.password || dummyPassword)
  if (!user || !valid || !user.active || !await Branch.exists({ _id: user.branch, active: true })) {
    if (user) await AuditLog.create({ branch: user.branch, actor: user._id, action: 'login.failed' })
    throw new HttpError(401, 'Email or password is incorrect.')
  }
  await Promise.all([
    User.updateOne({ _id: user._id }, { lastLogin: new Date() }),
    AuditLog.create({ branch: user.branch, actor: user._id, action: 'login.succeeded' }),
  ])
  await newSession(req, res, user)
})
authRoutes.post('/demo', authLimit, async (req, res) => {
  if (!demo) throw new HttpError(404, 'Demo is disabled.')
  const { role } = z.object({ role: z.enum(roles).default('branchAdmin') }).parse(req.body || {})
  const user = await User.findOne({ email: role.toLowerCase() + '@demo.eduhub.test', active: true })
  if (!user) throw new HttpError(503, 'Demo records are still being prepared.')
  await newSession(req, res, user)
})
authRoutes.post('/register', authLimit, async (req, res) => {
  if (process.env.REGISTRATION_OPEN !== 'true') throw new HttpError(403, 'Contact admissions to create an account.')
  const input = z.object({ name: z.string().trim().min(2).max(120), email: emailSchema, password: passwordSchema }).parse(req.body)
  const branch = await Branch.findOne({ code: process.env.REGISTRATION_BRANCH || 'GNR', active: true })
  if (!branch) throw new HttpError(503, 'Registration is currently unavailable.')
  const user = await User.create({ ...input, password: await bcrypt.hash(input.password, 12), branch: branch._id, role: 'student', code: accountCode('student'), admissionDate: new Date() })
  await newSession(req, res, user)
})
authRoutes.post('/refresh', async (req, res) => {
  const [sid, token] = refreshParts(req)
  if (!sid) throw new HttpError(401, 'Your session has expired.')
  const nextToken = randomBytes(32).toString('base64url')
  const session = await Session.findOneAndUpdate({ _id: sid, hash: hash(token), expires: { $gt: new Date() } }, { hash: hash(nextToken) }, { returnDocument: 'after' })
  if (!session) throw new HttpError(401, 'Your session has expired.')
  const user = await User.findOne({ _id: session.user, active: true })
  if (!user || !await Branch.exists({ _id: user.branch, active: true })) { clear(res); throw new HttpError(401, 'Your account is inactive.') }
  setCookies(res, user, session, nextToken)
  res.json(publicUser(user))
})
authRoutes.post('/logout', async (req, res) => {
  const [sid, token] = refreshParts(req)
  if (sid) await Session.deleteOne({ _id: sid, hash: hash(token) })
  clear(res)
  res.sendStatus(204)
})
authRoutes.get('/me', authenticate, async (req, res) => {
  const branch = await Branch.findById(req.branch).select('name city code').lean()
  res.json({ ...publicUser(req.user), branchInfo: branch })
})
authRoutes.get('/sessions', authenticate, async (req, res) => {
  const sessions = await Session.find({ user: req.user._id, expires: { $gt: new Date() } }).select('agent createdAt expires').sort({ createdAt: -1 }).limit(50).lean()
  res.json(sessions.map(session => ({ ...session, current: String(session._id) === req.session })))
})
authRoutes.delete('/sessions/:id', authenticate, async (req, res) => {
  if (!objectId(req.params.id)) throw new HttpError(400, 'Invalid session.')
  await Session.deleteOne({ _id: req.params.id, user: req.user._id })
  if (req.params.id === req.session) clear(res)
  res.sendStatus(204)
})
authRoutes.post('/forgot', authLimit, async (req, res) => {
  const { email } = z.object({ email: emailSchema }).parse(req.body)
  if (!emailConfigured()) throw new HttpError(503, 'Email recovery is disabled. Contact your branch administrator.')
  const user = await User.findOne({ email, active: true })
  if (user) {
    const token = randomBytes(32).toString('base64url')
    await User.updateOne({ _id: user._id }, { resetHash: hash(token), resetExpires: new Date(Date.now() + 30 * 60 * 1000) })
    const link = new URL('/reset-password', origins[0])
    link.hash = token
    await nodemailer.createTransport(process.env.SMTP_URL).sendMail({ from: process.env.MAIL_FROM, to: email, subject: 'Reset your EduHub password', text: 'Reset your password within 30 minutes: ' + link.href })
  }
  res.sendStatus(204)
})
authRoutes.post('/reset', authLimit, async (req, res) => {
  const { token, password } = z.object({ token: z.string().regex(/^[\w-]{43}$/), password: passwordSchema }).parse(req.body)
  const updated = await User.findOneAndUpdate({ resetHash: hash(token), resetExpires: { $gt: new Date() }, active: true }, { $set: { password: await bcrypt.hash(password, 12) }, $unset: { resetHash: 1, resetExpires: 1 } })
  if (!updated) throw new HttpError(400, 'This reset link is invalid or has expired.')
  await Session.deleteMany({ user: updated._id })
  clear(res)
  res.sendStatus(204)
})
export const accountCode = role => (role === 'student' ? 'STU' : 'STF') + '-' + new Date().getFullYear() + '-' + randomBytes(5).toString('hex').toUpperCase()

