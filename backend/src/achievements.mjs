import { Router } from 'express'
import { allow } from './auth.mjs'
import { requireRecord } from './access.mjs'
import { Course,Enrollment,LabSubmission,Progress,User,dayInIndia } from './models.mjs'
import { visible } from './resources.mjs'

const day=86400000
const practiceCount=async(branch,student)=>{
  const completed=await LabSubmission.aggregate([
    {$match:{branch,student,$or:[{score:100},{kind:'programming'}]}},
    {$group:{_id:{kind:'$kind',challenge:'$challenge'}}},
    {$count:'total'},
  ])
  return completed[0]?.total||0
}
export async function learningScore(branch,student,completed){
  const count=completed??await Progress.countDocuments({branch,student,complete:true})
  const exercises=await practiceCount(branch,student)
  return {xp:count*20+exercises*10,exercises}
}
export const achievementRoutes=Router()
achievementRoutes.use(allow('student'))
achievementRoutes.get('/',async(req,res)=>{
  const now=Date.now()
  const monday=new Date(now-(new Date(now+330*60000).getUTCDay()+6)%7*day)
  const weekStart=new Date(dayInIndia(monday)+'T00:00:00+05:30')
  const [progress,courses]=await Promise.all([
    Progress.find({branch:req.branch,student:req.user._id,complete:true}).select('course completedAt').limit(10000).lean(),
    Course.find(await visible(req,'courses')).select('title code category').limit(100).lean(),
  ])
  const {xp,exercises}=await learningScore(req.branch,req.user._id,progress.length)
  const courseCounts=new Map()
  const completedDays=new Set()
  for(const row of progress){
    const key=String(row.course)
    courseCounts.set(key,(courseCounts.get(key)||0)+1)
    if(row.completedAt)completedDays.add(dayInIndia(row.completedAt))
  }
  let streak=0
  const first=completedDays.has(dayInIndia(new Date(now)))?now:now-day
  while(completedDays.has(dayInIndia(new Date(first-streak*day))))streak++
  const weekly=progress.filter(row=>row.completedAt>=weekStart).length
  const badges=[
    {name:'First lesson',goal:'Complete your first learning item.',earned:progress.length>=1},
    {name:'Hands-on learner',goal:'Complete three different practical challenges.',earned:exercises>=3},
    {name:'Consistent learner',goal:'Complete a learning item on three consecutive days.',earned:streak>=3},
    {name:'Weekly challenge',goal:'Complete three learning items this week.',earned:weekly>=3},
  ]
  res.json({xp,exercises,completed:progress.length,streak,weekly,badges,skills:courses.map(course=>({...course,completed:courseCounts.get(String(course._id))||0}))})
})
achievementRoutes.get('/leaderboard/:id',async(req,res)=>{
  const course=await requireRecord(Course,req,req.params.id,{$and:[await visible(req,'courses')]})
  const results=await Progress.aggregate([
    {$match:{branch:course.branch,course:course._id,complete:true}},
    {$group:{_id:'$student',completed:{$sum:1}}},
    {$lookup:{from:Enrollment.collection.name,let:{student:'$_id'},pipeline:[{$match:{branch:course.branch,course:course._id,status:{$in:['completed','active']},$expr:{$eq:['$student','$$student']}}},{$limit:1}],as:'enrollment'}},
    {$match:{'enrollment.0':{$exists:true}}},
    {$sort:{completed:-1,_id:1}},{$limit:20},
  ])
  const users=await User.find({_id:{$in:results.map(row=>row._id)},active:true}).select('name code').lean()
  const identified=new Map(users.map(row=>[String(row._id),row]))
  res.json(results.filter(row=>identified.has(String(row._id))).map(row=>{
    const user=identified.get(String(row._id))
    return {name:user.name.split(' ')[0]+' · '+user.code.slice(-4),xp:row.completed*20,mine:String(row._id)===String(req.user._id)}
  }))
})

