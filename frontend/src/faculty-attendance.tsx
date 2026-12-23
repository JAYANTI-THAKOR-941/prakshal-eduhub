import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CalendarCheck2 } from 'lucide-react'
import { api,admin,shortDate,type Page } from './api'
import { DataForm,f,pick } from './forms'
import { useSession } from './session'
import { Badge,Button,Empty,Failure,Skeleton } from './ui'
export function FacultyAttendance({faculty}:{faculty:string}){
  const {user}=useSession()
  const [open,setOpen]=useState(false)
  const path='/faculty-attendance/'+faculty
  const q=useQuery({queryKey:[path],queryFn:()=>api<Page>(path)})
  return <div className="workflow">
    <div className="workflow-head"><h4>Faculty attendance</h4>{admin(user.role)&&<Button size="small" variant="outline" onClick={()=>setOpen(!open)}><CalendarCheck2 size={15}/> Record attendance</Button>}</div>
    {q.error?<Failure error={q.error}/>:q.isLoading?<Skeleton rows={2}/>:q.data?.items.length?<div className="mini-list detail-list">{q.data.items.map(row=><div key={row._id}><span><strong>{shortDate(row.day)}</strong><small>{row.note}</small></span><Badge>{row.status}</Badge></div>)}</div>:<Empty title="No faculty attendance records"/>}
    {open&&<DataForm fields={[f('day','Attendance date','date',{required:true}),pick('status','Status',['present','absent','late','leave']),f('note','Note')]} label="Save attendance" onCancel={()=>setOpen(false)} onSubmit={async values=>{await api(path,'PUT',values);setOpen(false);q.refetch()}}/>}
  </div>
}

