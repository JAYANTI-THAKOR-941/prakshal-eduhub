import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'framer-motion'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { toast } from 'sonner'
import { ChevronDown, ArrowDownToLine, ArrowRight, ArrowUpRight, BookOpen, CalendarCheck2, CalendarDays, ClipboardCheck, GraduationCap, Layers3, Plus, Users, Wallet, Zap, type LucideIcon } from 'lucide-react'
import { api, admin, canAdmit, canFinance, currency, dateLabel, download, fmt, isoToday, nameOf, readable, searchParams, type Page, type Row, type Role } from './api'
import { Poster } from './identity'
import { CourseArt } from './course-art'
import { useSession } from './session'
import { Avatar, Badge, Button, Empty, Failure, PageTitle, Skeleton } from './ui'

type CourseProgress = Row & { completed: number; total: number; next?: string }
type DashboardData = {
  metrics: Record<string, number | null>
  trend: { date: string; admissions: number; attendance: number; marked: number }[]
  recent: Row[]; activeBatches: Row[]; upcomingExams: Row[]; notices: Row[]; agenda: Row[]
  nextClasses: Row[]; auditActivity: Row[]; deadlines: Row[]; courseProgress: CourseProgress[]
  activity: { name: string; minutes: number; sessions: number }[]
  lectureMinutes: number; recordedTodayMinutes: number; today: string; windowDays: number
}
type Metric = { label: string; value: string; hint: string; icon: LucideIcon; href: string; tone?: string }
function MetricFigure({ value }: { value: string }) {
  const reduce = useReducedMotion()
  const match = value.match(/^(₹)?([\d,]+(?:\.\d+)?)(%| h)?$/)
  const target = match ? Number(match[2].replaceAll(',','')) : 0
  const amount = useMotionValue(reduce?target:0)
  const display = useTransform(amount, input => {
    if (!match) return value
    const digits = match[2].includes('.') ? 1 : 0
    const formatted = input.toLocaleString('en-IN', { maximumFractionDigits: digits })
    return (match[1] || '') + formatted + (match[3] || '')
  })
  useEffect(() => {
    if (reduce) { amount.set(target); return }
    const animation = animate(amount,target,{ duration:.68, ease:'easeOut' })
    return () => animation.stop()
  }, [amount,reduce,target])
  return <strong><span className="sr-only">{value}</span><motion.span aria-hidden="true">{display}</motion.span></strong>
}
const percentage = (value: number | null) => value === null ? '—' : fmt(value) + '%'
const hours = (minutes: number) => Number((minutes / 60).toFixed(1)).toLocaleString('en-IN') + ' h'
const time = (date: string) => new Date(date).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })
const dayLabel = (date: string) => new Date(date + 'T12:00:00+05:30').toLocaleDateString('en-IN', {
  weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata',
})

function metricsFor(role: Role, data: DashboardData): Metric[] {
  const m = data.metrics
  const count = (key: string) => fmt(m[key] ?? 0)
  const students = { label: 'Total students', value: count('students'), hint: count('activeStudents') + ' active accounts', icon: Users, href: '/students' }
  const batches = { label: 'Active batches', value: count('batches'), hint: count('upcomingBatches') + ' upcoming', icon: Layers3, href: '/batches', tone: 'secondary' }
  const attendance = { label: 'Attendance today', value: percentage(m.attendance), hint: count('present') + ' of ' + count('marked') + ' attended', icon: CalendarCheck2, href: '/attendance' }
  const fees = { label: 'Fee collection', value: currency(m.collection ?? 0), hint: 'Last ' + data.windowDays + ' days', icon: Wallet, href: '/fees', tone: 'warning' }
  const course = { label: 'Published courses', value: count('courses'), hint: 'Available courses', icon: BookOpen, href: '/courses' }
  if (role === 'faculty') return [
    { label: 'Logged today', value: hours(data.recordedTodayMinutes), hint: hours(data.lectureMinutes) + ' in selected period', icon: BookOpen, href: '/lectures' },
    batches, attendance,
    { label: 'Pending evaluations', value: count('pendingReviews'), hint: 'Submitted work awaiting a grade', icon: ClipboardCheck, href: '/assignments', tone: 'warning' },
  ]
  if (role === 'student') return [
    { ...course, label: 'My courses', hint: 'Enrolled courses' },
    { ...attendance, label: 'My attendance', hint: 'Across all recorded classes', value: percentage(m.attendanceOverall) },
    { label: 'Assignments due', value: count('assignments'), hint: 'Upcoming deadlines', icon: ClipboardCheck, href: '/assignments', tone: 'warning' },
    { label: 'Learning XP', value: count('xp'), hint: count('streak') + '-day learning streak', icon: Zap, href: '/achievements', tone: 'secondary' },
  ]
  if (role === 'accountant') return [fees, { ...fees, label: 'Total billed', value: currency(m.billed ?? 0), hint: 'After discounts' },
    { ...fees, label: 'Outstanding', value: currency(m.pending ?? 0), hint: 'All outstanding installments' }, students]
  if (role === 'counsellor') return [students, batches, course, { label: 'Enrollment completion', value: percentage(m.completion), hint: 'Active and completed enrollments', icon: GraduationCap, href: '/enrollments' }]
  return [students, batches, attendance, fees]
}

function Panel({ title, detail, action, className = '', children }: {
  title: string; detail?: string; action?: ReactNode; className?: string; children: ReactNode
}) {
  const reduced=useReducedMotion()
  return <motion.section initial={reduced?false:{opacity:0,y:10}} whileInView={{opacity:1,y:0}} viewport={{once:true}} transition={{duration:.3}} className={'panel ' + className}><div className="panel-heading"><div><h2>{title}</h2>{detail && <p>{detail}</p>}</div>{action}</div>{children}</motion.section>
}
const action = (label: string, path: string) => <Link className="plain-link" to={path}>{label} <ArrowRight size={15}/></Link>

function Trend({ data, admission, onlyAdmissions = false, className = 'wide-panel' }: { data: DashboardData; admission: boolean; onlyAdmissions?: boolean; className?: string }) {
  const [category, setCategory] = useState(onlyAdmissions ? 'admissions' : admission ? 'counts' : 'attendance')
  const reduced = useReducedMotion()
  const counts = data.trend.map(row => ({ ...row, rate: row.marked ? Math.round(100 * row.attendance / row.marked) : null }))
  const admissions = category === 'admissions'
  const totals = category==='counts'
  return <Panel title={admissions ? 'Admissions trend' : totals ? 'Attendance overview' : 'Attendance rate'}
    detail={admissions ? 'New students by admission date' : totals ? undefined : 'Present or late as a percentage of recorded marks'}
    className={'chart-panel ' + className} action={admission && !onlyAdmissions && <select className="chart-mode" value={category}
      aria-label="Trend measure" onChange={e=>setCategory(e.target.value)}>
      <option value="counts">Attendance</option><option value="attendance">Attendance rate</option><option value="admissions">Admissions</option>
    </select>}>
    {totals&&<div className="plot-key"><span>Present & late</span><span>Total marked</span></div>}
    <div className="chart-area"><ResponsiveContainer width="100%" height="100%">
      <AreaChart data={counts} margin={{ top: 14, right: 26, left: -8, bottom: 10 }} aria-label={admissions ? 'Daily admissions' : totals?'Attendance counts':'Daily attendance rate'}>
        <CartesianGrid strokeDasharray="4 5" stroke="var(--line)" vertical={false}/>
        <XAxis dataKey="date" tickFormatter={dateLabel} minTickGap={17} tickLine={false} axisLine={false} tick={{ fill: '#5c6661', fontSize: 11 }} tickMargin={9}/>
        <YAxis tickLine={false} axisLine={false} allowDecimals={false} domain={admissions||totals ? [0, 'auto'] : [0, 100]}
          tickFormatter={value => admissions||totals ? String(value) : value + '%'} tick={{ fill: '#5c6661', fontSize: 11 }}/>
        <Tooltip labelFormatter={date => dateLabel(String(date))} formatter={(value,name) => [admissions||totals ? value : value + '%', String(name)]}
          contentStyle={{ border: '1px solid var(--line)', borderRadius: 5, fontSize: 12 }}/>
        {totals&&<Area name="Total marked" type="monotone" dataKey="marked" stroke="var(--secondary)" fill="var(--secondary)" fillOpacity={.055}
          strokeWidth={2.5} isAnimationActive={!reduced} animationDuration={550} dot={false}/>}
        <Area type="monotone" name={admissions?'Admissions':totals?'Present & late':'Attendance'} dataKey={admissions ? 'admissions' : totals?'attendance':'rate'}
          stroke="var(--primary)" fill="var(--primary)" fillOpacity={.075} strokeWidth={2.75} isAnimationActive={!reduced} animationDuration={550}
          dot={data.trend.length<=7?{r:4,fill:'white',strokeWidth:2}:false}/>
      </AreaChart>
    </ResponsiveContainer></div>
  </Panel>
}

function Agenda({ data, canMark, className = '' }: { data: DashboardData; canMark: boolean; className?: string }) {
  const rows = data.agenda.length ? data.agenda : data.nextClasses
  const agendaToday = data.agenda.length > 0
  return <Panel title={agendaToday ? 'Today’s schedule' : 'Upcoming classes'}
    action={action('Calendar', '/calendar')} className={'agenda-panel '+className}>
    {rows.length ? <ol className="agenda-list">{rows.map(row => {
      const now = Date.now()
      const state = Date.parse(row.closes) <= now ? 'Ended' : Date.parse(row.starts) <= now ? 'Live' : 'Upcoming'
      return <li key={row._id}><CourseArt subject={row.title}/>
        <Link className="schedule-title" to={'/timetable?id=' + row._id} title={[row.title,nameOf(row.batch)].filter(Boolean).join(' · ')}>
          <strong>{row.title}</strong>
          <small><time dateTime={row.starts}>{!agendaToday && dateLabel(row.starts)+' · '}{time(row.starts)}</time>{row.classroom&&' · '+row.classroom}</small>
          {agendaToday&&<small>{nameOf(row.batch)} <Badge tone={state === 'Live' ? 'green' : 'neutral'}>{state}</Badge></small>}
        </Link>
        {canMark && agendaToday && row.batch ? <Button asChild variant="outline" size="small"><Link to={'/attendance?mark=1&batch=' + row.batch._id}>Mark attendance</Link></Button> : <ArrowRight size={16} aria-hidden/>}
      </li>
    })}</ol> : <Empty title="No scheduled classes"/>}
  </Panel>
}

function Completion({ value, interns, faculty }: { value: number | null; interns: number | null; faculty: number | null }) {
  const reduced = useReducedMotion()
  const slices = value === null ? [] : [{ name: 'Completed', value }, { name: 'Active', value: 100 - value }]
  return <Panel title="Course completion" detail="Across active and completed enrollments">
    {value === null ? <Empty title="No enrollment data"/> : <div className="completion-ring">
      <ResponsiveContainer width="100%" height={158}><PieChart aria-label={'Course completion ' + value + '%'}>
        <Pie data={slices} dataKey="value" innerRadius={55} outerRadius={70} startAngle={90} endAngle={-270} stroke="none" isAnimationActive={!reduced} animationDuration={350}>
          <Cell fill="var(--primary)"/><Cell fill="var(--sage)"/>
        </Pie>
        <Tooltip formatter={value => value + '%'}/>
      </PieChart></ResponsiveContainer><strong>{value}%</strong>
    </div>}
    <div className="dashboard-summary"><span><Users size={15}/> {fmt(faculty ?? 0)} active faculty</span><Link to="/internships"><GraduationCap size={15}/> {fmt(interns ?? 0)} active internships</Link></div>
  </Panel>
}

function Finance({ data, className }: { data: DashboardData; className?: string }) {
  const reduced = useReducedMotion()
  const totals = [{ name: 'Received', amount: data.metrics.paid ?? 0, fill: '#226d44' }, { name: 'Outstanding', amount: data.metrics.pending ?? 0, fill: '#a2ce1c' }]
  return <Panel title="Fee ledger" detail="Branch balance after discounts" className={className} action={action('Fees', '/fees')}>
    <div className="finance-key">{totals.map(item => <span key={item.name}><small>{item.name}</small><strong>{currency(item.amount)}</strong></span>)}</div>
    <div className="chart-area"><ResponsiveContainer width="100%" height="100%"><BarChart data={totals} margin={{ top: 4, right: 12, left: 10, bottom: 0 }} aria-label="Received and outstanding fees">
      <CartesianGrid stroke="var(--line)" vertical={false} strokeDasharray="4 5"/>
      <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#5c6661', fontSize: 11 }}/>
      <YAxis width={62} tickLine={false} axisLine={false} tick={{ fill: '#5c6661', fontSize: 10 }} tickFormatter={value => new Intl.NumberFormat('en-IN',{notation:'compact'}).format(value)}/>
      <Tooltip formatter={value => [currency(Number(value)), 'Amount']}/>
      <Bar dataKey="amount" radius={[2,2,0,0]} maxBarSize={74} isAnimationActive={!reduced} animationDuration={380}>
        {totals.map(item => <Cell key={item.name} fill={item.fill}/>)}
      </Bar>
    </BarChart></ResponsiveContainer></div>
  </Panel>
}

function Feed({ title, rows, route, className }: { title: string; rows: Row[]; route: string; className?: string }) {
  return <Panel title={title} className={className} action={action('View all', route)}>
    {rows.length ? <div className="mini-list dashboard-feed">{rows.map(row => <Link key={row._id} to={route + '?id=' + row._id}>
      <span className="feature-icon tone-primary"><CalendarDays size={16}/></span>
      <span><strong>{row.title}</strong><small>{dateLabel(row.starts || row.due || row.createdAt)}</small></span><ArrowRight size={15}/>
    </Link>)}</div> : <Empty title="Nothing to show yet"/>}
  </Panel>
}

function RecentStudents({ rows, className }: { rows: Row[]; className?: string }) {
  return <Panel title="Recent admissions" className={className} action={action('Students', '/students')}>
    {rows.length ? <div className="mini-list dashboard-feed">{rows.map((row,index) => <Link key={row._id} to={'/students?id=' + row._id}>
      <Avatar name={row.name} tone={index}/><span><strong>{row.name}</strong><small>{row.code} · {dateLabel(row.admissionDate)}</small></span><Badge>{row.active ? 'active' : 'inactive'}</Badge>
    </Link>)}</div> : <Empty title="No admissions in this view"/>}
  </Panel>
}

function Teaching({ data, className }: { data: DashboardData; className?: string }) {
  return <Panel title="Teaching activity" detail={hours(data.lectureMinutes) + ' logged during this period'} className={className} action={action('Lecture logs', '/lectures')}>
    {data.activity.length ? <div className="mini-list dashboard-feed">{data.activity.map((row,index) => <div key={index}>
      <Avatar name={row.name}/><span><strong>{row.name}</strong><small>{row.sessions} classes logged</small></span><Badge>{hours(row.minutes)}</Badge>
    </div>)}</div> : <Empty title="No recorded teaching activity"/>}
    <div className="dashboard-summary"><span>Average assessment score <strong>{percentage(data.metrics.performance)}</strong></span></div>
  </Panel>
}

function CourseJourney({ courses }: { courses: CourseProgress[] }) {
  return <Panel title="Continue learning" className="wide-panel journey-panel" action={action('My courses', '/courses')}>
    {courses.length ? <ul className="journey-list">{courses.slice(0,3).map(course=><li key={course._id}>
      <Link className="journey-row" to={'/knowledge?'+searchParams({course:course._id,id:course.next})}>
        <span className="feature-icon tone-primary"><BookOpen size={20}/></span>
        <div><strong>{course.title}</strong><small>{course.total?course.completed+' of '+course.total+' activities complete':'No published activities'}</small>
          {course.total>0&&<progress value={course.completed} max={course.total} aria-label={course.title+' progress'}/>}
        </div>
        <ArrowRight aria-hidden size={15}/>
      </Link>
    </li>)}</ul>:<Empty title="No published courses in your enrollments"/>}
  </Panel>
}

export function Dashboard({ reports = false }: { reports?: boolean }) {
  const { user, demo } = useSession()
  const role = user.role
  const reduced = useReducedMotion()
  const [days, setDays] = useState('7')
  const [course, setCourse] = useState('')
  const [batch, setBatch] = useState('')
  const mayFilter = reports && role !== 'student'
  const courseList = useQuery({ queryKey: ['dashboard-courses'], queryFn: () => api<Page>('/records/courses?limit=100'), enabled: mayFilter })
  const batchList = useQuery({ queryKey: ['dashboard-batches',course], queryFn: () => api<Page>('/records/batches?' + searchParams({ limit:100, course })), enabled: mayFilter })
  const query = useQuery({ queryKey: ['dashboard',days,course,batch], queryFn: () => api<DashboardData>('/dashboard?' + searchParams({ days, course, batch })),
    refetchInterval: 60_000 })
  const data = query.data
  const today = data?.today || isoToday()
  const student = role === 'student'
  const teacher = role === 'faculty'
  const finance = role === 'accountant'
  const admissions = role === 'counsellor'
  const institute = admin(role)
  const title = reports ? 'Reports & analytics' : student ? 'Learning dashboard' : teacher ? 'Faculty dashboard' : finance ? 'Finance dashboard' : admissions ? 'Admissions dashboard' : 'Dashboard'
  const resume = data?.courseProgress.find(item => item.next)
  const shortcutPath = student ? '/knowledge' + (resume ? '?' + searchParams({ course: resume._id, id: resume.next }) : '')
    : teacher ? '/lectures?new=1' : finance ? '/fees' : admissions ? '/enrollments' : '/reports'
  const shortcutLabel = student ? 'Continue learning' : teacher ? 'Add lecture log' : finance ? 'Open fee ledger' : admissions ? 'View enrollments' : 'View reports'
  return <div className={'dashboard-view dashboard-' + (student ? 'student' : teacher ? 'faculty' : finance ? 'finance' : admissions ? 'admissions' : 'admin')}>
    {reports ? <PageTitle title={title}>
      {canFinance(role) && <Button variant="outline" onClick={() => download('/reports/collections','collections.csv').catch(error => toast.error(error.message))}><ArrowDownToLine size={16}/> Collection CSV</Button>}
    </PageTitle>:<h1 className="sr-only">{title}</h1>}
    {mayFilter && <div className="report-filters panel"><label>Course<select value={course} onChange={event => {setCourse(event.target.value);setBatch('')}}>
      <option value="">All courses</option>{courseList.data?.items.map(row => <option key={row._id} value={row._id}>{row.title}</option>)}</select></label>
      <label>Batch<select value={batch} onChange={event => setBatch(event.target.value)}><option value="">All batches</option>
        {batchList.data?.items.map(row => <option key={row._id} value={row._id}>{row.title}</option>)}</select></label></div>}
    {!reports&&<section className={teacher?"faculty-intro":"dashboard-intro"} aria-label="Welcome">
      {student&&resume?<CourseArt subject={resume.title} eager/>:!teacher&&<Poster/>}
      <div className="intro-content">
        <div>
        <time className="dashboard-today" dateTime={today}><CalendarDays size={16}/>{dayLabel(today)}</time>
        <h2>Welcome back, {user.name.split(' ')[0]}!</h2>
        {student&&resume&&<p>{resume.title}</p>}
        </div>
        <div className="inline-actions">
          {canAdmit(role) && <Button asChild variant="light"><Link to="/students?new=1"><Plus size={17}/> Add student</Link></Button>}
          {teacher && <Button asChild variant="light"><Link to="/attendance?mark=1"><CalendarCheck2 size={17}/> Mark attendance</Link></Button>}
          <Button asChild variant={student||finance?'light':'outline'}><Link to={shortcutPath}>{shortcutLabel}<ArrowUpRight size={16}/></Link></Button>
        </div>
      </div>
    </section>}
    <section className="dashboard-metrics" aria-label="Key figures">
      <div className="dashboard-metrics-heading">
        <h2>{institute?'Campus overview':student?'My progress':teacher?'Teaching overview':finance?'Finance overview':'Admissions overview'}</h2>
        <label className="date-filter"><CalendarDays size={15}/><select aria-label="Date range" value={days} onChange={event=>setDays(event.target.value)}>
          <option value="7">Last 7 days</option><option value="14">Last 14 days</option><option value="30">Last 30 days</option>
        </select><ChevronDown size={14}/></label>
      </div>
      {query.error?<Failure error={query.error} retry={query.refetch}/>:!data?<Skeleton rows={3}/>:<motion.div className="metrics-grid" initial={reduced?false:'hidden'} animate="shown" variants={{shown:{transition:{staggerChildren:.065}}}}>
        {metricsFor(role,data).map(({label,value,hint,icon:Icon,href,tone})=><motion.div key={label} variants={{hidden:{opacity:0,y:12},shown:{opacity:1,y:0}}} transition={{type:'spring',stiffness:270,damping:24}}
          whileHover={reduced?undefined:{y:-3}}><Link to={href} className="metric">
          <div className="dashboard-metric-label"><span className={'feature-icon tone-'+(tone||'primary')}><Icon size={19}/></span>
            <span className="metric-label">{label}</span><ArrowUpRight size={15} aria-hidden/>
          </div>
          <MetricFigure value={value}/><small>{hint}</small>
        </Link></motion.div>)}
      </motion.div>}
    </section>
    {data&&
      <div className={'dashboard-bento'+(reports?' report-grid':'')}>
        {student && <><CourseJourney courses={data.courseProgress}/><Feed title="Upcoming deadlines" rows={data.deadlines} route="/assignments" className="side-panel"/>
          <Agenda data={data} canMark={false} className="half-panel"/><Feed title="Upcoming examinations" rows={data.upcomingExams} route="/exams" className="half-panel"/>
          <Trend data={data} admission={false}/><Feed title="Announcements" rows={data.notices} route="/announcements" className="side-panel"/></>}
        {teacher && <>{reports?<><Teaching data={data} className="wide-panel"/><Agenda data={data} canMark className="side-panel"/></>:<><Agenda data={data} canMark className="side-panel"/><Teaching data={data} className="wide-panel"/></>}
          <Trend data={data} admission={false} className="half-panel"/><Feed title="Upcoming examinations" rows={data.upcomingExams} route="/exams" className="half-panel"/>
          <Panel title="Assigned batches" className="full-panel teaching-batches" action={action('All batches', '/batches')}>
            {data.activeBatches.length ? <div className="batch-links">{data.activeBatches.map(row => <Link key={row._id} to={'/batches?id=' + row._id}>
              <CourseArt subject={nameOf(row.course)}/><span><strong>{row.title}</strong><small>{nameOf(row.course)}{row.timing ? ' · ' + row.timing : ''}</small></span><Badge>{row.status}</Badge>
            </Link>)}</div> : <Empty title="No batches assigned"/>}
          </Panel></>}
        {institute && <><Trend data={data} admission/>{reports?<Finance data={data} className="side-panel"/>:<Agenda data={data} canMark className="side-panel"/>}
          <Completion value={data.metrics.completion} interns={data.metrics.internships} faculty={data.metrics.activeFaculty}/>
          <Feed title="Upcoming examinations" rows={data.upcomingExams} route="/exams"/>
          {reports?<Agenda data={data} canMark/>:<Finance data={data}/>}<Panel title="Recent administrative activity" className="half-panel" action={action('Audit history', '/audit-logs')}>
            {data.auditActivity.length ? <div className="mini-list dashboard-feed">{data.auditActivity.map(row => <div key={row._id}>
              <Avatar name={row.actor?.name || 'EduHub'}/><span><strong>{readable(row.action.replaceAll('.', ' ').replaceAll('-', ' '))}</strong>
                <small>{row.actor?.name || 'EduHub'} · {dateLabel(row.createdAt)}</small></span>
            </div>)}</div> : <Empty title="No recent administrative activity"/>}
          </Panel><RecentStudents rows={data.recent} className="half-panel"/><Teaching data={data} className="full-panel"/></>}
        {finance && <><Finance data={data} className="wide-panel"/><Feed title="Announcements" rows={data.notices} route="/announcements" className="side-panel"/></>}
        {admissions && <><Trend data={data} admission onlyAdmissions/><RecentStudents rows={data.recent} className="side-panel"/><Feed title="Announcements" rows={data.notices} route="/announcements" className="half-panel"/>
          <Panel title="Admissions workspace" className="half-panel"><div className="mini-list dashboard-feed">
            <Link to="/students?new=1">Add student <ArrowRight size={16}/></Link><Link to="/enrollments">Manage enrollments <ArrowRight size={16}/></Link>
            <Link to="/career">Career Hub <ArrowRight size={16}/></Link></div></Panel></>}
      </div>
    }
    <footer className="page-footer"><span>© {today.slice(0,4)} Prakshal IT Academy</span>{demo && <span>Demonstration workspace</span>}</footer>
  </div>
}
