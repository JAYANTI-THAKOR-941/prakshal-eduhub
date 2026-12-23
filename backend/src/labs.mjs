import { Router } from 'express'
import { z } from 'zod'
import { allow } from './auth.mjs'
import { academic, HttpError } from './config.mjs'
import { LabSubmission } from './models.mjs'
import { note, text } from './resources.mjs'

const tracks = {
  networking: [{id:'subnet-hosts',question:'How many usable host addresses are available in a conventional IPv4 /27 subnet?',options:['14','30','32','62'],correct:'30',explanation:'A /27 has 32 addresses. The network and broadcast addresses leave 30 usable addresses.'},{id:'osi-transport',question:'Which OSI layer handles transport services such as TCP?',options:['Network','Transport','Presentation','Physical'],correct:'Transport',explanation:'Transport is layer 4. It provides end-to-end data transfer.'},{id:'dhcp-purpose',question:'Which service provides IP leases automatically?',options:['DNS','HTTPS','DHCP','NTP'],correct:'DHCP',explanation:'DHCP leases addresses and supplies network settings.'}],
  hardware: [{id:'memory',question:'Which component temporarily holds data used by running programs?',options:['SSD','RAM','PSU','Network card'],correct:'RAM',explanation:'RAM stores working data while the computer is powered.'},{id:'display',question:'Which interface commonly carries both digital video and audio to a monitor?',options:['RJ45','HDMI','SATA','PS/2'],correct:'HDMI',explanation:'HDMI connects a display and can carry both audio and video.'},{id:'boot-check',question:'A desktop has no power lights. Which check should you make first?',options:['Reinstall the OS','Confirm the power cable and outlet','Format the drive','Update GPU drivers'],correct:'Confirm the power cable and outlet',explanation:'Start by confirming the device receives power.'}],
  defense: [{id:'verify-sender',question:'An unexpected email asks you to sign in through its link. What is the safest first action?',options:['Open the link','Reply with your password','Verify the request through a trusted channel','Forward to all students'],correct:'Verify the request through a trusted channel',explanation:'Use a known official channel to verify the request and report suspicious messages.'},{id:'incident-triage',question:'A login log shows an unfamiliar successful sign-in. Which response is appropriate?',options:['Delete the log','Preserve evidence and notify the response team','Post the log publicly','Ignore it'],correct:'Preserve evidence and notify the response team',explanation:'Preserve the evidence, verify the alert and follow your incident response procedure.'},{id:'password-hygiene',question:'What reduces the effect of one service exposing a password?',options:['Use the same long password everywhere','Use a distinct password for each service','Change your username only','Share passwords with teammates'],correct:'Use a distinct password for each service',explanation:'Unique passwords prevent reuse across accounts.'}],
}
export const labRoutes=Router()
labRoutes.use(allow(...academic,'student'))
labRoutes.get('/challenges',(req,res)=>res.json(Object.fromEntries(Object.entries(tracks).map(([key,items])=>[key,items.map(({id,question,options})=>({id,question,options}))]))))
labRoutes.get('/history',async(req,res)=>res.json(await LabSubmission.find({branch:req.branch,student:req.user._id}).sort({createdAt:-1}).limit(40).lean()))
labRoutes.post('/attempt',async(req,res)=>{
  const input=z.strictObject({kind:z.enum(['programming','networking','hardware','defense']),challenge:text(80),answer:note(500).optional(),source:note(18000).optional()}).parse(req.body)
  const question=tracks[input.kind]?.find(row=>row.id===input.challenge)
  if(input.kind!=='programming'&&!question) throw new HttpError(404,'Challenge not found.')
  if(input.kind==='programming'&&!input.source) throw new HttpError(400,'Save your code before submitting.')
  const score=question?(question.correct===input.answer?100:0):undefined
  const result=await LabSubmission.create({branch:req.branch,student:req.user._id,kind:input.kind,challenge:input.challenge,source:input.source,score})
  res.status(201).json({id:result._id,score,explanation:question?.explanation})
})

