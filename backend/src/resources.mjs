import { Router } from 'express'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import { academic, admissions, admins, finance, HttpError, roles } from './config.mjs'
import * as M from './models.mjs'
import { accountCode, allow, audit, emailSchema, passwordSchema, publicUser } from './auth.mjs'
import { escapeRegex, inList, pagination, requireRecord, scopeFor } from './access.mjs'
import { sendWelcomeEmail } from './mail.mjs'

export const id = z.string().refine(M.objectId, 'Select a valid record')
export const text = (max = 150) => z.string().trim().min(1).max(max)
export const note = (max = 3000) => z.string().trim().max(max)
const amount = z.number().finite().min(0).max(1e8)
const int = (max, min = 0) => z.number().int().min(min).max(max)
export const date = z.string().refine(value => !Number.isNaN(Date.parse(value)), 'Enter a valid date').transform(value => new Date(value))
export const day = z.iso.date()
export const url = z.url({ protocol: /^https?$/ }).max(2048).optional().or(z.literal(''))
export const fileUrl = url.or(z.string().regex(/^\/api\/files\/[a-f\d]{24}$/i))
const published = z.enum(['draft','published','archived'])
const curriculumParents = {
  Subject: [null], Module: [null,'Subject'], Chapter: ['Module'], Topic: ['Chapter'], Lesson: ['Topic'],
  Practical: ['Topic','Lesson'], Assessment: ['Practical','Topic','Chapter'],
  Assignment: ['Practical','Topic','Chapter'], Quiz: ['Assignment','Chapter','Topic','Assessment'],
}
const curriculumTypes = Object.keys(curriculumParents)
const everyone = [...roles]
const r = (model, fields, searches, write, read = write, refs = {}, populate = []) => ({ model, schema: z.strictObject(fields), searches, write, read, refs, populate })
const records = {
  courses: r(M.Course, { title: text(), code: text(28), category: note(100), description: note(), hours: int(10000, 1), fee: amount, status: published }, ['title','code','category'], admins, everyone),
  curriculum: r(M.Curriculum, { course: id, parent: id.nullish(), type: z.enum(curriculumTypes), title: text(), order: int(100000), minutes: int(6000), body: note(80000), videoUrl: url, materialUrl: fileUrl, status: published }, ['title','body'], academic, [...academic,'student'], { course: M.Course, parent: M.Curriculum }),
  batches: r(M.Batch, { title: text(), code: text(40), course: id, faculty: id, start: date, end: date, timing: note(100), classroom: note(100), capacity: int(1000,1).nullable().optional(), status: z.enum(['active','upcoming','completed','archived']) }, ['title','code','classroom'], admins, everyone, { course: M.Course, faculty: [M.User,'faculty'] }, ['course','faculty']),
  enrollments: r(M.Enrollment, { student: id, batch: id, course: id, date: date.optional(), status: z.enum(['active','completed','withdrawn']) }, [], admissions, everyone, { student: [M.User,'student'], batch: M.Batch, course: M.Course }, ['student','course','batch']),
  lectures: r(M.Lecture, { batch: id, day, chapter: note(150), title: text(), practical: note(200), minutes: int(720,1), notes: note(), nextTopic: note(150) }, ['title','chapter','practical'], academic, [...academic,'student'], { batch: M.Batch }, ['course','batch','faculty']),
  timetable: r(M.Schedule, { batch:id,title:text(),starts:date,closes:date,classroom:note(100) }, ['title','classroom'], academic,[...academic,'student'],{batch:M.Batch},['course','batch','faculty']),
  assignments: r(M.Assignment, { course: id, batch: id.nullish(), title: text(), instructions: note(10000), due: date, maximum: int(10000,1), materialUrl: fileUrl, allowResubmission: z.boolean(), status: published }, ['title'], academic, [...academic,'student'], { course: M.Course, batch: M.Batch }, ['course','batch','faculty']),
  questions: r(M.Question, { course: id, prompt: text(3000), kind: z.enum(['single','boolean','multiple','blank','short','practical','coding']), options: z.array(text(300)).max(20), answer: z.array(text(300)).max(20), points: int(1000,1) }, ['prompt'], academic, academic, { course: M.Course }),
  exams: r(M.Exam, { course: id, batch: id, title: text(), description: note(4500), starts: date, closes: date, duration: int(480,1), questions: z.array(id).min(1).max(100), negative: int(1000), randomize: z.boolean(), status: z.enum(['draft','published','results','archived']) }, ['title'], academic, [...academic,'student'], { course: M.Course, batch: M.Batch }, ['course','batch','faculty']),
  internships: r(M.Internship, { title: text(), mentor: id, course: id, batch: id, hours: int(1200,1), description: note(6000), status: z.enum(['active','completed','archived']) }, ['title'], admins, [...academic,'student'], { mentor: [M.User,'faculty'], course: M.Course, batch: M.Batch }, ['batch','mentor','course']),
  fees: r(M.Fee, { student: id, course: id, title: text(), amount: amount.min(1), discount: amount, due: date }, ['title'], finance, [...finance,'student'], { student: [M.User,'student'], course: M.Course }, ['student','course']),
  certificates: r(M.Certificate, {}, ['title','code','holder'], [], [...academic,'student'], {}, ['student','course']),
  announcements: r(M.Announcement, { batch: id.nullish(), title: text(), body: text(10000), priority: z.enum(['normal','important']) }, ['title','body'], academic, everyone, { batch: M.Batch }, ['batch','author']),
  competitions: r(M.Competition, { title: text(), category: note(70), description: note(6000), starts: date, duration: int(600,1), rounds: int(20,1) }, ['title','category'], academic, [...academic,'student']),
  opportunities: r(M.Opportunity, { title: text(), employer: text(), location: note(150), kind: z.enum(['job','internship']), description: note(6000), url, closes: date.optional() }, ['title','employer'], admissions, [...admissions,'student']),
  placements: r(M.Placement,{student:id,opportunity:id,date,status:z.enum(['applied','interview','placed','declined']),feedback:note()},['feedback'],admissions,[...admissions,'student'],{student:[M.User,'student'],opportunity:M.Opportunity},['student','opportunity']),
  'audit-logs': r(M.AuditLog, {}, ['action','target'], [], admins, {}, ['actor']),
}
export const recordRules = records

export async function visible(req, name) {
  const { role, _id } = req.user
  const { batches, courses } = await scopeFor(req)
  const scope = { branch: req.branch }
  if (role === 'student') {
    const filters = {
      courses: { _id: inList(courses), status: 'published' },
      curriculum: { course: inList(courses), status: 'published' },
      batches: { _id: inList(batches) },
      enrollments: { student: _id },
      lectures: { batch: inList(batches) },
      timetable: { batch: inList(batches) },
      assignments: { status: 'published', $or: [{ batch: inList(batches) }, { batch: null, course: inList(courses) }] },
      exams: { status: inList(['published','results']), batch: inList(batches) },
      internships: { batch: inList(batches) },
      fees: { student: _id },
      certificates: { student: _id, revoked: false },
      placements: { student: _id },
      announcements: { batch: inList([null, ...batches]) },
    }
    return { ...scope, ...filters[name] }
  }
  if (role === 'faculty') {
    const filters = {
      courses: { _id: inList(courses) },
      curriculum: { course: inList(courses) },
      batches: { _id: inList(batches) },
      enrollments: { batch: inList(batches) },
      lectures: { batch: inList(batches) },
      timetable: { batch: inList(batches) },
      assignments: { $or: [{ batch: inList(batches) }, { batch: null, course: inList(courses) }] },
      exams: { batch: inList(batches) },
      questions: { course: inList(courses) },
      internships: { mentor: _id },
      certificates: { _id: null },
      announcements: { batch: inList([null, ...batches]) },
    }
    return { ...scope, ...filters[name] }
  }
  if (['accountant','counsellor'].includes(role) && name === 'announcements') return { ...scope, batch: null }
  return scope
}

const populate = (query, config) => {
  for (const path of config.populate) {
    const select = ['student','faculty','mentor','author','actor'].includes(path) ? 'name code' : 'title code status'
    query.populate(path, select)
  }
  return query
}
const output = (req, name, row) => {
  if (req.user.role === 'student' && name === 'exams') {
    const { questions, ...safe } = row
    return safe
  }
  return row
}
const validate = async (req, name, config, value, current) => {
  const next = { ...current?.toObject(), ...value }
  const { role, _id } = req.user
  const scoped = await scopeFor(req)
  const matches = await Promise.all(Object.entries(config.refs).map(async ([key, descriptor]) => {
    if (!next[key]) return [key, null]
    const [model, userRole] = Array.isArray(descriptor) ? descriptor : [descriptor]
    const relation = await requireRecord(model, req, String(next[key]), userRole ? { role: userRole } : {})
    return [key, relation]
  }))
  const refs = Object.fromEntries(matches)
  if (value.materialUrl?.startsWith('/api/files/')) await requireRecord(M.Attachment,req,value.materialUrl.split('/').at(-1),{owner:_id})
  if (role === 'faculty') {
    if (refs.batch && !scoped.batches.some(batch => String(batch) === String(refs.batch._id))) throw new HttpError(403, 'This batch is not assigned to you.')
    if (refs.course && !scoped.courses.some(course => String(course) === String(refs.course._id))) throw new HttpError(403, 'This course is not assigned to you.')
    if (name === 'announcements' && !refs.batch) throw new HttpError(403, 'Choose one of your assigned batches.')
    if (current?.faculty && ['assignments','exams','questions'].includes(name) && String(current.faculty) !== String(_id)) throw new HttpError(403, 'Only the author can edit this record.')
    if (name === 'announcements' && current?.author && String(current.author) !== String(_id)) throw new HttpError(403, 'Only the author can edit this announcement.')
  }
  if (refs.batch && refs.course && String(refs.batch.course) !== String(refs.course._id)) throw new HttpError(400, 'The course does not match the batch.')
  if (name === 'batches') {
    if (next.end < next.start) throw new HttpError(400, 'Batch end must follow its start.')
    if (current && String(current.course) !== String(next.course)) throw new HttpError(409, 'Create a new batch to change its course.')
  }
  if (name === 'curriculum') {
    if (current && (String(current.course) !== String(next.course) || next.type !== current.type)) throw new HttpError(409, 'Course and level cannot be changed after creation.')
    const fittingParent = curriculumParents[next.type].includes(refs.parent?.type ?? null)
    if (!fittingParent || (refs.parent && String(refs.parent.course) !== String(next.course))) {
      throw new HttpError(400, 'Choose a compatible parent from the same course.')
    }
  }
  if (name === 'fees' && next.discount >= next.amount) throw new HttpError(400, 'A discount must be smaller than the fee amount.')
  if (name === 'fees' && current && ['amount','discount','student','course'].some(key => key in value && String(current[key]) !== String(value[key]))) throw new HttpError(409, 'Financial amounts and ownership are fixed after creating a fee.')
  if (name === 'lectures') Object.assign(value, { course: refs.batch.course, faculty: current?.faculty || (role === 'faculty' ? _id : refs.batch.faculty) })
  if(name==='timetable'){
    if(next.starts>=next.closes)throw new HttpError(400,'The class must end after it starts.')
    if(next.closes-next.starts>12*60*60*1000)throw new HttpError(400,'A scheduled class may last up to 12 hours.')
    const conflicts={$or:[{batch:refs.batch._id},{faculty:refs.batch.faculty},...(next.classroom?[{classroom:next.classroom}]:[])]}
    if(await M.Schedule.exists({branch:req.branch,starts:{$lt:next.closes},closes:{$gt:next.starts},...(current?{_id:{$ne:current._id}}:{}),...conflicts}))throw new HttpError(409,'That batch, faculty member or room already has a class at this time.')
    Object.assign(value,{course:refs.batch.course,faculty:refs.batch.faculty})
  }
  if (!current && ['questions','assignments','exams'].includes(name)) value.faculty = _id
  if (!current && name === 'announcements') value.author = _id
  if (name === 'questions') {
    const objective = ['single','boolean','multiple','blank'].includes(next.kind)
    if (new Set(next.options).size !== next.options.length || new Set(next.answer).size !== next.answer.length) throw new HttpError(400, 'Options and answers must be unique.')
    if (objective && !next.answer.length) throw new HttpError(400, 'Enter at least one correct answer.')
    if (['single','boolean'].includes(next.kind) && next.answer.length !== 1) throw new HttpError(400, 'Enter one correct answer.')
    if (['single','boolean','multiple'].includes(next.kind) && (next.options.length < 2 || next.answer.some(answer => !next.options.includes(answer)))) throw new HttpError(400, 'Correct choices must match the available options.')
  }
  if (name === 'exams') {
    if (next.starts >= next.closes) throw new HttpError(400, 'Exam close must follow its start.')
    if (next.status === 'results' && current?.status !== 'results') throw new HttpError(400, 'Use Publish results after evaluation.')
    if (new Set(next.questions.map(String)).size !== next.questions.length || await M.Question.countDocuments({ branch: req.branch, course: next.course, _id: inList(next.questions) }) !== next.questions.length) throw new HttpError(400, 'Select distinct questions from this course.')
    if (current && current.status !== 'draft') throw new HttpError(409, 'Published examinations are immutable.')
  }
  if (name === 'assignments' && current && ['batch','course','maximum'].some(key => key in value && String(current[key] ?? '') !== String(value[key] ?? '')) && await M.Submission.exists({ assignment: current._id })) throw new HttpError(409, 'Scope and maximum marks cannot change after submissions.')
  if (name === 'competitions' && current && current.status !== 'upcoming') throw new HttpError(409, 'A started competition cannot be edited.')
  return value
}

export const resourceRoutes = Router()
async function lockEnrollmentBatch(req, batch, session) {
  const row = await M.Batch.findOneAndUpdate({ _id: batch, branch: req.branch }, { $inc: { enrollmentRevision: 1 } },
    { session, timestamps: false })
  if (!row) throw new HttpError(404, 'Batch not found.')
  return row
}
async function checkCapacity(req, batch, session, reserve = 0, excluding) {
  if (!batch.capacity) return
  const enrolled = await M.Enrollment.countDocuments({ branch: req.branch, batch: batch._id, status: 'active',
    ...(excluding ? { _id: { $ne: excluding } } : {}) }).session(session)
  if (enrolled + reserve > batch.capacity) throw new HttpError(409, 'This change exceeds the number of available batch seats.')
}
resourceRoutes.post('/batches/:id/enroll', allow(...admissions), async (req, res) => {
  const batch = await requireRecord(M.Batch, req, req.params.id)
  const students = z.strictObject({ students: z.array(id).min(1).max(100) }).parse(req.body).students
  if (new Set(students).size !== students.length) throw new HttpError(400, 'Select each student once.')
  const added = await M.Enrollment.db.transaction(async session => {
    const current = await lockEnrollmentBatch(req, batch._id, session)
    const valid = await M.User.countDocuments({ branch: req.branch, role: 'student', active: true, _id: inList(students) }).session(session)
    if (valid !== students.length) throw new HttpError(400, 'Select active students from this branch.')
    const existing = await M.Enrollment.find({ branch: req.branch, course: current.course, student: inList(students) }).session(session).lean()
    if (existing.some(row => String(row.batch) !== String(current._id) || row.status !== 'active')) {
      throw new HttpError(409, 'Use the enrollment record to transfer or reactivate existing enrollment.')
    }
    const enrolled = new Set(existing.map(row => String(row.student)))
    const additions = students.filter(student => !enrolled.has(student))
    await checkCapacity(req, current, session, additions.length)
    if (!additions.length) return 0
    await M.Enrollment.insertMany(additions.map(student => ({
      branch: req.branch, course: current.course, batch: current._id, student, status: 'active',
    })), { session })
    await M.AuditLog.create([{ branch: req.branch, actor: req.user._id, action: 'enrollments.bulk-created',
      target: String(current._id), detail: { count: additions.length } }], { session })
    return additions.length
  })
  res.json({ added })
})
resourceRoutes.get('/curriculum/:id/history', allow(...academic), async (req, res) => {
  const item = await requireRecord(M.Curriculum, req, req.params.id, { $and: [await visible(req,'curriculum')] })
  const { page, limit, skip } = pagination(req.query)
  const filter = { branch: req.branch, item: item._id }
  const [items, total] = await Promise.all([
    M.CurriculumRevision.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).populate('editor','name').lean(),
    M.CurriculumRevision.countDocuments(filter),
  ])
  res.json({ items, total, page, limit })
})
resourceRoutes.get('/:resource', async (req, res) => {
  const config = records[req.params.resource]
  if (!config) throw new HttpError(404, 'Page not found.')
  if (!config.read.includes(req.user.role)) throw new HttpError(403, 'This page is not available for your role.')
  const filter = await visible(req, req.params.resource)
  const search = typeof req.query.search === 'string' && req.query.search.trim().slice(0,100)
  if (search && config.searches.length) filter.$and = [{ $or: config.searches.map(key => ({ [key]: { $regex: escapeRegex(search), $options: 'i' } })) }]
  if (req.query.course && config.model.schema.path('course') && M.objectId(req.query.course)) (filter.$and ||= []).push({ course: req.query.course })
  if (req.query.batch && config.model.schema.path('batch') && M.objectId(req.query.batch)) (filter.$and ||= []).push({ batch: req.query.batch })
  if (req.query.student && config.model.schema.path('student') && M.objectId(req.query.student)) (filter.$and ||= []).push({ student: req.query.student })
  if (req.query.faculty && config.model.schema.path('faculty') && M.objectId(req.query.faculty)) (filter.$and ||= []).push({ faculty: req.query.faculty })
  if (req.params.resource === 'courses' && typeof req.query.category === 'string') filter.category = req.query.category.slice(0,100)
  const { page, limit, skip } = pagination(req.query)
  const sortFields = { courses: 'title', batches: 'start', lectures: 'day', timetable: 'starts', assignments: 'due', exams: 'starts', fees: 'due', certificates: 'issued' }
  const field = sortFields[req.params.resource]
  if (field && field !== 'title' && (req.query.from || req.query.to)) {
    const { from, to } = z.object({ from: day, to: day }).parse(req.query)
    if (from >= to) throw new HttpError(400, 'Select a valid date range.')
    const low = field === 'day' ? from : new Date(from + 'T00:00:00+05:30')
    const upper = field === 'day' ? to : new Date(to + 'T00:00:00+05:30')
    if (req.params.resource === 'timetable') (filter.$and ||= []).push({ starts: { $lt: upper }, closes: { $gt: low } })
    else filter[field] = { $gte: low, $lt: upper }
  }
  const sort = req.params.resource === 'curriculum' ? { order: 1, createdAt: 1 }
    : field && ['asc','desc'].includes(req.query.sort) ? { [field]: req.query.sort === 'asc' ? 1 : -1, _id: 1 } : { createdAt: -1, _id: -1 }
  const [items, total] = await Promise.all([populate(config.model.find(filter).sort(sort).limit(limit).skip(skip), config).lean(), config.model.countDocuments(filter)])
  if (req.params.resource === 'batches' && req.user.role !== 'student' && items.length) {
    const cast = M.Enrollment.find({ branch: req.branch, batch: inList(items.map(row => row._id)), status: 'active' })
    cast.cast()
    const grouped = await M.Enrollment.aggregate([{ $match: cast.getFilter() }, { $group: { _id: '$batch', count: { $sum: 1 } } }])
    const totals = new Map(grouped.map(row => [String(row._id),row.count]))
    for (const row of items) row.enrolled = totals.get(String(row._id)) || 0
  }
  if (req.params.resource === 'internships' && req.user.role === 'student' && items.length) {
    const cast = M.InternshipLog.find({ branch: req.branch, student: req.user._id, internship: inList(items.map(row => row._id)), status: 'approved' })
    cast.cast()
    const grouped = await M.InternshipLog.aggregate([{ $match: cast.getFilter() }, { $group: { _id: '$internship', hours: { $sum: '$hours' } } }])
    const hours = new Map(grouped.map(row => [String(row._id),row.hours]))
    for (const row of items) row.approvedHours = hours.get(String(row._id)) || 0
  }
  if (req.params.resource === 'assignments' && items.length) {
    const submissionFilter = { branch: req.branch, assignment: inList(items.map(row => row._id)) }
    if (req.user.role === 'student') {
      const own = { ...submissionFilter, student: req.user._id }
      const [submissions, drafts] = await Promise.all([
        M.Submission.find(own).select('assignment status').lean(),
        M.AssignmentWork.distinct('assignment', own),
      ])
      const status = new Map(submissions.map(row => [String(row.assignment),row.status]))
      const started = new Set(drafts.map(String))
      for (const row of items) row.workStatus = status.get(String(row._id)) || (started.has(String(row._id)) ? 'inProgress' : 'todo')
    } else {
      if (req.user.role === 'faculty') {
        submissionFilter.batch = inList((await scopeFor(req)).batches)
        submissionFilter.assignment = inList(items.filter(row => String(row.faculty?._id) === String(req.user._id)).map(row => row._id))
      }
      const summaries = await M.Submission.find(submissionFilter).select('assignment status').lean()
      const grouped = Map.groupBy(summaries, row => String(row.assignment))
      for (const row of items) {
        const status = grouped.get(String(row._id)) || []
        row.awaitingReview = status.filter(mark => mark.status !== 'graded').length
        row.workStatus = row.status === 'draft' ? 'todo' : row.status === 'archived' ? 'graded'
          : status.some(mark => mark.status === 'inReview') ? 'inReview' : status.some(mark => mark.status === 'submitted') ? 'submitted' : 'inProgress'
      }
    }
  }
  res.json({ items: items.map(row => output(req, req.params.resource, row)), page, total, limit })
})
resourceRoutes.get('/:resource/:id', async (req, res) => {
  const config = records[req.params.resource]
  if (!config || !M.objectId(req.params.id)) throw new HttpError(404, 'Record not found.')
  if (!config.read.includes(req.user.role)) throw new HttpError(403, 'This page is not available for your role.')
  const row = await populate(config.model.findOne({ $and: [await visible(req, req.params.resource), { _id: req.params.id }] }), config).lean()
  if (!row) throw new HttpError(404, 'Record not found.')
  res.json(output(req, req.params.resource, row))
})
resourceRoutes.post('/:resource', async (req, res) => {
  const name = req.params.resource
  const config = records[name]
  if (!config?.write.includes(req.user.role)) throw new HttpError(403, 'You cannot create this record.')
  const values = { ...await validate(req, name, config, config.schema.parse(req.body)), branch: req.branch }
  const row = name === 'enrollments' && values.status === 'active' ? await M.Enrollment.db.transaction(async session => {
    const batch = await lockEnrollmentBatch(req, values.batch, session)
    await checkCapacity(req, batch, session, 1)
    return (await M.Enrollment.create([values], { session }))[0]
  }) : await config.model.create(values)
  await audit(req, name + '.created', row._id)
  if(name==='announcements'){
    const io=req.app.locals.io
    if(row.batch)io?.to('batch:'+row.batch).to('admins:'+req.branch).emit('notice')
    else io?.to('branch:'+req.branch).emit('notice')
  }
  res.status(201).json(row)
})
resourceRoutes.patch('/:resource/:id', async (req, res) => {
  const name = req.params.resource
  const config = records[name]
  if (!config?.write.includes(req.user.role)) throw new HttpError(403, 'You cannot edit this record.')
  if (!M.objectId(req.params.id)) throw new HttpError(400, 'Invalid record ID.')
  const row = await config.model.findOne({ $and: [await visible(req, name), { _id: req.params.id }] })
  if (!row) throw new HttpError(404, 'Record not found.')
  const input = config.schema.partial().parse(req.body)
  const values = await validate(req, name, config, input, row)
  if (name === 'curriculum') {
    const updated = await M.Curriculum.db.transaction(async session => {
      const current = await M.Curriculum.findOne({ _id: row._id, branch: req.branch }).session(session)
      if (!current || +current.updatedAt !== +row.updatedAt) throw new HttpError(409, 'The lesson changed. Reopen it before saving.')
      const previous = current.toObject()
      current.set(values)
      if (!current.isModified()) return current
      await current.save({ session })
      await M.CurriculumRevision.create([{ branch: req.branch, item: current._id, editor: req.user._id, previous }], { session })
      await M.AuditLog.create([{ branch: req.branch, actor: req.user._id, action: 'curriculum.updated', target: String(current._id) }], { session })
      return current
    })
    return res.json(updated)
  }
  if (name === 'enrollments' || (name === 'batches' && Object.hasOwn(values,'capacity'))) {
    const updated = await config.model.db.transaction(async session => {
      const current = await config.model.findOne({ _id: row._id, branch: req.branch }).session(session)
      if (!current || +current.updatedAt !== +row.updatedAt) throw new HttpError(409, 'The record changed. Reopen it before saving.')
      const batch = await lockEnrollmentBatch(req, name === 'batches' ? row._id : (values.batch || current.batch), session)
      if (name === 'batches') {
        batch.set(values)
        await checkCapacity(req, batch, session)
        return batch.save({ session })
      }
      current.set(values)
      if (current.status === 'active') await checkCapacity(req, batch, session, 1, current._id)
      return current.save({ session })
    })
    await audit(req, name + '.updated', updated._id)
    return res.json(updated)
  }
  row.set(values)
  await row.save()
  await audit(req, name + '.updated', row._id)
  res.json(row)
})

const people = z.strictObject({ name: text(120), email: emailSchema, password: passwordSchema, phone: note(30).optional(), photo: url, education: note(250).optional(), specialization: note(250).optional(), admissionDate: date.optional(), active: z.boolean().optional(), role: z.enum(roles).optional() })
const accountTypes = {
  students: ['student'],
  faculty: ['faculty'],
  staff: ['branchAdmin','accountant','counsellor'],
}
const accountRead = { students: [...admissions,'faculty','accountant'], faculty: [...admins,'counsellor'], staff: admins }
const accountWrite = { students: admissions, faculty: admins, staff: admins }
const accountFilter = async (req, kind) => ({
  branch: req.branch, role: inList(accountTypes[kind]),
  ...(req.user.role === 'faculty' ? { _id: inList((await scopeFor(req)).students) } : {}),
})
const personView = (req, user) => req.user.role === 'faculty'
  ? { _id: user._id, name: user.name, code: user.code, active: user.active }
  : { ...publicUser(user), active: user.active, education: user.education, admissionDate: user.admissionDate, lastLogin: user.lastLogin }
export const accountRoutes = Router()
accountRoutes.get('/:kind', async (req, res) => {
  const kind = req.params.kind
  if (!accountRead[kind]?.includes(req.user.role)) throw new HttpError(403, 'You cannot view this directory.')
  const filter = await accountFilter(req, kind)
  if (typeof req.query.search === 'string' && req.query.search) filter.$or = ['name','code','email'].filter(key => req.user.role !== 'faculty' || key !== 'email').map(key => ({ [key]: { $regex: escapeRegex(req.query.search.slice(0,100)), $options: 'i' } }))
  if (req.query.active === 'true') filter.active = true
  if (req.query.active === 'false') filter.active = false
  if (kind === 'students') {
    const enrollment = { branch: req.branch }
    if (req.user.role === 'faculty') enrollment.batch = inList((await scopeFor(req)).batches)
    const dimensions = ['course','batch'].filter(key => M.objectId(req.query[key]))
    for (const key of dimensions) (enrollment.$and ||= []).push({ [key]: req.query[key] })
    if (['active','completed','withdrawn'].includes(req.query.enrollment)) enrollment.status = req.query.enrollment
    if (dimensions.length || enrollment.status) (filter.$and ||= []).push({ _id: inList(await M.Enrollment.distinct('student', enrollment)) })
  }
  const { page, limit, skip } = pagination(req.query)
  const sort = ['asc','desc'].includes(req.query.sort) ? { name: req.query.sort === 'asc' ? 1 : -1, _id: 1 } : { createdAt: -1, _id: -1 }
  const [items, total] = await Promise.all([M.User.find(filter).sort(sort).skip(skip).limit(limit).lean(), M.User.countDocuments(filter)])
  const directory = items.map(user => personView(req, user))
  if (kind === 'faculty' && directory.length) {
    const assigned = await M.Batch.find({ branch: req.branch, faculty: inList(items.map(row => row._id)), status: { $in: ['active', 'upcoming'] } })
      .select('faculty course timing').populate('course','title').lean()
    const byFaculty = Map.groupBy(assigned, row => String(row.faculty))
    for (const row of directory) {
      const batches = byFaculty.get(String(row._id)) || []
      row.batchCount = batches.length
      row.assignedCourses = [...new Set(batches.map(batch => batch.course?.title).filter(Boolean))]
    }
  }
  res.json({ items: directory, total, page, limit })
})
accountRoutes.get('/:kind/:id', async (req, res) => {
  const kind = req.params.kind
  if (!accountRead[kind]?.includes(req.user.role)) throw new HttpError(403, 'You cannot view this directory.')
  const user = await requireRecord(M.User, req, req.params.id, { $and: [await accountFilter(req, kind)] })
  res.json(personView(req, user))
})
export const createPerson = async (req, kind, data) => {
  const input = people.parse(data)
  const role = kind === 'staff' ? input.role : accountTypes[kind][0]
  if (!accountTypes[kind].includes(role) || (role === 'branchAdmin' && req.user.role !== 'superAdmin')) throw new HttpError(403, 'You cannot assign this role.')
  const user = await M.User.create({ ...input, branch: req.branch, role, code: accountCode(role), password: await bcrypt.hash(input.password, 12), ...(role === 'student' ? { admissionDate: input.admissionDate || new Date() } : {}) })
  await audit(req, kind + '.created', user._id)
  return personView(req, user)
}
accountRoutes.post('/:kind', async (req, res) => {
  const { kind } = req.params
  if (!accountWrite[kind]?.includes(req.user.role)) throw new HttpError(403, 'You cannot create this account.')
  const account = await createPerson(req, kind, req.body)
  const welcomeEmail = kind === 'students' || kind === 'faculty'
    ? await sendWelcomeEmail(account, req.body.password)
    : undefined
  res.status(201).json({ ...account, welcomeEmail })
})
accountRoutes.patch('/:kind/:id', async (req, res) => {
  const kind = req.params.kind
  if (!accountWrite[kind]?.includes(req.user.role)) throw new HttpError(403, 'You cannot edit this account.')
  const user = await requireRecord(M.User, req, req.params.id, { $and: [await accountFilter(req, kind)] })
  if (user.role === 'branchAdmin' && req.user.role !== 'superAdmin') throw new HttpError(403, 'Only a super admin can edit branch administrators.')
  const input = people.omit({ role: true }).partial().parse(req.body)
  if (input.password) input.password = await bcrypt.hash(input.password, 12)
  user.set(input)
  await user.save()
  if (input.active === false || input.password) await M.Session.deleteMany({ user: user._id })
  await audit(req, kind + '.updated', user._id, { active: user.active })
  res.json(personView(req, user))
})

export const branchRoutes = Router()
branchRoutes.get('/', allow('superAdmin'), async (req,res) => res.json(await M.Branch.find().sort('name').limit(100).lean()))
branchRoutes.post('/', allow('superAdmin'), async (req,res) => {
  const values = z.strictObject({ name: text(120), code: text(20), city: note(120) }).parse(req.body)
  const row = await M.Branch.create({ ...values, code: values.code.toUpperCase() })
  await audit(req, 'branch.created', row._id)
  res.status(201).json(row)
})

