import { Router } from 'express'
import { z } from 'zod'
import { academic, HttpError } from './config.mjs'
import { allow, audit } from './auth.mjs'
import { inList, pagination, requireBatch, requireRecord, scopeFor } from './access.mjs'
import { Attendance, AttendanceDay, AuditLog, Batch, Enrollment, Settings, User, dayInIndia } from './models.mjs'
import { day, id, note, text } from './resources.mjs'
import { spreadsheetRows, spreadsheetUpload } from './spreadsheets.mjs'

export const attendanceRoutes = Router()
export const attendanceStatus = z.enum(['present','absent','late','leave'])
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)
const inputs = z.object({
  batch: id.optional(), student: id.optional(), course: id.optional(), day: day.optional(),
  month: month.optional(), from: day.optional(), to: day.optional(),
})
const shiftDay = (value, days) => new Date(Date.parse(value + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10)
const monthEnd = value => {
  const next = new Date(value + '-01T00:00:00Z')
  next.setUTCMonth(next.getUTCMonth() + 1)
  return shiftDay(next.toISOString().slice(0, 10), -1)
}
function dateRange(input) {
  if (input.day) return input.day
  if (input.from || input.to) {
    if (!input.from || !input.to || input.from > input.to) throw new HttpError(400, 'Enter a valid attendance date range.')
    return { $gte: input.from, $lte: input.to }
  }
  if (input.month) return { $gte: input.month + '-01', $lte: monthEnd(input.month) }
}
export async function attendanceFilter(req) {
  const input = inputs.parse(req.query)
  const { batches } = await scopeFor(req)
  const filter = { branch: req.branch }
  if (req.user.role === 'student') filter.student = req.user._id
  if (req.user.role === 'faculty') filter.batch = inList(batches)
  for (const key of ['batch', 'student', 'course']) {
    if (input[key]) (filter.$and ||= []).push({ [key]: input[key] })
  }
  const period = dateRange(input)
  if (period) filter.day = period
  return filter
}

const read = allow(...academic, 'student')
const write = allow(...academic)

attendanceRoutes.get('/attendance', read, async (req, res) => {
  const filter = await attendanceFilter(req)
  const { page, limit, skip } = pagination(req.query)
  const cast = Attendance.find(filter)
  cast.cast()
  const [items, statuses, settings] = await Promise.all([
    Attendance.find(filter).sort({ day: -1, updatedAt: -1, _id: -1 }).skip(skip).limit(limit).populate('student','name code').populate('batch','title').lean(),
    Attendance.aggregate([{ $match: cast.getFilter() }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    Settings.findOne({ branch: req.branch }).select('attendanceAlert').lean(),
  ])
  const counts = Object.fromEntries(statuses.map(row => [row._id, row.count]))
  const total = statuses.reduce((sum, row) => sum + row.count, 0)
  const meetings = (counts.present || 0) + (counts.late || 0) + (counts.absent || 0)
  const percentage = meetings ? Math.round(100 * ((counts.present || 0) + (counts.late || 0)) / meetings) : null
  res.json({ items, total, page, limit, counts, percentage, threshold: settings?.attendanceAlert ?? 75 })
})

async function registerPeople(req, batch, filter) {
  const branch = req.branch
  const who = req.user.role === 'student' ? { student: req.user._id } : {}
  const [enrolled, marked] = await Promise.all([
    Enrollment.distinct('student', { branch, batch, ...who, status: { $in: ['active','completed'] } }),
    Attendance.distinct('student', { branch, batch, ...who, day: filter }),
  ])
  return { branch, role: 'student', _id: inList([...enrolled, ...marked]) }
}

attendanceRoutes.get('/attendance/register/:batch', read, async (req, res) => {
  const { batches } = await scopeFor(req)
  const restricted = ['student','faculty'].includes(req.user.role)
  const batch = await requireRecord(Batch, req, req.params.batch, restricted ? { $and: [{ _id: inList(batches) }] } : {})
  const input = inputs.parse(req.query)
  const period = dateRange(input) || dateRange({ month: dayInIndia().slice(0, 7) })
  const start = typeof period === 'string' ? period : period.$gte
  const end = typeof period === 'string' ? period : period.$lte
  if (Date.parse(end) - Date.parse(start) >= 31 * 86400000) throw new HttpError(400, 'A register can cover at most 31 days.')
  const { page, limit, skip } = pagination(req.query)
  const people = await registerPeople(req, batch._id, period)
  const personFilter = input.student ? { $and: [people, { _id: input.student }] } : people
  const base = { branch: req.branch, batch: batch._id, day: period }
  const [students, total, exceptions] = await Promise.all([
    User.find(personFilter).select('name code').sort({ name: 1, _id: 1 }).skip(skip).limit(limit).lean(),
    User.countDocuments(personFilter),
    AttendanceDay.find(base).select('day status note').lean(),
  ])
  const marks = await Attendance.find({ ...base, student: inList(students.map(student => student._id)) }).select('student day status note').lean()
  const calendar = new Map(exceptions.map(row => [row.day, row]))
  const days = []
  for (let current = start; current <= end; current = shiftDay(current, 1)) {
    days.push({ day: current, sunday: new Date(current + 'T00:00:00Z').getUTCDay() === 0,
      status: calendar.get(current)?.status, note: calendar.get(current)?.note })
  }
  res.json({ students, marks, days, total, page, limit })
})

attendanceRoutes.get('/attendance/roster/:batch', write, async (req, res) => {
  const batch = await requireBatch(req, req.params.batch)
  const selected = day.parse(req.query.day || dayInIndia())
  const filter = { branch: req.branch, batch: batch._id, day: selected }
  const [enrollments, marked] = await Promise.all([
    Enrollment.find({ branch: req.branch, batch: batch._id, status: 'active' }).select('student').lean(),
    Attendance.find(filter).select('student status note').lean(),
  ])
  const byStudent = new Map(marked.map(row => [String(row.student), row]))
  const enrolled = new Set(enrollments.map(row => String(row.student)))
  const people = await User.find({
    branch: req.branch, role: 'student',
    $or: [{ _id: inList([...enrolled]), active: true }, { _id: inList([...byStudent.keys()]) }],
  }).select('name code').sort({ name: 1, _id: 1 }).lean()
  res.json(people.map(student => ({
    ...student, status: byStudent.get(String(student._id))?.status ?? '', note: byStudent.get(String(student._id))?.note ?? '',
  })))
})

const lockedBatch = async (req, batch, session) => {
  const filter = { _id: batch._id, branch: req.branch, ...(req.user.role === 'faculty' ? { faculty: req.user._id } : {}) }
  const locked = await Batch.findOneAndUpdate(filter, { $inc: { attendanceRevision: 1 } }, { session, timestamps: false })
  if (!locked) throw new HttpError(404, 'Batch not found.')
  return locked
}

async function saveMarks(req, batch, selected, rows, importing = false) {
  if (selected > dayInIndia()) throw new HttpError(400, 'Attendance cannot be marked for a future date.')
  const students = rows.map(row => row.student)
  if (new Set(students).size !== students.length) throw new HttpError(400, 'Student attendance must appear only once per day.')
  return Attendance.db.transaction(async session => {
    const current = await lockedBatch(req, batch, session)
    const filter = { branch: req.branch, batch: current._id, day: selected }
    if (await AttendanceDay.exists(filter).session(session)) throw new HttpError(409, 'This day is a holiday or cancelled.')
    const existing = await Attendance.find({ ...filter, student: inList(students) }).session(session).select('student status note').lean()
    const before = new Map(existing.map(row => [String(row.student), row]))
    if (importing && existing.length) throw new HttpError(409, 'Marks changed after validation. Preview the file again.')
    const newStudents = students.filter(student => !before.has(student))
    if (newStudents.length) {
      const active = await User.distinct('_id', { branch: req.branch, role: 'student', active: true, _id: inList(newStudents) }).session(session)
      const enrolled = await Enrollment.countDocuments({ branch: req.branch, batch: current._id, student: inList(active), status: 'active' }).session(session)
      if (enrolled !== newStudents.length) throw new HttpError(400, 'New marks require an active student enrollment in this batch.')
    }
    const changes = rows.map(row => ({ ...row, note: row.note ?? before.get(row.student)?.note ?? '' }))
      .filter(row => row.status !== before.get(row.student)?.status || row.note !== (before.get(row.student)?.note ?? ''))
    if (changes.length) {
      await Attendance.bulkWrite(changes.map(row => {
        const existing = before.get(row.student)
        return { updateOne: {
          filter: { ...filter, student: row.student },
          update: {
            $set: { status: row.status, note: row.note },
            $setOnInsert: { course: current.course, faculty: current.faculty },
          },
          upsert: !existing,
        } }
      }), { session })
      await AuditLog.create([{
        branch: req.branch, actor: req.user._id, action: 'attendance.saved', target: String(batch._id),
        detail: { day: selected, before: changes.flatMap(row => before.get(row.student) || []), after: changes, source: importing ? 'import' : 'register' },
      }], { session })
    }
    return changes.length
  })
}

attendanceRoutes.put('/attendance/roster/:batch', write, async (req, res) => {
  const batch = await requireBatch(req, req.params.batch)
  const input = z.strictObject({
    day, rows: z.array(z.strictObject({ student: id.transform(value => value.toLowerCase()), status: attendanceStatus, note: note(300).optional() })).min(1).max(1000),
  }).parse(req.body)
  res.json({ saved: await saveMarks(req, batch, input.day, input.rows) })
})

attendanceRoutes.put('/attendance/register/:batch/day', write, async (req, res) => {
  const batch = await requireBatch(req, req.params.batch)
  const input = z.strictObject({ day, status: z.enum(['class','holiday','cancelled']), note: note(300).optional() }).parse(req.body)
  await Attendance.db.transaction(async session => {
    await lockedBatch(req, batch, session)
    const filter = { branch: req.branch, batch: batch._id, day: input.day }
    const before = await AttendanceDay.findOne(filter).session(session).lean()
    if (input.status === 'class') {
      if (!before) return
      await AttendanceDay.deleteOne(filter).session(session)
    } else {
      if (await Attendance.exists(filter).session(session)) throw new HttpError(409, 'This date has attendance marks. Its calendar status cannot be changed.')
      await AttendanceDay.updateOne(filter, { $set: { status: input.status, note: input.note || '' } }, { session, upsert: true, runValidators: true })
    }
    await AuditLog.create([{ branch: req.branch, actor: req.user._id, action: 'attendance.day.updated', target: String(batch._id),
      detail: { before: before?.status || 'class', ...input } }], { session })
  })
  res.sendStatus(204)
})

attendanceRoutes.get('/attendance/history/:batch', write, async (req, res) => {
  const batch = await requireBatch(req, req.params.batch)
  const selected = day.parse(req.query.day)
  const filter = { branch: req.branch, target: String(batch._id), action: { $in: ['attendance.saved', 'attendance.day.updated'] }, 'detail.day': selected }
  const { page, limit, skip } = pagination(req.query)
  const [items, total] = await Promise.all([
    AuditLog.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).populate('actor', 'name').lean(),
    AuditLog.countDocuments(filter),
  ])
  res.json({ items, total, page, limit })
})

attendanceRoutes.post('/attendance/import/:batch', write, spreadsheetUpload, async (req, res) => {
  const batch = await requireBatch(req, req.params.batch)
  const options = z.strictObject({ preview: z.enum(['true','false']) }).parse(req.body)
  const source = await spreadsheetRows(req.file, { required: ['code','day','status'], optional: ['note'], limit: 250 })
  const schema = z.object({ code: text(40), day, status: attendanceStatus, note: note(300).optional() })
  const [accounts, enrolled] = await Promise.all([
    User.find({ branch: req.branch, role: 'student', active: true, code: inList(source.map(row => row.values.code)) }).select('code').lean(),
    Enrollment.distinct('student', { branch: req.branch, batch: batch._id, status: 'active' }),
  ])
  const byCode = new Map(accounts.map(account => [account.code, String(account._id)]))
  const active = new Set(enrolled.map(String))
  const dates = [...new Set(source.map(row => row.values.day).filter(value => day.safeParse(value).success))]
  const filter = { branch: req.branch, batch: batch._id, day: inList(dates) }
  const [marks, exceptions] = await Promise.all([
    Attendance.find({ ...filter, student: inList(accounts.map(account => account._id)) }).select('student day status note').lean(),
    AttendanceDay.distinct('day', filter),
  ])
  const blocked = new Set(exceptions)
  const stored = new Map(marks.map(row => [row.day + '/' + row.student, row]))
  const seen = new Set()
  const ready = new Map()
  const today = dayInIndia()
  const preview = source.map(({ row, values }) => {
    const parsed = schema.safeParse({ ...values, status: values.status.toLowerCase() })
    const entry = { row, code: values.code.slice(0, 40), day: values.day.slice(0, 10), status: values.status.slice(0, 12) }
    if (!values.status) return { ...entry, error: 'Blank status. Row skipped.' }
    if (!parsed.success) return { ...entry, error: 'Check the student code, date, status or note.' }
    const { code, day: selected, status, note } = parsed.data
    const student = byCode.get(code)
    if (!active.has(student)) return { ...entry, error: 'No active enrollment for this student code.' }
    const key = selected + '/' + student
    if (seen.has(key)) return { ...entry, error: 'Duplicate student and date in the spreadsheet.' }
    seen.add(key)
    if (selected > today) return { ...entry, error: 'Attendance date is in the future.' }
    if (blocked.has(selected)) return { ...entry, error: 'This date is a holiday or cancelled.' }
    const mark = stored.get(key)
    if (mark) return { ...entry, error: mark.status === status && (note === undefined || mark.note === note)
      ? 'Already recorded.' : 'Conflicts with an existing mark. Review it in the register.' }
    if (!ready.has(selected)) ready.set(selected, [])
    ready.get(selected).push({ student, status, note, row })
    return entry
  })
  if (options.preview === 'true') return res.json({ rows: preview, ready: preview.filter(row => !row.error).length })
  let imported = 0
  const errors = preview.filter(row => row.error).map(({ row, error }) => ({ row, error }))
  for (const [selected, rows] of ready) {
    try {
      imported += await saveMarks(req, batch, selected, rows.map(({ row, ...mark }) => mark), true)
    } catch (error) {
      if (!(error instanceof HttpError)) throw error
      errors.push(...rows.map(({ row }) => ({ row, error: error.message })))
    }
  }
  errors.sort((a,b) => a.row - b.row)
  await audit(req, 'attendance.imported', batch._id, { imported, errors })
  res.json({ imported, errors })
})
