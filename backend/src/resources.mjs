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
const curriculumTypes = ['Module','Chapter','Topic','Lesson','Practical','Assignment','Quiz']
const everyone = [...roles]
const r = (model, fields, searches, write, read = write, refs = {}, populate = []) => ({ model, schema: z.strictObject(fields), searches, write, read, refs, populate })
const records = {
  courses: r(M.Course, { title: text(), code: text(28), category: note(100), description: note(), hours: int(10000, 1), fee: amount, status: published }, ['title','code','category'], admins, everyone),
  curriculum: r(M.Curriculum, { course: id, parent: id.nullish(), type: z.enum(curriculumTypes), title: text(), order: int(100000), minutes: int(6000), body: note(80000), videoUrl: url, materialUrl: fileUrl, status: published }, ['title','body'], academic, [...academic,'student'], { course: M.Course, parent: M.Curriculum }),
  batches: r(M.Batch, { title: text(), code: text(40), course: id, faculty: id, start: date, end: date, timing: note(100), classroom: note(100), status: z.enum(['active','upcoming','completed','archived']) }, ['title','code','classroom'], admins, everyone, { course: M.Course, faculty: [M.User,'faculty'] }, ['course','faculty']),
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
    const position = curriculumTypes.indexOf(next.type)
    if ((position === 0 && refs.parent) || (position > 0 && (!refs.parent || refs.parent.type !== curriculumTypes[position - 1] || String(refs.parent.course) !== String(next.course)))) throw new HttpError(400, 'Select the preceding curriculum level as the parent.')
    if (current && (String(current.course) !== String(next.course) || next.type !== current.type)) throw new HttpError(409, 'Course and level cannot be changed after creation.')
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
  const { page, limit, skip } = pagination(req.query)
  const sort = req.params.resource === 'curriculum' ? { order: 1, createdAt: 1 } : { createdAt: -1 }
  const [items, total] = await Promise.all([populate(config.model.find(filter).sort(sort).limit(limit).skip(skip), config).lean(), config.model.countDocuments(filter)])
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
  const row = await config.model.create({ ...await validate(req, name, config, config.schema.parse(req.body)), branch: req.branch })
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
  row.set(await validate(req, name, config, config.schema.partial().parse(req.body), row))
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
  const { page, limit, skip } = pagination(req.query)
  const [items, total] = await Promise.all([M.User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), M.User.countDocuments(filter)])
  res.json({ items: items.map(user => personView(req, user)), total, page, limit })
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

