import { ArrowRight, ArrowUpRight, BookOpen, CalendarClock, Clock3, FileQuestion, MapPin, Megaphone, Trophy } from 'lucide-react'
import { dateLabel, nameOf, readable, shortDate, type Row } from './api'
import { Avatar, Badge, Button } from './ui'
import { AssignmentBoard, BatchTimeline, CertificateGallery, CourseCatalog, InternshipPrograms, LectureTimeline } from './record-views'
import { CourseArt } from './course-art'

type ViewProps = { rows: Row[]; open: (row:Row)=>void }
const clock = (value:string) => value ? new Date(value).toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit',timeZone:'Asia/Kolkata'}) : ''
const stamp = (value:string) => [shortDate(value),clock(value)].filter(Boolean).join(' · ')

function Bulletins({rows,open}:ViewProps){
  return <div className="bulletins">{rows.map(row=><article key={row._id}>
    <div className="notice-meta"><Megaphone size={18}/><time>{shortDate(row.createdAt)}</time><Badge>{row.priority}</Badge></div>
    <div><h2><button onClick={()=>open(row)}>{row.title}</button></h2><p>{row.body}</p>
      <small>{nameOf(row.author)} · {nameOf(row.batch)||'All batches'}</small></div>
    <ArrowUpRight size={19}/>
  </article>)}</div>
}

function Timetable({rows,open}:ViewProps){
  return <ol className="class-schedule">{rows.map(row=><li key={row._id}>
    <time dateTime={row.starts}><strong>{shortDate(row.starts)}</strong>{clock(row.starts)} – {clock(row.closes)}</time>
    <CourseArt subject={row.title}/>
    <div><h2><button onClick={()=>open(row)}>{row.title}</button></h2>
      <small>{[nameOf(row.batch),nameOf(row.faculty)].filter(Boolean).join(' · ')}</small></div>
    {row.classroom&&<span><MapPin size={15}/>{row.classroom}</span>}<ArrowRight size={17}/>
  </li>)}</ol>
}

function Examinations({rows,open}:ViewProps){
  return <div className="exam-windows">{rows.map(row=><article key={row._id}>
    <header><Badge>{row.status}</Badge>{row.duration&&<span><Clock3 size={15}/>{row.duration} min</span>}</header>
    <h2>{row.title}</h2><p>{[nameOf(row.course),nameOf(row.batch)].filter(Boolean).join(' · ')}</p>
    <dl>{['starts','closes'].map(key=><div key={key}><dt>{key==='starts'?'Opens':'Closes'}</dt><dd>{stamp(row[key])}</dd></div>)}</dl>
    <Button variant="outline" onClick={()=>open(row)}>View examination <ArrowRight size={16}/></Button>
  </article>)}</div>
}

function Competitions({rows,open}:ViewProps){
  return <div className="competition-list">{rows.map(row=><article key={row._id}>
    <Trophy size={53} strokeWidth={1.4}/>
    <div><span>{row.category} <Badge>{row.status}</Badge></span><h2>{row.title}</h2>
      <p>{stamp(row.starts)} · {row.rounds} rounds{row.duration?' · '+row.duration+' min per round':''}</p></div>
    <Button variant="light" onClick={()=>open(row)}>View competition <ArrowUpRight size={16}/></Button>
  </article>)}</div>
}

function Opportunities({rows,open}:ViewProps){
  return <section className="job-list">{rows.map(row=><article key={row._id}>
    <Avatar name={row.employer||row.title}/>
    <div><small>{row.employer} · {row.location}</small><h2>{row.title}</h2><Badge>{row.kind}</Badge></div>
    <span><CalendarClock size={16}/>Closes {shortDate(row.closes)}</span>
    <Button onClick={()=>open(row)} variant="outline">View opportunity <ArrowUpRight size={16}/></Button>
  </article>)}</section>
}

function Questions({rows,open}:ViewProps){
  return <ol className="questions">{rows.map(row=><li key={row._id}>
    <FileQuestion size={21}/><div><small>{readable(row.kind)} · {row.points} {row.points===1?'point':'points'}</small>
    <h2><button onClick={()=>open(row)}>{row.prompt}</button></h2></div><ArrowRight size={17}/>
  </li>)}</ol>
}

function Curriculum({rows,open}:ViewProps){
  return <div className="syllabus">{rows.map(row=><button key={row._id} onClick={()=>open(row)}>
    <span><BookOpen size={16}/>{row.type} {row.order}</span><strong>{row.title}</strong>
    <Badge>{row.status}</Badge><ArrowRight size={16}/>
  </button>)}</div>
}

function Audit({rows,open}:ViewProps){
  return <ol className="activity-log">{rows.map(row=><li key={row._id}>
    <time title={stamp(row.createdAt)}>{dateLabel(row.createdAt)} · {clock(row.createdAt)}</time>
    <div><button className="cell-button" onClick={()=>open(row)}>{row.action}</button><code>{row.target}</code></div>
    <span>{nameOf(row.actor)}</span>
  </li>)}</ol>
}

export const resourceViews:Record<string,((props:ViewProps)=>React.ReactNode)|undefined>={
  courses:CourseCatalog,batches:BatchTimeline,lectures:LectureTimeline,assignments:AssignmentBoard,
  certificates:CertificateGallery,internships:InternshipPrograms,announcements:Bulletins,timetable:Timetable,
  exams:Examinations,competitions:Competitions,opportunities:Opportunities,questions:Questions,
  curriculum:Curriculum,'audit-logs':Audit,
}
