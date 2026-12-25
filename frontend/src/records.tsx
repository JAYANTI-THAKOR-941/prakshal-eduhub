import { useEffect,useState,type ReactNode } from 'react'
import { Link,useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowDownToLine,ArrowRight,ChevronLeft,ChevronRight,FileUp,LayoutGrid,List,MoreHorizontal,Pencil,Plus,Search } from 'lucide-react'
import { toast } from 'sonner'
import { api,admin,canAdmit,canTeach,currency,download,fmt,nameOf,queryClient,readable,searchParams,shortDate,type Page,type Row } from './api'
import { useSession } from './session'
import { Avatar,Badge,Button,Empty,Failure,Modal,PageTitle,Skeleton,useMediaQuery } from './ui'
import { DataForm } from './forms'
import { resources,type Column,type Resource } from './record-config'
import { RecordWorkflow } from './workflows'
import { AccountImport } from './account-import'
import { CourseOverview,DirectoryCards,FeeSummary } from './record-views'
import { resourceViews } from './resource-layouts'

export function cell(row:Row,col:Column){
  const value=row[col.key]
  if(col.key==='code'&&value)return <code>{value}</code>
  if(col.format==='person')return <span className="identity-cell"><Avatar name={value||'Unknown'} photo={row.photo} tone={String(value).length}/><span><strong>{value}</strong><small>{row.code}</small></span></span>
  if(col.format==='badge')return <Badge>{typeof value==='boolean'?(value?'active':'inactive'):value||'—'}</Badge>
  if(col.format==='date')return shortDate(value)
  if(col.format==='money')return col.key==='fee'&&!(value>0)?'Unconfigured':currency(value||0)
  if(col.format==='ref')return nameOf(value)||'—'
  if(col.format==='hours')return fmt(value||0)+' h'
  if(col.format==='minutes')return fmt(value||0)+' min'
  return value===undefined||value===null||value===''?'—':String(value)
}
export function Pager({page,total,limit,onPage}:{page:number;total:number;limit:number;onPage:(page:number)=>void}){
  return <div className="pager"><span>{total?fmt((page-1)*limit+1)+'–'+fmt(Math.min(page*limit,total))+' of '+fmt(total):'0 records'}</span><div><Button size="icon" variant="outline" aria-label="Previous page" disabled={page===1} onClick={()=>onPage(page-1)}><ChevronLeft size={16}/></Button><Button size="icon" variant="outline" aria-label="Next page" disabled={page*limit>=total} onClick={()=>onPage(page+1)}><ChevronRight size={16}/></Button></div></div>
}
function MobileRecordList({rows,columns,open}:{rows:Row[];columns:Column[];open?:(row:Row)=>void}){
  const [primary,...rest]=columns
  const status=rest.find(column=>column.format==='badge')
  return <ul className="record-mobile-list">{rows.map(row=><li key={row._id}>
    <div className="record-mobile-header">
      {open?<button type="button" className="cell-button" aria-label={'Open '+(row.name||row.title||primary.label)} onClick={()=>open(row)}>{cell(row,primary)} <ArrowRight size={14} aria-hidden/></button>:<strong>{cell(row,primary)}</strong>}
      {status&&cell(row,status)}
    </div>
    <dl>{rest.filter(column=>column!==status&&!(primary.format==='person'&&column.key==='code')).map(column=><div key={column.key}>
      <dt>{column.label}</dt><dd>{cell(row,column)}</dd>
    </div>)}</dl>
  </li>)}</ul>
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
  const person = ['students','faculty','staff'].includes(kind)
  return <div className={'details detail-' + kind}>
    <div className={'detail-title'+(person?' profile-title':kind==='courses'?' course-detail-title':'')}>
      {kind!=='courses'&&(person?<Avatar name={row.name} photo={row.photo}/>:<span className="feature-icon tone-primary"><config.icon size={20}/></span>)}
      <div>{kind==='courses'&&<div className="catalog-meta">{row.code&&<span className="course-code">{row.code}</span>}{row.category&&<span>{row.category}</span>}{user.role!=='student'&&<Badge>{row.status}</Badge>}</div>}
        <h3>{row.title||row.name||row.prompt||config.single}</h3>{kind!=='courses'&&row.code&&<small>{row.code}</small>}</div>
      {writable&&<Button variant="outline" size="small" onClick={onEdit}><Pencil size={15}/> Edit</Button>}
    </div>
    {kind==='courses'?<CourseOverview row={row}/>:<>
    <dl>{columns.filter(col=>!['title','name','prompt'].includes(col.key)&&row[col.key]!==undefined&&row[col.key]!==null).map(col=><div key={col.key}><dt>{col.label}</dt><dd>{cell(row,col)}</dd></div>)}</dl>
    {['description','instructions','body','education','notes'].map(key=>typeof row[key]==='string'&&row[key]&&<div className="detail-text" key={key}><strong>{readable(key)}</strong><p>{row[key]}</p></div>)}
    {row.materialUrl&&<a className="plain-link" href={row.materialUrl} target="_blank" rel="noreferrer">Open reference material <ArrowRight size={15}/></a>}
    <RecordWorkflow key={row._id} kind={kind} row={row}/>
    </>}
  </div>
}
export function Records({kind,header=true,showTitle=true,extra,filters={}}:{kind:string;header?:boolean;showTitle?:boolean;extra?:ReactNode;filters?:Record<string,string>}){
  const {user,emailEnabled}=useSession()
  const [params,setParams]=useSearchParams()
  const [term,setTerm]=useState('')
  const [debounced,setDebounced]=useState('')
  const [page,setPage]=useState(1)
  const [importOpen,setImportOpen]=useState(false)
  const [viewPreference,setView]=useState<'grid'|'list'>()
  const compact=useMediaQuery('(max-width: 570px)')
  const view=viewPreference||(compact||kind==='faculty'?'grid':'list')
  const [sort,setSort]=useState(kind==='lectures'?'desc':kind==='batches'||kind==='timetable'||kind==='assignments'?'asc':'')
  const [category,setCategory]=useState('')
  const [accountStatus,setAccountStatus]=useState('')
  const [enrollment,setEnrollment]=useState('')
  const config=resources[kind]
  const endpoint=config.endpoint||'/records/'+kind
  const selected=header?params.get('id'):null
  const editing=header?params.get('edit'):null
  const openNew=header&&params.has('new')
  const write=config.write(user.role)
  const filterValues={...filters,page,search:debounced,sort,category,active:accountStatus,enrollment}
  const q=useQuery({queryKey:['records',kind,filterValues],queryFn:()=>api<Page>(endpoint+'?'+searchParams(filterValues))})
  const editQuery=useQuery({queryKey:['record',kind,editing],queryFn:()=>api<Row>(endpoint+'/'+editing),enabled:Boolean(editing&&write)})
  useEffect(()=>{const timeout=setTimeout(()=>setDebounced(term.trim()),220);return()=>clearTimeout(timeout)},[term])
  const set=(values:Record<string,string>)=>setParams({...filters,...values})
  const directory=header&&['students','faculty'].includes(kind)
  const tableColumns=kind==='students'?config.columns.filter(col=>col.key!=='code'):config.columns
  const View=header?resourceViews[kind]:undefined
  const alternate=View||(directory&&view==='grid')
  const sortable=header&&['students','faculty','courses','batches','lectures','timetable','assignments','fees','certificates'].includes(kind)
  const courseChoices=useQuery({queryKey:['record-course-options'],queryFn:()=>api<Page>('/records/courses?limit=100'),enabled:header&&['courses','students'].includes(kind)})
  const batchChoices=useQuery({queryKey:['record-batch-options',filters.course],queryFn:()=>api<Page>('/records/batches?'+searchParams({limit:100,course:filters.course})),enabled:header&&kind==='students'})
  const facultyChoices=useQuery({queryKey:['record-faculty-options'],queryFn:()=>api<Page>('/accounts/faculty?limit=100'),enabled:header&&kind==='batches'&&(admin(user.role)||user.role==='counsellor')})
  const updateFilter=(key:string,value:string)=>{
    const next=new URLSearchParams(params)
    if(value)next.set(key,value)
    else next.delete(key)
    if(key==='course')next.delete('batch')
    setPage(1)
    setParams(next)
  }
  const open=(row:Row)=>set({id:row._id})
  const categories=[...new Set(courseChoices.data?.items.map(row=>row.category as string).filter(Boolean))].sort()
  const fields=config.fields.filter(field=>!(editing&&field.key==='role')).filter(field=>user.role!=='faculty'||field.key!=='active').map(field=>field.key==='role'&&user.role!=='superAdmin'?{...field,choices:field.choices?.filter(choice=>choice!=='branchAdmin')}:field)
  const learnerCopy:Record<string,string>={
    courses:'Explore your enrolled courses and open your learning materials.',batches:'Check your class timings, rooms and instructors.',
    assignments:'Track your deadlines, submit work and read feedback.',lectures:'Revisit topics and practical work covered in class.',
    exams:'Check availability, take assessments and review published results.',fees:'Review your installments, payments and receipts.',
    internships:'Record your daily work and track hours approved by your mentor.',certificates:'View, download and verify your certificates.',
    competitions:'Explore upcoming events and follow your results.',announcements:'Read updates from your campus and your batch.',
    timetable:'Find your scheduled classes and rooms.',placements:'Follow the progress of your applications and interviews.'
  }
  const description=user.role==='student'?learnerCopy[kind]||config.description:config.description
  return <>
    {header&&showTitle&&<PageTitle title={kind==='courses'&&user.role==='student'?'My courses':config.title} description={description}>
      {write&&['students','faculty'].includes(kind)&&<Button variant="outline" size="small" onClick={()=>setImportOpen(true)}><FileUp size={16}/> Import</Button>}
      {kind==='students'&&canAdmit(user.role)&&<Button variant="outline" size="small" onClick={()=>download('/reports/students?format=xlsx','students.xlsx').catch(err=>toast.error(err.message))}><ArrowDownToLine size={16}/> Export</Button>}
      {kind==='batches'&&canAdmit(user.role)&&<Button asChild variant="outline"><Link to="/enrollments">Enrollments</Link></Button>}
      {kind==='batches'&&(canTeach(user.role)||user.role==='student')&&<Button asChild variant="outline"><Link to="/calendar">Timetable</Link></Button>}
      {kind==='courses'&&canTeach(user.role)&&<Button asChild variant="outline"><Link to="/curriculum">Curriculum editor</Link></Button>}
      {kind==='exams'&&canTeach(user.role)&&<Button asChild variant="outline"><Link to="/questions">Question bank</Link></Button>}
      {kind==='fees'&&write&&<Button variant="outline" onClick={()=>download('/reports/collections','collections.csv').catch(err=>toast.error(err.message))}><ArrowDownToLine size={16}/> Collections CSV</Button>}
      {extra}
      {write&&<Button onClick={()=>set({new:'1'})}><Plus size={17}/>{kind==='certificates'?'Issue':'Add'} {config.single}</Button>}
    </PageTitle>}
    {kind==='fees'&&header&&<FeeSummary/>}
    <section className={(alternate?'records-layout':'panel records-panel')}>
      <div className={'records-toolbar'+(alternate?' panel':'')}>
        <div className="field-with-icon"><Search size={17}/><input value={term} onChange={event=>{setTerm(event.target.value);setPage(1)}} placeholder={'Search '+config.title.toLowerCase()+'…'} aria-label={'Search '+config.title.toLowerCase()}/></div>
        <div className="record-controls">
          {kind==='courses'&&header&&<select aria-label="Course category" value={category} onChange={event=>{setCategory(event.target.value);setPage(1)}}><option value="">All categories</option>
            {categories.map(value=><option key={value}>{value}</option>)}</select>}
          {kind==='students'&&header&&<>
            <select aria-label="Filter students by course" value={filters.course||''} onChange={event=>updateFilter('course',event.target.value)}><option value="">All courses</option>
              {courseChoices.data?.items.map(row=><option key={row._id} value={row._id}>{row.title}</option>)}</select>
            <select aria-label="Filter students by batch" value={filters.batch||''} onChange={event=>updateFilter('batch',event.target.value)}><option value="">All batches</option>
              {batchChoices.data?.items.map(row=><option key={row._id} value={row._id}>{row.title}</option>)}</select>
            <select aria-label="Enrollment status" value={enrollment} onChange={event=>{setEnrollment(event.target.value);setPage(1)}}><option value="">All enrollments</option>
              <option value="active">Active enrollment</option><option value="completed">Completed</option><option value="withdrawn">Withdrawn</option></select>
          </>}
          {kind==='batches'&&facultyChoices.data&&<select aria-label="Filter batches by faculty" value={filters.faculty||''} onChange={event=>updateFilter('faculty',event.target.value)}>
            <option value="">All faculty</option>{facultyChoices.data.items.map(row=><option key={row._id} value={row._id}>{row.name}</option>)}</select>}
          {directory&&<select aria-label="Account status" value={accountStatus} onChange={event=>{setAccountStatus(event.target.value);setPage(1)}}><option value="">All accounts</option>
            <option value="true">Active accounts</option><option value="false">Inactive accounts</option></select>}
          {sortable&&<select aria-label="Sort records" value={sort} onChange={event=>{setSort(event.target.value);setPage(1)}}><option value="">Recently added</option>
            <option value="asc">{directory||kind==='courses'?'Name A–Z':'Earliest first'}</option><option value="desc">{directory||kind==='courses'?'Name Z–A':'Latest first'}</option></select>}
          {directory&&<div className="segmented directory-switch" aria-label="Directory layout">
            <button title="List view" aria-label="List view" aria-pressed={view==='list'} className={view==='list'?'selected':''} onClick={()=>setView('list')}><List size={17}/></button>
            <button title="Grid view" aria-label="Grid view" aria-pressed={view==='grid'} className={view==='grid'?'selected':''} onClick={()=>setView('grid')}><LayoutGrid size={16}/></button>
          </div>}
        </div>
      </div>
      {q.isLoading?<Skeleton/>:q.error?<Failure error={q.error} retry={q.refetch}/>:q.data?.items.length?alternate?
        View?<View rows={q.data.items} open={open}/>:
        <DirectoryCards rows={q.data.items} open={open} faculty={kind==='faculty'}/>
        :compact?<MobileRecordList rows={q.data.items} columns={config.columns} open={header?open:undefined}/>
        :<div className="table-wrap" tabIndex={0} aria-label={config.title+' table'}><table><thead><tr>{tableColumns.map(col=><th key={col.key} scope="col">{col.label}</th>)}{header&&<th scope="col"><span className="sr-only">Actions</span></th>}</tr></thead><tbody>{q.data.items.map(row=><tr key={row._id}>{tableColumns.map((col,index)=><td key={col.key}>{index===0&&header?<button className="cell-button" onClick={()=>open(row)}>{cell(row,col)}</button>:cell(row,col)}</td>)}{header&&<td><Button variant="ghost" size="icon" aria-label={'Open '+(row.name||row.title||config.single)} onClick={()=>open(row)}><MoreHorizontal size={19}/></Button></td>}</tr>)}</tbody></table></div>:<Empty title={debounced?'No matching records':'No '+config.title.toLowerCase()+' in this view'}/>}
      {q.data&&<Pager page={page} total={q.data.total} limit={q.data.limit} onPage={setPage}/>}
    </section>
    <Modal title={readable(config.single)} open={Boolean(selected)} onClose={()=>set({})} wide drawer={['students','faculty','courses','batches','lectures','fees','assignments','certificates','internships'].includes(kind)}>{selected&&<Details id={selected} kind={kind} config={config} onEdit={()=>set({edit:selected})}/>}</Modal>
    <Modal title={(editing?'Edit ':kind==='certificates'?'Issue ':'Add ')+config.single} description={openNew&&emailEnabled&&(kind==='students'||kind==='faculty')?'A welcome email will include the sign-in link and temporary password.':undefined} open={write&&Boolean(openNew||editing)} onClose={()=>set({})} wide>
      {editing&&editQuery.isLoading?<Skeleton/>:editing&&editQuery.error?<Failure error={editQuery.error}/>:write&&(openNew||editQuery.data)&&<DataForm key={editing||'new'} fields={fields} row={editing?editQuery.data:undefined} onCancel={()=>set(editing?{id:editing}:{})} label={editing?'Save changes':kind==='certificates'?'Issue certificate':'Create '+config.single} onSubmit={async values=>{
        const row=await api<Row>(editing ? endpoint+'/'+editing : config.create||endpoint,editing?'PATCH':'POST',values)
        if(row.welcomeEmail==='sent') toast.success('Account created. Welcome email sent.')
        else if(row.welcomeEmail==='failed') toast.warning('Account created. The welcome email could not be sent.')
        else if(row.welcomeEmail==='unconfigured') toast.warning('Account created. Set up email delivery to send welcome emails.')
        else toast.success(editing?'Changes saved.':'Record created.')
        queryClient.invalidateQueries({queryKey:['records']});queryClient.invalidateQueries({queryKey:['record',kind]});queryClient.invalidateQueries({queryKey:['field-options']});queryClient.invalidateQueries({queryKey:['dashboard']})
        if(kind==='curriculum'){
          for(const key of ['curriculum-history','knowledge-content','knowledge-item','course-overview'])queryClient.invalidateQueries({queryKey:[key]})
        }
        set({id:row._id})
      }}/>}
    </Modal>
    <Modal open={importOpen} onClose={()=>setImportOpen(false)} title={'Import '+kind}
      description={'Upload a CSV or XLSX file with name and email headers. Optional headers are phone and education'+(kind==='faculty'?', plus specialization.':'.')} wide>
      {importOpen&&<AccountImport kind={kind} onImported={()=>{q.refetch();queryClient.invalidateQueries({queryKey:['dashboard']});queryClient.invalidateQueries({queryKey:['field-options']})}}/>}
    </Modal>
  </>
}

