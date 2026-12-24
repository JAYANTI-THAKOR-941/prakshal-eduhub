import { Router } from 'express'
import { randomBytes } from 'node:crypto'
import writeExcelFile from 'write-excel-file/node'
import { z } from 'zod'
import { academic, admissions, admins, finance, HttpError } from './config.mjs'
import { allow, audit, emailSchema, passwordSchema } from './auth.mjs'
import { Attendance, Payment, User, dayInIndia } from './models.mjs'
import { inList } from './access.mjs'
import { createPerson, note, text } from './resources.mjs'
import { pdf } from './operations.mjs'
import { emailConfigured, sendWelcomeEmail } from './mail.mjs'
import { spreadsheetRows, spreadsheetUpload } from './spreadsheets.mjs'
import { attendanceFilter } from './attendance.mjs'

export const reportRoutes=Router()
const cell = value => typeof value==='string' && /^[=+\-@\t\r]/.test(value) ? "'"+value : (value??'')
const csv = (res,filename,rows) => {
  res.type('text/csv').attachment(filename).send('\uFEFF'+rows.map(row=>row.map(value=>'"'+String(cell(value)).replaceAll('"','""')+'"').join(',')).join('\r\n'))
}
const workbook = async (res,filename,rows) => {
  const data=rows.map((row,index)=>row.map(value=>({ value:value??'', ...(index===0?{fontWeight:'bold'}:{}) })))
  const buffer=await writeExcelFile(data,{ columns:rows[0].map(()=>({width:24})) }).toBuffer()
  res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').attachment(filename)
  res.end(buffer)
}
reportRoutes.get('/students',allow(...admissions),async (req,res)=>{
  const rows=await User.find({branch:req.branch,role:'student'}).sort('name').select('code name email phone education active admissionDate').limit(10000).lean()
  const data=[['Student ID','Name','Email','Phone','Education','Active','Admission date'],...rows.map(row=>[row.code,row.name,row.email,row.phone,row.education,row.active?'Yes':'No',row.admissionDate?dayInIndia(row.admissionDate):''])]
  if(req.query.format==='xlsx') return workbook(res,'students.xlsx',data)
  csv(res,'students.csv',data)
})
const importFields = {
  name: text(120), email: emailSchema, phone: note(30).optional(), education: note(250).optional(), specialization: note(250).optional(),
}
for (const [kind, permissions] of [['students', admissions], ['faculty', admins]]) {
  const optional = kind === 'faculty' ? ['phone', 'education', 'specialization'] : ['phone', 'education']
  reportRoutes.post('/' + kind + '/import', allow(...permissions), spreadsheetUpload, async (req, res) => {
    const options = z.strictObject({
      preview: z.enum(['true','false']).optional(), sendWelcome: z.enum(['true','false']).optional(), password: z.string().optional(),
    }).parse(req.body)
    const source = await spreadsheetRows(req.file, { required: ['name','email'], optional, limit: 100 })
    const schema = z.object(importFields)
    const rows = source.map(({ row, values }) => ({ row, values, parsed: schema.safeParse(values) }))
    const emails = rows.flatMap(({ parsed }) => parsed.success ? [parsed.data.email] : [])
    const duplicates = new Set(await User.distinct('email', { email: inList(emails) }))
    const seen = new Set()
    const errors = []
    const ready = []
    for (const entry of rows) {
      const { row, parsed } = entry
      if (!parsed.success) {
        errors.push({ row, error: parsed.error.issues.map(issue => issue.path.join('.') + ': ' + issue.message).join(' · ') })
      } else if (seen.has(parsed.data.email) || duplicates.has(parsed.data.email)) {
        errors.push({ row, error: seen.has(parsed.data.email) ? 'Duplicate email in this file.' : 'Email already exists.' })
      } else {
        ready.push({ row, ...parsed.data })
      }
      if (parsed.success) seen.add(parsed.data.email)
    }
    if (options.preview === 'true') {
      return res.json({ ready: ready.length, rows: rows.map(({ row, values }) => ({
        row, name: values.name.slice(0, 120), email: values.email.slice(0, 254),
        error: errors.find(entry => entry.row === row)?.error,
      })) })
    }
    const welcomeEnabled = options.sendWelcome === 'true'
    if (welcomeEnabled && !emailConfigured()) throw new HttpError(503, 'Configure email delivery before enabling welcome emails.')
    const sharedPassword = ready.length && !welcomeEnabled ? passwordSchema.parse(options.password) : undefined
    const deliveries = []
    let imported = 0
    for (const { row, ...values } of ready) {
      const password = sharedPassword ?? randomBytes(18).toString('base64url')
      try {
        const account = await createPerson(req, kind, { ...values, password })
        imported++
        if (welcomeEnabled) deliveries.push({ row, status: await sendWelcomeEmail(account, password) })
      } catch (error) {
        if (error.code !== 11000) throw error
        errors.push({ row, error: 'Email already exists.' })
      }
    }
    errors.sort((a,b) => a.row - b.row)
    const unsentRows = deliveries.filter(delivery => delivery.status !== 'sent').map(delivery => delivery.row)
    const welcomeEmails = { enabled: welcomeEnabled, sent: deliveries.length - unsentRows.length, unsentRows }
    await audit(req, kind + '.imported', '', { imported, errors, welcomeEmails })
    res.json({ imported, errors, welcomeEmails })
  })
}
reportRoutes.get('/attendance',allow(...academic,'student'),async (req,res)=>{
  const filter=await attendanceFilter(req)
  const rows=await Attendance.find(filter).sort({day:-1,_id:1}).populate('student','name code').populate('batch','title').limit(10001).lean()
  if(rows.length>10000) throw new HttpError(400,'Choose a smaller period or a batch to export at most 10,000 attendance marks.')
  const data=[['Date','Student ID','Name','Batch','Status','Note'],...rows.map(row=>[row.day,row.student?.code,row.student?.name,row.batch?.title,row.status,row.note])]
  if(req.query.format==='pdf') return pdf(res,'attendance.pdf',doc=>{
    doc.fontSize(20).text('Attendance report').moveDown().fontSize(9)
    for(const row of data.slice(1)) doc.text(row.filter(Boolean).join('  |  '))
  })
  return workbook(res,'attendance.xlsx',data)
})
reportRoutes.get('/collections',allow(...finance),async (req,res)=>{
  const filter={branch:req.branch}
  const input=z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).safeParse(req.query.month)
  if(input.success) {
    const from=new Date(input.data+'-01T00:00:00+05:30')
    const [year,month]=input.data.split('-').map(Number)
    const to=new Date(Date.UTC(year,month,1)-330*60_000)
    filter.date={$gte:from,$lt:to}
  }
  const rows=await Payment.find(filter).sort({date:-1}).populate('student','name code').limit(10000).lean()
  csv(res,'collections.csv',[['Date','Student','Student ID','Amount (INR)','Method','Reference'],...rows.map(row=>[dayInIndia(row.date),row.student?.name,row.student?.code,row.amount,row.method,row.reference])])
})

