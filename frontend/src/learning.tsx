import { useEffect,useRef,useState,type ReactNode } from 'react'
import { Link,useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { ArrowRight,BookMarked,BookOpen,CalendarDays,ChevronLeft,ChevronRight,ClipboardCheck,Copy,ExternalLink,Search } from 'lucide-react'
import { toast } from 'sonner'
import { api,canTeach,dateLabel,isoToday,queryClient,searchParams,shortDate,type Page,type Row } from './api'
import { useSession } from './session'
import { Badge,Button,Empty,Failure,PageTitle,Skeleton } from './ui'
import { DataForm,f } from './forms'
import { LearningAssistant } from './learning-assistant'
import { Attendance } from './attendance'
import { BatchSelect } from './batch-select'

export function LearningRoute({kind}:{kind:string}){
  if(kind==='attendance')return <Attendance/>
  if(kind==='knowledge')return <Knowledge/>
  if(kind==='calendar')return <Calendar/>
  return <Discussions/>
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
  const [read,setRead]=useState(0)
  const reading=useRef<HTMLElement>(null)
  const courses=useQuery({queryKey:['knowledge-courses'],queryFn:()=>api<Page>('/records/courses?limit=100')})
  const requested=params.get('id')
  const requestedItem=useQuery({queryKey:['knowledge-item',requested],queryFn:()=>api<Row>('/records/curriculum/'+requested),enabled:Boolean(requested)})
  const selected=params.get('course')||requestedItem.data?.course||courses.data?.items[0]?._id||''
  const items=useQuery({queryKey:['knowledge-content',selected],queryFn:()=>api<Page>('/records/curriculum?limit=100&course='+selected),enabled:Boolean(selected)})
  const progress=useQuery({queryKey:['lesson-progress'],queryFn:()=>api<Row[]>('/progress'),enabled:user.role==='student'})
  const state=new Map(progress.data?.map(row=>[row.lesson,row]))
  const visible=(items.data?.items||[]).filter(row=>(!bookmarks||state.get(row._id)?.bookmarked)&&(!term||row.title.toLowerCase().includes(term.toLowerCase())))
  const current=requestedItem.data||visible.find(row=>row.type==='Lesson')||visible[0]
  const topics=visible.filter(row=>row.body||row.materialUrl||row.videoUrl)
  const position=topics.findIndex(row=>row._id===current?._id)
  const previous=position>0?topics[position-1]:undefined
  const next=position<0?topics[0]:topics[position+1]
  const headings:{id:string;title:string}[]=[]
  let fence=''
  for(const [index,line] of String(current?.body||'').split('\n').entries()){
    const boundary=line.trim().match(/^(`{3,}|~{3,})/)
    if(boundary){
      if(!fence)fence=boundary[1]
      else if(boundary[1][0]===fence[0]&&boundary[1].length>=fence.length)fence=''
      continue
    }
    const heading=!fence&&line.match(/^\s{0,3}#{2,3}\s+(.+?)\s*#*$/)
    if(heading)headings.push({id:'lesson-section-'+(index+1),title:heading[1]})
  }
  useEffect(()=>{
    const measure=()=>{
      const element=reading.current
      if(!element)return
      const {top,height}=element.getBoundingClientRect()
      setRead(Math.max(0,Math.min(100,Math.round((window.innerHeight-top)/Math.max(1,height)*100))))
    }
    measure()
    window.addEventListener('scroll',measure,{passive:true})
    window.addEventListener('resize',measure)
    const resize=new ResizeObserver(measure)
    if(reading.current)resize.observe(reading.current)
    return()=>{window.removeEventListener('scroll',measure);window.removeEventListener('resize',measure);resize.disconnect()}
  },[current?._id])
  const open=(row:Row)=>{setParams({course:selected,id:row._id});reading.current?.scrollIntoView({block:'start'})}
  const videoSource=(url:string)=>{
    try{const parsed=new URL(url);const code=parsed.hostname==='youtu.be'?parsed.pathname.slice(1):['www.youtube.com','youtube.com'].includes(parsed.hostname)?parsed.searchParams.get('v'):null;return code&&/^[\w-]{11}$/.test(code)?'https://www.youtube-nocookie.com/embed/'+code:null}catch{return null}
  }
  function tree(parent:string|null,depth=0):ReactNode{
    if(depth>12)return null
    return visible.filter(row=>(row.parent||null)===parent).map(row=>{
      const children=visible.some(item=>item.parent===row._id)
      const item=<button aria-current={row._id===current?._id?'page':undefined} className={row._id===current?._id?'knowledge-active':''} onClick={()=>open(row)}>
        <BookOpen size={15}/><span>{row.title}</span>{state.get(row._id)?.complete&&<ClipboardCheck size={14}/>}
      </button>
      return children?<details key={row._id} open={depth===0||depth<3||row._id===current?.parent}>
        <summary>{row.title}</summary>{(row.body||row.videoUrl||row.materialUrl)&&item}{tree(row._id,depth+1)}
      </details>:<div key={row._id}>{item}</div>
    })
  }
  const toggle=async(key:'complete'|'bookmarked')=>{
    if(!current)return
    try{await api('/progress/'+current._id,'PUT',{[key]:!state.get(current._id)?.[key]});progress.refetch();queryClient.invalidateQueries({queryKey:['dashboard']});toast.success(key==='complete'?'Learning progress updated.':'Bookmark updated.')}catch(error){toast.error((error as Error).message)}
  }
  return <>
    <PageTitle title="Knowledge Hub" description="Browse course material, practical guides and study resources.">{canTeach(user.role)&&<Button asChild><Link to="/curriculum">Curriculum editor <ArrowRight size={16}/></Link></Button>}</PageTitle>
    <div className={'knowledge-grid'+(headings.length?' knowledge-with-toc':'')}><aside className="panel knowledge-nav"><div className="stacked"><label>Course<select value={selected} onChange={event=>{setTerm('');setParams({course:event.target.value})}}>{courses.data?.items.map(row=><option key={row._id} value={row._id}>{row.title}</option>)}</select></label><div className="field-with-icon"><Search size={15}/><input aria-label="Search course topics" placeholder="Search topics..." value={term} onChange={event=>setTerm(event.target.value)}/></div>{user.role==='student'&&<Button aria-pressed={bookmarks} variant={bookmarks?'primary':'outline'} size="small" onClick={()=>setBookmarks(!bookmarks)}><BookMarked size={15}/> Bookmarks</Button>}</div><div className="knowledge-tree">{items.error?<Failure error={items.error}/>:items.isLoading?<Skeleton rows={3}/>:term||bookmarks?visible.length?visible.map(row=><button key={row._id} className={row._id===current?._id?'knowledge-active':''} onClick={()=>open(row)}><BookOpen size={14}/>{row.title}</button>):<Empty title={bookmarks?'No matching bookmarks':'No matching topics'}/>:tree(null)}</div></aside>
      <article className="panel knowledge-article" ref={reading}>{current?<><div className="article-meta"><Badge>{current.type}</Badge>{current.minutes>0&&<span>{current.minutes} min</span>}</div><h2>{current.title}</h2>
        {headings.length>0&&<details className="knowledge-toc-mobile"><summary>On this page</summary>{headings.map(item=><a key={item.id} href={'#'+item.id}>{item.title}</a>)}</details>}
        <div className="markdown"><ReactMarkdown remarkPlugins={[remarkGfm]} components={{
          h2:({node,children})=><h2 id={'lesson-section-'+node?.position?.start.line}>{children}</h2>,
          h3:({node,children})=><h3 id={'lesson-section-'+node?.position?.start.line}>{children}</h3>,
          pre:({children})=><>{children}</>,code:({children,className})=>className?<CodeBlock className={className}>{children}</CodeBlock>:<code>{children}</code>,
          img:({src,alt})=><img src={src} alt={alt||''} loading="lazy" referrerPolicy="no-referrer"/>
        }}>{current.body||''}</ReactMarkdown></div>
        {current.videoUrl&&(videoSource(current.videoUrl)?<iframe className="lesson-video" title={current.title+' video'} src={videoSource(current.videoUrl)!} allowFullScreen/>:<a className="plain-link" href={current.videoUrl} target="_blank" rel="noreferrer">Open video <ExternalLink size={14}/></a>)}
        {current.materialUrl&&<p><a className="plain-link" href={current.materialUrl} target="_blank" rel="noreferrer">Open study material <ExternalLink size={14}/></a></p>}
        <div className="article-actions inline-actions">{user.role==='student'&&<><Button onClick={()=>toggle('complete')}><ClipboardCheck size={17}/>{state.get(current._id)?.complete?'Completed':'Mark as completed'}</Button><Button variant="outline" onClick={()=>toggle('bookmarked')}><BookMarked size={17}/>{state.get(current._id)?.bookmarked?'Remove bookmark':'Bookmark'}</Button></>}<LearningAssistant key={current._id} lesson={current}/></div>
        {(previous||next)&&<div className="knowledge-step">{previous&&<Button variant="outline" onClick={()=>open(previous)}><ChevronLeft size={16}/>{previous.title}</Button>}{next&&<Button variant="outline" onClick={()=>open(next)}>{next.title}<ChevronRight size={16}/></Button>}</div>}
      </>:<Empty title="No published learning material" detail="Choose an enrolled course with published content."/>}</article>
      {headings.length>0&&<aside className="knowledge-toc"><nav aria-label="On this page"><h3>On this page</h3>{headings.map(item=><a key={item.id} href={'#'+item.id}>{item.title}</a>)}</nav>
        <label>Reading progress <progress max={100} value={read}/></label>
      </aside>}
    </div>
  </>
}
function Calendar(){
  const {user}=useSession()
  const [params]=useSearchParams()
  const [batch,setBatch]=useState(params.get('batch')||'')
  const [date,setDate]=useState(isoToday())
  const [calendarView,setCalendarView]=useState('month')
  const [year,month,selectedDay]=date.split('-').map(Number)
  const start=new Date(Date.UTC(year,month-1,1))
  const offset=(start.getUTCDay()+6)%7
  const total=new Date(Date.UTC(year,month,0)).getUTCDate()
  const dayKey=(value:Date)=>value.toISOString().slice(0,10)
  const selectedDate=new Date(Date.UTC(year,month-1,selectedDay))
  const from=calendarView==='month'?dayKey(start):calendarView==='day'?date:
    dayKey(new Date(+selectedDate-((selectedDate.getUTCDay()+6)%7)*86400000))
  const to=calendarView==='month'?dayKey(new Date(Date.UTC(year,month,1))):
    dayKey(new Date(+new Date(from+'T00:00:00Z')+(calendarView==='day'?1:7)*86400000))
  const range=useQuery({queryKey:['calendar',batch,from,to],queryFn:async():Promise<Row[]>=>{
    const filter=searchParams({batch,limit:100,from,to,sort:'asc'})
    const [lectures,exams,assignments,batches,schedule]=await Promise.all(['lectures','exams','assignments','batches','timetable'].map(kind=>api<Page>('/records/'+kind+'?'+filter)))
    return [...lectures.items.map(row=>({...row,date:row.day,kind:'Lecture',path:'/lectures'})),...schedule.items.map(row=>({...row,date:localDate(row.starts),kind:'Class',path:'/timetable'})),...exams.items.map(row=>({...row,date:localDate(row.starts),kind:'Exam',path:'/exams'})),...assignments.items.map(row=>({...row,date:localDate(row.due),kind:'Assignment',path:'/assignments'})),...batches.items.filter(row=>!batch||row._id===batch).map(row=>({...row,date:localDate(row.start),kind:'Batch start',path:'/batches'}))]
  }})
  const title=calendarView==='month'?start.toLocaleDateString('en-IN',{month:'long',year:'numeric',timeZone:'UTC'}):calendarView==='day'?shortDate(from):dateLabel(from)+' – '+shortDate(dayKey(new Date(Date.parse(to)-86400000)))
  const monthStep=(step:number)=>{
    const next=calendarView==='month'?new Date(Date.UTC(year,month-1+step,1)):
      new Date(+selectedDate+step*(calendarView==='day'?1:7)*86400000)
    setDate(dayKey(next))
  }
  return <><PageTitle title="Calendar" description="Review classes, batch starts, assignments and examinations.">{canTeach(user.role)&&<Button asChild><Link to="/timetable">Manage timetable <ArrowRight size={16}/></Link></Button>}</PageTitle><div className="panel calendar">
    <div className="panel-heading calendar-heading"><div className="inline-actions"><Button size="icon" variant="outline" aria-label={'Previous '+calendarView} onClick={()=>monthStep(-1)}><ChevronLeft size={17}/></Button><h2>{title}</h2><Button size="icon" variant="outline" aria-label={'Next '+calendarView} onClick={()=>monthStep(1)}><ChevronRight size={17}/></Button><Button size="small" variant="outline" onClick={()=>setDate(isoToday())}>Today</Button></div>
      <div className="calendar-controls"><label>View<select value={calendarView} onChange={event=>setCalendarView(event.target.value)}><option value="month">Month</option><option value="week">Week</option><option value="day">Day</option></select></label>
        <BatchSelect value={batch} onChange={setBatch} all/></div></div>
    <div className="calendar-key">{['Class','Lecture','Batch start','Assignment','Exam'].map(kind=>
      <span key={kind} className={'event-'+kind.toLowerCase().split(' ')[0]}>{kind}</span>)}</div>
    {range.error?<Failure error={range.error}/>:range.isLoading?<Skeleton/>:calendarView==='month'?<div className="calendar-scroll" tabIndex={0} aria-label="Scrollable monthly calendar"><div className="calendar-grid">{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(name=><div className="calendar-day-label" key={name}>{name}</div>)}{Array.from({length:Math.ceil((offset+total)/7)*7},(_,index)=>{
      const day=index-offset+1
      const key=date.slice(0,7)+'-'+String(day).padStart(2,'0')
      return <div className={day<=0||day>total?'calendar-cell calendar-out':'calendar-cell'} key={index}>{day>0&&day<=total&&<>
        <button className={key===isoToday()?'calendar-today':''} aria-label={'Open '+shortDate(key)} onClick={()=>{setDate(key);setCalendarView('day')}}>{day}</button>
        {range.data?.filter(row=>row.date===key).map(row=><Link className={'calendar-event event-'+row.kind.toLowerCase().split(' ')[0]} key={row._id} to={row.path+'?id='+row._id} title={row.kind+' · '+row.title}>{row.title}</Link>)}</>}</div>
    })}</div></div>:range.data?.length?<div className="mini-list dashboard-feed">{[...range.data].sort((a,b)=>a.date.localeCompare(b.date)||String(a.starts||a.due||'').localeCompare(b.starts||b.due||'')).map(row=>
      <Link key={row._id} to={row.path+'?id='+row._id}><span className="feature-icon tone-primary"><CalendarDays size={16}/></span>
        <span><strong>{row.title}</strong><small>{shortDate(row.date)} · {row.kind}</small></span><ArrowRight size={15}/></Link>)}</div>:<Empty title="No events in this period"/>}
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

