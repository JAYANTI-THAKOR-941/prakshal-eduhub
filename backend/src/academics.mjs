import { Router } from 'express'
import { z } from 'zod'
import { academic, admins, HttpError } from './config.mjs'
import { allow, audit } from './auth.mjs'
import { inList, pagination, requireBatch, requireRecord, scopeFor } from './access.mjs'
import * as M from './models.mjs'
import { day, id, note, text, visible } from './resources.mjs'
import { attendanceStatus } from './attendance.mjs'

export const academicsRoutes = Router()
academicsRoutes.get('/student-history/:id',allow(...academic),async(req,res)=>{
  const scope=await scopeFor(req)
  const account=await requireRecord(M.User,req,req.params.id,{
    role:'student',...(req.user.role==='faculty'?{$and:[{_id:inList(scope.students)}]}:{}),
  })
  const filter={branch:req.branch,student:account._id}
  const facultyScoped=req.user.role==='faculty'
  const academicFilter={...filter,...(facultyScoped?{batch:inList(scope.batches)}:{})}
  const [results,submissions,certificates]=await Promise.all([
    M.Attempt.find({...academicFilter,status:'graded'}).select('score maximum submitted exam').populate({path:'exam',select:'title status'}).sort({submitted:-1}).limit(10).lean(),
    M.Submission.find(academicFilter).select('assignment marks status late updatedAt').populate('assignment','title maximum').sort({updatedAt:-1}).limit(10).lean(),
    facultyScoped?[]:M.Certificate.find(filter).select('title code issued revoked').sort({issued:-1}).limit(10).lean(),
  ])
  res.json({results,submissions,certificates})
})
academicsRoutes.get('/batch-progress/:id',allow(...academic,'student'),async(req,res)=>{
  const batch=await requireRecord(M.Batch,req,req.params.id,{$and:[await visible(req,'batches')]})
  const course=await M.Course.findOne({_id:batch.course,branch:req.branch}).select('hours').lean()
  const rows=await M.Lecture.aggregate([
    {$match:{branch:batch.branch,batch:batch._id}},
    {$group:{_id:{$ifNull:['$chapter','']},minutes:{$sum:'$minutes'}}},
    {$sort:{_id:1}},
  ])
  res.json({minutes:rows.reduce((sum,row)=>sum+row.minutes,0),target:(course?.hours||0)*60,chapters:rows.map(row=>({name:row._id||'General',minutes:row.minutes}))})
})
academicsRoutes.get('/faculty-attendance/:id',allow(...academic),async(req,res)=>{
  if(req.user.role==='faculty'&&String(req.user._id)!==req.params.id)throw new HttpError(403,'You can only see your own attendance.')
  const faculty=await requireRecord(M.User,req,req.params.id,{role:'faculty'})
  const filter={branch:req.branch,faculty:faculty._id}
  const {page,limit,skip}=pagination(req.query)
  const [items,total]=await Promise.all([M.FacultyMark.find(filter).sort({day:-1}).skip(skip).limit(limit).lean(),M.FacultyMark.countDocuments(filter)])
  res.json({items,total,page,limit})
})
academicsRoutes.put('/faculty-attendance/:id',allow(...admins),async(req,res)=>{
  const faculty=await requireRecord(M.User,req,req.params.id,{role:'faculty'})
  const input=z.strictObject({day,status:attendanceStatus,note:note(300)}).parse(req.body)
  if(input.day>M.dayInIndia())throw new HttpError(400,'Attendance cannot be marked for a future date.')
  const filter={branch:req.branch,faculty:faculty._id,day:input.day}
  const record=await M.FacultyMark.findOneAndUpdate(filter,input,{upsert:true,returnDocument:'after',runValidators:true})
  await audit(req,'faculty.attendance.saved',record._id,{day:record.day,status:record.status})
  res.json(record)
})
academicsRoutes.get('/progress', allow('student'), async (req,res) => res.json(await M.Progress.find({ branch: req.branch, student: req.user._id }).select('course lesson complete bookmarked completedAt').limit(5000).lean()))
academicsRoutes.put('/progress/:id', allow('student'), async (req,res) => {
  const lesson = await requireRecord(M.Curriculum, req, req.params.id, { $and: [await visible(req, 'curriculum')] })
  const input = z.strictObject({ complete: z.boolean().optional(), bookmarked: z.boolean().optional() }).parse(req.body)
  const filter = { branch: req.branch, student: req.user._id, course: lesson.course, lesson: lesson._id }
  const row = await M.Progress.findOneAndUpdate(filter, { $set: { ...input, ...(input.complete === true ? { completedAt: new Date() } : input.complete === false ? { completedAt: null } : {}) } }, { upsert: true, returnDocument: 'after', runValidators: true })
  res.json(row)
})
async function notificationItems(req) {
  const filter = await visible(req, 'announcements')
  const items = await M.Announcement.find(filter).sort({ createdAt: -1 }).limit(50).populate('author','name').lean()
  if(req.user.role==='student'){
    const now=new Date()
    const soon=new Date(+now+3*86400000)
    const range={$gte:now,$lte:soon}
    const [assignments,exams,classes,submitted]=await Promise.all([
      M.Assignment.find({$and:[await visible(req,'assignments'),{due:range}]}).select('title due').sort('due').limit(10).lean(),
      M.Exam.find({$and:[await visible(req,'exams'),{starts:range,status:'published'}]}).select('title starts').sort('starts').limit(10).lean(),
      M.Schedule.find({$and:[await visible(req,'timetable'),{starts:range}]}).select('title starts').sort('starts').limit(10).lean(),
      M.Submission.distinct('assignment',{branch:req.branch,student:req.user._id}),
    ])
    const sent=new Set(submitted.map(String))
    const asReminder=(row,prefix,path,date)=>({...row,title:prefix+' · '+row.title,createdAt:date,path})
    items.unshift(...[
      ...assignments.filter(row=>!sent.has(String(row._id))).map(row=>asReminder(row,'Assignment due','/assignments',row.due)),
      ...exams.map(row=>asReminder(row,'Exam starts','/exams',row.starts)),
      ...classes.map(row=>asReminder(row,'Class starts','/timetable',row.starts)),
    ].sort((a,b)=>a.createdAt-b.createdAt))
  }
  return items
}
academicsRoutes.get('/notifications', async (req,res) => {
  const items=await notificationItems(req)
  const reads = await M.ReadNotice.distinct('notice', { user: req.user._id, notice: inList(items.map(row => row._id)) })
  const read = new Set(reads.map(String))
  res.json(items.map(item => ({ ...item, unread: !read.has(String(item._id)) })))
})
academicsRoutes.put('/notifications/:id', async (req,res) => {
  if(!M.objectId(req.params.id))throw new HttpError(400,'Invalid notification.')
  const notice=(await notificationItems(req)).find(row=>String(row._id)===req.params.id)
  if(!notice)throw new HttpError(404,'Notification not found.')
  const filter = { branch: req.branch, notice: notice._id, user: req.user._id }
  await M.ReadNotice.updateOne(filter, { $setOnInsert: filter }, { upsert: true })
  res.sendStatus(204)
})
academicsRoutes.get('/discussions/:batch', allow(...academic,'student'), async (req,res) => {
  const scope = await scopeFor(req)
  const batch = await requireRecord(M.Batch, req, req.params.batch, ['student','faculty'].includes(req.user.role) ? { $and: [{ _id: inList(scope.batches) }] } : {})
  const {page,limit,skip} = pagination(req.query)
  const filter = { branch: req.branch, batch: batch._id }
  const [items,total] = await Promise.all([M.Discussion.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate('author','name role').lean(), M.Discussion.countDocuments(filter)])
  res.json({items,total,page,limit})
})
academicsRoutes.post('/discussions/:batch', allow(...academic,'student'), async (req,res) => {
  const scope = await scopeFor(req)
  const batch = await requireRecord(M.Batch, req, req.params.batch, ['student','faculty'].includes(req.user.role) ? { $and: [{ _id: inList(scope.batches) }] } : {})
  const input = z.strictObject({ title: note(150), body: text(6000), parent: id.nullish() }).parse(req.body)
  if (input.parent) await requireRecord(M.Discussion, req, input.parent, { batch: batch._id, parent: null })
  const entry = await M.Discussion.create({ ...input, branch: req.branch, batch: batch._id, course: batch.course, author: req.user._id })
  res.status(201).json(entry)
})
academicsRoutes.get('/search', async (req,res) => {
  const value = typeof req.query.q === 'string' ? req.query.q.trim().slice(0,80) : ''
  if (value.length < 2) return res.json([])
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const rx = { $regex: escaped, $options: 'i' }
  const role = req.user.role
  const fetch = async (model, type, fields, path) => {
    const result = await model.find({ $and: [await visible(req, type), { $or: fields.map(field => ({ [field]: rx })) }] }).select('title code').limit(5).lean()
    return result.map(row => ({ ...row, type, path }))
  }
  const records = await Promise.all([
    fetch(M.Course,'courses',['title','code'],'/courses'),
    fetch(M.Batch,'batches',['title','code'],'/batches'),
    ...(['superAdmin','branchAdmin','faculty','student'].includes(role) ? [fetch(M.Curriculum,'curriculum',['title'],'/knowledge'),fetch(M.Assignment,'assignments',['title'],'/assignments')] : []),
    ...(['superAdmin','branchAdmin','counsellor','accountant'].includes(role) ? [M.User.find({ branch: req.branch, role: 'student', $or: [{ name: rx },{ code: rx }] }).select('name code').limit(5).lean().then(rows => rows.map(row => ({ _id: row._id, title: row.name, code: row.code, type: 'students', path: '/students' })))] : []),
  ])
  res.json(records.flat())
})

