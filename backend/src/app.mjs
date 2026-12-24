import express from 'express'
import mongoose from 'mongoose'
import helmet from 'helmet'
import cors from 'cors'
import cookieParser from 'cookie-parser'
import { rateLimit } from 'express-rate-limit'
import { ZodError } from 'zod'
import { origins, production, HttpError } from './config.mjs'
import { authenticate, authRoutes } from './auth.mjs'
import { accountRoutes, branchRoutes, resourceRoutes } from './resources.mjs'
import { academicsRoutes } from './academics.mjs'
import { attendanceRoutes } from './attendance.mjs'
import { assessmentRoutes } from './assessment.mjs'
import { dashboardRoutes } from './dashboard.mjs'
import { operationRoutes, publicRoutes } from './operations.mjs'
import { reportRoutes } from './reports.mjs'
import { labRoutes } from './labs.mjs'
import { fileRoutes } from './files.mjs'
import { achievementRoutes } from './achievements.mjs'
import { assistantRoutes } from './assistant.mjs'

export function createApp() {
  const app = express()
  const proxyHops = Number(process.env.TRUST_PROXY || 0)
  if (proxyHops) app.set('trust proxy', proxyHops)
  app.disable('x-powered-by')
  app.use(helmet({ strictTransportSecurity: production ? undefined : false }))
  app.use(cors({ origin: (origin, callback) => callback(null, Boolean(origin && origins.includes(origin))), credentials: true }))
  app.use('/api', rateLimit({ limit: 500, windowMs: 60_000, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many requests. Try again shortly.' } }))
  app.use('/api', (req,res,next) => {
    res.set('Cache-Control','no-store')
    const origin = req.get('origin')
    const write = !['GET','HEAD','OPTIONS'].includes(req.method)
    if (write && ((origin && !origins.includes(origin)) || req.get('x-eduhub-request') !== '1')) throw new HttpError(403,'Request origin could not be verified.')
    next()
  })
  app.use(express.json({ limit: '1mb' }), cookieParser())
  app.get('/api/health', async (req,res) => {
    if (mongoose.connection.readyState !== 1) return res.status(503).json({ status:'unavailable' })
    await mongoose.connection.db.command({ ping:1 })
    res.json({ status:'ok' })
  })
  app.use('/api/auth', authRoutes)
  app.use('/api/public', publicRoutes)
  app.use('/api', authenticate)
  app.use('/api/dashboard', dashboardRoutes)
  app.use('/api/accounts', accountRoutes)
  app.use('/api/branches', branchRoutes)
  app.use('/api/records', resourceRoutes)
  app.use('/api/reports', reportRoutes)
  app.use('/api/labs', labRoutes)
  app.use('/api/files', fileRoutes)
  app.use('/api/achievements',achievementRoutes)
  app.use('/api/assistant',assistantRoutes)
  app.use('/api', academicsRoutes, attendanceRoutes, assessmentRoutes, operationRoutes)
  app.use((req,res) => res.status(404).json({ error:'This endpoint does not exist.' }))
  app.use((err,req,res,next) => {
    if (res.headersSent) return next(err)
    if (err instanceof ZodError) return res.status(400).json({ error:'Check the submitted values.', issues:err.issues.map(issue=>({ field:issue.path.join('.'), message:issue.message })) })
    if (err.code === 11000) return res.status(409).json({ error:'A record with these unique details already exists.' })
    if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({error:'This file exceeds the upload size limit.'})
    if (err.name === 'MulterError') return res.status(400).json({error:'The upload contains unexpected or oversized fields.'})
    if (err instanceof mongoose.Error.ValidationError || err instanceof mongoose.Error.CastError) return res.status(400).json({ error:'A field contains an invalid value.' })
    if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error:err instanceof HttpError ? err.message : 'The request could not be read.' })
    if (err instanceof HttpError) return res.status(err.status).json({ error:err.message })
    console.error(err)
    res.status(500).json({ error:'An unexpected error occurred. Try again shortly.' })
  })
  return app
}

