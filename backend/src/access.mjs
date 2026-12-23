import { admins, HttpError } from './config.mjs'
import { Batch, Enrollment, objectId } from './models.mjs'

export const inList = ids => ({ $in: ids })
export const scopeFor = async req => {
  if (req.scope) return req.scope
  const { role, _id } = req.user
  const batches = role === 'faculty' ? await Batch.find({ branch: req.branch, faculty: _id }).select('course').lean() : []
  const enrollment = role === 'student' ? await Enrollment.find({ branch: req.branch, student: _id, status: { $in: ['active','completed'] } }).select('batch course status').lean() : []
  const students = role === 'faculty' ? await Enrollment.distinct('student', { branch: req.branch, batch: inList(batches.map(batch => batch._id)), status: { $ne: 'withdrawn' } }) : []
  req.scope = {
    batches: role === 'student' ? enrollment.map(row => row.batch) : batches.map(row => row._id),
    courses: role === 'student' ? enrollment.map(row => row.course) : batches.map(row => row.course),
    students,
    enrollment,
  }
  return req.scope
}
export const requireRecord = async (Model, req, id, extra = {}) => {
  if (!objectId(id)) throw new HttpError(400, 'Invalid record ID.')
  const doc = await Model.findOne({ branch: req.branch, _id: id, ...extra })
  if (!doc) throw new HttpError(404, 'Record not found.')
  return doc
}
export const requireBatch = async (req, id) => requireRecord(Batch, req, id, req.user.role === 'faculty' ? { faculty: req.user._id } : {})
export const canManage = req => admins.includes(req.user.role)
export const escapeRegex = term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
export const pagination = query => {
  const page = Math.min(1000, Math.max(1, Math.floor(Number(query.page) || 1)))
  const limit = Math.min(100, Math.max(1, Math.floor(Number(query.limit) || 20)))
  return { page, limit, skip: (page - 1) * limit }
}

