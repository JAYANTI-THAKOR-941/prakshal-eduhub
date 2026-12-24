import { lazy,Suspense,useMemo,useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Code2,Cpu,Network,Play,Save,ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { api,queryClient,shortDate,type Row } from './api'
import { Badge,Button,Empty,Failure,PageTitle,Skeleton } from './ui'
import { Topology } from './topology'
import { CourseArt } from './course-art'

const LabEditor=lazy(()=>import('./lab-editor').then(module=>({default:module.LabEditor})))
const tracks=[{key:'programming',title:'Programming',icon:Code2,tone:'purple'},{key:'networking',title:'Networking',icon:Network,tone:'blue'},{key:'hardware',title:'Hardware',icon:Cpu,tone:'orange'},{key:'defense',title:'Cyber defense',icon:ShieldCheck,tone:'green'}] as const
type Kind=typeof tracks[number]['key']
const starter={
  html:'<main class="card">\n  <h1>My learning journal</h1>\n  <p>Build a page that records what you learned today.</p>\n  <button id="action">Mark today complete</button>\n  <p id="status" aria-live="polite"></p>\n</main>',
  css:'body { font: 16px system-ui; padding: 22px; background: #f5f3ff; }\n.card { padding: 18px; background: white; border-radius: 12px; }\nbutton { padding: 9px 12px; border: 0; border-radius: 8px; background: #6956df; color: white; }',
  javascript:"document.querySelector('#action').addEventListener('click', () => {\n  document.querySelector('#status').textContent = 'Practice recorded!';\n});",
}
const initialPreview='<!doctype html><meta charset="utf-8"><p style="font:14px system-ui;color:#53617a;padding:14px">Run preview to see your page.</p>'
type Question={id:string;question:string;options:string[]}
export function Labs(){
  const [kind,setKind]=useState<Kind>('programming')
  const [language,setLanguage]=useState<keyof typeof starter>('html')
  const [code,setCode]=useState(starter)
  const [preview,setPreview]=useState(initialPreview)
  const [checks,setChecks]=useState<{label:string;passed:boolean}[]>()
  const [answers,setAnswers]=useState<Record<string,string>>({})
  const [results,setResults]=useState<Record<string,{score:number;explanation:string}>>({})
  const cards=useQuery({queryKey:['lab-questions'],queryFn:()=>api<Record<string,Question[]>>('/labs/challenges')})
  const history=useQuery({queryKey:['lab-history'],queryFn:()=>api<Row[]>('/labs/history')})
  function run(){
    const policy="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-src 'none'; object-src 'none'"
    setPreview('<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="'+policy+'"><style>'+code.css.replace(/<\/style/ig,'<\\/style')+'</style>'+code.html+'<script>'+code.javascript.replace(/<\/script/ig,'<\\/script')+'</script>')
    const template=document.createElement('template')
    template.innerHTML=code.html
    const content=template.content
    setChecks([
      {label:'One main landmark',passed:content.querySelectorAll('main').length===1},
      {label:'One meaningful page heading',passed:content.querySelectorAll('h1').length===1&&Boolean(content.querySelector('h1')?.textContent?.trim())},
      {label:'An accessible action button',passed:[...content.querySelectorAll('button')].some(button=>Boolean(button.textContent?.trim()||button.getAttribute('aria-label')))},
      {label:'A live region for practice feedback',passed:Boolean(content.querySelector('[aria-live], [role=status]'))},
    ])
  }
  const save=async()=>{
    try{await api('/labs/attempt','POST',{kind:'programming',challenge:'learning-journal',source:JSON.stringify(code)});history.refetch();toast.success('Lab exercise saved.')}catch(error){toast.error((error as Error).message)}
  }
  const check=async(question:Question)=>{
    try{const result=await api<{score:number;explanation:string}>('/labs/attempt','POST',{kind,challenge:question.id,answer:answers[question.id]});setResults({...results,[question.id]:result});queryClient.invalidateQueries({queryKey:['lab-history']})}catch(error){toast.error((error as Error).message)}
  }
  return <><PageTitle title="Practical Labs" description="Practice programming, networking, hardware and defensive security."/>
    <div className="lab-tracks">{tracks.map(({key,title,icon:Icon,tone})=><button key={key} className={kind===key?'panel track-active':'panel'} aria-pressed={kind===key} onClick={()=>setKind(key)}><CourseArt subject={key==='defense'?'Cyber security':title}/><span className={'feature-icon tone-'+tone}><Icon size={19}/></span><strong>{title}</strong></button>)}</div>
    {kind==='programming'?<div className="dashboard-grid lab-grid"><section className="panel"><div className="panel-heading"><div><h2>Web practice editor</h2><p>Build a learning journal using semantic HTML and an interactive button.</p></div><Button size="small" variant="outline" onClick={save}><Save size={15}/> Save exercise</Button></div><div className="tabs editor-tabs">{(Object.keys(starter) as (keyof typeof starter)[]).map(key=><button className={key===language?'tab-active':''} key={key} onClick={()=>setLanguage(key)}>{key}</button>)}</div><Suspense fallback={<Skeleton rows={5}/>}><LabEditor language={language} value={code[language]} onChange={value=>setCode(current=>({...current,[language]:value}))}/></Suspense></section>
    <section className="panel"><div className="panel-heading"><div><h2>Browser preview</h2><p>HTML, CSS and JavaScript preview.</p></div><Button size="small" onClick={run}><Play size={15}/> Run preview</Button></div><iframe title="Sandboxed programming preview" className="lab-preview" sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={preview}/>{checks&&<div className="mini-list" aria-label="Practice test results">{checks.map(check=><div key={check.label}><span><strong>{check.label}</strong></span><Badge tone={check.passed?'green':'amber'}>{check.passed?'Passed':'Needs work'}</Badge></div>)}</div>}</section></div>:<>
      <div className="dashboard-grid lab-grid"><section className="panel"><div className="panel-heading"><h2>Practice exercises</h2></div><div className="dialog-body">
      {cards.error?<Failure error={cards.error}/>:cards.isLoading?<Skeleton/>:cards.data?.[kind].map(question=><fieldset className="question-card" key={question.id}><legend>{question.question}</legend>{question.options.map(option=><label className="check-field" key={option}><input type="radio" name={question.id} checked={answers[question.id]===option} onChange={()=>setAnswers({...answers,[question.id]:option})}/>{option}</label>)}<Button variant="outline" size="small" disabled={!answers[question.id]} onClick={()=>check(question)}>Check answer</Button>{results[question.id]&&<p className="challenge-result"><Badge tone={results[question.id].score?'green':'amber'}>{results[question.id].score?'Correct':'Try again'}</Badge> {results[question.id].explanation}</p>}</fieldset>)}
      </div></section>{kind==='networking'?<Subnet/>:kind==='hardware'?<Hardware/>:<section className="panel"><div className="panel-heading"><div><h2>Incident response simulation</h2><p>Analyze a fictional training log.</p></div></div><div className="dialog-body"><pre className="lab-log">09:00 — Routine sign-in recorded<br/>09:12 — New device sign-in alert<br/>09:14 — Account owner reports unfamiliar sign-in</pre><details className="interview-item"><summary>Review response steps</summary><p>Verify the alert through your response team, preserve the sign-in records, revoke affected sessions if instructed and document the incident timeline.</p></details></div></section>}</div>
    </>}
    {kind==='networking'&&<Topology/>}
    <section className="panel"><div className="panel-heading"><div><h2>Practice history</h2><p>Saved exercises and challenge results</p></div></div>
      {history.error?<Failure error={history.error}/>:history.isLoading?<Skeleton rows={2}/>:history.data?.length?<div className="mini-list">{history.data.map(row=><div key={row._id}><span><strong>{row.challenge.replaceAll('-',' ')}</strong><small>{shortDate(row.createdAt)}</small></span>{row.score!==undefined&&<Badge>{row.score+'%'}</Badge>}{row.kind==='programming'&&row.source&&<Button variant="outline" size="small" onClick={()=>{try{setCode(JSON.parse(row.source));setKind('programming');setPreview(initialPreview);toast.success('Exercise restored.')}catch{toast.error('This exercise could not be opened.')}}}>Open exercise</Button>}</div>)}</div>:<Empty title="No practice attempts yet"/>}
    </section>
  </>
}
function Subnet(){
  const [address,setAddress]=useState('192.168.1.42')
  const [prefix,setPrefix]=useState(27)
  const result=useMemo(()=>{
    const parts=address.split('.')
    if(parts.length!==4||parts.some(part=>!/^\d{1,3}$/.test(part)||Number(part)>255)||prefix<0||prefix>32||!Number.isInteger(prefix))return null
    const ip=parts.reduce((value,part)=>value*256+Number(part),0)
    const size=2**(32-prefix)
    const network=Math.floor(ip/size)*size
    const dotted=(value:number)=>[24,16,8,0].map(bits=>(value>>>bits)&255).join('.')
    return {network:dotted(network),mask:dotted(2**32-size),broadcast:prefix<31?dotted(network+size-1):'Not applicable',hosts:prefix<31?size-2:size}
  },[address,prefix])
  return <section className="panel"><div className="panel-heading"><h2>IPv4 subnet calculator</h2></div><div className="dialog-body stacked"><label>IPv4 address<input value={address} onChange={event=>setAddress(event.target.value)}/></label><label>Prefix length<input type="number" min="0" max="32" value={prefix} onChange={event=>setPrefix(Number(event.target.value))}/></label>{result?<dl className="subnet-details">{Object.entries(result).map(([key,value])=><div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>:<p>Enter a valid IPv4 address and a prefix from 0 to 32.</p>}</div></section>
}
function Hardware(){
  const [selected,setSelected]=useState<string[]>([])
  const parts=['Motherboard','CPU','RAM','Storage','Power supply','Case']
  return <section className="panel"><div className="panel-heading"><div><h2>Virtual PC checklist</h2><p>Identify the parts needed for a basic desktop.</p></div></div><div className="dialog-body">{parts.map(part=><label className="check-field" key={part}><input type="checkbox" checked={selected.includes(part)} onChange={event=>setSelected(event.target.checked?[...selected,part]:selected.filter(value=>value!==part))}/>{part}</label>)}<progress value={selected.length} max={parts.length}/><p>{selected.length} of {parts.length} components selected</p></div></section>
}

