import { useState } from 'react'
import { CourseArt } from './course-art'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Award, CalendarDays, Clock3, ExternalLink, GraduationCap, Users } from 'lucide-react'
import { LayoutGroup, motion, useReducedMotion } from 'framer-motion'
import { api, currency, dateLabel, nameOf, shortDate, type Page, type Row } from './api'
import { Avatar, Badge, Button, Empty, Failure, Skeleton } from './ui'
import { useSession } from './session'

type RecordsViewProps = { rows: Row[]; open: (row: Row) => void }

export function DirectoryCards({ rows, open, faculty }: RecordsViewProps & { faculty: boolean }) {
  return <div className="directory-grid">{rows.map((row,index) => <article className="panel profile-card" key={row._id}>
    <div className="profile-card-top"><Avatar name={row.name} photo={row.photo} tone={index}/><Badge>{row.active ? 'active' : 'inactive'}</Badge></div>
    <h2>{row.name}</h2><p>{faculty ? row.specialization || row.code : row.code}</p>
    {faculty ? <div className="profile-card-meta"><Users size={15}/><span>{row.batchCount ?? 0} active or upcoming batches</span>
      {row.assignedCourses?.length > 0 && <small>{row.assignedCourses.join(' · ')}</small>}</div>
      : row.email && <p className="profile-card-contact">{row.email}</p>}
    <Button variant="outline" size="small" onClick={() => open(row)}>View profile <ArrowRight size={15}/></Button>
  </article>)}</div>
}

export function CourseCatalog({ rows, open }: RecordsViewProps) {
  const { user } = useSession()
  const career = rows.filter(row => /career|diploma|program(me)?$/i.test(row.category || ''))
  const groups = [
    { title: 'Career programs', items: career },
    { title: 'Modular courses', items: rows.filter(row => !career.includes(row)) },
  ]
  return <div className="catalog-sections">{groups.filter(group => group.items.length).map(group => <section key={group.title}>
    <h2 className="section-label">{group.title}</h2>
    <ul className="catalog-list">{group.items.map((row,index) => <li className="catalog-row" key={row._id}>
      <CourseArt subject={row.title} eager={index<3}/>
      <div className="catalog-identity">
        <div className="catalog-meta">{row.code&&<span className="course-code">{row.code}</span>}{row.category&&<span>{row.category}</span>}</div>
        <h3>{row.title}</h3>
        {row.description&&<p>{row.description}</p>}
      </div>
      <div className="catalog-facts"><span className="catalog-duration"><Clock3 size={15}/> {row.hours} hours</span>
        {user.role!=='student'&&<Badge>{row.status}</Badge>}
      </div>
      <Button className="catalog-open" variant="outline" size="small" onClick={()=>open(row)} aria-label={'View '+row.title}>
        View course <ArrowRight size={15}/>
      </Button>
    </li>)}</ul>
  </section>)}</div>
}

export function CourseOverview({ row }: { row: Row }) {
  const { user } = useSession()
  const academic = !['accountant','counsellor'].includes(user.role)
  const curriculum = useQuery({
    queryKey: ['course-overview', row._id],
    queryFn: () => api<Page>('/records/curriculum?limit=100&course=' + row._id), enabled: academic,
  })
  const batches = useQuery({ queryKey: ['course-batches', row._id], queryFn: () => api<Page>('/records/batches?limit=30&course=' + row._id) })
  const progress = useQuery({ queryKey: ['lesson-progress'], queryFn: () => api<Row[]>('/progress'), enabled: user.role === 'student' })
  const modules = curriculum.data?.items.filter(item => !item.parent) || []
  const completed = new Set(progress.data?.filter(item => item.course === row._id && item.complete).map(item => item.lesson))
  const instructors = [...new Set(batches.data?.items.map(batch => nameOf(batch.faculty)).filter(Boolean))]
  return <section className="course-overview stacked">
    <CourseArt subject={row.title} eager informative/>
    {row.description && <p>{row.description}</p>}
    <dl className="course-facts">
      <div><dt>Duration</dt><dd>{row.hours} h</dd></div>
      {user.role!=='student'&&<div><dt>Course fee</dt><dd>{row.fee>0?currency(row.fee):'Unconfigured'}</dd></div>}
      <div><dt>{user.role==='student'?'My batches':'Batches'}</dt><dd>{batches.data?batches.data.total:'—'}</dd></div>
    </dl>
    {instructors.length > 0 && <div><h4>Faculty</h4><p>{instructors.join(' · ')}</p></div>}
    {academic && <><h4>Curriculum</h4>
      {curriculum.error ? <Failure error={curriculum.error}/> : curriculum.isLoading ? <Skeleton rows={2}/> : modules.length ?
        <div className="course-accordion">{modules.map(module => <details key={module._id}><summary>{module.title}</summary>
          <div className="mini-list">{curriculum.data?.items.filter(item => item.parent === module._id).map(item => <Link key={item._id} to={'/knowledge?course=' + row._id + '&id=' + item._id}>
            <span>{item.title}</span>{completed.has(item._id) && <Badge tone="green">Completed</Badge>}<ArrowRight size={14}/>
          </Link>)}
          <Link to={'/knowledge?course=' + row._id + '&id=' + module._id}>View module <ArrowRight size={14}/></Link></div>
        </details>)}</div> : <Empty title="No curriculum available"/>}
      <div className="inline-actions"><Button asChild><Link to={'/knowledge?course=' + row._id}>Course materials <ArrowRight size={15}/></Link></Button>
        <Button asChild variant="outline"><Link to="/labs">Practical labs <ArrowRight size={15}/></Link></Button></div>
    </>}
  </section>
}

export function BatchTimeline({ rows, open }: RecordsViewProps) {
  return <div className="batch-timeline"><ol>{rows.map(row => <li key={row._id}>
    <time dateTime={row.start}>{shortDate(row.start)}</time>
    <article className="panel batch-card"><div><Badge>{row.status}</Badge><h2>{row.title}</h2>
      <p>{[nameOf(row.course), nameOf(row.faculty), row.classroom].filter(Boolean).join(' · ')}</p>
      <p><CalendarDays size={15}/> {shortDate(row.start)} – {shortDate(row.end)}{row.timing ? ' · ' + row.timing : ''}</p></div>
      {row.enrolled !== undefined && <div className="batch-capacity">
        <span>{row.enrolled}{row.capacity ? ' / ' + row.capacity : ''} active enrollments</span>
        {row.capacity && <progress value={Math.min(row.enrolled,row.capacity)} max={row.capacity} aria-label="Batch capacity"/>}
      </div>}
      <Button variant="outline" size="small" onClick={() => open(row)}>Open batch <ArrowRight size={15}/></Button>
    </article>
  </li>)}</ol></div>
}

export function LectureTimeline({ rows, open }: RecordsViewProps) {
  return <ol className="lecture-timeline">{rows.map(row => <li key={row._id}>
    <time dateTime={row.day}>{shortDate(row.day)}</time>
    <article className="panel lecture-card">
      <div><p>{[row.chapter, nameOf(row.batch)].filter(Boolean).join(' · ')}</p><h2>{row.title}</h2>
        <p>{nameOf(row.faculty)} · {row.minutes} min</p>{row.practical && <p>Practical · {row.practical}</p>}</div>
      <Button size="small" variant="outline" onClick={() => open(row)}>View log <ArrowRight size={15}/></Button>
    </article>
  </li>)}</ol>
}

const stages = [
  ['todo','To do'], ['inProgress','In progress'], ['submitted','Submitted'], ['inReview','Under review'], ['graded','Completed'],
]
export function AssignmentBoard({ rows, open }: RecordsViewProps) {
  const reduced = useReducedMotion()
  const { user } = useSession()
  const [board,setBoard]=useState(user.role==='student')
  return <>
    {user.role!=='student'&&<div className="tabs">
      <button aria-pressed={!board} className={!board?'tab-active':''} onClick={()=>setBoard(false)}>Review queue</button>
      <button aria-pressed={board} className={board?'tab-active':''} onClick={()=>setBoard(true)}>Status board</button>
    </div>}
    {!board?<div className="review-queue">{rows.map(row=><article key={row._id}>
      <CourseArt subject={nameOf(row.course)}/>
      <div><small>{nameOf(row.course)}</small><h2>{row.title}</h2><p>Due {shortDate(row.due)} · {row.maximum} marks</p></div>
      <div><Badge>{row.status}</Badge><p>{row.awaitingReview||0} awaiting grade</p></div>
      <Button size="small" variant="outline" onClick={()=>open(row)}>View work <ArrowRight size={15}/></Button>
    </article>)}</div>:<div className="assignment-scroll" tabIndex={0} aria-label="Scrollable assignment board"><LayoutGroup><div className="assignment-board">
    {stages.map(([stage,label]) => {
      const tasks = rows.filter(row => row.workStatus === stage)
      return <section className="assignment-lane" key={stage} data-stage={stage}>
        <h2>{label} <span>{tasks.length}</span></h2>
        {tasks.map(row => <motion.article className="assignment-card" key={row._id} layoutId={reduced ? undefined : 'assignment-' + row._id}
          transition={{ duration: reduced ? 0 : .24 }}>
          <div className="assignment-card-meta"><span>{nameOf(row.course)}</span>
            {Date.parse(row.due) < Date.now() && !['submitted','inReview','graded'].includes(stage) && row.status === 'published' && <Badge tone="red">Overdue</Badge>}</div>
          <button className="cell-button" onClick={() => open(row)}>{row.title}</button>
          <small><CalendarDays size={14}/> Due {dateLabel(row.due)}</small>
          {user.role !== 'student' && row.awaitingReview > 0 && <small>{row.awaitingReview} awaiting grade</small>}
        </motion.article>)}
        {!tasks.length && <p>No assignments</p>}
      </section>
    })}
  </div></LayoutGroup></div>}
  </>
}

export function FeeSummary() {
  const ledger = useQuery({ queryKey: ['dashboard','fee-summary'], queryFn: () => api<{metrics: Record<string,number>}>('/dashboard?days=30') })
  const m = ledger.data?.metrics
  if (ledger.isLoading) return <div className="panel"><Skeleton rows={2}/></div>
  if (!m) return <Failure error={ledger.error} retry={ledger.refetch}/>
  return <div className="panel fee-summary">
    {[['Installments after discounts', m.billed], ['Payments recorded', m.paid], ['Outstanding balance', m.pending]].map(([label,value]) =>
      <div key={label}><small>{label}</small><strong>{currency(Number(value))}</strong></div>)}
  </div>
}

export function InternshipPrograms({ rows, open }: RecordsViewProps) {
  return <div className="directory-grid">{rows.map(row=><article className="panel profile-card internship-card" key={row._id}>
    <div className="profile-card-top"><span className="feature-icon tone-primary"><GraduationCap size={19}/></span><Badge>{row.status}</Badge></div>
    <h2>{row.title}</h2><p>{[nameOf(row.course),nameOf(row.batch)].filter(Boolean).join(' · ')}</p>
    <p>Mentor · {nameOf(row.mentor)||'Unassigned'}</p>
    {row.approvedHours!==undefined?<div className="progress-block"><span>{row.approvedHours} / {row.hours} approved hours</span>
      <progress value={Math.min(row.approvedHours,row.hours)} max={row.hours} aria-label="Approved internship hours"/></div>:<p>{row.hours} required hours</p>}
    <Button variant="outline" size="small" onClick={()=>open(row)}>Open workspace <ArrowRight size={15}/></Button>
  </article>)}</div>
}

export function CertificateGallery({ rows, open }: RecordsViewProps) {
  return <div className="certificate-grid">{rows.map(row => <article className="panel certificate-card" key={row._id}>
    <button type="button" className="certificate-preview" onClick={() => open(row)} aria-label={'Open ' + row.title}>
      <Award size={29} strokeWidth={1.5}/><strong>{row.title}</strong><small>{row.holder}</small>
    </button>
    <div className="certificate-card-meta"><div><Badge tone={row.revoked ? 'red' : 'green'}>{row.revoked ? 'Revoked' : row.kind}</Badge>
      <small>{shortDate(row.issued)} · {row.code}</small></div>
      <a className="plain-link" href={'/verify/' + row.code} target="_blank" rel="noreferrer">Verify <ExternalLink size={14}/></a>
    </div>
  </article>)}</div>
}
