import { useEffect,useState,type ReactNode } from 'react'
import { Link,useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { ArrowDownToLine,ArrowRight,BookMarked,BookOpen,CalendarCheck2,CalendarDays,ChevronLeft,ChevronRight,ClipboardCheck,Copy,ExternalLink,Search } from 'lucide-react'
import { toast } from 'sonner'
import { api,canTeach,dateLabel,download,fmt,isoToday,queryClient,searchParams,shortDate,type Page,type Row } from './api'
import { useSession } from './session'
import { Avatar,Badge,Button,Busy,Empty,Failure,Modal,PageTitle,Skeleton } from './ui'
import { DataForm,f } from './forms'
import { Pager } from './records'
import { LearningAssistant } from './learning-assistant'

export function LearningRoute({kind}:{kind:string}){
  if(kind==='attendance')return <Attendance/>
  if(kind==='knowledge')return <Knowledge/>
  if(kind==='calendar')return <Calendar/>
  return <Discussions/>
}
function BatchSelect({value,onChange,label='Batch',all=false}:{value:string;onChange:(value:string)=>void;label?:string;all?:boolean}){
  const batches=useQuery({queryKey:['batches-select'],queryFn:()=>api<Page>('/records/batches?limit=100')})
  return <label>{label}<select value={value} onChange={event=>onChange(event.target.value)}><option value="">{all?'All batches':'Select a batch'}</option>{batches.data?.items.map(row=><option key={row._id} value={row._id}>{row.title}</option>)}</select></label>
}
function Attendance(){
  const {user}=useSession()
  const [params,setParams]=useSearchParams()
  const [batch,setBatch]=useState(params.get('batch')||'')
  const [month,setMonth]=useState(isoToday().slice(0,7))
  const [page,setPage]=useState(1)
  const [mark,setMark]=useState(params.has('mark')&&canTeach(user.role))
  const [day,setDay]=useState(isoToday())
  const [rows,setRows]=useState<Row[]>([])
  const [saving,setSaving]=useState(false)
  const filter=searchParams({batch,month,page,student:params.get('student')||''})
  const q=useQuery({queryKey:['attendance',filter],queryFn:()=>api<Page&{percentage:number|null;counts:Record<string,number>;threshold:number}>('/attendance?'+filter)})
  const roster=useQuery({queryKey:['attendance-roster',batch,day],queryFn:()=>api<Row[]>('/attendance/roster/'+batch+'?day='+day),enabled:mark&&Boolean(batch&&day)})
  useEffect(()=>{setRows(roster.data||[])},[roster.data])
  const report=(format:string)=>download('/reports/attendance?'+searchParams({batch,month,format}),'attendance.'+format).catch(error=>toast.error(error.message))
  const save=async()=>{
    if(rows.some(row=>!row.status)){toast.error('Choose a status for every student.');return}
    setSaving(true)
    try{await api('/attendance/roster/'+batch,'PUT',{day,rows:rows.map(row=>({student:row._id,status:row.status,note:row.note||''}))});await queryClient.invalidateQueries({queryKey:['attendance']});queryClient.invalidateQueries({queryKey:['dashboard']});toast.success('Attendance saved.');setMark(false);setParams({})}catch(error){toast.error((error as Error).message)}finally{setSaving(false)}
  }
  const data=q.data
  return <>
    <PageTitle title="Attendance" description="Review recorded attendance, monthly summaries and batch registers.">
      <Button variant="outline" onClick={()=>report('xlsx')}><ArrowDownToLine size={16}/> Excel</Button><Button variant="outline" onClick={()=>report('pdf')}><ArrowDownToLine size={16}/> PDF</Button>
      {canTeach(user.role)&&<Button onClick={()=>setMark(true)}><CalendarCheck2 size={17}/> Mark attendance</Button>}
    </PageTitle>
    <div className="report-filters panel"><BatchSelect value={batch} onChange={value=>{setBatch(value);setPage(1)}} all/><label>Month<input type="month" value={month} onChange={event=>{setMonth(event.target.value);setPage(1)}}/></label></div>
    {data&&<><div className="metrics-grid">{[['Attendance',data.percentage===null?'—':data.percentage+'%'],['Present',fmt(data.counts.present||0)],['Absent',fmt(data.counts.absent||0)],['Late',fmt(data.counts.late||0)]].map(([label,value])=><div className="panel metric" key={label}><span className="metric-label">{label}</span><strong>{value}</strong></div>)}</div>{user.role==='student'&&data.percentage!==null&&data.percentage<data.threshold&&<div className="error-box">Your attendance is below the branch threshold of {data.threshold}%.</div>}</>}
    <div className="panel">{q.error?<Failure error={q.error}/>:q.isLoading?<Skeleton/>:data?.items.length?<div className="table-wrap"><table><thead><tr><th>Student</th><th>Batch</th><th>Date</th><th>Status</th><th>Note</th></tr></thead><tbody>{data.items.map(row=><tr key={row._id}><td><span className="identity-cell"><Avatar name={row.student?.name||'Student'}/><span><strong>{row.student?.name}</strong><small>{row.student?.code}</small></span></span></td><td>{row.batch?.title}</td><td>{shortDate(row.day)}</td><td><Badge>{row.status}</Badge></td><td>{row.note||'—'}</td></tr>)}</tbody></table></div>:<Empty title="No attendance recorded for this period"/>}{data&&<Pager page={page} total={data.total} limit={data.limit} onPage={setPage}/>}</div>
    <Modal open={mark} onClose={()=>{setMark(false);setParams({})}} title="Mark batch attendance" wide>
      <div className="dialog-body stacked"><div className="form-grid"><BatchSelect value={batch} onChange={setBatch}/><label>Attendance date<input type="date" max={isoToday()} value={day} onChange={event=>setDay(event.target.value)}/></label></div>
        {roster.error?<Failure error={roster.error}/>:roster.isLoading?<Skeleton/>:batch&&rows.length?<><Button variant="outline" onClick={()=>setRows(rows.map(row=>({...row,status:'present'})))}>Mark everyone present</Button><div className="table-wrap"><table><thead><tr><th>Student</th><th>Status</th><th>Note</th></tr></thead><tbody>{rows.map((row,index)=><tr key={row._id}><td>{row.name}</td><td><select aria-label={'Status for '+row.name} value={row.status} onChange={event=>setRows(rows.map((item,i)=>i===index?{...item,status:event.target.value}:item))}><option value="">Select</option>{['present','absent','late','leave'].map(status=><option key={status} value={status}>{status}</option>)}</select></td><td><input aria-label={'Note for '+row.name} value={row.note} onChange={event=>setRows(rows.map((item,i)=>i===index?{...item,note:event.target.value}:item))}/></td></tr>)}</tbody></table></div><Button disabled={saving} onClick={save}>{saving?<Busy/>:<ClipboardCheck size={16}/>} Save attendance</Button></>:<Empty title={batch?'No active enrollments':'Select a batch to open its register'}/>}
      </div>
    </Modal>
  </>
}
function CodeBlock({children,className}:{children:ReactNode;className?:string}){
  const value=String(children).replace(/\n$/,'')
  const lang=className?.replace('language-','')||'text'
  const parts=value.split(/(\b(?:const|let|function|return|from|import|class|def|print|if|else)\b|<\/?[\w-]+|"[^"\n]*"|'[^'\n]*')/g)
  return <div className="code-block"><div><span>{lang}</span><button aria-label="Copy code" onClick={()=>navigator.clipboard.writeText(value).then(()=>toast.success('Code copied.')).catch(()=>toast.error('Clipboard unavailable.'))}><Copy size={14}/> Copy</button></div><pre><code>{parts.map((part,index)=>index%2?<span className="syntax-token" key={index}>{part}</span>:part)}</code></pre></div>
}
function Knowledge(){
  const {user}=useSession()
  const [params,setParams]=useSearchParams()
  const [term,setTerm]=useState('')
  const [bookmarks,setBookmarks]=useState(false)
  const courses=useQuery({queryKey:['knowledge-courses'],queryFn:()=>api<Page>('/records/courses?limit=100')})
  const requested=params.get('id')
  const requestedItem=useQuery({queryKey:['knowledge-item',requested],queryFn:()=>api<Row>('/records/curriculum/'+requested),enabled:Boolean(requested)})
  const selected=params.get('course')||requestedItem.data?.course||courses.data?.items[0]?._id||''
  const items=useQuery({queryKey:['knowledge-content',selected],queryFn:()=>api<Page>('/records/curriculum?limit=100&course='+selected),enabled:Boolean(selected)})
  const progress=useQuery({queryKey:['lesson-progress'],queryFn:()=>api<Row[]>('/progress'),enabled:user.role==='student'})
  const state=new Map(progress.data?.map(row=>[row.lesson,row]))
  const visible=(items.data?.items||[]).filter(row=>(!bookmarks||state.get(row._id)?.bookmarked)&&(!term||row.title.toLowerCase().includes(term.toLowerCase())))
  const current=requestedItem.data||visible.find(row=>row.type==='Lesson')||visible[0]
  const videoSource=(url:string)=>{
    try{const parsed=new URL(url);const code=parsed.hostname==='youtu.be'?parsed.pathname.slice(1):['www.youtube.com','youtube.com'].includes(parsed.hostname)?parsed.searchParams.get('v'):null;return code&&/^[\w-]{11}$/.test(code)?'https://www.youtube-nocookie.com/embed/'+code:null}catch{return null}
  }
  function tree(parent:string|null,depth=0):ReactNode{
    return visible.filter(row=>(row.parent||null)===parent).map(row=><div key={row._id}><button style={{paddingLeft:9+depth*10}} className={row._id===current?._id?'knowledge-active':''} onClick={()=>setParams({course:selected,id:row._id})}><BookOpen size={15}/><span>{row.title}</span>{state.get(row._id)?.complete&&<ClipboardCheck size={14}/>}</button>{tree(row._id,depth+1)}</div>)
  }
  const toggle=async(key:'complete'|'bookmarked')=>{
    if(!current)return
    try{await api('/progress/'+current._id,'PUT',{[key]:!state.get(current._id)?.[key]});progress.refetch();queryClient.invalidateQueries({queryKey:['dashboard']});toast.success(key==='complete'?'Learning progress updated.':'Bookmark updated.')}catch(error){toast.error((error as Error).message)}
  }
  return <>
    <PageTitle title="Knowledge Hub" description="Browse course material, practical guides and study resources.">{canTeach(user.role)&&<Button asChild><Link to="/curriculum">Curriculum editor <ArrowRight size={16}/></Link></Button>}</PageTitle>
    <div className="knowledge-grid"><aside className="panel knowledge-nav"><div className="stacked"><label>Course<select value={selected} onChange={event=>{setTerm('');setParams({course:event.target.value})}}>{courses.data?.items.map(row=><option key={row._id} value={row._id}>{row.title}</option>)}</select></label><div className="field-with-icon"><Search size={15}/><input aria-label="Search course topics" placeholder="Search topics..." value={term} onChange={event=>setTerm(event.target.value)}/></div>{user.role==='student'&&<Button variant={bookmarks?'primary':'outline'} size="small" onClick={()=>setBookmarks(!bookmarks)}><BookMarked size={15}/> Bookmarks</Button>}</div><div className="knowledge-tree">{items.error?<Failure error={items.error}/>:items.isLoading?<Skeleton rows={3}/>:term||bookmarks?visible.map(row=><button key={row._id} className={row._id===current?._id?'knowledge-active':''} onClick={()=>setParams({course:selected,id:row._id})}><BookOpen size={14}/>{row.title}</button>):tree(null)}</div></aside>
      <article className="panel knowledge-article">{current?<><div className="article-meta"><Badge>{current.type}</Badge>{current.minutes>0&&<span>{current.minutes} min</span>}</div><h2>{current.title}</h2><div className="markdown"><ReactMarkdown remarkPlugins={[remarkGfm]} components={{pre:({children})=><>{children}</>,code:({children,className})=>className?<CodeBlock className={className}>{children}</CodeBlock>:<code>{children}</code>,img:({src,alt})=><img src={src} alt={alt||''} loading="lazy" referrerPolicy="no-referrer"/>}}>{current.body||''}</ReactMarkdown></div>
        {current.videoUrl&&(videoSource(current.videoUrl)?<iframe className="lesson-video" title={current.title+' video'} src={videoSource(current.videoUrl)!} allowFullScreen/>:<a className="plain-link" href={current.videoUrl} target="_blank" rel="noreferrer">Open video <ExternalLink size={14}/></a>)}
        {current.materialUrl&&<p><a className="plain-link" href={current.materialUrl} target="_blank" rel="noreferrer">Open study material <ExternalLink size={14}/></a></p>}
        <div className="article-actions inline-actions">{user.role==='student'&&<><Button onClick={()=>toggle('complete')}><ClipboardCheck size={17}/>{state.get(current._id)?.complete?'Completed':'Mark as completed'}</Button><Button variant="outline" onClick={()=>toggle('bookmarked')}><BookMarked size={17}/>{state.get(current._id)?.bookmarked?'Remove bookmark':'Bookmark'}</Button></>}<LearningAssistant key={current._id} lesson={current}/></div>
      </>:<Empty title="No published learning material" detail="Choose an enrolled course with published content."/>}</article>
    </div>
  </>
}
function Calendar(){
  const {user}=useSession()
  const [params]=useSearchParams()
  const [batch,setBatch]=useState(params.get('batch')||'')
  const [date,setDate]=useState(isoToday().slice(0,7)+'-01')
  const range=useQuery({queryKey:['calendar',batch],queryFn:async():Promise<Row[]>=>{
    const filter=searchParams({batch,limit:100})
    const [lectures,exams,assignments,batches,schedule]=await Promise.all(['lectures','exams','assignments','batches','timetable'].map(kind=>api<Page>('/records/'+kind+'?'+filter)))
    return [...lectures.items.map(row=>({...row,date:row.day,kind:'Lecture',path:'/lectures'})),...schedule.items.map(row=>({...row,date:localDate(row.starts),kind:'Class',path:'/timetable'})),...exams.items.map(row=>({...row,date:localDate(row.starts),kind:'Exam',path:'/exams'})),...assignments.items.map(row=>({...row,date:localDate(row.due),kind:'Assignment',path:'/assignments'})),...batches.items.filter(row=>!batch||row._id===batch).map(row=>({...row,date:localDate(row.start),kind:'Batch start',path:'/batches'}))]
  }})
  const [year,month]=date.split('-').map(Number)
  const start=new Date(year,month-1,1)
  const offset=(start.getDay()+6)%7
  const total=new Date(year,month,0).getDate()
  const title=start.toLocaleDateString('en-IN',{month:'long',year:'numeric'})
  const monthStep=(step:number)=>{
    const next=new Date(year,month-1+step,1)
    setDate(next.getFullYear()+'-'+String(next.getMonth()+1).padStart(2,'0')+'-01')
  }
  return <><PageTitle title="Calendar" description="Review classes, batch starts, assignments and examinations.">{canTeach(user.role)&&<Button asChild><Link to="/timetable">Manage timetable <ArrowRight size={16}/></Link></Button>}</PageTitle><div className="panel calendar">
    <div className="panel-heading calendar-heading"><div className="inline-actions"><Button size="icon" variant="outline" aria-label="Previous month" onClick={()=>monthStep(-1)}><ChevronLeft size={17}/></Button><h2>{title}</h2><Button size="icon" variant="outline" aria-label="Next month" onClick={()=>monthStep(1)}><ChevronRight size={17}/></Button><Button size="small" variant="outline" onClick={()=>setDate(isoToday().slice(0,7)+'-01')}>Today</Button></div><div className="stacked"><BatchSelect value={batch} onChange={setBatch} all/></div></div>
    {range.error?<Failure error={range.error}/>:range.isLoading?<Skeleton/>:<div className="calendar-scroll"><div className="calendar-grid">{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(name=><div className="calendar-day-label" key={name}>{name}</div>)}{Array.from({length:Math.ceil((offset+total)/7)*7},(_,index)=>{
      const day=index-offset+1
      const key=date.slice(0,7)+'-'+String(day).padStart(2,'0')
      return <div className={day<=0||day>total?'calendar-cell calendar-out':'calendar-cell'} key={index}>{day>0&&day<=total&&<><span className={key===isoToday()?'calendar-today':''}>{day}</span>{range.data?.filter(row=>row.date===key).map(row=><Link className={'calendar-event event-'+row.kind.toLowerCase().split(' ')[0]} key={row._id} to={row.path+'?id='+row._id} title={row.kind+' · '+row.title}>{row.title}</Link>)}</>}</div>
    })}</div></div>}
  </div></>
}
const localDate=(date:string)=>new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Asia/Kolkata'}).format(new Date(date))
function Discussions(){
  const [batch,setBatch]=useState('')
  const [reply,setReply]=useState('')
  const path='/discussions/'+batch
  const q=useQuery({queryKey:[path],queryFn:()=>api<Page>(path+'?limit=100'),enabled:Boolean(batch)})
  const send=async(values:Record<string,unknown>,parent?:string)=>{
    await api(path,'POST',{...values,title:values.title||'',...(parent?{parent}:{})})
    setReply('');q.refetch();toast.success('Message posted.')
  }
  return <><PageTitle title="Discussions" description="Ask questions and share answers with your batch."/><div className="panel report-filters"><BatchSelect value={batch} onChange={setBatch}/></div>{batch?<section className="panel discussion-panel"><div className="panel-heading"><h2>Batch discussion</h2></div><DataForm key={batch} fields={[f('title','Subject','text',{required:true}),f('body','Question or message','textarea',{required:true})]} label="Start discussion" onSubmit={send}/>{q.error?<Failure error={q.error}/>:q.data?.items.filter(row=>!row.parent).map(row=><article key={row._id} className="discussion-item"><h3>{row.title}</h3><small>{row.author?.name} · {dateLabel(row.createdAt)}</small><p>{row.body}</p>{q.data?.items.filter(item=>item.parent===row._id).map(item=><div className="discussion-reply" key={item._id}><strong>{item.author?.name}</strong><p>{item.body}</p></div>)}{reply===row._id?<DataForm fields={[f('body','Reply','textarea',{required:true})]} label="Post reply" onCancel={()=>setReply('')} onSubmit={values=>send(values,row._id)}/>:<Button variant="outline" size="small" onClick={()=>setReply(row._id)}>Reply</Button>}</article>)}</section>:<div className="panel"><Empty title="Choose a batch to view discussions"/></div>}</>
}

