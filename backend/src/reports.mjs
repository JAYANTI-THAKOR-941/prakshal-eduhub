import { Router } from 'express'
import { randomBytes } from 'node:crypto'
import { readSheet } from 'read-excel-file/node'
import writeExcelFile from 'write-excel-file/node'
import multer from 'multer'
import { parse } from 'csv-parse/sync'
import { z } from 'zod'
import { academic, admissions, finance, HttpError } from './config.mjs'
import { allow, passwordSchema } from './auth.mjs'
import { Attendance, Payment, User, dayInIndia, objectId } from './models.mjs'
import { inList, scopeFor } from './access.mjs'
import { createPerson } from './resources.mjs'
import { pdf } from './operations.mjs'
import { emailConfigured, sendWelcomeEmail } from './mail.mjs'

export const reportRoutes=Router()
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:650_000,files:1,fields:2}})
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
reportRoutes.post('/students/import',allow(...admissions),upload.single('file'),async (req,res)=>{
  const welcomeEnabled = emailConfigured()
  const sharedPassword = welcomeEnabled ? undefined : passwordSchema.parse(req.body.password)
  if(!req.file || !/\.(xlsx|csv)$/i.test(req.file.originalname)) throw new HttpError(400,'Attach a CSV or XLSX file.')
  let rows
  try {
    if(/\.xlsx$/i.test(req.file.originalname)) {
      const sheet=await readSheet(req.file.buffer)
      if(!sheet.length || sheet.length>101 || sheet.some(row=>row.length>8)) throw new Error('Import too large.')
      const values=sheet.map(row=>row.map(value=>String(value??'').trim()))
      const [headers,...entries]=values
      rows=entries.map(row=>Object.fromEntries(headers.map((header,index)=>[header,row[index]||''])))
    } else {
      rows=parse(req.file.buffer,{columns:true,bom:true,skip_empty_lines:true,trim:true,to:100})
    }
  } catch { throw new HttpError(400,'Use a valid spreadsheet with up to 100 rows and name, email, phone and education headers.') }
  if(!rows?.length) throw new HttpError(400,'No students were found in the file.')
  const errors=[]
  const deliveries = []
  let emailBatch = []
  let imported=0
  for(const [index,row] of rows.entries()) {
    const password = sharedPassword ?? randomBytes(18).toString('base64url')
    try {
      const account = await createPerson(req, 'students', { name: row.name, email: row.email, phone: row.phone || '', education: row.education || '', password })
      imported++
      if (welcomeEnabled) emailBatch.push(sendWelcomeEmail(account, password).then(status => ({ row: index + 2, status })))
    } catch (error) {
      errors.push({ row: index + 2, error: error.code === 11000 ? 'Email already exists.' : 'Name or email is missing or invalid.' })
    }
    if (emailBatch.length === 5) {
      deliveries.push(...await Promise.all(emailBatch))
      emailBatch = []
    }
  }
  deliveries.push(...await Promise.all(emailBatch))
  const unsentRows = deliveries.filter(delivery => delivery.status !== 'sent').map(delivery => delivery.row)
  res.json({ imported, errors, welcomeEmails: { enabled: welcomeEnabled, sent: deliveries.length - unsentRows.length, unsentRows } })
})
reportRoutes.get('/attendance',allow(...academic,'student'),async (req,res)=>{
  const scope=await scopeFor(req)
  const filter={branch:req.branch,...(req.user.role==='student'?{student:req.user._id}:req.user.role==='faculty'?{batch:inList(scope.batches)}:{})}
  if(objectId(req.query.batch)) (filter.$and||=[]).push({batch:req.query.batch})
  if(typeof req.query.month==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(req.query.month)) filter.day={$regex:'^'+req.query.month}
  const rows=await Attendance.find(filter).sort({day:-1}).populate('student','name code').populate('batch','title').limit(10000).lean()
  const data=[['Date','Student ID','Name','Batch','Status'],...rows.map(row=>[row.day,row.student?.code,row.student?.name,row.batch?.title,row.status])]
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

