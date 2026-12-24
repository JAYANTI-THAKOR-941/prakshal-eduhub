import { randomInt } from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import { academic, HttpError } from './config.mjs'
import { allow, audit } from './auth.mjs'
import { inList, pagination, requireBatch, requireRecord, scopeFor } from './access.mjs'
import { Assignment, AssignmentWork, Attachment, Attempt, Exam, Question, Submission, Enrollment } from './models.mjs'
import { id, note, fileUrl, visible } from './resources.mjs'
import { pdf } from './operations.mjs'

export const assessmentRoutes = Router()
const students = allow('student')
const staff = allow(...academic)
const mayTeach = (req, item) => {
  if (req.user.role === 'faculty' && String(item.faculty) !== String(req.user._id)) throw new HttpError(403, 'Only the assigned author can manage this assessment.')
}
const assignment = async req => {
  const result = await requireRecord(Assignment, req, req.params.id, { $and: [await visible(req, 'assignments')] })
  if (req.user.role !== 'student') mayTeach(req, result)
  return result
}
const ownSubmission = (req, item) => ({ assignment: item._id, student: req.user._id, branch: req.branch })
const batchSubmissions = async req => req.user.role === 'faculty' ? { batch: inList((await scopeFor(req)).batches) } : {}
assessmentRoutes.get('/assignments/:id/submissions', allow(...academic,'student'), async (req,res) => {
  const item = await assignment(req)
  const filter = req.user.role === 'student' ? ownSubmission(req,item) : { assignment: item._id, branch: req.branch, ...await batchSubmissions(req) }
  const { page, limit, skip } = pagination(req.query)
  const [items,total] = await Promise.all([Submission.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(limit).populate('student','name code').lean(), Submission.countDocuments(filter)])
  const started = req.user.role === 'student' && Boolean(await AssignmentWork.exists(filter))
  res.json({ items,total,page,limit,started })
})
assessmentRoutes.put('/assignments/:id/work', students, async (req,res) => {
  const item = await assignment(req)
  const enrollment = await Enrollment.exists({
    branch: req.branch, student: req.user._id, course: item.course, status: 'active', ...(item.batch ? { batch: item.batch } : {}),
  })
  if (!enrollment) throw new HttpError(403, 'An active enrollment is needed to start this assignment.')
  const filter = ownSubmission(req,item)
  await AssignmentWork.updateOne(filter, { $setOnInsert: filter }, { upsert: true, runValidators: true })
  res.sendStatus(204)
})
assessmentRoutes.post('/assignments/:id/submissions', students, async (req,res) => {
  const item = await assignment(req)
  const input = z.strictObject({ body: note(50000), attachment: fileUrl }).refine(v => v.body || v.attachment, 'Write a response or attach a file.').parse(req.body)
  if(input.attachment?.startsWith('/api/files/')) await requireRecord(Attachment,req,input.attachment.split('/').at(-1),{owner:req.user._id})
  const enrollment = await Enrollment.findOne({ branch: req.branch, student: req.user._id, course: item.course, status: 'active', ...(item.batch ? { batch: item.batch } : {}) })
  if (!enrollment) throw new HttpError(403, 'An active enrollment is needed to submit.')
  const filter = { assignment: item._id, student: req.user._id, branch: req.branch }
  const existing = await Submission.findOne(filter)
  if (existing && !item.allowResubmission) throw new HttpError(409, 'This assignment accepts one submission.')
  const fields = { ...input, course: item.course, batch: enrollment.batch, late: item.due < new Date(), status: 'submitted' }
  const result = existing
    ? await Submission.findOneAndUpdate({ ...filter, updatedAt: existing.updatedAt }, { $set: fields, $unset: { marks: 1, feedback: 1 } }, { returnDocument: 'after', runValidators: true })
    : await Submission.create({ ...filter, ...fields })
  if (!result) throw new HttpError(409, 'The submission changed. Reload before submitting again.')
  res.status(existing ? 200 : 201).json(result)
})
assessmentRoutes.patch('/assignments/:id/submissions/:submission', staff, async (req,res) => {
  const item = await assignment(req)
  const input = z.union([
    z.strictObject({ review: z.literal(true) }),
    z.strictObject({ marks: z.number().min(0).max(item.maximum), feedback: note(4000) }),
  ]).parse(req.body)
  const entry = await requireRecord(Submission, req, req.params.submission, { assignment: item._id, ...await batchSubmissions(req) })
  if ('review' in input && entry.status !== 'submitted') throw new HttpError(409, 'Only a submitted assignment can enter review.')
  const changes = 'review' in input ? { status: 'inReview' } : { ...input, status: 'graded' }
  const updated = await Submission.findOneAndUpdate({ _id: entry._id, updatedAt: entry.updatedAt }, changes, { returnDocument: 'after', runValidators: true })
  if (!updated) throw new HttpError(409, 'The submission changed. Reload before reviewing it.')
  await audit(req, 'submission.' + updated.status, updated._id)
  res.json(updated)
})

export function scoreAttempt(attempt) {
  let score = 0
  let needsReview = false
  for (const q of attempt.questions) {
    const key = String(q._id)
    const answers = attempt.answers.get(key) || []
    if (!answers.length) continue
    if (['short','practical','coding'].includes(q.kind)) {
      if (!attempt.manual?.has(key)) { needsReview = true; continue }
      score += attempt.manual.get(key)
      continue
    }
    const normalize = values => [...values].map(value => value.trim().toLowerCase()).sort()
    const correct = q.kind === 'blank'
      ? answers.length === 1 && normalize(q.answer).includes(normalize(answers)[0])
      : JSON.stringify(normalize(answers)) === JSON.stringify(normalize(q.answer))
    score += correct ? q.points : -Math.min(q.points, attempt.negative)
  }
  return { score: Math.max(0, score), status: needsReview ? 'review' : 'graded' }
}
const submit = async attempt => {
  const updates = { ...scoreAttempt(attempt), submitted: new Date(), answers: attempt.answers }
  return await Attempt.findOneAndUpdate({ _id: attempt._id, status: 'inProgress', updatedAt: attempt.updatedAt }, updates, { returnDocument: 'after' }) || await Attempt.findById(attempt._id)
}
const examFor = async req => requireRecord(Exam, req, req.params.id, { $and: [await visible(req, 'exams')] })
assessmentRoutes.get('/exams/:id/marksheet', students, async (req,res) => {
  const exam = await examFor(req)
  if (exam.status !== 'results') throw new HttpError(404, 'A published marksheet is unavailable.')
  const attempt = await Attempt.findOne({ branch: req.branch, exam: exam._id, student: req.user._id, status: 'graded' }).lean()
  if (!attempt) throw new HttpError(404, 'A published marksheet is unavailable.')
  return pdf(res, 'marksheet.pdf', doc => {
    doc.fontSize(13).fillColor('#226D44').text('PRAKSHAL IT ACADEMY')
    doc.fontSize(24).fillColor('#17231B').text('Examination marksheet').moveDown()
    doc.fontSize(14).text(exam.title).moveDown()
    doc.fontSize(11).text(req.user.name + '  |  ' + req.user.code)
    if (attempt.submitted) doc.text('Submitted ' + new Intl.DateTimeFormat('en-IN', { dateStyle: 'long', timeZone: 'Asia/Kolkata' }).format(attempt.submitted))
    doc.moveDown().fontSize(18).text(`Score  ${attempt.score} / ${attempt.maximum}`)
  })
})
const studentAttempt = (attempt, exam) => {
  const row = attempt.toObject({ flattenMaps: true })
  const results = row.status === 'graded' && exam.status === 'results'
  return {
    _id: row._id, exam: row.exam, expires: row.expires, status: row.status,
    ...(row.status === 'inProgress' || results ? { questions: row.questions.map(({ answer, ...question }) => results ? { ...question, answer } : question), answers: row.answers } : {}),
    ...(results ? { score: row.score, maximum: row.maximum } : {}),
  }
}
assessmentRoutes.get('/exams/:id/attempt', students, async (req,res) => {
  const exam = await examFor(req)
  let attempt = await Attempt.findOne({ exam: exam._id, student: req.user._id })
  if (attempt?.status === 'inProgress' && attempt.expires <= new Date()) attempt = await submit(attempt)
  res.json(attempt ? studentAttempt(attempt, exam) : null)
})
assessmentRoutes.post('/exams/:id/start', students, async (req,res) => {
  const exam = await examFor(req)
  const now = new Date()
  if (exam.status !== 'published' || now < exam.starts || now >= exam.closes) throw new HttpError(409, 'This exam is outside its available window.')
  const enrollment = await Enrollment.exists({ branch: req.branch, student: req.user._id, batch: exam.batch, status: 'active' })
  if (!enrollment) throw new HttpError(403, 'An active enrollment is needed to take this exam.')
  const filter = { exam: exam._id, student: req.user._id, branch: req.branch }
  const existing = await Attempt.findOne(filter)
  if (existing) return res.json(studentAttempt(existing.expires <= now && existing.status === 'inProgress' ? await submit(existing) : existing, exam))
  const bank = await Question.find({ _id: inList(exam.questions), branch: req.branch, course: exam.course }).lean()
  const questions = exam.questions.map(key => bank.find(question => String(question._id) === String(key)))
  if (questions.some(q => !q)) throw new HttpError(409, 'A question is unavailable.')
  if (exam.randomize) {
    for (let i = questions.length - 1; i > 0; i--) {
      const j = randomInt(i + 1)
      ;[questions[i], questions[j]] = [questions[j], questions[i]]
    }
  }
  const snapshot = questions.map(({ _id,prompt,kind,options,answer,points }) => ({ _id,prompt,kind,options,answer,points }))
  const payload = { ...filter, batch: exam.batch, course: exam.course, expires: new Date(Math.min(+exam.closes, +now + exam.duration * 60000)), questions: snapshot, answers: {}, manual: {}, negative: exam.negative, maximum: snapshot.reduce((total,q) => total + q.points,0) }
  const attempt = await Attempt.findOneAndUpdate(filter, { $setOnInsert: payload }, { upsert: true, returnDocument: 'after', runValidators: true })
  res.json(studentAttempt(attempt, exam))
})
assessmentRoutes.put('/exams/:id/attempt', students, async (req,res) => {
  const exam = await examFor(req)
  const input = z.strictObject({ answers: z.record(id, z.array(note(10000)).max(20)), submit: z.boolean() }).parse(req.body)
  let attempt = await Attempt.findOne({ exam: exam._id, student: req.user._id, branch: req.branch })
  if (!attempt) throw new HttpError(404, 'Start the examination before submitting.')
  if (attempt.status !== 'inProgress') return res.json(studentAttempt(attempt, exam))
  const now = new Date()
  if (attempt.expires > now) {
    for (const [key, answers] of Object.entries(input.answers)) {
      const question = attempt.questions.id(key)
      if (!question || (question.options.length && answers.some(answer => !question.options.includes(answer))) || new Set(answers).size !== answers.length || (question.kind !== 'multiple' && answers.length > 1)) throw new HttpError(400, 'Please submit valid answers.')
    }
    const saved = await Attempt.findOneAndUpdate({ _id: attempt._id, status: 'inProgress', expires: { $gt: now }, updatedAt: attempt.updatedAt }, { answers: input.answers }, { returnDocument: 'after' })
    if (!saved) throw new HttpError(409, 'The attempt changed. Refresh and try again.')
    attempt = saved
  }
  if (input.submit || attempt.expires <= now) attempt = await submit(attempt)
  res.json(studentAttempt(attempt, exam))
})
assessmentRoutes.get('/exams/:id/results', staff, async (req,res) => {
  const exam = await examFor(req)
  mayTeach(req, exam)
  await requireBatch(req, String(exam.batch))
  const expired = await Attempt.find({ exam: exam._id, status: 'inProgress', expires: { $lte: new Date() } }).limit(200)
  await Promise.all(expired.map(submit))
  const { page, limit, skip } = pagination(req.query)
  const filter = { exam: exam._id, status: inList(['review','graded']) }
  const [items,total] = await Promise.all([Attempt.find(filter).sort({ submitted: -1 }).skip(skip).limit(limit).populate('student','name code').lean(), Attempt.countDocuments(filter)])
  res.json({ items,total,page,limit })
})
assessmentRoutes.patch('/exams/:id/results/:attempt', staff, async (req,res) => {
  const exam = await examFor(req)
  mayTeach(req, exam)
  if (exam.status !== 'published') throw new HttpError(409, 'Results are read-only after publication.')
  const manual = z.record(id, z.number().min(0)).parse(req.body)
  const attempt = await requireRecord(Attempt, req, req.params.attempt, { exam: exam._id, status: inList(['review','graded']) })
  for (const [key, mark] of Object.entries(manual)) {
    const q = attempt.questions.id(key)
    if (!q || !['short','practical','coding'].includes(q.kind) || mark > q.points) throw new HttpError(400, 'Marks must match the manual questions and their point limits.')
    attempt.manual.set(key, mark)
  }
  attempt.set(scoreAttempt(attempt))
  await attempt.save()
  await audit(req, 'exam.graded', attempt._id)
  res.json(attempt)
})
assessmentRoutes.post('/exams/:id/publish-results', staff, async (req,res) => {
  const exam = await examFor(req)
  mayTeach(req, exam)
  if (exam.status !== 'published' || exam.closes > new Date()) throw new HttpError(409, 'Wait until the examination has closed.')
  const expired = Attempt.find({ exam: exam._id, status: 'inProgress' }).cursor()
  for await (const attempt of expired) await submit(attempt)
  if (await Attempt.exists({ exam: exam._id, status: { $ne: 'graded' } })) throw new HttpError(409, 'Finish grading every attempt first.')
  exam.status = 'results'
  await exam.save()
  await audit(req, 'exam.results.published', exam._id)
  res.json(exam)
})

