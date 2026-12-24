import { Router } from 'express'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import PDFDocument from 'pdfkit'
import QRCode from 'qrcode'
import { academic, admins, finance, HttpError, origins } from './config.mjs'
import { allow, audit } from './auth.mjs'
import { inList, pagination, requireRecord, scopeFor } from './access.mjs'
import * as M from './models.mjs'
import { date, day, id, note, text, fileUrl, visible } from './resources.mjs'

export const publicRoutes = Router()
export const operationRoutes = Router()
export const pdf = (res, filename, build) => {
  res.type('application/pdf').attachment(filename)
  const doc = new PDFDocument({ size: 'A4', margin: 55 })
  doc.pipe(res)
  build(doc)
  doc.end()
}
const money = value => 'INR ' + Number(value).toLocaleString('en-IN',{ maximumFractionDigits:2 })
const logo = fileURLToPath(new URL('../../frontend/public/prakshal-logo.png',import.meta.url))
const paymentFilter = req => ({ branch: req.branch, ...(req.user.role === 'student' ? { student: req.user._id } : {}) })
operationRoutes.get('/fees/:id/payments', allow(...finance,'student'), async (req,res) => {
  const fee = await requireRecord(M.Fee, req, req.params.id, paymentFilter(req))
  const payments = await M.Payment.find({ fee: fee._id }).sort({ date:-1 }).limit(500).lean()
  const paid = payments.reduce((sum,row) => sum+row.amount,0)
  const pending = Math.round((fee.amount-fee.discount-paid)*100)/100
  res.json({ payments,paid,pending })
})
operationRoutes.post('/fees/:id/payments', allow(...finance), async (req,res) => {
  const input = z.strictObject({ amount: z.number().positive().max(1e8).refine(n => Math.abs(n*100-Math.round(n*100)) < 0.00001,'Use up to two decimal places.'), method: z.enum(['cash','upi','bank','other']), reference: text(150), date }).parse(req.body)
  const fee = await requireRecord(M.Fee, req, req.params.id)
  if (input.date > new Date()) throw new HttpError(400, 'Payment date cannot be in the future.')
  let payment
  await M.Payment.db.transaction(async session => {
    await M.Fee.updateOne({ _id: fee._id }, { $inc: { __v: 1 } }, { session })
    const [paid] = await M.Payment.aggregate([{ $match: { fee: fee._id } }, { $group: { _id: null, total: { $sum: '$amount' } } }]).session(session)
    if (Math.round((fee.amount-fee.discount-(paid?.total||0))*100) < Math.round(input.amount*100)) throw new HttpError(409, 'Payment exceeds the remaining balance.')
    ;[payment] = await M.Payment.create([{ ...input, branch: req.branch, fee: fee._id, student: fee.student, recordedBy: req.user._id }], { session })
    await M.AuditLog.create([{ branch: req.branch, actor: req.user._id, action: 'payment.recorded', target: String(payment._id) }], { session })
  })
  res.status(201).json(payment)
})
operationRoutes.get('/payments/:id/receipt', allow(...finance,'student'), async (req,res) => {
  const payment = await requireRecord(M.Payment,req,req.params.id,paymentFilter(req))
  await payment.populate('student','name code')
  pdf(res,'eduhub-payment-receipt.pdf',doc => {
    doc.fontSize(22).fillColor('#5145cd').text('Prakshal IT Academy')
    doc.moveDown().fillColor('#151c36').fontSize(17).text('Payment receipt')
    doc.moveDown().fontSize(12).text('Student  ' + payment.student.name + ' (' + payment.student.code + ')')
    doc.text('Date  ' + M.dayInIndia(payment.date)).text('Reference  ' + payment.reference).text('Method  ' + payment.method.toUpperCase()).moveDown()
    doc.fontSize(20).text(money(payment.amount))
  })
})
operationRoutes.post('/certificates', allow(...admins), async (req,res) => {
  const values = z.strictObject({ student: id, course: id.nullish(), title: text(), kind: z.enum(['course','internship','participation','winner','runner-up']) }).parse(req.body)
  const student = await requireRecord(M.User,req,values.student,{ role:'student' })
  if (values.course) await requireRecord(M.Course,req,values.course)
  const row = await M.Certificate.create({ ...values, holder:student.name, code:'PEH-'+randomBytes(10).toString('hex').toUpperCase(), branch:req.branch })
  await audit(req,'certificate.issued',row._id)
  res.status(201).json(row)
})
operationRoutes.post('/certificates/:id/revoke', allow(...admins), async (req,res) => {
  const row = await requireRecord(M.Certificate,req,req.params.id)
  row.revoked = true
  await row.save()
  await audit(req,'certificate.revoked',row._id)
  res.json(row)
})
operationRoutes.get('/certificates/:id/pdf', allow(...admins,'student'), async (req,res) => {
  const row = await requireRecord(M.Certificate,req,req.params.id,{ revoked:false,...(req.user.role==='student'?{student:req.user._id}:{}) })
  const link = new URL('/verify/' + row.code, origins[0]).href
  const qr = await QRCode.toBuffer(link,{ margin:1,width:180 })
  pdf(res,row.code+'.pdf',doc => {
    doc.rect(20,20,555,802).lineWidth(2).stroke('#6a5af5')
    if(existsSync(logo))doc.image(logo,188,67,{width:220})
    doc.y=115
    doc.fontSize(18).fillColor('#5949d4').text('Prakshal IT Academy',{align:'center'}).fontSize(12).text('Gandhinagar',{align:'center'})
    doc.moveDown(2).fillColor('#151c36').fontSize(30).text('Certificate of ' + ({course:'Completion',internship:'Internship',participation:'Participation',winner:'Achievement','runner-up':'Achievement'}[row.kind]),{align:'center'})
    doc.moveDown(2).fontSize(13).text('Presented to',{align:'center'}).moveDown().fontSize(25).text(row.holder,{align:'center'})
    doc.moveDown().fontSize(16).text(row.title,{align:'center'}).moveDown().fontSize(11).text(M.dayInIndia(row.issued)+'  •  '+row.code,{align:'center'})
    doc.image(qr,249,550,{width:96}).fontSize(10).text('Scan to verify',55,660,{align:'center'})
  })
})
publicRoutes.get('/verify/:code', async (req,res) => {
  const code = z.string().regex(/^PEH-[A-F0-9]{20}$/).parse(req.params.code.toUpperCase())
  const row = await M.Certificate.findOne({ code }).select('holder title kind code issued revoked').lean()
  if (!row) throw new HttpError(404,'Certificate not found.')
  res.json(row.revoked ? { code, revoked: true } : row)
})

operationRoutes.get('/internships/:id/logs',allow(...academic,'student'),async (req,res) => {
  const program = await requireRecord(M.Internship,req,req.params.id,{ $and:[await visible(req,'internships')] })
  const filter = { branch:req.branch, internship: program._id, ...(req.user.role==='student'?{student:req.user._id}:{}) }
  const {page,limit,skip}=pagination(req.query)
  const [items,total] = await Promise.all([M.InternshipLog.find(filter).sort({day:-1}).skip(skip).limit(limit).populate('student','name code').lean(),M.InternshipLog.countDocuments(filter)])
  const cast=M.InternshipLog.find(filter)
  cast.cast()
  const hours=await M.InternshipLog.aggregate([{ $match: {...cast.getFilter(),status:'approved'} },{ $group:{_id:'$student',hours:{$sum:'$hours'}} }])
  res.json({items,total,page,limit,hours,required:program.hours})
})
operationRoutes.post('/internships/:id/logs',allow('student'),async (req,res) => {
  const program = await requireRecord(M.Internship,req,req.params.id,{ status:'active',$and:[await visible(req,'internships')] })
  if(!await M.Enrollment.exists({branch:req.branch,batch:program.batch,student:req.user._id,status:'active'}))throw new HttpError(403,'An active enrollment is required.')
  const input=z.strictObject({day,title:text(),body:note(6000),hours:z.number().min(.25).max(24)}).parse(req.body)
  if(input.day>M.dayInIndia()) throw new HttpError(400,'Log date cannot be in the future.')
  const row=await M.InternshipLog.create({...input,branch:req.branch,student:req.user._id,internship:program._id,batch:program.batch})
  res.status(201).json(row)
})
operationRoutes.patch('/internships/:id/logs/:log',allow(...academic),async (req,res) => {
  const program=await requireRecord(M.Internship,req,req.params.id,{$and:[await visible(req,'internships')]})
  const input=z.strictObject({status:z.enum(['approved','returned']),feedback:note(3000)}).parse(req.body)
  const log=await requireRecord(M.InternshipLog,req,req.params.log,{internship:program._id})
  log.set(input)
  await log.save()
  await audit(req,'internship.reviewed',log._id)
  res.json(log)
})
operationRoutes.get('/internships/:id/tasks',allow(...academic,'student'),async(req,res)=>{
  const program=await requireRecord(M.Internship,req,req.params.id,{$and:[await visible(req,'internships')]})
  const filter={branch:req.branch,internship:program._id,...(req.user.role==='student'?{student:{$in:[null,req.user._id]}}:{})}
  res.json(await M.InternshipTask.find(filter).sort({due:1}).limit(100).populate('student','name code').lean())
})
operationRoutes.get('/internships/:id/participants',allow(...academic),async(req,res)=>{
  const program=await requireRecord(M.Internship,req,req.params.id,{$and:[await visible(req,'internships')]})
  const filter={branch:req.branch,batch:program.batch,status:'active'}
  const {page,limit,skip}=pagination(req.query)
  const [rows,total]=await Promise.all([M.Enrollment.find(filter).skip(skip).limit(limit).populate('student','name code').lean(),M.Enrollment.countDocuments(filter)])
  res.json({items:rows.map(row=>row.student).filter(Boolean),page,limit,total})
})
operationRoutes.post('/internships/:id/tasks',allow(...academic),async(req,res)=>{
  const program=await requireRecord(M.Internship,req,req.params.id,{status:'active',$and:[await visible(req,'internships')]})
  const input=z.strictObject({title:text(),instructions:text(8000),due:date,student:id.nullish()}).parse(req.body)
  if(input.student&&!await M.Enrollment.exists({branch:req.branch,batch:program.batch,student:input.student,status:'active'}))throw new HttpError(400,'Select a student enrolled in this internship batch.')
  const row=await M.InternshipTask.create({...input,branch:req.branch,internship:program._id,mentor:program.mentor})
  await audit(req,'internship.task.created',row._id)
  res.status(201).json(row)
})
operationRoutes.get('/internships/:id/projects',allow(...academic,'student'),async(req,res)=>{
  const program=await requireRecord(M.Internship,req,req.params.id,{$and:[await visible(req,'internships')]})
  const filter={branch:req.branch,internship:program._id,...(req.user.role==='student'?{student:req.user._id}:{})}
  res.json(await M.InternshipProject.find(filter).sort({updatedAt:-1}).limit(100).populate('student','name code').lean())
})
operationRoutes.put('/internships/:id/projects',allow('student'),async(req,res)=>{
  const program=await requireRecord(M.Internship,req,req.params.id,{status:'active',$and:[await visible(req,'internships')]})
  if(!await M.Enrollment.exists({branch:req.branch,batch:program.batch,student:req.user._id,status:'active'}))throw new HttpError(403,'An active enrollment is required.')
  const input=z.strictObject({title:text(),body:note(12000),attachment:fileUrl}).refine(value=>value.body||value.attachment,'Describe your project or attach a file.').parse(req.body)
  if(input.attachment?.startsWith('/api/files/'))await requireRecord(M.Attachment,req,input.attachment.split('/').at(-1),{owner:req.user._id})
  const filter={branch:req.branch,internship:program._id,student:req.user._id}
  const existing=await M.InternshipProject.findOne(filter).select('status updatedAt').lean()
  if(existing?.status==='graded')throw new HttpError(409,'This project has already been graded.')
  const row=existing?await M.InternshipProject.findOneAndUpdate({...filter,updatedAt:existing.updatedAt,status:'submitted'},input,{returnDocument:'after',runValidators:true}):await M.InternshipProject.create({...filter,...input})
  if(!row)throw new HttpError(409,'This project changed. Reload before saving it.')
  res.json(row)
})
operationRoutes.patch('/internships/:id/projects/:project',allow(...academic),async(req,res)=>{
  const program=await requireRecord(M.Internship,req,req.params.id,{$and:[await visible(req,'internships')]})
  const input=z.strictObject({score:z.number().min(0).max(100),feedback:note(4000)}).parse(req.body)
  const project=await requireRecord(M.InternshipProject,req,req.params.project,{internship:program._id})
  project.set({...input,status:'graded'})
  await project.save()
  await audit(req,'internship.project.graded',project._id)
  res.json(project)
})
operationRoutes.get('/competitions/:id/entries',allow(...academic,'student'),async (req,res) => {
  const event=await requireRecord(M.Competition,req,req.params.id)
  const items=await M.CompetitionEntry.find({competition:event._id}).sort({score:-1,createdAt:1}).select('name score qualified award student').limit(100).lean()
  res.json(items.map(({student,...row})=>({...row,...(req.user.role==='student'?{mine:String(student)===String(req.user._id)}:{student})})))
})
operationRoutes.post('/competitions/:id/enroll',allow('student'),async (req,res) => {
  const event=await requireRecord(M.Competition,req,req.params.id)
  if(event.status!=='upcoming') throw new HttpError(409,'Enrollment has closed.')
  const filter={branch:req.branch,competition:event._id,student:req.user._id}
  const row=await M.CompetitionEntry.findOneAndUpdate(filter,{$setOnInsert:{...filter,name:req.user.name}},{upsert:true,returnDocument:'after'})
  res.json(row)
})
operationRoutes.post('/competitions/:id/state',allow(...academic),async (req,res) => {
  const event=await requireRecord(M.Competition,req,req.params.id)
  const {action}=z.strictObject({action:z.enum(['start','advance','finish'])}).parse(req.body)
  if(action==='start'&&event.status==='upcoming') { event.status='live'; event.startedAt=new Date() }
  else if(action==='advance'&&event.status==='live'&&event.round<event.rounds) { event.round++; event.startedAt=new Date() }
  else if(action==='finish'&&event.status==='live') event.status='completed'
  else throw new HttpError(409,'This competition cannot make that transition.')
  await event.save()
  await audit(req,'competition.'+action,event._id)
  res.json(event)
})
operationRoutes.patch('/competitions/:id/entries/:entry',allow(...academic),async (req,res) => {
  const event=await requireRecord(M.Competition,req,req.params.id)
  const entry=await requireRecord(M.CompetitionEntry,req,req.params.entry,{competition:event._id})
  const input=z.strictObject({score:z.number().min(0).max(1e6).optional(),qualified:z.number().int().min(1).max(event.rounds).optional(),award:z.enum(['none','winner','runner-up']).optional()}).parse(req.body)
  if(event.status==='upcoming') throw new HttpError(409,'Start the competition before scoring.')
  if(input.award && event.status!=='completed') throw new HttpError(409,'Awards are assigned after completion.')
  entry.set(input)
  await entry.save()
  await audit(req,'competition.entry.updated',entry._id)
  res.json(entry)
})
operationRoutes.get('/portfolio',allow('student'),async (req,res) => res.json(await M.Portfolio.findOne({branch:req.branch,student:req.user._id}).lean()))
operationRoutes.get('/placements/eligibility',allow('student'),async(req,res)=>{
  const filter={branch:req.branch,student:req.user._id}
  const [records,present,completed,settings]=await Promise.all([
    M.Attendance.countDocuments({...filter,status:inList(['present','late','absent'])}),
    M.Attendance.countDocuments({...filter,status:{$in:['present','late']}}),
    M.Enrollment.countDocuments({...filter,status:'completed'}),
    M.Settings.findOne({branch:req.branch}).select('attendanceAlert').lean(),
  ])
  const threshold=settings?.attendanceAlert??75
  const attendance=records?Math.round(100*present/records):null
  res.json({eligible:completed>0&&attendance!==null&&attendance>=threshold,attendance,threshold,completed})
})
operationRoutes.put('/portfolio',allow('student'),async (req,res) => {
  const input=z.strictObject({headline:note(160),summary:note(),skills:note(),education:note(),experience:note(6000),links:note()}).parse(req.body)
  res.json(await M.Portfolio.findOneAndUpdate({branch:req.branch,student:req.user._id}, input,{upsert:true,returnDocument:'after',runValidators:true}))
})
operationRoutes.get('/portfolio/resume',allow('student'),async (req,res) => {
  const row=await M.Portfolio.findOne({branch:req.branch,student:req.user._id})
  if(!row) throw new HttpError(404,'Save your resume details first.')
  pdf(res,'resume.pdf',doc=>{
    doc.fontSize(24).text(req.user.name).fontSize(13).text(row.headline||'').text(req.user.email)
    for(const [key,label] of Object.entries({summary:'Summary',skills:'Skills',education:'Education',experience:'Experience',links:'Links'})) {
      if(row[key]) doc.moveDown().fontSize(14).text(label).fontSize(11).text(row[key])
    }
  })
})

