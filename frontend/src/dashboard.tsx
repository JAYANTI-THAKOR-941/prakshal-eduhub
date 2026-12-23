import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Area,AreaChart,CartesianGrid,ResponsiveContainer,Tooltip,XAxis,YAxis } from 'recharts'
import { ArrowDownToLine,ArrowLeft,ArrowRight,ArrowUpRight,BookOpen,CalendarCheck2,CalendarDays,ChevronDown,ClipboardCheck,GraduationCap,Layers3,Plus,Users,Wallet,Zap, type LucideIcon } from 'lucide-react'
import { api,admin,canAdmit,canFinance,canTeach,currency,dateLabel,fmt,isoToday,searchParams,type Page,type Row,type Role } from './api'
import { useSession } from './session'
import { Avatar,Badge,Button,Empty,Failure,PageTitle,Skeleton } from './ui'

type Metric={label:string;value:string;hint:string;tone:string;icon:LucideIcon;href:string}
type DashboardData={metrics:Record<string,number|null>;trend:{date:string;admissions:number;attendance:number;marked:number}[];recent:Row[];activeBatches:Row[];upcomingExams:Row[];notices:Row[];activity:{name:string;minutes:number;sessions:number}[];lectureMinutes:number;today:string;windowDays:number}
function cards(role:Role,m:DashboardData['metrics']):Metric[]{
  const n=(key:string)=>fmt(m[key]??0)
  const percent=(key:string)=>m[key]===null?'—':n(key)+'%'
  const students={label:'Total students',value:n('students'),hint:n('activeStudents')+' active students',tone:'primary',icon:Users,href:'/students'}
  const batches={label:'Active batches',value:n('batches'),hint:n('courses')+' published courses',tone:'secondary',icon:Layers3,href:'/batches'}
  const attendance={label:'Attendance today',value:percent('attendance'),hint:n('present')+' of '+n('marked')+' marked present',tone:'success',icon:CalendarCheck2,href:'/attendance'}
  const revenue={label:'Fee collection',value:currency(m.collection??0),hint:currency(m.pending??0)+' pending in total',tone:'warning',icon:Wallet,href:'/fees'}
  const tasks={label:'Open assignments',value:n('assignments'),hint:'Published with upcoming deadlines',tone:'warning',icon:ClipboardCheck,href:'/assignments'}
  switch(role){
    case 'student':return [
      {label:'My courses',value:n('courses'),hint:n('batches')+' active batches',tone:'primary',icon:BookOpen,href:'/courses'},
      {label:'My attendance',value:percent('attendanceOverall'),hint:'Across recorded classes',tone:'success',icon:CalendarCheck2,href:'/attendance'},
      tasks,
      {label:'Learning XP',value:n('xp'),hint:n('streak')+' day learning streak',tone:'secondary',icon:Zap,href:'/achievements'},
    ]
    case 'faculty':return [batches,attendance,tasks,{label:'Teaching hours',value:((m.lectureMinutes??0)/60).toFixed(1),hint:'Logged in this period',tone:'primary',icon:BookOpen,href:'/lectures'}]
    case 'accountant':return [revenue,{...revenue,label:'Total billed',value:currency(m.billed??0),hint:'After fees and discounts',tone:'secondary'},{...revenue,label:'Outstanding',value:currency(m.pending??0),hint:'Across all recorded fees',tone:'primary'},students]
    case 'counsellor':return [students,batches,{label:'Published courses',value:n('courses'),hint:'Available in the course catalog',tone:'success',icon:BookOpen,href:'/courses'},{label:'Enrollment completion',value:percent('completion'),hint:'Across active and completed enrollments',tone:'warning',icon:GraduationCap,href:'/batches'}]
    default:return [students,batches,attendance,revenue]
  }
}
const quickActions=[
  {title:'Add a student',description:'Create a student profile',to:'/students?new=1',icon:Users,tone:'primary',show:canAdmit},
  {title:'Mark attendance',description:'Record attendance for a batch',to:'/attendance?mark=1',icon:CalendarCheck2,tone:'success',show:canTeach},
  {title:'Create an assignment',description:'Set coursework and a deadline',to:'/assignments?new=1',icon:ClipboardCheck,tone:'secondary',show:canTeach},
  {title:'Record a payment',description:'View fees and record collection',to:'/fees',icon:Wallet,tone:'warning',show:canFinance},
]
export function Dashboard({reports=false}:{reports?:boolean}){
  const {user,demo}=useSession()
  const [days,setDays]=useState('7')
  const [course,setCourse]=useState('')
  const [batch,setBatch]=useState('')
  const [chart,setChart]=useState<'attendance'|'admissions'>(user.role==='counsellor'?'admissions':'attendance')
  const mayFilter=reports&&user.role!=='student'
  const courseList=useQuery({queryKey:['dashboard-courses'],queryFn:()=>api<Page>('/records/courses?limit=100'),enabled:mayFilter})
  const batchList=useQuery({queryKey:['dashboard-batches',course],queryFn:()=>api<Page>('/records/batches?limit=100&course='+course),enabled:mayFilter})
  const query=useQuery({queryKey:['dashboard',days,course,batch],queryFn:()=>api<DashboardData>('/dashboard?'+searchParams({days,course,batch}))})
  const data=query.data
  const role=user.role
  const label=role==='student'?'Learning dashboard':role==='faculty'?'Faculty dashboard':role==='accountant'?'Finance dashboard':role==='counsellor'?'Admissions dashboard':'Dashboard'
  const description=role==='student'?'Keep track of your courses, progress and upcoming deadlines.':role==='faculty'?'Plan your classes and keep track of your assigned batches.':role==='accountant'?'Track fee collection, balances and student accounts.':role==='counsellor'?'Manage admissions, enrollments and student opportunities.':"Here’s what’s happening at your institute."
  const range=<label className="date-filter"><CalendarDays size={16}/><select aria-label="Date range" value={days} onChange={event=>setDays(event.target.value)}><option value="7">Last 7 days</option><option value="14">Last 14 days</option><option value="30">Last 30 days</option></select><ChevronDown size={14}/></label>
  const today=data?.today||isoToday()
  const formatted=new Date(today+'T12:00:00+05:30').toLocaleDateString('en-IN',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Kolkata'})
  const greeting='Welcome back, '+user.name.split(' ')[0]+'!'
  const canSeeChart=role!=='accountant'
  return <>
    <PageTitle title={reports?'Reports & analytics':label} description={reports?'Track academic outcomes, operations and fee collection.':description}>
      {range}{!reports&&canAdmit(role)&&<Button asChild><Link to="/students?new=1"><Plus size={17}/> Add student</Link></Button>}
      {reports&&canFinance(role)&&<Button asChild variant="outline"><a href="/api/reports/collections"><ArrowDownToLine size={16}/> Collection CSV</a></Button>}
    </PageTitle>
    {mayFilter&&<div className="report-filters panel"><label>Course<select value={course} onChange={event=>{setCourse(event.target.value);setBatch('')}}><option value="">All courses</option>{courseList.data?.items.map(row=><option key={row._id} value={row._id}>{row.title}</option>)}</select></label><label>Batch<select value={batch} onChange={event=>setBatch(event.target.value)}><option value="">All batches</option>{batchList.data?.items.map(row=><option key={row._id} value={row._id}>{row.title}</option>)}</select></label></div>}
    {!reports&&<section className="hero" aria-label="Welcome">
      <div className="hero-art" aria-hidden="true"/>
      <div className="hero-content"><span className="hero-date"><CalendarDays size={14}/>{formatted}</span><h2>{greeting}</h2>
        <p>{role==='student'?'Pick up where you left off and keep learning.':role==='faculty'?'Your teaching schedule and classroom activity are in one place.':'Your campus activity, academics and operations at a glance.'}</p>
        <Button asChild variant="light" size="small"><Link to={role==='student'?'/knowledge':'/reports'}>{role==='student'?'Continue learning':'View reports'}<ArrowRight size={15}/></Link></Button>
      </div>
    </section>}
    {query.error?<Failure error={query.error} retry={query.refetch}/>:!data?<div className="panel"><Skeleton rows={6}/></div>:<>
      <div className="metrics-grid">{cards(role,{...data.metrics,lectureMinutes:data.lectureMinutes}).map(({label,value,hint,icon:Icon,tone,href})=><Link to={href} key={label} className="metric panel">
        <span className={'feature-icon tone-'+tone}><Icon size={20} strokeWidth={1.9}/></span><ArrowUpRight className="metric-arrow" size={17}/>
        <span className="metric-label">{label}</span><strong>{value}</strong><small>{hint}</small>
      </Link>)}</div>
      <div className="dashboard-grid">
        <section className="panel chart-panel">
          <div className="panel-heading"><div><h2>{canSeeChart?'Activity overview':'Collection overview'}</h2><p>{canSeeChart?'Daily activity in the selected period':'Fee ledger totals across this branch'}</p></div>
            {canSeeChart&&canAdmit(role)&&<div className="segmented" aria-label="Chart activity"><button className={chart==='attendance'?'selected':''} onClick={()=>setChart('attendance')}>Attendance</button><button className={chart==='admissions'?'selected':''} onClick={()=>setChart('admissions')}>Admissions</button></div>}
            {canSeeChart&&!canAdmit(role)&&<span className="chart-label"><i/>{chart==='attendance'?'Present':'Admissions'}</span>}
          </div>
          {canSeeChart?<div className="chart-area"><ResponsiveContainer width="100%" height="100%"><AreaChart data={data.trend} margin={{top:13,right:12,left:-22,bottom:1}}>
            <defs><linearGradient id="chart-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--primary)" stopOpacity={.22}/><stop offset="100%" stopColor="var(--primary)" stopOpacity={.02}/></linearGradient></defs>
            <CartesianGrid strokeDasharray="4 4" stroke="var(--line)" vertical={false}/><XAxis dataKey="date" tickFormatter={value=>dateLabel(value)} tick={{fontSize:11,fill:'var(--body)'}} axisLine={false} tickLine={false} minTickGap={16} tickMargin={12}/>
            <YAxis tick={{fontSize:11,fill:'var(--body)'}} axisLine={false} tickLine={false} allowDecimals={false} tickCount={5}/>
            <Tooltip labelFormatter={value=>dateLabel(String(value))} formatter={value=>[value,chart==='attendance'?'Present':'Admissions']} contentStyle={{border:'1px solid var(--line)',borderRadius:10,fontSize:12,boxShadow:'0 6px 24px #10101015'}}/>
            <Area type="monotone" dataKey={chart} stroke="var(--primary)" strokeWidth={2.5} fill="url(#chart-fill)" dot={data.trend.length<=7?{r:3,fill:'var(--paper)',stroke:'var(--primary)',strokeWidth:2}:false} activeDot={{r:5,fill:'var(--primary)',stroke:'var(--paper)',strokeWidth:2}}/>
          </AreaChart></ResponsiveContainer></div>:<div className="finance-overview"><span><small>Received</small><strong>{currency(data.metrics.paid??0)}</strong></span><span><small>Outstanding</small><strong>{currency(data.metrics.pending??0)}</strong></span><progress value={data.metrics.paid??0} max={data.metrics.billed||1}/></div>}
        </section>
        <section className="panel quick-panel">
          <div className="panel-heading"><div><h2>{role==='student'?'Learning shortcuts':'Quick actions'}</h2><p>{role==='student'?'Return to your learning workspace':'Common tasks for your workspace'}</p></div><span className="quick-zap"><Zap size={17}/></span></div>
          <div className="quick-list">{(role==='student'?[
            {title:'Browse study materials',description:'Find lessons and bookmarks',to:'/knowledge',icon:BookOpen,tone:'primary'},
            {title:'View assignments',description:'Check deadlines and feedback',to:'/assignments',icon:ClipboardCheck,tone:'secondary'},
            {title:'Learning calendar',description:'See your upcoming schedule',to:'/calendar',icon:CalendarDays,tone:'success'},
          ]:quickActions.filter(item=>item.show(role))).map(({title,description,to,icon:Icon,tone})=><Link className="quick-row" key={to} to={to}><span className={'feature-icon tone-'+tone}><Icon size={17}/></span><span><strong>{title}</strong><small>{description}</small></span><ArrowRight size={15}/></Link>)}
          {role==='accountant'&&<Link to="/students" className="quick-row"><span className="feature-icon tone-secondary"><Users size={17}/></span><span><strong>View student accounts</strong><small>Find student information</small></span><ArrowRight size={15}/></Link>}</div>
        </section>
      </div>
      <div className="dashboard-grid lower-grid">
        <section className="panel">
          <div className="panel-heading"><div><h2>{canAdmit(role)?'Recent admissions':role==='student'?'My batches':'Active batches'}</h2><p>{canAdmit(role)?'Latest students who joined your institute':'Course schedule and assigned faculty'}</p></div><Button asChild variant="outline" size="small"><Link to={canAdmit(role)?'/students':'/batches'}>View all <ArrowRight size={14}/></Link></Button></div>
          {canAdmit(role)?data.recent.length?<div className="table-wrap"><table><thead><tr><th>Student</th><th>Admission date</th><th>Status</th></tr></thead><tbody>{data.recent.map((row,i)=><tr key={row._id}><td><Link className="identity-cell" to={'/students?id='+row._id}><Avatar name={row.name} tone={i}/><span><strong>{row.name}</strong><small>{row.code}</small></span></Link></td><td>{dateLabel(row.admissionDate)}</td><td><Badge>{row.active?'active':'inactive'}</Badge></td></tr>)}</tbody></table></div>:<Empty title="No admissions in this view"/>:data.activeBatches.length?<div className="mini-list">{data.activeBatches.map(row=><Link to={'/batches?id='+row._id} key={row._id}><span className="feature-icon tone-secondary"><Layers3 size={17}/></span><span><strong>{row.title}</strong><small>{row.timing || 'Schedule to be confirmed'} · {row.faculty?.name}</small></span><Badge>{row.status}</Badge></Link>)}</div>:<Empty title="No batches in this view"/>}
        </section>
        <section className="panel"><div className="panel-heading"><div><h2>{canTeach(role)||role==='student'?'Upcoming exams':'Announcements'}</h2><p>{canTeach(role)||role==='student'?'Scheduled assessments':'Updates from the institute'}</p></div><Link className="plain-link" to={canTeach(role)||role==='student'?'/exams':'/announcements'}>View all <ArrowRight size={14}/></Link></div>
          <div className="mini-list">{(canTeach(role)||role==='student'?data.upcomingExams:data.notices).map(row=><Link key={row._id} to={(row.starts?'/exams':'/announcements')+'?id='+row._id}><span className="feature-icon tone-primary"><CalendarDays size={17}/></span><span><strong>{row.title}</strong><small>{dateLabel(row.starts||row.createdAt)}</small></span><ArrowRight size={15}/></Link>)}</div>
          {!(canTeach(role)||role==='student'?data.upcomingExams:data.notices).length&&<Empty title="Nothing scheduled yet"/>}
        </section>
      </div>
      {(reports||admin(role))&&<div className="dashboard-grid lower-grid">
        <section className="panel"><div className="panel-heading"><div><h2>Faculty activity</h2><p>Logged teaching time during this period</p></div><Button asChild size="small" variant="outline"><Link to="/lectures">Lecture logs</Link></Button></div>
        {data.activity.length?<div className="mini-list">{data.activity.map(row=><div key={row.name}><Avatar name={row.name}/><span><strong>{row.name}</strong><small>{row.sessions} sessions</small></span><Badge>{(row.minutes/60).toFixed(1)+' h'}</Badge></div>)}</div>:<Empty title="No recorded teaching activity"/>}</section>
        <section className="panel"><div className="panel-heading"><div><h2>Academic outcomes</h2><p>Completion and assessment averages</p></div></div><div className="finance-overview"><span><small>Course completion</small><strong>{data.metrics.completion===null?'—':data.metrics.completion+'%'}</strong></span><span><small>Average assessment score</small><strong>{data.metrics.performance===null?'—':data.metrics.performance+'%'}</strong></span><span><small>Faculty accounts</small><strong>{data.metrics.faculty}</strong></span><span><small>Open assignments</small><strong>{data.metrics.assignments}</strong></span></div></section>
      </div>}
    </>}
    <footer className="page-footer"><span>© {today.slice(0,4)} Prakshal IT Academy</span>{demo&&<span>Demonstration workspace</span>}</footer>
  </>
}

