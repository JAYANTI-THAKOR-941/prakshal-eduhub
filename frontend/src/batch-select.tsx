import { useId } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, type Page } from './api'

export function BatchSelect({value,onChange,label='Batch',all=false}:{value:string;onChange:(value:string)=>void;label?:string;all?:boolean}){
  const id=useId()
  const batches=useQuery({queryKey:['batches-select'],queryFn:()=>api<Page>('/records/batches?limit=100')})
  return <label htmlFor={id}><span id={id+'-label'}>{label}</span><select id={id} aria-labelledby={id+'-label'} value={value} onChange={event=>onChange(event.target.value)}><option value="">{all?'All batches':'Select a batch'}</option>{batches.data?.items.map(row=><option key={row._id} value={row._id}>{row.title}</option>)}</select></label>
}
