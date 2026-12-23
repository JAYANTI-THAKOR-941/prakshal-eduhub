import { useEffect,useState,type FormEvent,type ReactNode } from 'react'
import { Link,useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowDownToLine,ArrowRight,ChevronLeft,ChevronRight,ClipboardList,FileUp,Layers3,MoreHorizontal,NotebookPen,Pencil,Plus,Search } from 'lucide-react'
import { toast } from 'sonner'
import { api,admin,canAdmit,canTeach,currency,download,fmt,nameOf,queryClient,readable,searchParams,shortDate,type Page,type Row } from './api'
import { useSession } from './session'
import { Avatar,Badge,Button,Busy,Empty,Failure,Modal,PageTitle,Skeleton } from './ui'
import { DataForm } from './forms'
import { resources,type Column,type Resource } from './record-config'
import { RecordWorkflow } from './workflows'

type StudentImport = {
  imported:number
  errors:{row:number;error:string}[]
  welcomeEmails:{enabled:boolean;sent:number;unsentRows:number[]}
}

export function cell(row:Row,col:Column){
  const value=row[col.key]
  if(col.format==='person')return <span className="identity-cell"><Avatar name={value||'Unknown'} photo={row.photo} tone={String(value).length}/><span><strong>{value}</strong><small>{row.code}</small></span></span>
  if(col.format==='badge')return <Badge>{typeof value==='boolean'?(value?'active':'inactive'):value||'—'}</Badge>
  if(col.format==='date')return shortDate(value)
  if(col.format==='money')return currency(value||0)
  if(col.format==='ref')return nameOf(value)||'—'
  if(col.format==='hours')return fmt(value||0)+' h'
  if(col.format==='minutes')return fmt(value||0)+' min'
  return value===undefined||value===null||value===''?'—':String(value)
}
export function Pager({page,total,limit,onPage}:{page:number;total:number;limit:number;onPage:(page:number)=>void}){
  return <div className="pager"><span>{total?fmt((page-1)*limit+1)+'–'+fmt(Math.min(page*limit,total))+' of '+fmt(total):'0 records'}</span><div><Button size="icon" variant="outline" aria-label="Previous page" disabled={page===1} onClick={()=>onPage(page-1)}><ChevronLeft size={16}/></Button><Button size="icon" variant="outline" aria-label="Next page" disabled={page*limit>=total} onClick={()=>onPage(page+1)}><ChevronRight size={16}/></Button></div></div>
}
function Details({id,kind,config,onEdit}:{id:string;kind:string;config:Resource;onEdit:()=>void}){
  const {user}=useSession()
  const path=config.endpoint||'/records/'+kind
  const query=useQuery({queryKey:['record',kind,id],queryFn:()=>api<Row>(path+'/'+id)})
  const row=query.data
  const authored=user.role!=='faculty'||!['exams','assignments','questions','announcements'].includes(kind)||((row?.faculty?._id||row?.faculty||row?.author?._id)===user._id)
  const writable=config.write(user.role)&&authored&&kind!=='certificates'&&!(kind==='exams'&&row?.status!=='draft')&&!(kind==='competitions'&&row?.status!=='upcoming')&&!(kind==='staff'&&user.role!=='superAdmin'&&row?.role==='branchAdmin')
  if(query.isLoading)return <Skeleton/>
  if(query.error)return <Failure error={query.error} retry={query.refetch}/>
  if(!row)return null
  const columns=[...config.columns,...config.fields.filter(field=>!config.columns.some(col=>col.key===field.key)&&!['password','answer','options','body','questions','phone','photo','instructions','description','education','notes','materialUrl','videoUrl'].includes(field.key)).map(field=>({key:field.key,label:field.label,format:field.type==='ref'?'ref':field.type==='date'||field.type==='datetime'?'date':undefined} as Column))]
  return <div className="details">
    <div className="detail-title"><span className="feature-icon tone-primary"><config.icon size={20}/></span><div><h3>{row.title||row.name||row.prompt||config.single}</h3>{row.code&&<small>{row.code}</small>}</div>{writable&&<Button variant="outline" size="small" onClick={onEdit}><Pencil size={15}/> Edit</Button>}</div>
    <dl>{columns.filter(col=>!['title','name','prompt'].includes(col.key)&&row[col.key]!==undefined&&row[col.key]!==null).map(col=><div key={col.key}><dt>{col.label}</dt><dd>{cell(row,col)}</dd></div>)}</dl>
    {['description','instructions','body','education','notes'].map(key=>typeof row[key]==='string'&&row[key]&&<div className="detail-text" key={key}><strong>{readable(key)}</strong><p>{row[key]}</p></div>)}
    {row.materialUrl&&<a className="plain-link" href={row.materialUrl} target="_blank" rel="noreferrer">Open reference material <ArrowRight size={15}/></a>}
    <RecordWorkflow key={row._id} kind={kind} row={row}/>
  </div>
}
export function Records({kind,header=true,showTitle=true,extra,filters={}}:{kind:string;header?:boolean;showTitle?:boolean;extra?:ReactNode;filters?:Record<string,string>}){
  const {user,emailEnabled}=useSession()
  const [params,setParams]=useSearchParams()
  const [term,setTerm]=useState('')
  const [debounced,setDebounced]=useState('')
  const [page,setPage]=useState(1)
  const [importOpen,setImportOpen]=useState(false)
  const [importResult,setImportResult]=useState<StudentImport | null>(null)
  const [uploading,setUploading]=useState(false)
  const config=resources[kind]
  const endpoint=config.endpoint||'/records/'+kind
  const selected=header?params.get('id'):null
  const editing=header?params.get('edit'):null
  const openNew=header&&params.has('new')
  const write=config.write(user.role)
  const q=useQuery({queryKey:['records',kind,page,debounced,filters],queryFn:()=>api<Page>(endpoint+'?'+searchParams({page,search:debounced,...filters}))})
  const editQuery=useQuery({queryKey:['record',kind,editing],queryFn:()=>api<Row>(endpoint+'/'+editing),enabled:Boolean(editing&&write)})
  useEffect(()=>{const timeout=setTimeout(()=>setDebounced(term.trim()),220);return()=>clearTimeout(timeout)},[term])
  const set=(values:Record<string,string>)=>setParams({...filters,...values})
  const fields=config.fields.filter(field=>!(editing&&field.key==='role')).filter(field=>user.role!=='faculty'||field.key!=='active').map(field=>field.key==='role'&&user.role!=='superAdmin'?{...field,choices:field.choices?.filter(choice=>choice!=='branchAdmin')}:field)
  const renderImport=async(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();setUploading(true);setImportResult(null)
    try{
      const result=await api<StudentImport>('/reports/students/import','POST',new FormData(event.currentTarget))
      setImportResult(result);q.refetch();queryClient.invalidateQueries({queryKey:['dashboard']})
      toast.success(result.imported+' student accounts imported.')
    }catch(error){toast.error((error as Error).message)}finally{setUploading(false)}
  }
  return <>
    {header&&showTitle&&<PageTitle title={kind==='courses'&&user.role==='student'?'My courses':config.title} description={config.description}>
      {kind==='students'&&canAdmit(user.role)&&<><Button variant="outline" size="small" onClick={()=>setImportOpen(true)}><FileUp size={16}/> Import</Button><Button variant="outline" size="small" onClick={()=>download('/reports/students?format=xlsx','students.xlsx').catch(err=>toast.error(err.message))}><ArrowDownToLine size={16}/> Export</Button></>}
      {kind==='batches'&&canAdmit(user.role)&&<Button asChild variant="outline"><Link to="/enrollments">Enrollments</Link></Button>}
      {kind==='courses'&&canTeach(user.role)&&<Button asChild variant="outline"><Link to="/curriculum">Curriculum editor</Link></Button>}
      {kind==='exams'&&canTeach(user.role)&&<Button asChild variant="outline"><Link to="/questions">Question bank</Link></Button>}
      {extra}
      {write&&<Button onClick={()=>set({new:'1'})}><Plus size={17}/>{kind==='certificates'?'Issue':'Add'} {config.single}</Button>}
    </PageTitle>}
    <section className="panel records-panel">
      <div className="records-toolbar"><div className="field-with-icon"><Search size={17}/><input value={term} onChange={event=>{setTerm(event.target.value);setPage(1)}} placeholder={'Search '+config.title.toLowerCase()+'…'} aria-label={'Search '+config.title.toLowerCase()}/></div><span>{q.data?fmt(q.data.total)+' records':''}</span></div>
      {q.isLoading?<Skeleton/>:q.error?<Failure error={q.error} retry={q.refetch}/>:q.data?.items.length?kind==='courses'&&header?<div className="course-grid">{q.data.items.map((row,index)=>{
        const Icon=[LibraryBook,NotebookPen,Layers3,ClipboardList][index%4]
        return <article className="course-card" key={row._id}><div className={'course-cover course-cover-'+index%4}><Icon size={44} strokeWidth={1.4}/><span>{row.code}</span></div><div className="course-card-body"><Badge>{row.category||'Course'}</Badge><h2>{row.title}</h2><p>{row.description}</p><div><span>{row.hours} hours</span><Button variant="outline" size="small" onClick={()=>set({id:row._id})}>View course <ArrowRight size={15}/></Button></div></div></article>
      })}</div>:<div className="table-wrap"><table><thead><tr>{config.columns.map(col=><th key={col.key}>{col.label}</th>)}{header&&<th><span className="sr-only">Actions</span></th>}</tr></thead><tbody>{q.data.items.map(row=><tr key={row._id}>{config.columns.map((col,index)=><td key={col.key}>{index===0&&header?<button className="cell-button" onClick={()=>set({id:row._id})}>{cell(row,col)}</button>:cell(row,col)}</td>)}{header&&<td><Button variant="ghost" size="icon" aria-label={'Open '+(row.name||row.title||config.single)} onClick={()=>set({id:row._id})}><MoreHorizontal size={19}/></Button></td>}</tr>)}</tbody></table></div>:<Empty title={debounced?'No matching records':'No '+config.title.toLowerCase()+' yet'} detail={debounced?'Try a different search term.':write?'Use the add button to create your first record.':undefined}/>}
      {q.data&&<Pager page={page} total={q.data.total} limit={q.data.limit} onPage={setPage}/>}
    </section>
    <Modal title={readable(config.single)} open={Boolean(selected)} onClose={()=>set({})} wide>{selected&&<Details id={selected} kind={kind} config={config} onEdit={()=>set({edit:selected})}/>}</Modal>
    <Modal title={(editing?'Edit ':kind==='certificates'?'Issue ':'Add ')+config.single} description={openNew&&emailEnabled&&(kind==='students'||kind==='faculty')?'A welcome email will include the sign-in link and temporary password.':undefined} open={write&&Boolean(openNew||editing)} onClose={()=>set({})} wide>
      {editing&&editQuery.isLoading?<Skeleton/>:editing&&editQuery.error?<Failure error={editQuery.error}/>:write&&(openNew||editQuery.data)&&<DataForm key={editing||'new'} fields={fields} row={editing?editQuery.data:undefined} onCancel={()=>set(editing?{id:editing}:{})} label={editing?'Save changes':kind==='certificates'?'Issue certificate':'Create '+config.single} onSubmit={async values=>{
        const row=await api<Row>(editing ? endpoint+'/'+editing : config.create||endpoint,editing?'PATCH':'POST',values)
        if(row.welcomeEmail==='sent') toast.success('Account created. Welcome email sent.')
        else if(row.welcomeEmail==='failed') toast.warning('Account created. The welcome email could not be sent.')
        else if(row.welcomeEmail==='unconfigured') toast.warning('Account created. Set up email delivery to send welcome emails.')
        else toast.success(editing?'Changes saved.':'Record created.')
        queryClient.invalidateQueries({queryKey:['records']});queryClient.invalidateQueries({queryKey:['record',kind]});queryClient.invalidateQueries({queryKey:['field-options']});queryClient.invalidateQueries({queryKey:['dashboard']})
        set({id:row._id})
      }}/>}
    </Modal>
    <Modal open={importOpen} onClose={()=>setImportOpen(false)} title="Import students" description="Upload a CSV or XLSX file with name, email, phone and education column headers.">
      <form className="dialog-body stacked" onSubmit={renderImport}>
        <label>Student file<input type="file" name="file" accept=".csv,.xlsx" required/></label>
        {emailEnabled?<p>Each student will receive an email with a unique temporary password.</p>:<label>Temporary password<input type="password" name="password" minLength={12} required autoComplete="new-password"/></label>}
        {importResult&&<div aria-live="polite">
          <p>{importResult.imported} accounts imported.</p>
          {importResult.welcomeEmails.enabled&&<p>{importResult.welcomeEmails.sent} welcome emails sent.</p>}
          {importResult.welcomeEmails.unsentRows.map(row=><p key={row}>Row {row} · Account created. The welcome email could not be sent.</p>)}
          {importResult.errors.map(row=><p key={row.row}>Row {row.row} · {row.error}</p>)}
        </div>}
        <Button disabled={uploading}>{uploading?<Busy/>:<FileUp size={16}/>} Import students</Button>
      </form>
    </Modal>
  </>
}
const LibraryBook=resources.courses.icon

