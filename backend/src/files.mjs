import { extname,basename } from 'node:path'
import { randomBytes } from 'node:crypto'
import { Router } from 'express'
import multer from 'multer'
import { v2 as cloudinary } from 'cloudinary'
import { rateLimit } from 'express-rate-limit'
import { academic, admins, HttpError } from './config.mjs'
import { allow, audit } from './auth.mjs'
import { requireRecord } from './access.mjs'
import { Assignment, Attachment, Curriculum, Internship, InternshipProject, Submission } from './models.mjs'
import { visible } from './resources.mjs'

const credentials=()=>({
  cloud_name:process.env.CLOUDINARY_CLOUD_NAME,
  api_key:process.env.CLOUDINARY_API_KEY,
  api_secret:process.env.CLOUDINARY_API_SECRET,
})
const enabled=()=>Object.values(credentials()).every(Boolean)
const requireProvider=(req,res,next)=>{
  if(!enabled())throw new HttpError(503,'File storage is disabled for this environment.')
  cloudinary.config({...credentials(),secure:true})
  next()
}
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:5*1024*1024,files:1,fields:0}})
const limit=rateLimit({limit:12,windowMs:60*60*1000,standardHeaders:'draft-8',legacyHeaders:false})
const zip=(buf)=>buf.subarray(0,4).equals(Buffer.from([0x50,0x4b,0x03,0x04]))
const signatures={
  pdf:buffer=>buffer.subarray(0,5).toString()==='%PDF-',
  png:buffer=>buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),
  jpg:buffer=>buffer.subarray(0,3).equals(Buffer.from([255,216,255])),
  jpeg:buffer=>buffer.subarray(0,3).equals(Buffer.from([255,216,255])),
  webp:buffer=>buffer.subarray(0,4).toString()==='RIFF'&&buffer.subarray(8,12).toString()==='WEBP',
  zip,docx:zip,
  txt:buffer=>{try{return !new TextDecoder('utf-8',{fatal:true}).decode(buffer).includes('\0')}catch{return false}},
}
for(const extension of ['py','ts','js','html','css','md','json','sql','java','cpp','c'])signatures[extension]=signatures.txt

export const fileRoutes=Router()
fileRoutes.get('/config',(req,res)=>res.json({enabled:enabled()}))
fileRoutes.post('/',allow(...academic,'student'),limit,requireProvider,upload.single('file'),async(req,res)=>{
  if(!req.file)throw new HttpError(400,'Choose a file to upload.')
  const original=basename(req.file.originalname).replace(/[^a-z0-9_. -]/gi,'_').slice(-110)
  const extension=extname(original).slice(1).toLowerCase()
  if(!Object.hasOwn(signatures,extension)||!signatures[extension](req.file.buffer))throw new HttpError(400,'File type or content is not supported.')
  const publicId='eduhub/'+req.branch+'/'+randomBytes(18).toString('hex')+'.'+extension
  await new Promise((resolve,reject)=>{
    const stream=cloudinary.uploader.upload_stream({resource_type:'raw',type:'authenticated',public_id:publicId,overwrite:false,timeout:20000},(error,result)=>{
      if(error||!result)reject(new HttpError(502,'File storage is temporarily unavailable.'))
      else resolve(result)
    })
    stream.end(req.file.buffer)
  })
  let record
  try { record=await Attachment.create({branch:req.branch,owner:req.user._id,publicId,filename:original,bytes:req.file.size}) }
  catch(error) { await cloudinary.uploader.destroy(publicId,{type:'authenticated',resource_type:'raw'}).catch(()=>{});throw error }
  await audit(req,'file.uploaded',record._id,{bytes:record.bytes})
  res.status(201).json({url:'/api/files/'+record._id,filename:record.filename})
})
fileRoutes.get('/:id',requireProvider,async(req,res)=>{
  const file=await requireRecord(Attachment,req,req.params.id)
  const path='/api/files/'+file._id
  const sameOwner=String(file.owner)===String(req.user._id)
  let authorized=sameOwner||admins.includes(req.user.role)
  if(!authorized&&['faculty','student'].includes(req.user.role)){
    const [assignment,curriculum]=await Promise.all([
      Assignment.exists({$and:[await visible(req,'assignments'),{materialUrl:path}]}),
      Curriculum.exists({$and:[await visible(req,'curriculum'),{materialUrl:path}]}),
    ])
    authorized=Boolean(assignment||curriculum)
    if(!authorized&&req.user.role==='faculty'){
      const authored=await Assignment.distinct('_id',{branch:req.branch,faculty:req.user._id})
      const mentored=await Internship.distinct('_id',{branch:req.branch,mentor:req.user._id})
      authorized=Boolean(await Submission.exists({branch:req.branch,assignment:{$in:authored},attachment:path})||await InternshipProject.exists({branch:req.branch,internship:{$in:mentored},attachment:path}))
    }
  }
  if(!authorized)throw new HttpError(404,'File not found.')
  const link=cloudinary.utils.private_download_url(file.publicId,undefined,{resource_type:'raw',type:'authenticated',expires_at:Math.floor(Date.now()/1000)+60,attachment:true})
  res.redirect(302,link)
})

