import { useEffect,useRef,useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowDownToLine,ArrowRight,Clock3,ExternalLink,Play,Plus,Send } from 'lucide-react'
import { toast } from 'sonner'
import { api,admin,canFinance,canTeach,currency,download,nameOf,queryClient,shortDate,type Page,type Row } from './api'
import { DataForm,f,pick,ref } from './forms'
import { useSession } from './session'
import { Badge,Button,Empty,Failure,Skeleton } from './ui'
import { FacultyAttendance } from './faculty-attendance'

const message=(err:unknown)=>toast.error((err as Error).message)
const invalidate=()=>{queryClient.invalidateQueries();toast.success('Changes saved.')}
const post=async(path:string,values:unknown={})=>{try{await api(path,'POST',values);invalidate()}catch(err){message(err)}}
const numeric=(key:string,label:string,initial=0)=>f(key,label,'number',{required:true,initial})
const text=(key:string,label:string,required=true)=>f(key,label,'textarea',{required})
function List({items,onSelect}:{items:Row[];onSelect?:(row:Row)=>void}){
  return <div className="mini-list detail-list">{items.map(row=><div key={row._id}><span><strong>{nameOf(row.student)||row.name||row.title||row.reference}</strong><small>{row.date?shortDate(row.date):row.day?shortDate(row.day):row.body||row.code||''}</small></span>{row.status&&<Badge>{row.status}</Badge>}{row.award&&row.award!=='none'&&<Badge>{row.award}</Badge>}{row.score!==undefined&&<span>{row.score} pts</span>}{onSelect&&<Button variant="outline" size="small" onClick={()=>onSelect(row)}>Review</Button>}</div>)}</div>
}
export function RecordWorkflow({kind,row}:{kind:string;row:Row}){
  const {user}=useSession()
  if(kind==='fees')return <Payments row={row}/>
  const authored=user.role!=='faculty'||(row.faculty?._id||row.faculty)===user._id
  if(kind==='assignments')return authored?<Submissions row={row}/>:null
  if(kind==='exams')return user.role==='student'?<ExamAttempt row={row}/>:authored?<ExamResults row={row}/>:null
  if(kind==='internships')return <Internship row={row}/>
  if(kind==='competitions')return <Competition row={row}/>
  if(kind==='certificates')return <div className="workflow"><div className="inline-actions">
    {!row.revoked&&<Button onClick={()=>download('/certificates/'+row._id+'/pdf',row.code+'.pdf').catch(message)}><ArrowDownToLine size={16}/> Download PDF</Button>}
    <Button variant="outline" asChild><Link target="_blank" rel="noopener" to={'/verify/'+row.code}>Verify certificate <ExternalLink size={15}/></Link></Button>
    {admin(user.role)&&!row.revoked&&<Button variant="danger" onClick={()=>{if(window.confirm('Revoke this certificate?'))post('/certificates/'+row._id+'/revoke')}}>Revoke</Button>}{row.revoked&&<Badge>revoked</Badge>}
  </div></div>
  if(kind==='courses')return ['accountant','counsellor'].includes(user.role)?null:<div className="workflow"><Button variant="outline" asChild><Link to={'/knowledge?course='+row._id}>Open course materials <ArrowRight size={15}/></Link></Button></div>
  if(kind==='batches')return <BatchProgress row={row}/>
  if(kind==='faculty'&&admin(user.role))return <><FacultyAttendance faculty={row._id}/><div className="workflow inline-actions"><Button variant="outline" asChild><Link to={'/lectures?faculty='+row._id}>Teaching history</Link></Button><Button variant="outline" asChild><Link to={'/batches?faculty='+row._id}>Assigned batches</Link></Button></div></>
  if(kind==='students')return <><div className="workflow inline-actions"><Button variant="outline" asChild><Link to={'/enrollments?student='+row._id}>Enrollment history</Link></Button>{canTeach(user.role)&&<Button variant="outline" asChild><Link to={'/attendance?student='+row._id}>Attendance history</Link></Button>}{canFinance(user.role)&&<Button variant="outline" asChild><Link to={'/fees?student='+row._id}>Fee history</Link></Button>}</div>{canTeach(user.role)&&<StudentHistory student={row._id}/>}</>
  if(kind==='opportunities'&&row.url)return <div className="workflow"><Button asChild><a href={row.url} target="_blank" rel="noreferrer">View application <ExternalLink size={16}/></a></Button></div>
  return null
}
function StudentHistory({student}:{student:string}){
  const path='/student-history/'+student
  const query=useQuery({queryKey:[path],queryFn:()=>api<{results:Row[];submissions:Row[];certificates:Row[]}>(path)})
  const data=query.data
  return <aside className="workflow"><div className="workflow-head"><h4>Learning history</h4></div>
    {query.error?<Failure error={query.error}/>:query.isLoading?<Skeleton rows={2}/>:data&&<div className="mini-list detail-list">
      {data.results.map(row=><div key={row._id}><span><strong>{row.exam?.title||'Exam'}</strong><small>{shortDate(row.submitted)}</small></span><Badge>{row.score+' / '+row.maximum}</Badge></div>)}
      {data.submissions.map(row=><div key={row._id}><span><strong>{row.assignment?.title||'Assignment'}</strong><small>{shortDate(row.updatedAt)}</small></span><Badge>{row.status==='graded'?row.marks+' / '+row.assignment?.maximum:row.status}</Badge></div>)}
      {data.certificates.map(row=><Link key={row._id} to={'/certificates?id='+row._id}><span><strong>{row.title}</strong><small>{row.code}</small></span><Badge>{row.revoked?'revoked':'issued'}</Badge></Link>)}
      {!data.results.length&&!data.submissions.length&&!data.certificates.length&&<Empty title="No learning activity recorded"/>}
    </div>}
  </aside>
}
function BatchProgress({row}:{row:Row}){
  const {user}=useSession()
  const academic=canTeach(user.role)||user.role==='student'
  const course=row.course?._id||row.course
  const progress=useQuery({queryKey:['batch-progress',row._id],queryFn:()=>api<{minutes:number;target:number;chapters:{name:string;minutes:number}[]}>('/batch-progress/'+row._id),enabled:academic})
  const value=progress.data
  return <div className="workflow stacked">
    {value&&<div className="progress-block"><strong>Syllabus delivery</strong><div><span>{(value.minutes/60).toFixed(1)} hours logged</span><span>{(Math.max(0,value.target-value.minutes)/60).toFixed(1)} remaining</span></div><progress value={value.minutes} max={value.target||1}/>
      {value.chapters.length>0&&<details><summary>Chapter hours</summary>{value.chapters.map(chapter=><p key={chapter.name}>{chapter.name} · {(chapter.minutes/60).toFixed(1)} h</p>)}</details>}
    </div>}
    <div className="inline-actions"><Button asChild variant="outline"><Link to={'/enrollments?batch='+row._id}>Batch enrollments</Link></Button>{academic&&<Button asChild variant="outline"><Link to={'/calendar?batch='+row._id}>Timetable</Link></Button>}{canTeach(user.role)&&<Button asChild variant="outline"><Link to={'/attendance?batch='+row._id+'&mark=1'}>Mark attendance</Link></Button>}{academic&&course&&<Button asChild variant="outline"><Link to={'/knowledge?course='+course}>Learning materials</Link></Button>}</div>
  </div>
}
function Payments({row}:{row:Row}){
  const {user}=useSession()
  const path='/fees/'+row._id+'/payments'
  const q=useQuery({queryKey:[path],queryFn:()=>api<{payments:Row[];paid:number;pending:number}>(path)})
  const [form,setForm]=useState(false)
  return <section className="workflow"><div className="workflow-head"><h4>Payment history</h4>{canFinance(user.role)&&(q.data?.pending??0)>0&&<Button variant="outline" size="small" onClick={()=>setForm(!form)}><Plus size={15}/> Record payment</Button>}</div>
    {q.error?<Failure error={q.error}/>:q.isLoading?<Skeleton rows={2}/>:q.data&&<><div className="inline-actions"><Badge tone="green">{currency(q.data.paid)+' paid'}</Badge><Badge tone="amber">{currency(q.data.pending)+' remaining'}</Badge></div>{q.data.payments.length?<div className="mini-list detail-list">{q.data.payments.map(payment=><div key={payment._id}><span><strong>{currency(payment.amount)} · {payment.reference}</strong><small>{shortDate(payment.date)} · {payment.method}</small></span><Button size="small" variant="outline" onClick={()=>download('/payments/'+payment._id+'/receipt','receipt.pdf').catch(message)}><ArrowDownToLine size={15}/> Receipt</Button></div>)}</div>:<Empty title="No payments recorded"/>}</>}
    {form&&<DataForm fields={[numeric('amount','Amount (INR)'),pick('method','Payment method',['cash','upi','bank','other']),f('reference','Payment reference','text',{required:true}),f('date','Payment date','date',{required:true})]} label="Record payment" onCancel={()=>setForm(false)} onSubmit={async data=>{await api(path,'POST',data);setForm(false);invalidate()}}/>}
  </section>
}
function Submissions({row}:{row:Row}){
  const {user}=useSession()
  const student=user.role==='student'
  const path='/assignments/'+row._id+'/submissions'
  const q=useQuery({queryKey:[path],queryFn:()=>api<Page>(path+'?limit=100')})
  const [selected,setSelected]=useState<Row>()
  const own=q.data?.items[0]
  return <section className="workflow"><div className="workflow-head"><h4>{student?'Your submission':'Student submissions'}</h4>{own&&student&&<Badge>{own.status}</Badge>}</div>
    {q.error?<Failure error={q.error}/>:q.isLoading?<Skeleton rows={2}/>:student?<>{own&&<div className="detail-text"><p>{own.body}</p>{own.attachment&&<a href={own.attachment} target="_blank" rel="noreferrer">Open attachment</a>}{own.late&&<Badge>late</Badge>}{own.status==='graded'&&<p><strong>{own.marks} / {row.maximum}</strong> · {own.feedback||'No feedback added.'}</p>}</div>}
      {(!own||row.allowResubmission)&&<DataForm key={own?._id||'submit'} fields={[text('body','Response or code',false),f('attachment','Attachment','attachment')]} row={own} label={own?'Resubmit assignment':'Submit assignment'} onSubmit={async data=>{await api(path,'POST',data);invalidate()}}/>}
    </>:<>{q.data?.items.length?<List items={q.data.items} onSelect={setSelected}/>:<Empty title="No submissions yet"/>}{selected&&<><div className="detail-text"><strong>{nameOf(selected.student)}</strong><p>{selected.body}</p>{selected.attachment&&<a href={selected.attachment} target="_blank" rel="noreferrer">Open attachment</a>}</div><DataForm key={selected._id} fields={[numeric('marks','Marks out of '+row.maximum),text('feedback','Feedback',false)]} row={selected} label="Save grade" onCancel={()=>setSelected(undefined)} onSubmit={async data=>{await api(path+'/'+selected._id,'PATCH',data);setSelected(undefined);invalidate()}}/></>}</>}
  </section>
}
function ExamAttempt({row}:{row:Row}){
  const base='/exams/'+row._id
  const q=useQuery({queryKey:[base,'attempt'],queryFn:()=>api<Row|null>(base+'/attempt')})
  const [answers,setAnswers]=useState<Record<string,string[]>>({})
  const [now,setNow]=useState(Date.now())
  const [busy,setBusy]=useState(false)
  const [dirty,setDirty]=useState(false)
  const ending=useRef(false)
  const attempt=q.data
  const expires=attempt?.expires?new Date(attempt.expires).getTime():0
  const remaining=Math.max(0,Math.ceil((expires-now)/1000))
  const canStart=row.status==='published'&&new Date(row.starts)<=new Date()&&new Date(row.closes)>new Date()
  useEffect(()=>{if(attempt)setAnswers(attempt.answers||{});setDirty(false);ending.current=false},[attempt?._id,attempt?.status])
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer)},[])
  const update=async(submit:boolean,quiet=false)=>{
    setBusy(true)
    try{const next=await api<Row>(base+'/attempt','PUT',{answers,submit});queryClient.setQueryData([base,'attempt'],next);setDirty(false);if(!quiet)toast.success(submit?'Exam submitted.':'Answers saved.')}
    catch(err){message(err)}finally{setBusy(false)}
  }
  useEffect(()=>{
    if(attempt?.status==='inProgress'&&remaining===0&&!ending.current){ending.current=true;void update(true)}
  },[attempt?.status,remaining])
  useEffect(()=>{
    if(!dirty||busy||attempt?.status!=='inProgress'||remaining===0)return
    const timer=setTimeout(()=>{void update(false,true)},1400)
    return()=>clearTimeout(timer)
  },[dirty,answers,busy,attempt?.status])
  if(q.error)return <Failure error={q.error}/>
  if(q.isLoading)return <Skeleton rows={2}/>
  if(!attempt)return <div className="workflow"><Button disabled={!canStart||busy} onClick={async()=>{setBusy(true);try{queryClient.setQueryData([base,'attempt'],await api(base+'/start','POST',{}))}catch(err){message(err)}finally{setBusy(false)}}}><Play size={16}/> Start exam ({row.duration} min)</Button>{!canStart&&<p>The exam is outside its available window.</p>}</div>
  if(attempt.status!=='inProgress')return <section className="workflow"><h4>{attempt.score!==undefined?'Result · '+attempt.score+' / '+attempt.maximum:'Exam submitted'}</h4>{attempt.score===undefined?<p>Your results will appear here after publication.</p>:attempt.questions?.map((item:Row)=><div className="detail-text" key={item._id}><strong>{item.prompt}</strong><p>Your answer · {(attempt.answers?.[item._id]||[]).join(', ')||'—'}</p>{item.answer?.length>0&&<p>Correct answer · {item.answer.join(', ')}</p>}</div>)}</section>
  return <section className="workflow">
    <div className="workflow-head"><h4>Exam in progress</h4><Badge tone={remaining<60?'red':'primary'}><Clock3 size={14}/> {Math.floor(remaining/60)}:{String(remaining%60).padStart(2,'0')}</Badge></div>
    {attempt.questions.map((item:Row,index:number)=><fieldset key={item._id} className="question-card"><legend>{index+1}. {item.prompt} <small>({item.points} pts)</small></legend>{item.options?.length?item.options.map((option:string)=><label key={option} className="check-field"><input type={item.kind==='multiple'?'checkbox':'radio'} name={item._id} checked={answers[item._id]?.includes(option)||false} onChange={event=>{setDirty(true);setAnswers(old=>({...old,[item._id]:item.kind==='multiple'?(event.target.checked?[...(old[item._id]||[]),option]:(old[item._id]||[]).filter(answer=>answer!==option)):[option]}))}}/>{option}</label>):<textarea rows={3} aria-label={'Answer '+(index+1)} value={answers[item._id]?.[0]||''} onChange={event=>{setDirty(true);setAnswers(old=>({...old,[item._id]:event.target.value?[event.target.value]:[]}))}}/>}</fieldset>)}
    <div className="inline-actions"><Button variant="outline" disabled={busy} onClick={()=>update(false)}>Save answers</Button><Button disabled={busy} onClick={()=>{if(window.confirm('Submit your exam now?'))update(true)}}><Send size={16}/> Submit exam</Button></div>
  </section>
}
function ExamResults({row}:{row:Row}){
  const path='/exams/'+row._id+'/results'
  const q=useQuery({queryKey:[path],queryFn:()=>api<Page>(path+'?limit=100'),enabled:row.status!=='draft'})
  const [selected,setSelected]=useState<Row>()
  if(row.status==='draft')return <div className="workflow"><p>Publish the exam from Edit when it is ready to schedule.</p></div>
  const manual=selected?.questions?.filter((item:Row)=>['short','practical','coding'].includes(item.kind)&&selected.answers?.[item._id]?.length)||[]
  const exportRows=()=>{
    const rows=(q.data?.items||[]).map(item=>[nameOf(item.student),item.score,item.maximum,item.status].map(value=>{
      const text=String(value??'')
      return '"'+(/^[=+\-@\t\r]/.test(text)?"'":"")+text.replaceAll('"','""')+'"'
    }).join(','))
    const href=URL.createObjectURL(new Blob(['Student,Score,Maximum,Status\n'+rows.join('\n')],{type:'text/csv'}))
    const link=document.createElement('a');link.href=href;link.download='exam-results.csv';link.click();setTimeout(()=>URL.revokeObjectURL(href),1000)
  }
  return <section className="workflow"><div className="workflow-head"><h4>Exam attempts</h4><div className="inline-actions">{Boolean(q.data?.items.length)&&<Button size="small" variant="outline" onClick={exportRows}><ArrowDownToLine size={15}/> CSV</Button>}{row.status==='published'&&new Date(row.closes)<new Date()&&<Button size="small" onClick={()=>post('/exams/'+row._id+'/publish-results')}>Publish results</Button>}</div></div>
    {q.error?<Failure error={q.error}/>:q.isLoading?<Skeleton rows={2}/>:q.data?.items.length?<List items={q.data.items} onSelect={setSelected}/>:<Empty title="No submitted attempts yet"/>}
    {selected&&<div className="detail-text"><strong>{nameOf(selected.student)} · {selected.score} / {selected.maximum}</strong>{manual.map((item:Row)=><p key={item._id}>{item.prompt}<br/>{selected.answers?.[item._id]?.join(', ')}</p>)}
    {manual.length>0&&row.status==='published'&&<DataForm key={selected._id} fields={manual.map((item:Row)=>numeric(item._id,item.prompt+' (max '+item.points+')',selected.manual?.[item._id]||0))} label="Save evaluation" onCancel={()=>setSelected(undefined)} onSubmit={async values=>{await api(path+'/'+selected._id,'PATCH',values);setSelected(undefined);invalidate()}}/>}</div>}
  </section>
}
function Internship({row}:{row:Row}){
  const {user}=useSession()
  const path='/internships/'+row._id+'/logs'
  const q=useQuery({queryKey:[path],queryFn:()=>api<Page&{hours:Row[];required:number}>(path+'?limit=100')})
  const [selected,setSelected]=useState<Row>()
  const [add,setAdd]=useState(false)
  const student=user.role==='student'
  const hours=q.data?.hours.find(item=>item._id===user._id)?.hours||0
  return <section className="workflow"><div className="workflow-head"><h4>Internship logs</h4>{student&&row.status==='active'&&<Button variant="outline" size="small" onClick={()=>setAdd(!add)}><Plus size={16}/> Add daily log</Button>}</div>
    {student&&q.data&&<div className="progress-block"><span>{hours} hours approved · {Math.max(0,q.data.required-hours)} hours remaining</span><progress value={hours} max={q.data.required}/></div>}
    {!student&&q.data?.hours.length&&<p>{q.data.hours.length} student records with approved hours</p>}
    {q.error?<Failure error={q.error}/>:q.isLoading?<Skeleton rows={2}/>:q.data?.items.length?<List items={q.data.items} onSelect={setSelected}/>:<Empty title="No internship logs yet"/>}
    {add&&<DataForm fields={[f('day','Log date','date',{required:true}),f('title','Task or project','text',{required:true}),numeric('hours','Hours',4),text('body','Work completed',false)]} label="Submit log" onCancel={()=>setAdd(false)} onSubmit={async value=>{await api(path,'POST',value);setAdd(false);invalidate()}}/>}
    {selected&&<div className="detail-text"><strong>{selected.title} · {selected.hours} h</strong><p>{selected.body}</p>{selected.feedback&&<p>Feedback · {selected.feedback}</p>}{!student&&<DataForm key={selected._id} fields={[pick('status','Review',['approved','returned']),text('feedback','Mentor feedback',false)]} label="Save review" onCancel={()=>setSelected(undefined)} onSubmit={async value=>{await api(path+'/'+selected._id,'PATCH',value);setSelected(undefined);invalidate()}}/>}</div>}
    <InternshipWork row={row}/>
  </section>
}
function InternshipWork({row}:{row:Row}){
  const {user}=useSession()
  const student=user.role==='student'
  const base='/internships/'+row._id
  const [open,setOpen]=useState(false)
  const [task,setTask]=useState(false)
  const [project,setProject]=useState(false)
  const [selected,setSelected]=useState<Row>()
  const tasks=useQuery({queryKey:[base,'tasks'],queryFn:()=>api<Row[]>(base+'/tasks'),enabled:open})
  const projects=useQuery({queryKey:[base,'projects'],queryFn:()=>api<Row[]>(base+'/projects'),enabled:open})
  const current=projects.data?.[0]
  const writable=row.status==='active'
  return <details className="workflow" open={open} onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary>Daily tasks and final project</summary>{open&&<>
      <section className="workflow"><div className="workflow-head"><h4>Internship tasks</h4>{!student&&writable&&<Button size="small" variant="outline" onClick={()=>setTask(!task)}><Plus size={15}/> Assign task</Button>}</div>
        {tasks.error?<Failure error={tasks.error}/>:tasks.isLoading?<Skeleton rows={2}/>:tasks.data?.length?tasks.data.map(item=><div className="detail-text" key={item._id}><strong>{item.title}</strong><p>{shortDate(item.due)} · {nameOf(item.student)||'Whole batch'}</p><p>{item.instructions}</p></div>):<Empty title="No internship tasks assigned"/>}
        {task&&<DataForm fields={[f('title','Task title','text',{required:true}),ref('student','Student (optional)',base+'/participants',false),f('due','Due date','datetime',{required:true}),text('instructions','Instructions')]} label="Assign task" onCancel={()=>setTask(false)} onSubmit={async values=>{await api(base+'/tasks','POST',values);setTask(false);invalidate()}}/>}
      </section>
      <section className="workflow"><div className="workflow-head"><h4>Final project</h4>{student&&writable&&current?.status!=='graded'&&<Button variant="outline" size="small" onClick={()=>setProject(!project)}>{current?'Edit submission':'Submit project'}</Button>}</div>
        {projects.error?<Failure error={projects.error}/>:projects.isLoading?<Skeleton rows={2}/>:student&&current?<div className="detail-text"><strong>{current.title}</strong><p>{current.body}</p>{current.attachment&&<a target="_blank" rel="noreferrer" href={current.attachment}>Open attachment</a>}{current.status==='graded'&&<p>{current.score} / 100 · {current.feedback}</p>}</div>:projects.data?.length?<List items={projects.data} onSelect={setSelected}/>:<Empty title="No project submissions yet"/>}
        {project&&student&&writable&&<DataForm fields={[f('title','Project title','text',{required:true}),text('body','Project summary',false),f('attachment','Project attachment','attachment')]} row={current} label="Save project submission" onCancel={()=>setProject(false)} onSubmit={async values=>{await api(base+'/projects','PUT',values);setProject(false);invalidate()}}/>}
        {!student&&selected&&<div className="detail-text"><strong>{selected.title}</strong><p>{selected.body}</p>{selected.attachment&&<a target="_blank" rel="noreferrer" href={selected.attachment}>Open attachment</a>}<DataForm fields={[numeric('score','Score out of 100'),text('feedback','Feedback',false)]} row={selected} label="Save project evaluation" onCancel={()=>setSelected(undefined)} onSubmit={async values=>{await api(base+'/projects/'+selected._id,'PATCH',values);setSelected(undefined);invalidate()}}/></div>}
      </section>
    </>}
  </details>
}
function Competition({row}:{row:Row}){
  const {user}=useSession()
  const path='/competitions/'+row._id
  const q=useQuery({queryKey:[path,'entries'],queryFn:()=>api<Row[]>(path+'/entries'),refetchInterval:row.status==='live'?5000:false})
  const [selected,setSelected]=useState<Row>()
  const [now,setNow]=useState(Date.now())
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer)},[])
  const seconds=Math.max(0,Math.ceil((new Date(row.startedAt||0).getTime()+row.duration*60000-now)/1000))
  const staff=canTeach(user.role)
  return <section className="workflow"><div className="workflow-head"><h4>Leaderboard</h4>{row.status==='live'&&<Badge tone="primary">Round {row.round} · {Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</Badge>}</div><div className="inline-actions">
    {staff&&row.status==='upcoming'&&<Button onClick={()=>post(path+'/state',{action:'start'})}><Play size={16}/> Start competition</Button>}
    {staff&&row.status==='live'&&<>{row.round<row.rounds&&<Button variant="outline" onClick={()=>post(path+'/state',{action:'advance'})}>Next round</Button>}<Button onClick={()=>post(path+'/state',{action:'finish'})}>Finish competition</Button></>}
    {!staff&&row.status==='upcoming'&&<Button disabled={q.data?.some(row=>row.mine)} onClick={()=>post(path+'/enroll')}>{q.data?.some(row=>row.mine)?'Enrolled':'Enroll'}</Button>}
    </div>{q.error?<Failure error={q.error}/>:q.isLoading?<Skeleton rows={2}/>:q.data?.length?<List items={q.data} onSelect={staff&&row.status!=='upcoming'?setSelected:undefined}/>:<Empty title="No participants yet"/>}
    {selected&&<DataForm key={selected._id} fields={row.status==='completed'?[pick('award','Award',['none','winner','runner-up'])]:[numeric('score','Score'),numeric('qualified','Qualified through round',1)]} row={selected} label="Update entry" onCancel={()=>setSelected(undefined)} onSubmit={async value=>{await api(path+'/entries/'+selected._id,'PATCH',value);setSelected(undefined);invalidate()}}/>}
  </section>
}

