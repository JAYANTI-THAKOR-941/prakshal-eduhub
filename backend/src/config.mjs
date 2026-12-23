import 'dotenv/config'
import { existsSync } from 'node:fs'
import { config as dotenv } from 'dotenv'
import { fileURLToPath } from 'node:url'

const rootEnv = fileURLToPath(new URL('../../.env', import.meta.url))
if (existsSync(rootEnv)) dotenv({ path: rootEnv, quiet: true })
export const production = process.env.NODE_ENV === 'production'
export const demo = !production && process.env.EDUHUB_DEMO === 'true'
export const origins = (process.env.APP_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173').split(',').map(v => v.trim()).filter(Boolean)
export const roles = ['superAdmin', 'branchAdmin', 'faculty', 'student', 'accountant', 'counsellor']
export const admins = ['superAdmin', 'branchAdmin']
export const academic = [...admins, 'faculty']
export const finance = [...admins, 'accountant']
export const admissions = [...admins, 'counsellor']

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status }
}

