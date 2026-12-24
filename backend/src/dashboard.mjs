import { Router } from 'express'
import { inList, scopeFor } from './access.mjs'
import { admins, finance } from './config.mjs'
import * as M from './models.mjs'
import { visible } from './resources.mjs'
import { learningScore } from './achievements.mjs'

const amount = async (model, filter, expression) => {
  const query = model.find(filter)
  query.cast()
  const [row] = await model.aggregate([{ $match: query.getFilter() }, { $group: { _id: null, amount: { $sum: expression } } }])
  return row?.amount || 0
}
const shift = (date, days) => new Date(+date + days * 86400000)
const intersect = (base, extra) => ({ $and: [base, extra] })
const participation = ['present','late']
const countedMarks = [...participation,'absent']
export const dashboardRoutes = Router()
dashboardRoutes.get('/', async (req,res) => {
  const { role, _id } = req.user
  const scope = await scopeFor(req)
  const branch = req.branch
  const now = new Date()
  const today = M.dayInIndia(now)
  const windowDays = [7,14,30].includes(Number(req.query.days)) ? Number(req.query.days) : 7
  const first = M.dayInIndia(shift(now, 1 - windowDays))
  const dateStart = new Date(first + 'T00:00:00+05:30')
  const filter = {}
  if (M.objectId(req.query.course)) filter.course = req.query.course
  if (M.objectId(req.query.batch)) filter.batch = req.query.batch
  const enrollFilter = intersect(await visible(req,'enrollments'),filter)
  const [enrolled, selectedBatch] = await Promise.all([
    Object.keys(filter).length ? M.Enrollment.distinct('student', enrollFilter) : [],
    filter.batch ? M.Batch.findOne(intersect(await visible(req,'batches'),{ _id: filter.batch })).select('course').lean() : null,
  ])
  const studentFilter = { branch, role: 'student', ...(role === 'faculty' ? { _id: inList(scope.students) } : role === 'student' ? { _id } : {}) }
  if (Object.keys(filter).length) (studentFilter.$and ||= []).push({ _id: inList(enrolled) })
  const batchFilter = { ...(filter.course ? { course: filter.course } : {}), ...(filter.batch ? { _id: filter.batch } : {}) }
  const scopedCourse = filter.course || selectedBatch?.course
  const courseFilter = scopedCourse ? { _id: scopedCourse } : filter.batch ? { _id: null } : {}
  const scopedBatch = intersect(await visible(req,'batches'),batchFilter)
  const facultyIds = Object.keys(filter).length ? await M.Batch.distinct('faculty', scopedBatch) : []
  const facultyFilter = { branch, role: 'faculty', ...(Object.keys(filter).length ? { _id: inList(facultyIds) } : {}) }
  const academic = ['superAdmin','branchAdmin','faculty','student'].includes(role)
  const studentView = role === 'student'
  const adminView = admins.includes(role)
  const accountView = finance.includes(role) || studentView
  const attendance = { branch, ...filter, ...(role === 'faculty' ? { $and: [{ batch: inList(scope.batches) }] } : studentView ? { student: _id } : {}) }
  const examFilter = intersect(await visible(req,'exams'),{ ...filter, starts: { $gte: now }, status: 'published' })
  const assignmentFilter = intersect(await visible(req,'assignments'),{ ...filter, due: { $gte: now }, status: 'published' })
  const scopedFees = intersect(await visible(req,'fees'),{ ...(scopedCourse ? { course: scopedCourse } : {}), ...(filter.batch ? { student: inList(enrolled) } : {}) })
  const fees = accountView && Object.keys(filter).length ? await M.Fee.distinct('_id', scopedFees) : null
  const paymentFilter = { branch, ...(studentView ? { student: _id } : {}), ...(fees ? { fee: inList(fees) } : {}) }
  const attempts = { branch, ...filter, status: 'graded', ...(role === 'faculty' ? { $and: [{ batch: inList(scope.batches) }] } : {}) }
  const startToday = new Date(today + 'T00:00:00+05:30')
  const endToday = shift(startToday, 1)
  const schedule = academic ? await visible(req, 'timetable') : null
  const trendQuery = academic ? M.Attendance.find({ ...attendance, day: { $gte: first, $lte: today }, status: inList(countedMarks) }) : null
  if (trendQuery) trendQuery.cast()
  const promises = await Promise.all([
    M.User.countDocuments(studentFilter),
    M.User.countDocuments({ ...studentFilter, active: true }),
    adminView ? M.User.countDocuments(facultyFilter) : 0,
    M.Batch.countDocuments(intersect(scopedBatch,{status:'active'})),
    M.Course.countDocuments(intersect(await visible(req,'courses'),{ ...courseFilter, status:'published' })),
    academic ? M.Attendance.countDocuments({ ...attendance, day: today, status: inList(participation) }) : 0,
    academic ? M.Attendance.countDocuments({ ...attendance, day: today, status: inList(countedMarks) }) : 0,
    academic ? M.Attendance.countDocuments({ ...attendance, status: inList(participation) }) : 0,
    academic ? M.Attendance.countDocuments({ ...attendance, status: inList(countedMarks) }) : 0,
    academic ? M.Exam.find(examFilter).sort('starts').limit(5).select('title starts').lean() : [],
    academic ? M.Assignment.countDocuments(assignmentFilter) : 0,
    accountView ? amount(M.Payment, { ...paymentFilter, date: { $gte: dateStart, $lte: now } }, '$amount') : 0,
    accountView ? amount(M.Fee, scopedFees, { $subtract: ['$amount','$discount'] }) : 0,
    accountView ? amount(M.Payment, paymentFilter, '$amount') : 0,
    ['superAdmin','branchAdmin','counsellor'].includes(role) ? M.User.find(studentFilter).sort({ admissionDate: -1, createdAt: -1 }).limit(5).select('name code admissionDate active').lean() : [],
    M.Batch.find(scopedBatch).sort({ start: 1 }).limit(5).populate('course','title category').populate('faculty','name').lean(),
    ['superAdmin','branchAdmin','counsellor'].includes(role) ? M.User.find({ ...studentFilter, admissionDate: { $gte: dateStart, $lte: now } }).select('admissionDate').limit(15000).lean() : [],
    trendQuery ? M.Attendance.aggregate([{ $match: trendQuery.getFilter() }, { $group: {
      _id: '$day', marked: { $sum: 1 }, present: { $sum: { $cond: [{ $in: ['$status',participation] },1,0] } },
    } }]) : [],
    M.Announcement.find(await visible(req,'announcements')).sort({ createdAt:-1 }).select('title body createdAt priority').limit(4).lean(),
    academic ? M.Lecture.find(intersect(await visible(req,'lectures'),{ ...filter, day: { $gte: first, $lte: today } })).select('course batch faculty minutes day').populate('faculty','name').populate('course','title hours').limit(5000).lean() : [],
    academic && !studentView ? M.Attempt.find(attempts).select('score maximum').limit(15000).lean() : [],
    studentView ? M.Progress.find({ branch, student: _id, complete: true }, 'lesson completedAt').limit(10000).lean() : [],
    M.Enrollment.countDocuments(intersect(enrollFilter,{status:'completed'})),
    M.Enrollment.countDocuments(intersect(enrollFilter,{status:{ $in:['completed','active'] }})),
    schedule ? M.Schedule.find(intersect(schedule, { ...filter, starts: { $lt: endToday }, closes: { $gt: startToday } }))
      .sort({ starts: 1, _id: 1 }).limit(30).populate('batch', 'title').select('title starts closes batch classroom').lean() : [],
    schedule ? M.Schedule.find(intersect(schedule, { ...filter, starts: { $gte: endToday } }))
      .sort({ starts: 1, _id: 1 }).limit(4).populate('batch', 'title').select('title starts closes batch classroom').lean() : [],
    adminView ? M.AuditLog.find({ branch }).select('action createdAt actor').populate('actor','name').sort({ createdAt: -1 }).limit(5).lean() : [],
    adminView ? M.User.countDocuments({ ...facultyFilter, active: true }) : 0,
    academic && !studentView ? M.Submission.countDocuments({ branch, ...filter, status: { $in: ['submitted','inReview'] },
      ...(role === 'faculty' ? { $and: [{ batch: inList(scope.batches) }] } : {}) }) : 0,
    studentView ? M.Assignment.find(assignmentFilter).sort({ due: 1 }).limit(8).select('title due').lean() : [],
    studentView ? M.Curriculum.find(intersect(await visible(req,'curriculum'),{ type: { $in: ['Lesson','Practical','Topic','Quiz'] }, ...(!scopedCourse ? {} : {course:scopedCourse}) }))
      .select('course title order type').sort({ order: 1, _id: 1 }).lean() : [],
    studentView ? M.Course.find(intersect(await visible(req,'courses'), courseFilter)).select('title category hours').sort('title').lean() : [],
    adminView ? M.Internship.countDocuments(intersect(await visible(req,'internships'), { ...filter, status: 'active' })) : 0,
    M.Batch.countDocuments(intersect(scopedBatch,{status:'upcoming'})),
  ])
  const [students,activeStudents,faculty,batches,courses,present,marked,everPresent,everMarked,upcomingExams,assignments,collection,billed,paid,recent,activeBatches,admissions,attendanceDays,notices,lectures,grades,progress,completed,enrollmentCount,agenda,nextClasses,auditActivity,activeFaculty,pendingReviews,deadlines,lessons,studentCourses,internships,upcomingBatches] = promises
  const trend = Array.from({ length: windowDays }, (_, index) => {
    const date = M.dayInIndia(shift(now,index + 1 - windowDays))
    return { date, admissions: 0, attendance: 0, marked: 0 }
  })
  const bucket = new Map(trend.map(row => [row.date,row]))
  admissions.forEach(row => { const target = bucket.get(M.dayInIndia(row.admissionDate)); if (target) target.admissions++ })
  attendanceDays.forEach(row => {
    const target = bucket.get(row._id)
    if (target) { target.marked = row.marked; target.attendance = row.present }
  })
  const tally = new Map()
  for (const lecture of lectures) {
    const key = String(lecture.faculty?._id)
    const row = tally.get(key) || { name: lecture.faculty?.name || 'Faculty', minutes: 0, sessions: 0 }
    row.minutes += lecture.minutes
    row.sessions++
    tally.set(key,row)
  }
  const performance = grades.length ? Math.round(grades.reduce((total,row) => total + (row.maximum ? row.score / row.maximum : 0),0) * 100 / grades.length) : null
  const dates = new Set(progress.filter(row => row.completedAt).map(row => M.dayInIndia(row.completedAt)))
  let streak = 0
  const yesterday = dates.has(today) ? 0 : -1
  while (dates.has(M.dayInIndia(shift(now,yesterday-streak)))) streak++
  const xp=studentView?(await learningScore(branch,_id,progress.length)).xp:0
  const done = new Set(progress.map(row => String(row.lesson)))
  const lessonsByCourse = Map.groupBy(lessons, row => String(row.course))
  const courseProgress = studentCourses.map(course => {
    const items = lessonsByCourse.get(String(course._id)) || []
    return { ...course, completed: items.filter(item => done.has(String(item._id))).length, total: items.length,
      next: items.find(item => !done.has(String(item._id)))?._id }
  })
  res.json({
    metrics: { students,activeStudents,faculty,activeFaculty,batches,upcomingBatches,courses,attendance:marked ? Math.round(present * 100 / marked) : null, attendanceOverall:everMarked ? Math.round(everPresent * 100 / everMarked) : null, present,marked,assignments,pendingReviews,collection,billed,paid,pending: Math.max(0,billed-paid),exams:upcomingExams.length, performance, completion:enrollmentCount ? Math.round(completed*100/enrollmentCount) : null, completed:progress.length, xp, streak, internships },
    trend,recent,activeBatches,upcomingExams,notices,activity:[...tally.values()].sort((a,b) => b.minutes-a.minutes).slice(0,5),
    agenda,nextClasses,auditActivity,deadlines,courseProgress,
    recordedTodayMinutes: lectures.filter(row => row.day === today).reduce((total,row) => total+row.minutes,0),
    lectureMinutes:lectures.reduce((total,row) => total+row.minutes,0), today, windowDays,
  })
})

