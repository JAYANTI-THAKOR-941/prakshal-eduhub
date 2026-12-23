import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ArrowDownToLine,ArrowRight,Building2,FileText,LogOut,Plus,ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { api,admin,download,queryClient,roleNames,shortDate,type Row } from './api'
import { Avatar,Badge,Button,Empty,Failure,Modal,PageTitle,Skeleton } from './ui'
import { useSession } from './session'
import { DataForm,f } from './forms'
import { Records } from './records'
import { FacultyAttendance } from './faculty-attendance'

export function ManageRoute({kind}:{kind:string}){
  if(kind==='branches')return <Branches/>
  if(kind==='career')return <Career/>
  return <Settings/>
}
function Settings(){
  const {user,demo,logout}=useSession()
  const sessions=useQuery({queryKey:['sessions'],queryFn:()=>api<Row[]>('/auth/sessions')})
  return <><PageTitle title="Settings" description="Review your account and manage signed-in devices."/>
    <div className="dashboard-grid"><section className="panel"><div className="panel-heading"><div><h2>Profile</h2><p>Your EduHub account details</p></div><Avatar name={user.name} photo={user.photo}/></div>
      <div className="details"><dl><div><dt>Name</dt><dd>{user.name}</dd></div><div><dt>Role</dt><dd><Badge>{roleNames[user.role]}</Badge></dd></div><div><dt>Account code</dt><dd>{user.code}</dd></div><div><dt>Email</dt><dd>{user.email}</dd></div><div><dt>Branch</dt><dd>{user.branchInfo?.name||'Gandhinagar'}</dd></div><div><dt>Phone</dt><dd>{user.phone||'—'}</dd></div></dl><Button variant="outline" onClick={()=>logout().catch(err=>toast.error(err.message))}><LogOut size={16}/> Sign out</Button></div>
    {user.role==='faculty'&&<div className="dialog-body"><FacultyAttendance faculty={user._id}/></div>}</section>
    <section className="panel"><div className="panel-heading"><div><h2>Access & security</h2><p>Administrative and session controls</p></div><span className="feature-icon tone-primary"><ShieldCheck size={18}/></span></div><div className="mini-list">
      {admin(user.role)&&<><Link to="/staff"><span><strong>Staff accounts</strong><small>Provision administrators, accountants and counsellors</small></span><ArrowRight size={16}/></Link><Link to="/audit-logs"><span><strong>Audit history</strong><small>Review actions from this branch</small></span><ArrowRight size={16}/></Link></>}
      {user.role==='superAdmin'&&<Link to="/branches"><span><strong>Branches</strong><small>Manage institute campuses</small></span><ArrowRight size={16}/></Link>}
      {demo&&<div><span><strong>Demonstration workspace</strong><small>Switch roles from the account menu.</small></span></div>}
    </div></section></div>
    <section className="panel"><div className="panel-heading"><div><h2>Active sessions</h2><p>Revoke access for sessions you no longer use.</p></div></div>
      {sessions.error?<Failure error={sessions.error}/>:sessions.isLoading?<Skeleton/>:<div className="mini-list">{sessions.data?.map(row=><div key={row._id}><span><strong>{row.current?'This session':'Browser session'}</strong><small>{shortDate(row.createdAt)} · {(row.agent||'Unknown browser').slice(0,100)}</small></span>{row.current?<Badge tone="green">Current</Badge>:<Button variant="outline" size="small" onClick={async()=>{try{await api('/auth/sessions/'+row._id,'DELETE');sessions.refetch();toast.success('Session revoked.')}catch(err){toast.error((err as Error).message)}}}>Revoke session</Button>}</div>)}</div>}
    </section>
  </>
}
function Branches(){
  const [open,setOpen]=useState(false)
  const q=useQuery({queryKey:['branches'],queryFn:()=>api<Row[]>('/branches')})
  return <><PageTitle title="Branches" description="Manage campuses and their separated academic records."><Button onClick={()=>setOpen(true)}><Plus size={17}/> Add branch</Button></PageTitle><section className="panel">
  {q.error?<Failure error={q.error}/>:q.isLoading?<Skeleton/>:q.data?.length?<div className="mini-list">{q.data.map(row=><div key={row._id}><span className="feature-icon tone-secondary"><Building2 size={17}/></span><span><strong>{row.name}</strong><small>{row.city} · {row.code}</small></span><Badge>{row.active?'active':'inactive'}</Badge><Button size="small" variant="outline" disabled={!row.active} onClick={()=>{sessionStorage.setItem('eduhub-branch',row._id);window.location.assign('/')}}>Open branch</Button></div>)}</div>:<Empty title="No branches"/>}</section>
  <Modal open={open} onClose={()=>setOpen(false)} title="Create branch"><DataForm fields={[f('name','Campus name','text',{required:true}),f('code','Branch code','text',{required:true}),f('city','City')]} label="Create branch" onCancel={()=>setOpen(false)} onSubmit={async values=>{await api('/branches','POST',values);q.refetch();setOpen(false);toast.success('Branch created.')}}/></Modal></>
}
const interview=[
  {q:'Describe a technical decision you made during a project.',a:'Explain the goal, constraints, options you considered, the choice you made and how you checked the result.'},
  {q:'How would you debug a page that fails to load?',a:'Reproduce the problem, check browser errors and network responses, isolate the failing step, then verify the fix.'},
  {q:'What is the difference between a SQL primary key and a foreign key?',a:'A primary key identifies a row. A foreign key references a key in a related table and can enforce valid relationships.'},
  {q:'A class of 30 grows by 20%. How many students are enrolled?',a:'36 students. Multiply 30 by 1.2.'},
]
function Career(){
  const {user}=useSession()
  const [tab,setTab]=useState('opportunities')
  const q=useQuery({queryKey:['portfolio'],queryFn:()=>api<Row|null>('/portfolio'),enabled:user.role==='student'&&tab==='resume'})
  const eligibility=useQuery({queryKey:['placement-eligibility'],queryFn:()=>api<{eligible:boolean;attendance:number|null;threshold:number;completed:number}>('/placements/eligibility'),enabled:user.role==='student'})
  return <><PageTitle title="Career Hub" description="Explore opportunities, prepare for interviews and build your resume.">
    <Button asChild variant="outline"><Link to="/placements">Placement records <ArrowRight size={16}/></Link></Button>{user.role!=='student'&&<Button asChild><Link to="/opportunities"><Plus size={16}/> Manage opportunities</Link></Button>}
  </PageTitle><div className="tabs">{['opportunities','interview practice',...(user.role==='student'?['resume']:[])].map(value=><button key={value} className={tab===value?'tab-active':''} onClick={()=>setTab(value)}>{value}</button>)}</div>
  {tab==='opportunities'?<>{eligibility.data&&<div className="panel report-filters"><Badge tone={eligibility.data.eligible?'green':'amber'}>{eligibility.data.eligible?'Eligible for placement':'Placement criteria pending'}</Badge><span>{eligibility.data.completed} completed courses · {eligibility.data.attendance??'—'}% attendance · minimum {eligibility.data.threshold}%</span></div>}<Records kind="opportunities" showTitle={false}/></>:tab==='interview practice'?<section className="panel spaced-panel"><div className="panel-heading"><div><h2>Interview practice</h2><p>Answer in your own words before revealing the guide.</p></div></div>{interview.map(item=><details className="interview-item" key={item.q}><summary>{item.q}</summary><p>{item.a}</p></details>)}</section>:<section className="panel"><div className="panel-heading"><div><h2>Resume builder</h2><p>Update your profile and export a PDF resume.</p></div>{q.data&&<Button variant="outline" onClick={()=>download('/portfolio/resume','resume.pdf').catch(error=>toast.error(error.message))}><FileText size={16}/> Download PDF</Button>}</div>{q.isLoading?<Skeleton/>:q.error?<Failure error={q.error}/>:<DataForm fields={[f('headline','Professional headline'),f('summary','Summary','textarea'),f('skills','Skills','textarea'),f('education','Education','textarea'),f('experience','Experience and projects','textarea'),f('links','Portfolio links','textarea')]} row={q.data||undefined} onSubmit={async values=>{await api('/portfolio','PUT',values);queryClient.invalidateQueries({queryKey:['portfolio']});toast.success('Resume saved.')}}/>}</section>}
  </>
}

