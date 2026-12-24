import mongoose from 'mongoose'
import { roles } from './config.mjs'

const { Schema, model } = mongoose
const ref = (name, required = true) => ({ type: Schema.Types.ObjectId, ref: name, required })
const str = (max = 200, required = false) => ({ type: String, required, maxlength: max, trim: true })
const num = (max = 100, value = 0) => ({ type: Number, min: 0, max, default: value })
const state = (values, initial = values[0]) => ({ type: String, enum: values, default: initial })
const build = (name, fields, indexes = [], branchScoped = true) => {
  const schema = new Schema({ ...(branchScoped ? { branch: ref('Branch') } : {}), ...fields }, { timestamps: true, strict: 'throw' })
  if (branchScoped) schema.index({ branch: 1, createdAt: -1 })
  for (const [keys, options] of indexes) schema.index(keys, options)
  return model(name, schema)
}

export const Branch = build('Branch', { name: str(120, true), code: str(20, true), city: str(120), active: { type: Boolean, default: true } }, [[{ code: 1 }, { unique: true }]], false)
export const User = build('User', {
  name: str(120, true), email: { ...str(254, true), lowercase: true },
  password: { ...str(100, true), select: false }, role: { type: String, enum: roles, required: true },
  code: str(40, true), phone: str(30), photo: str(2048), education: str(250), specialization: str(250),
  active: { type: Boolean, default: true }, admissionDate: Date, lastLogin: Date,
  resetHash: { type: String, select: false }, resetExpires: { type: Date, select: false },
}, [[{ email: 1 }, { unique: true }], [{ code: 1 }, { unique: true }], [{ branch: 1, role: 1, active: 1 }, {}]])
export const Session = build('Session', { user: ref('User'), hash: { type: String, required: true, select: false }, expires: Date, agent: str(300) }, [[{ expires: 1 }, { expireAfterSeconds: 0 }], [{ user: 1 }, {}]], false)
export const AuditLog = build('AuditLog', { actor: ref('User', false), action: str(100, true), target: str(120), detail: Schema.Types.Mixed })
export const Course = build('Course', {
  title: str(150, true), code: str(28, true), category: str(100), description: str(3000), hours: num(10000, 40),
  fee: num(100000000), status: state(['draft', 'published', 'archived']),
}, [[{ branch: 1, code: 1 }, { unique: true }]])
export const Curriculum = build('Curriculum', {
  course: ref('Course'), parent: ref('Curriculum', false), type: { ...state(['Module','Chapter','Topic','Lesson','Practical','Assignment','Quiz','Subject','Assessment']), required: true },
  title: str(150, true), order: num(100000), minutes: num(6000), body: str(80000), videoUrl: str(2048), materialUrl: str(2048),
  status: state(['draft', 'published', 'archived']),
}, [[{ branch: 1, course: 1, parent: 1, order: 1 }, {}]])
export const CurriculumRevision = build('CurriculumRevision', {
  item: ref('Curriculum'), editor: ref('User'), previous: { type: Schema.Types.Mixed, required: true },
}, [[{ branch: 1, item: 1, createdAt: -1 }, {}]])
export const Batch = build('Batch', {
  title: str(150, true), code: str(40, true), course: ref('Course'), faculty: ref('User'),
  start: { type: Date, required: true }, end: { type: Date, required: true }, timing: str(100), classroom: str(100), status: state(['active','upcoming','completed','archived']),
  capacity: { type: Number, min: 1, max: 1000 },
  attendanceRevision: { type: Number, select: false }, enrollmentRevision: { type: Number, select: false },
}, [[{ branch: 1, code: 1 }, { unique: true }], [{ branch: 1, faculty: 1 }, {}]])
export const Enrollment = build('Enrollment', {
  student: ref('User'), batch: ref('Batch'), course: ref('Course'), date: { type: Date, default: Date.now },
  status: state(['active','completed','withdrawn']),
}, [[{ branch: 1, student: 1, course: 1 }, { unique: true }], [{ branch: 1, batch: 1, status: 1 }, {}]])
export const Attendance = build('Attendance', {
  student: ref('User'), batch: ref('Batch'), course: ref('Course'), faculty: ref('User'), day: str(10, true),
  status: state(['present','absent','late','leave']), note: str(300),
}, [[{ batch: 1, student: 1, day: 1 }, { unique: true }], [{ branch: 1, day: 1 }, {}], [{ branch: 1, batch: 1, day: 1 }, {}]])
export const AttendanceDay = build('AttendanceDay', {
  batch: ref('Batch'), day: str(10, true),
  status: state(['holiday','cancelled']), note: str(300),
}, [[{ branch: 1, batch: 1, day: 1 }, { unique: true }]])
export const FacultyMark = build('FacultyMark',{
  faculty:ref('User'),day:str(10,true),status:state(['present','absent','late','leave']),note:str(300),
},[[{branch:1,faculty:1,day:1},{unique:true}]])
export const Lecture = build('Lecture', {
  course: ref('Course'), batch: ref('Batch'), faculty: ref('User'), day: str(10, true),
  chapter: str(150), title: str(150, true), practical: str(200), minutes: { ...num(720), min: 1 },
  notes: str(3000), nextTopic: str(150),
}, [[{ branch: 1, batch: 1, day: 1 }, {}]])
export const Schedule = build('Schedule', {
  course: ref('Course'), batch: ref('Batch'), faculty: ref('User'), title: str(150,true),
  starts: {type:Date,required:true}, closes: {type:Date,required:true}, classroom:str(100),
}, [[{branch:1,batch:1,starts:1},{}],[{branch:1,faculty:1,starts:1},{}]])
export const Assignment = build('Assignment', {
  course: ref('Course'), batch: ref('Batch', false), faculty: ref('User'), title: str(150, true), instructions: str(10000),
  due: { type: Date, required: true }, maximum: { ...num(10000, 100), min: 1 }, materialUrl: str(2048),
  allowResubmission: { type: Boolean, default: false }, status: state(['draft','published','archived']),
})
export const Submission = build('Submission', {
  assignment: ref('Assignment'), student: ref('User'), course: ref('Course'), batch: ref('Batch'),
  body: str(50000), attachment: str(2048), late: Boolean, marks: num(10000), feedback: str(4000), status: state(['submitted','inReview','graded']),
}, [[{ assignment: 1, student: 1 }, { unique: true }]])
export const AssignmentWork = build('AssignmentWork', {
  assignment: ref('Assignment'), student: ref('User'),
}, [[{ assignment: 1, student: 1 }, { unique: true }]])
const questionTypes = ['single','boolean','multiple','blank','short','practical','coding']
export const Question = build('Question', {
  course: ref('Course'), faculty: ref('User'), prompt: str(3000, true), kind: state(questionTypes), options: [String],
  answer: [String], points: { ...num(1000, 1), min: 1 },
})
export const Exam = build('Exam', {
  course: ref('Course'), batch: ref('Batch'), faculty: ref('User'), title: str(150, true), description: str(4500),
  starts: { type: Date, required: true }, closes: { type: Date, required: true }, duration: { ...num(480, 60), min: 1 },
  questions: [ref('Question')], negative: num(1000), randomize: { type: Boolean, default: true },
  status: state(['draft','published','results','archived']),
})
const examQuestion = new Schema({ prompt: String, kind: String, options: [String], answer: [String], points: Number })
export const Attempt = build('Attempt', {
  exam: ref('Exam'), student: ref('User'), batch: ref('Batch'), course: ref('Course'), expires: Date,
  questions: [examQuestion], answers: { type: Map, of: [String] }, manual: { type: Map, of: Number },
  score: Number, maximum: Number, negative: Number, submitted: Date,
  status: state(['inProgress','review','graded']),
}, [[{ exam: 1, student: 1 }, { unique: true }], [{ status: 1, expires: 1 }, {}]])
export const Fee = build('Fee', {
  student: ref('User'), course: ref('Course'), title: str(150, true), amount: { ...num(100000000), min: 1 },
  discount: num(100000000), due: { type: Date, required: true },
})
export const Payment = build('Payment', {
  fee: ref('Fee'), student: ref('User'), amount: { ...num(100000000), min: 1 }, method: state(['cash','upi','bank','other']),
  reference: str(150, true), date: { type: Date, required: true }, recordedBy: ref('User'),
}, [[{ branch: 1, reference: 1 }, { unique: true }], [{ branch: 1, fee: 1 }, {}]])
export const Certificate = build('Certificate', {
  student: ref('User'), course: ref('Course', false), title: str(150, true),
  kind: state(['course','internship','participation','winner','runner-up']),
  code: str(50, true), holder: str(150, true), issued: { type: Date, default: Date.now }, revoked: { type: Boolean, default: false },
}, [[{ code: 1 }, { unique: true }]])
export const Announcement = build('Announcement', {
  batch: ref('Batch', false), title: str(150, true), body: str(10000, true),
  author: ref('User'), priority: state(['normal','important']),
})
export const ReadNotice = build('ReadNotice', { notice: ref('Announcement'), user: ref('User') }, [[{ notice: 1, user: 1 }, { unique: true }]])
export const Progress = build('Progress', {
  student: ref('User'), course: ref('Course'), lesson: ref('Curriculum'), complete: Boolean, bookmarked: Boolean,
  completedAt: Date,
}, [[{ student: 1, lesson: 1 }, { unique: true }]])
export const Internship = build('Internship', {
  title: str(150, true), mentor: ref('User'), course: ref('Course'), batch: ref('Batch'), hours: { ...num(1200, 120), min: 1 },
  description: str(6000), status: state(['active','completed','archived']),
})
export const InternshipLog = build('InternshipLog', {
  internship: ref('Internship'), student: ref('User'), batch: ref('Batch'), day: str(10, true), title: str(150, true),
  body: str(6000), hours: { ...num(24), min: 0.25 }, feedback: str(3000), status: state(['pending','approved','returned']),
}, [[{ internship: 1, student: 1, day: 1 }, { unique: true }]])
export const InternshipTask=build('InternshipTask',{
  internship:ref('Internship'),title:str(150,true),instructions:str(8000,true),
  due:{type:Date,required:true},student:ref('User',false),mentor:ref('User'),
},[[{branch:1,internship:1,due:1},{}]])
export const InternshipProject=build('InternshipProject',{
  internship:ref('Internship'),student:ref('User'),title:str(150,true),body:str(12000),
  attachment:str(2048),status:state(['submitted','graded']),score:num(100),feedback:str(4000),
},[[{internship:1,student:1},{unique:true}]])
export const Competition = build('Competition', {
  title: str(150, true), category: str(70), description: str(6000), starts: { type: Date, required: true },
  duration: { ...num(600, 60), min: 1 }, rounds: { ...num(20, 1), min: 1 }, round: { ...num(20, 1), min: 1 },
  status: state(['upcoming','live','completed']), startedAt: Date,
})
export const CompetitionEntry = build('CompetitionEntry', {
  competition: ref('Competition'), student: ref('User'), name: str(150, true), score: num(1000000),
  qualified: { ...num(20, 1), min: 1 }, award: state(['none','winner','runner-up']),
}, [[{ competition: 1, student: 1 }, { unique: true }], [{ competition: 1, score: -1 }, {}]])
export const Opportunity = build('Opportunity', {
  title: str(150, true), employer: str(150, true), location: str(150), kind: state(['job','internship']),
  description: str(6000), url: str(2048), closes: Date,
})
export const Placement = build('Placement',{
  student:ref('User'),opportunity:ref('Opportunity'),date:{type:Date,required:true},
  status:state(['applied','interview','placed','declined']),feedback:str(3000),
},[[{branch:1,student:1,opportunity:1},{unique:true}]])
export const Portfolio = build('Portfolio', {
  student: ref('User'), headline: str(160), summary: str(3000), skills: str(3000), education: str(3000),
  experience: str(6000), links: str(3000),
}, [[{ student: 1 }, { unique: true }]])
export const Discussion = build('Discussion', {
  course: ref('Course'), batch: ref('Batch'), author: ref('User'), parent: ref('Discussion', false), title: str(150),
  body: str(6000, true),
})
export const LabSubmission = build('LabSubmission', {
  student: ref('User'), challenge: str(80, true), kind: state(['programming','networking','hardware','defense']),
  score: num(100), source: str(18000),
})
export const Settings = build('Settings', { timezone: str(80), attendanceAlert: num(100, 75), brandName: str(120), tagline: str(120) }, [[{ branch: 1 }, { unique: true }]])
export const Attachment = build('Attachment', { owner: ref('User'), publicId: str(300,true), filename: str(120,true), bytes: num(5*1024*1024) }, [[{ publicId: 1 }, {unique:true}]])
export const dayInIndia = (date = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
export const objectId = value => typeof value === 'string' && /^[a-f\d]{24}$/i.test(value)

