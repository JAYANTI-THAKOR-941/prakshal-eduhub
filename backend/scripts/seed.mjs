import { randomBytes } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import bcrypt from 'bcryptjs'
import mongoose from 'mongoose'
import * as M from '../src/models.mjs'

const courses = [
  ['MERN Stack Development','MERN','Development',120,22000,'Build and deploy full-stack applications with MongoDB, Express, React and Node.js.'],
  ['Python Programming','PY','Programming',60,12000,'Learn Python fundamentals, data structures and automation through hands-on exercises.'],
  ['CCNA','CCNA','Networking',100,18000,'Design, address and troubleshoot enterprise networks.'],
  ['Cyber Security and Ethical Hacking','SEC','Security',120,24000,'Study defensive security, incident response and security operations in safe learning environments.'],
  ['SQL and Power BI','BI','Data Analytics',65,15000,'Build data models, write SQL queries and create interactive reports.'],
  ['Full Stack Web Development','FS','Development',150,28000,'Develop accessible web applications from frontend to deployment.'],
  ['CCC','CCC','Foundations',40,4500,'Build essential digital literacy and office productivity skills.'],
  ['Computer Hardware and Networking','HW','Hardware',85,14500,'Identify PC components and troubleshoot workstation and network problems.'],
  ['MCSA and Windows Server','WIN','IT Infrastructure',90,16000,'Learn Windows Server administration and network services.'],
  ['Django Development','DJ','Development',70,14500,'Develop server-side web applications using Django.'],
  ['Artificial Intelligence','AI','Data Analytics',90,21000,'Explore AI concepts and build practical machine learning projects.'],
  ['Generative AI','GEN','Data Analytics',55,16500,'Use generative tools and evaluate model outputs responsibly.'],
  ['Internship Programs','INT','Career',120,10000,'Apply your skills in a mentor-guided 120-hour internship.'],
]
export async function seedDemo() {
  if(process.env.NODE_ENV==='production') throw new Error('Demo data cannot be seeded in production.')
  const previous=await M.Branch.findOne({code:'GNR'})
  if(previous) throw new Error('Use an empty demonstration database to seed the Gandhinagar branch.')
  const branch=(await M.Branch.create({name:'Gandhinagar Campus',city:'Gandhinagar',code:'GNR'}))._id
  const create=(Model,data)=>Model.create({...data,branch})
  const insert=(Model,data)=>Model.insertMany(data.map(row=>({...row,branch})))
  const password=await bcrypt.hash(process.env.DEMO_PASSWORD||randomBytes(24).toString('base64url'),12)
  const users=await insert(M.User,[
    ['Super Admin','superAdmin'],['Priya Sharma','branchAdmin'],['Aarav Patel','faculty'],['Ananya Patel','student'],['Neha Desai','accountant'],['Riya Shah','counsellor'],
  ].map(([name,role],index)=>({name,role,email:role.toLowerCase()+'@demo.eduhub.test',code:(role==='student'?'STU':'STF')+'-260'+(index+1),password,admissionDate:new Date(Date.now()-2*86400000)})))
  const now = new Date()
  const plus = (days, hour = 9) => {
    const day=M.dayInIndia(new Date(+now+days*86400000))
    return new Date(day+'T'+String(hour).padStart(2,'0')+':00:00+05:30')
  }
  const names=['Aditi Shah','Dhruv Mehta','Kavya Patel','Vivaan Joshi','Meera Trivedi','Ishaan Sharma','Ira Desai','Reyansh Dave','Mahi Parikh','Krish Pandya','Avni Bhatt','Vihaan Parekh','Nitya Gandhi','Arjun Soni','Tara Vyas','Aditya Rana','Diya Amin','Ved Modi','Ishita Raval','Neil Joshi','Nisha Mehta','Darsh Patel','Mira Shah','Arnav Desai']
  const students = await insert(M.User,Array.from({length:127},(_,index)=>({
    role:'student', name:names[index%names.length], active:index<117,
    code:'STU-'+(26010+index),email:'student.'+index+'@demo.eduhub.test', password,
    admissionDate:plus(index<42 ? -[0,1,2,2,3,3,4,4,4,5,5,5,6,6,6,6,8,13,15,20][index%20] : -(index%10+4)*11,8),
  })))
  const faculty = [users[2],...await insert(M.User,['Dev Shah','Nidhi Patel','Raj Joshi','Sneha Mehta','Kunal Desai','Pooja Trivedi','Jay Bhatt','Rohan Parekh','Anjali Shah','Milan Soni','Farah Khan'].map((name,index)=>({name,role:'faculty',email:'faculty.'+index+'@demo.eduhub.test',code:'STF-27'+(10+index),password,specialization:courses[index%6][2]})))]
  const catalog = await insert(M.Course,courses.map(([title,code,category,hours,fee,description],index)=>({title,code,category,hours,fee,description,status:index<8?'published':'draft'})))
  const batches = await insert(M.Batch,Array.from({length:16},(_,index)=>{
    const course=catalog[index%8]
    const cycle=index<8?'A':'B'
    return {title:course.code+' '+cycle+' · '+(index%2?'Afternoon':'Morning'),code:course.code+'-'+cycle,course:course._id,faculty:faculty[index%faculty.length]._id,start:plus(-30+index),end:plus(42+index),timing:index%2?'2:00 PM – 4:00 PM':'10:00 AM – 12:00 PM',classroom:'Lab '+(index%5+1),status:index===7?'upcoming':'active'}
  }))
  const people=[users[3],...students]
  await insert(M.Enrollment,people.map((student,index)=>({student:student._id,batch:batches[index%16]._id,course:batches[index%16].course,date:student.admissionDate,status: index>117?'withdrawn':index>105?'completed':'active'})))
  const marks=['present','present','present','late','present','present','present','present','present','absent','present','present','present','late','present','absent','leave']
  const att = []
  for(let offset=6;offset>=0;offset--) {
    const count=[61,66,59,78,74,94,115][6-offset]
    for(let index=0;index<count;index++) {
      const batch=batches[index%16]
      att.push({student:people[index]._id,batch:batch._id,course:batch.course,faculty:batch.faculty,day:M.dayInIndia(plus(-offset)),status:marks[(index+offset*3)%marks.length]})
    }
  }
  await insert(M.Attendance,att)
  const chapterTitles=['Web foundations','Python foundations','Network essentials','Defensive security','Data modeling','Accessible web design','Digital literacy','Hardware fundamentals']
  const lessons = []
  for (const [index,course] of catalog.slice(0,8).entries()) {
    const item = (type,title,parent,body,order=1) => create(M.Curriculum,{course:course._id,type,title,parent,body,order,status:'published',minutes:type==='Lesson'?35:0})
    const module = await item('Module','Getting started',null,'Your starting point for '+course.title+'.')
    const chapter = await item('Chapter',chapterTitles[index],module._id,'Understand the core concepts and develop fluency with practice.')
    const topic = await item('Topic',index===0?'Semantic HTML':chapterTitles[index],chapter._id,'Review the key ideas and follow the worked examples.')
    const lesson = await item('Lesson',index===0?'Build a semantic web page':'Introduction to '+chapterTitles[index],topic._id,
      index===0?'## Structure a web page\n\nSemantic elements describe what a section contains. Use one main landmark and a clear heading hierarchy.\n\n```html\n<main>\n  <h1>Learning journal</h1>\n  <p>Today I learned how to structure a page.</p>\n</main>\n```\n\n### Check your understanding\n\nWhen should you use a nav landmark? How does a heading hierarchy help keyboard and screen reader users?':course.description+'\n\n### Practice\n\nWrite down the steps you would take to validate a newly completed exercise.')
    lessons.push(lesson)
    const practical=await item('Practical','Guided practical',lesson._id,'Document the steps you followed and compare your output with the example.')
    const assignment=await item('Assignment','Apply what you learned',practical._id,'Build a small example and submit a reflection in the Assignments workspace.')
    await item('Quiz','Chapter review',assignment._id,'Describe two important concepts from this chapter and where you would use each.')
  }
  await create(M.Progress,{student:users[3]._id,course:catalog[0]._id,lesson:lessons[0]._id,complete:true,bookmarked:true,completedAt:plus(-1)})
  await insert(M.Lecture,Array.from({length:22},(_,index)=>({title:['Orientation and setup','Guided practical session','Review and exercises','Project walkthrough'][index%4],course:batches[index%16].course,batch:batches[index%16]._id,faculty:batches[index%16].faculty,day:M.dayInIndia(plus(-index%7)),minutes:index%2?90:120,chapter:chapterTitles[index%8]})))
  await insert(M.Schedule,batches.slice(0,8).map((batch,index)=>({title:catalog[index].title+' · Guided session',course:batch.course,batch:batch._id,faculty:batch.faculty,classroom:batch.classroom,starts:plus(index+1,10),closes:plus(index+1,12)})))
  await insert(M.Assignment,['Build a responsive portfolio','Python data structures','Subnet design practice','Review security alerts','Power BI summary report','Accessibility audit'].map((title,index)=>({title,course:catalog[index]._id,batch:batches[index]._id,faculty:batches[index].faculty,instructions:'Complete the exercise and submit the source with a brief explanation of your approach.',due:plus(index+2,17),maximum:100,status:'published',allowResubmission:true})))
  const questions=await insert(M.Question,[
    {prompt:'Which element identifies the primary content of a document?',kind:'single',options:['main','footer','aside'],answer:['main'],points:2},
    {prompt:'React components can receive props.',kind:'boolean',options:['True','False'],answer:['True'],points:1},
    {prompt:'Explain one benefit of semantic HTML.',kind:'short',options:[],answer:[],points:3},
  ].map(q=>({...q,course:catalog[0]._id,faculty:faculty[0]._id})))
  await insert(M.Exam,[0,8].map((index,position)=>({title:position?'MERN Module Assessment':'Frontend Foundations Quiz',course:catalog[0]._id,batch:batches[index]._id,faculty:batches[index].faculty,starts:plus(position?3:0,0),closes:plus(position?4:2,23),duration:30,questions:questions.map(q=>q._id),randomize:true,status:'published'})))
  const feeRows=await insert(M.Fee,people.slice(0,86).map((student,index)=>({student:student._id,course:batches[index%16].course,title:'Course tuition · Installment 1',amount:catalog[index%8].fee,discount:index%5===0?500:0,due:plus(index%18+1)})))
  await insert(M.Payment,feeRows.slice(0,67).map((fee,index)=>({fee:fee._id,student:fee.student,amount:Math.min(fee.amount-fee.discount,index%4===0?6500:4500),method:['upi','cash','bank'][index%3],reference:'DEMO-RCPT-'+(1001+index),date:plus(-index%7,8),recordedBy:users[4]._id})))
  await insert(M.Announcement,[
    {title:'January assessments are open for review',body:'Check your Exams workspace for the module assessment schedule and prepare with the Knowledge Hub.',priority:'important'},
    {title:'Lab hours extended this week',body:'The Gandhinagar computer lab is open until 6:30 PM on weekdays this week.',priority:'normal'},
    {title:'Submit your project preferences',body:'Students in active development batches can discuss their project ideas with their mentors.',priority:'normal',batch:batches[0]._id},
  ].map(row=>({...row,author:users[1]._id})))
  await create(M.Internship,{title:'Full-Stack Development Internship',course:catalog[0]._id,batch:batches[0]._id,mentor:faculty[0]._id,hours:120,description:'Build a portfolio-ready web application with weekly mentor reviews.'})
  await create(M.Competition,{title:'Prakshal Code Sprint',category:'Programming',description:'A collaborative programming event with a fundamentals round and a project round.',starts:plus(9),rounds:2,duration:60})
  await create(M.Opportunity,{title:'Frontend Development Intern',employer:'Demo opportunity · Gandhinagar',location:'Gandhinagar',kind:'internship',description:'Sample listing for the local demonstration. Practice preparing a resume and portfolio for a frontend internship.',closes:plus(25)})
  await create(M.Settings,{timezone:'Asia/Kolkata',brandName:'Prakshal EduHub',tagline:'Learn. Practice. Achieve.'})
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const {connect}=await import('../src/server.mjs')
  await connect()
  try { await seedDemo();console.log('Gandhinagar demonstration data seeded.') } finally { await mongoose.disconnect() }
}

