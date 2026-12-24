import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import test, { after, before } from 'node:test'
import bcrypt from 'bcryptjs'
import mongoose from 'mongoose'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import nodemailer from 'nodemailer'
import request from 'supertest'
import writeExcelFile from 'write-excel-file/node'

process.env.EDUHUB_DEMO='true'
process.env.JWT_SECRET=randomBytes(48).toString('base64url')
process.env.SMTP_URL=''
process.env.MAIL_FROM=''
process.env.OPENAI_API_KEY=''
process.env.CLOUDINARY_API_KEY=''
const {createApp}=await import('../src/app.mjs')
const {connect}=await import('../src/server.mjs')
const {seedDemo}=await import('../scripts/seed.mjs')
const M=await import('../src/models.mjs')
const app=createApp()
const form=(agent, method, path)=>agent[method](path).set('X-EduHub-Request','1')
const roles={}
let mongo
before(async()=>{
  mongo=await MongoMemoryReplSet.create({binary:{version:process.env.MONGOMS_VERSION||'8.0.12'},replSet:{count:1,storageEngine:'wiredTiger'}})
  await connect(mongo.getUri('eduhub_test'))
  await seedDemo()
  for (const role of ['superAdmin','branchAdmin','faculty','student','accountant','counsellor']){
    const agent=request.agent(app)
    await form(agent,'post','/api/auth/demo').send({role}).expect(200)
    roles[role]=agent
  }
})
after(async()=>{
  await mongoose.disconnect()
  if(mongo)await mongo.stop()
})

test('all six roles have a scoped dashboard and protected account information', async()=>{
  await request(app).get('/api/dashboard').expect(401)
  await request(app).post('/api/auth/demo').send({role:'student'}).expect(403)
  for(const [role,agent] of Object.entries(roles)){
    const profile=(await agent.get('/api/auth/me').expect(200)).body
    assert.equal(profile.role,role)
    assert.equal(profile.password,undefined)
    const {metrics}= (await agent.get('/api/dashboard').expect(200)).body
    assert.equal(typeof metrics.courses,'number')
  }
  await roles.student.get('/api/accounts/students').expect(403)
  await roles.accountant.get('/api/records/questions').expect(403)
  await roles.student.get('/api/records/audit-logs').expect(403)
  await roles.faculty.get('/api/records/fees').expect(403)
  const own=(await roles.student.get('/api/records/enrollments').expect(200)).body.items
  assert.equal(own.length,1)
  assert.equal(own[0].student.name,'Ananya Patel')
})
test('a super administrator can switch branches and unrelated branches remain isolated',async()=>{
  const branch=(await form(roles.superAdmin,'post','/api/branches').send({name:'Second Campus',code:'SEC',city:'Gandhinagar'}).expect(201)).body
  const scoped=(await roles.superAdmin.get('/api/accounts/students').set('X-EduHub-Branch',branch._id).expect(200)).body
  assert.equal(scoped.total,0)
  const local=(await roles.branchAdmin.get('/api/accounts/students').set('X-EduHub-Branch',branch._id).expect(200)).body
  assert.equal(local.total,128)
  await form(roles.branchAdmin,'post','/api/branches').send({name:'Third',code:'THD',city:'Gandhinagar'}).expect(403)
})
test('student creation assigns an ID, enrollment appears in the batch, and XLSX import and export work',async()=>{
  const profile={name:'Test Learner',email:'learner@example.test',password:randomBytes(18).toString('base64url')}
  const created=(await form(roles.counsellor,'post','/api/accounts/students').send(profile).expect(201)).body
  assert.match(created.code,/^STU-/)
  assert.equal(created.welcomeEmail,'unconfigured')
  const batch=await M.Batch.findOne({code:'MERN-A'})
  await form(roles.counsellor,'post','/api/records/enrollments').send({student:created._id,batch:String(batch._id),course:String(batch.course),status:'active'}).expect(201)
  const list=(await roles.faculty.get('/api/accounts/students?search=Test%20Learner').expect(200)).body
  assert.equal(list.items[0]._id,created._id)
  assert.equal(list.items[0].email,undefined)
  await roles.branchAdmin.get('/api/reports/students?format=xlsx').expect(200).expect('Content-Type',/spreadsheetml/)
  const file=await writeExcelFile([[{value:'name'},{value:'email'}],[{value:'Imported Student'},{value:'imported@example.test'}]]).toBuffer()
  const imported=(await form(roles.counsellor,'post','/api/reports/students/import').field('password',profile.password).attach('file',file,'students.xlsx').expect(200)).body
  assert.equal(imported.imported,1,JSON.stringify(imported))
})
test('student and faculty onboarding emails use the saved credentials and report delivery failures', async (context) => {
  const messages = new Map()
  process.env.SMTP_URL = 'smtp://mail.example.test:587'
  process.env.MAIL_FROM = 'lms@example.test'
  context.after(() => {
    process.env.SMTP_URL = ''
    process.env.MAIL_FROM = ''
  })
  context.mock.method(nodemailer, 'createTransport', connection => ({
    async sendMail(message) {
      assert.equal(new URL(connection).searchParams.get('requireTLS'), 'true')
      assert.equal(message.from, process.env.MAIL_FROM)
      const email = message.to.address
      assert.ok(await M.User.exists({ email }))
      if (email.startsWith('undeliverable')) throw new Error('SMTP rejected the recipient')
      messages.set(email, message)
      return { accepted: [email] }
    },
  }))
  const password = 'Temporary-password-320!'
  for (const [kind, prefix] of [['students', 'student'], ['faculty', 'faculty']]) {
    const email = `welcome-${prefix}@example.test`
    const account = { name: `Welcome ${prefix}`, email, password }
    const { body } = await form(roles.branchAdmin, 'post', '/api/accounts/' + kind).send(account).expect(201)
    assert.equal(body.welcomeEmail, 'sent')
    assert.equal(body.password, undefined)
    const message = messages.get(email)
    assert.match(message.subject, /Welcome to Prakshal EduHub/)
    assert.ok(message.text.includes(`Login email\n${email}`))
    assert.ok(message.text.includes(`Temporary password\n${password}`))
    assert.match(message.text, /Sign in\nhttps?:\/\/\S+\/login/)
    const saved = await M.User.findOne({ email }).select('+password')
    assert.ok(await bcrypt.compare(password, saved.password))
    const note = messages.get(email)
    await form(roles.branchAdmin, 'post', '/api/accounts/' + kind).send(account).expect(409)
    assert.equal(messages.get(email), note)
  }

  const email = 'undeliverable-student@example.test'
  const failed = await form(roles.counsellor, 'post', '/api/accounts/students').send({ name: 'Delivery failure', email, password }).expect(201)
  assert.equal(failed.body.welcomeEmail, 'failed')
  assert.ok(await M.User.exists({ email }))

  const csv = Buffer.from('name,email\nImport One,welcome-import-1@example.test\nImport Two,welcome-import-2@example.test\nImport Three,undeliverable-import@example.test\n')
  const preview = await form(roles.counsellor, 'post', '/api/reports/students/import').field('preview','true').attach('file', csv, 'students.csv').expect(200)
  assert.equal(preview.body.ready, 3)
  assert.equal(await M.User.countDocuments({email:'welcome-import-1@example.test'}), 0)
  const quiet = Buffer.from('name,email\nQuiet Student,quiet-import@example.test\nDuplicate Student,quiet-import@example.test\n')
  const quietResult = await form(roles.counsellor, 'post', '/api/reports/students/import').field('password', password).attach('file', quiet, 'students.csv').expect(200)
  assert.equal(quietResult.body.imported, 1)
  assert.match(quietResult.body.errors[0].error, /Duplicate/)
  assert.deepEqual(quietResult.body.welcomeEmails, { enabled: false, sent: 0, unsentRows: [] })
  assert.equal(messages.has('quiet-import@example.test'), false)
  await form(roles.counsellor, 'post', '/api/reports/faculty/import').field('preview', 'true').attach('file', quiet, 'faculty.csv').expect(403)
  const imported = await form(roles.branchAdmin, 'post', '/api/reports/students/import').field('sendWelcome','true').attach('file', csv, 'students.csv').expect(200)
  assert.equal(imported.body.imported, 3)
  assert.deepEqual(imported.body.welcomeEmails, { enabled: true, sent: 2, unsentRows: [4] })
  const importPasswords = ['welcome-import-1@example.test', 'welcome-import-2@example.test'].map(email =>
    messages.get(email).text.match(/Temporary password\n([^\n]+)/)[1]
  )
  assert.notEqual(...importPasswords)
})
test('attendance marking and corrections preserve audits and reports',async()=>{
  const batch=await M.Batch.findOne({code:'MERN-A'})
  const student=await M.User.findOne({email:'student@demo.eduhub.test'})
  const day=M.dayInIndia()
  for(const status of ['late','present']){
    await form(roles.faculty,'put','/api/attendance/roster/'+batch._id).send({day,rows:[{student:String(student._id),status,note:'Class check'}]}).expect(200)
  }
  const audits=await M.AuditLog.find({action:'attendance.saved',target:String(batch._id)}).sort({createdAt:1})
  assert.equal(audits.length,2)
  assert.equal(audits[1].detail.before[0].status,'late')
  await roles.student.get('/api/attendance').expect(200)
  await roles.faculty.get('/api/reports/attendance?format=pdf').expect(200).expect('Content-Type',/pdf/)
  await roles.faculty.get('/api/reports/attendance').expect(200).expect('Content-Type',/spreadsheetml/)
})
test('attendance register preserves blanks and separates holidays and conflicting imports', async () => {
  const batch = await M.Batch.findOne({ code: 'MERN-A' })
  const student = await M.User.findOne({ email: 'student@demo.eduhub.test' })
  const holiday = '2025-08-10'
  const classDay = '2025-08-11'
  const base = '/api/attendance/register/' + batch._id
  await form(roles.faculty, 'put', base + '/day').send({ day: holiday, status: 'holiday', note: 'Campus closed' }).expect(204)
  await form(roles.faculty, 'put', '/api/attendance/roster/' + batch._id).send({
    day: holiday, rows: [{ student: String(student._id), status: 'absent' }],
  }).expect(409)
  const path = '/api/attendance/import/' + batch._id
  const csv = Buffer.from(`code,day,status,note\n${student.code},${holiday},absent,\n${student.code},${classDay},late,Valid mark\n${student.code},${classDay},present,duplicate\n${student.code},2025-08-12,,blank\n`)
  const preview = (await form(roles.faculty, 'post', path).field('preview','true').attach('file', csv, 'attendance.csv').expect(200)).body
  assert.equal(preview.ready, 1)
  assert.equal(await M.Attendance.countDocuments({ batch: batch._id, day: classDay }), 0)
  const result = (await form(roles.faculty, 'post', path).field('preview','false').attach('file', csv, 'attendance.csv').expect(200)).body
  assert.equal(result.imported, 1)
  const register = (await roles.student.get(base + '?from=' + holiday + '&to=2025-08-12').expect(200)).body
  assert.deepEqual(register.students.map(row => row._id), [String(student._id)])
  assert.equal(register.days[0].status, 'holiday')
  assert.equal(register.days[0].sunday, true)
  assert.equal(register.marks.length, 1)
  assert.equal(register.marks[0].status, 'late')
  await form(roles.faculty, 'put', base + '/day').send({ day: classDay, status: 'cancelled' }).expect(409)
  const history = (await roles.faculty.get('/api/attendance/history/' + batch._id + '?day=' + classDay).expect(200)).body
  assert.equal(history.items[0].detail.source, 'import')
  await roles.student.get('/api/attendance/history/' + batch._id + '?day=' + classDay).expect(403)
  await roles.student.get('/api/attendance?from=2025-08-12&to=2025-08-11').expect(400)
})
test('LMS progress, assignment submission and faculty feedback persist',async()=>{
  const course=await M.Course.findOne({code:'MERN'})
  const lesson=await M.Curriculum.findOne({course:course._id,type:'Lesson'})
  await form(roles.student,'put','/api/progress/'+lesson._id).send({complete:true,bookmarked:true}).expect(200)
  const progress=(await roles.student.get('/api/progress').expect(200)).body
  assert.equal(progress[0].bookmarked,true)
  const assignment=await M.Assignment.findOne({title:'Build a responsive portfolio'})
  const path='/api/assignments/'+assignment._id+'/submissions'
  await roles.accountant.get(path).expect(403)
  await form(roles.student,'put','/api/assignments/'+assignment._id+'/work').send({}).expect(204)
  const board=(await roles.student.get('/api/records/assignments').expect(200)).body
  assert.equal(board.items.find(row=>row._id===String(assignment._id)).workStatus,'inProgress')
  const submitted=(await form(roles.student,'post',path).send({body:'Portfolio reflection.'}).expect(201)).body
  await form(roles.faculty,'patch',path+'/'+submitted._id).send({review:true}).expect(200)
  assert.equal((await roles.student.get(path).expect(200)).body.items[0].status,'inReview')
  await form(roles.faculty,'patch',path+'/'+submitted._id).send({marks:91,feedback:'Good structure.'}).expect(200)
  const result=(await roles.student.get(path).expect(200)).body
  assert.equal(result.items[0].marks,91)
})
test('curriculum subjects and revisions preserve the existing learning hierarchy',async()=>{
  const course=await M.Course.findOne({code:'MERN'})
  const item={course:String(course._id),parent:null,type:'Subject',title:'Frontend systems',order:60,minutes:0,body:'Original notes',status:'published'}
  const subject=(await form(roles.faculty,'post','/api/records/curriculum').send(item).expect(201)).body
  const module=(await form(roles.faculty,'post','/api/records/curriculum').send({...item,parent:subject._id,type:'Module',title:'Semantics'}).expect(201)).body
  await form(roles.faculty,'patch','/api/records/curriculum/'+module._id).send({body:'Revised notes'}).expect(200)
  const path='/api/records/curriculum/'+module._id+'/history'
  assert.equal((await roles.faculty.get(path).expect(200)).body.items[0].previous.body,'Original notes')
  await roles.student.get(path).expect(403)
  assert.equal((await roles.student.get('/api/records/curriculum/'+module._id).expect(200)).body.body,'Revised notes')
})
test('exam questions and correct answers stay private until authorized publication',async()=>{
  const exam=await M.Exam.findOne({title:'Frontend Foundations Quiz'})
  const path='/api/exams/'+exam._id
  const summary=(await roles.student.get('/api/records/exams/'+exam._id).expect(200)).body
  assert.equal(summary.questions,undefined)
  const attempt=(await form(roles.student,'post',path+'/start').send({}).expect(200)).body
  assert.ok(attempt.questions.length)
  assert.ok(attempt.questions.every(question=>question.answer===undefined))
  const objective=attempt.questions.find(q=>q.kind==='single')
  const manual=attempt.questions.find(q=>q.kind==='short')
  const answers={[objective._id]:['main'],[manual._id]:['Semantic landmarks improve navigation.']}
  await form(roles.student,'put',path+'/attempt').send({answers,submit:true}).expect(200)
  const hidden=(await roles.student.get(path+'/attempt').expect(200)).body
  assert.equal(hidden.questions,undefined)
  assert.equal(hidden.score,undefined)
  await roles.student.get(path+'/marksheet').expect(404)
  await form(roles.faculty,'post',path+'/publish-results').send({}).expect(409)
  const list=(await roles.faculty.get(path+'/results').expect(200)).body
  await form(roles.faculty,'patch',path+'/results/'+list.items[0]._id).send({[manual._id]:2}).expect(200)
  await M.Exam.updateOne({_id:exam._id},{closes:new Date(Date.now()-1000)})
  await form(roles.faculty,'post',path+'/publish-results').send({}).expect(200)
  const published=(await roles.student.get(path+'/attempt').expect(200)).body
  assert.equal(published.score,4)
  assert.deepEqual(published.questions.find(q=>q._id===objective._id).answer,['main'])
  await roles.student.get(path+'/marksheet').expect(200).expect('Content-Type',/pdf/)
  await roles.accountant.get(path+'/marksheet').expect(403)
})
test('batch capacity is enforced during concurrent single and bulk enrollment',async()=>{
  const original=await M.Batch.findOne({code:'MERN-A'})
  const batch=(await form(roles.branchAdmin,'post','/api/records/batches').send({
    title:'Capacity test',code:'CAP-1',course:String(original.course),faculty:String(original.faculty),
    start:new Date().toISOString(),end:new Date(Date.now()+86400000).toISOString(),timing:'',classroom:'',capacity:1,status:'active',
  }).expect(201)).body
  const password=await bcrypt.hash(randomBytes(18).toString('base64url'),4)
  const people=await M.User.create([0,1].map(index=>({
    branch:original.branch,role:'student',name:'Capacity Student '+index,email:`capacity-${index}@example.test`,code:'CAP-STU-'+index,password,
  })))
  const results=await Promise.all([
    form(roles.counsellor,'post','/api/records/batches/'+batch._id+'/enroll').send({students:[String(people[0]._id)]}),
    form(roles.counsellor,'post','/api/records/enrollments').send({student:String(people[1]._id),batch:batch._id,course:String(original.course),status:'active'}),
  ])
  assert.equal(results.filter(result=>result.status===409).length,1)
  assert.equal(results.filter(result=>[200,201].includes(result.status)).length,1)
  assert.equal(await M.Enrollment.countDocuments({batch:batch._id,status:'active'}),1)
  await form(roles.branchAdmin,'patch','/api/records/batches/'+batch._id).send({capacity:null}).expect(200)
})
test('payments are scoped and concurrent recording cannot exceed the balance',async()=>{
  const student=await M.User.findOne({email:'student@demo.eduhub.test'})
  const course=await M.Course.findOne({code:'MERN'})
  const fee=await M.Fee.create({branch:student.branch,student:student._id,course:course._id,title:'Test installment',amount:1000,discount:100,due:new Date()})
  const path='/api/fees/'+fee._id+'/payments'
  const payment={amount:900,method:'upi',date:new Date(Date.now()-60000).toISOString()}
  await form(roles.student,'post',path).send({...payment,reference:'denied'}).expect(403)
  const results=await Promise.all(['accounting-a','accounting-b'].map(reference=>form(roles.accountant,'post',path).send({...payment,reference})))
  assert.deepEqual(results.map(result=>result.status).sort(),[201,409])
  const receipt=results.find(result=>result.status===201).body
  await roles.student.get('/api/payments/'+receipt._id+'/receipt').expect(200).expect('Content-Type',/pdf/)
})
test('certificate issuance, verification, PDF and revocation enforce roles',async()=>{
  const student=await M.User.findOne({email:'student@demo.eduhub.test'})
  const path='/api/certificates'
  const payload={student:String(student._id),title:'Web Foundations',kind:'course'}
  await form(roles.faculty,'post',path).send(payload).expect(403)
  const award=(await form(roles.branchAdmin,'post',path).send(payload).expect(201)).body
  const publicPath='/api/public/verify/'+award.code
  await request(app).get(publicPath).expect(200).expect(res=>assert.equal(res.body.holder,'Ananya Patel'))
  await roles.student.get(path+'/'+award._id+'/pdf').expect(200).expect('Content-Type',/pdf/)
  await form(roles.branchAdmin,'post',path+'/'+award._id+'/revoke').send({}).expect(200)
  await request(app).get(publicPath).expect(200).expect(res=>assert.equal(res.body.revoked,true))
  await roles.student.get(path+'/'+award._id+'/pdf').expect(404)
})
test('student lab scores, internship hours, competitions and notices work through role-specific APIs',async()=>{
  const answer=(await form(roles.student,'post','/api/labs/attempt').send({kind:'networking',challenge:'subnet-hosts',answer:'30'}).expect(201)).body
  assert.equal(answer.score,100)
  const internship=await M.Internship.findOne()
  const path='/api/internships/'+internship._id+'/logs'
  const log=(await form(roles.student,'post',path).send({day:M.dayInIndia(),title:'Plan project',body:'Defined scope.',hours:4}).expect(201)).body
  await form(roles.faculty,'patch',path+'/'+log._id).send({status:'approved',feedback:'Approved.'}).expect(200)
  const logs=(await roles.student.get(path).expect(200)).body
  assert.equal(logs.hours[0].hours,4)
  const competition=await M.Competition.findOne()
  await form(roles.student,'post','/api/competitions/'+competition._id+'/enroll').send({}).expect(200)
  const entries=(await roles.student.get('/api/competitions/'+competition._id+'/entries').expect(200)).body
  assert.ok(entries[0].mine)
  const notices=(await roles.student.get('/api/notifications').expect(200)).body
  await form(roles.student,'put','/api/notifications/'+notices[0]._id).send({}).expect(204)
  const next=(await roles.student.get('/api/notifications').expect(200)).body
  assert.equal(next.find(row=>row._id===notices[0]._id).unread,false)
})
test('refresh rotates credentials and logout revokes the session',async()=>{
  const agent=request.agent(app)
  const session=await form(agent,'post','/api/auth/demo').send({role:'student'}).expect(200)
  assert.match(session.headers['set-cookie'][0],/HttpOnly/i)
  const first=session.headers['set-cookie'].find(value=>value.startsWith('edu_refresh='))
  const rotated=await form(agent,'post','/api/auth/refresh').send({}).expect(200)
  const second=rotated.headers['set-cookie'].find(value=>value.startsWith('edu_refresh='))
  assert.notEqual(first.split(';')[0],second.split(';')[0])
  await form(agent,'post','/api/auth/logout').expect(204)
  await agent.get('/api/auth/me').expect(401)
})
test('timetable filters, placements, achievements and optional feature gates respect student access',async()=>{
  const student=await M.User.findOne({email:'student@demo.eduhub.test'})
  const batch=await M.Batch.findOne({code:'MERN-A'})
  const time=new Date(Date.now()+10*86400000)
  const input={title:'Scheduled practice',batch:String(batch._id),starts:time.toISOString(),closes:new Date(+time+60*60000).toISOString(),classroom:'Lab 1'}
  await form(roles.student,'post','/api/records/timetable').send(input).expect(403)
  const lecture=(await form(roles.faculty,'post','/api/records/timetable').send(input).expect(201)).body
  await form(roles.faculty,'post','/api/records/timetable').send({...input,title:'Conflicting practice'}).expect(409)
  await roles.student.get('/api/records/timetable/'+lecture._id).expect(200)
  const opportunity=await M.Opportunity.findOne()
  const placement=(await form(roles.counsellor,'post','/api/records/placements').send({student:String(student._id),opportunity:String(opportunity._id),date:M.dayInIndia(),status:'interview',feedback:'Interview scheduled.'}).expect(201)).body
  await roles.student.get('/api/records/placements/'+placement._id).expect(200)
  await roles.student.get('/api/placements/eligibility').expect(200)
  await roles.student.get('/api/achievements').expect(200).expect(res=>assert.ok(res.body.xp>=20))
  await roles.student.get('/api/achievements/leaderboard/'+batch.course).expect(200)
  await roles.student.get('/api/assistant/config').expect(200).expect(res=>assert.equal(res.body.enabled,false))
  await roles.student.get('/api/files/config').expect(200).expect(res=>assert.equal(res.body.enabled,false))
})

