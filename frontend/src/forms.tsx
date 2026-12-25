import { useState,type FormEvent,type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api,isoToday,nameOf,readable,type Page,type Row } from './api'
import { Button,Busy,Failure } from './ui'
export type Field={key:string;label:string;type?:'text'|'textarea'|'number'|'date'|'datetime'|'password'|'email'|'check'|'select'|'ref'|'multi'|'lines'|'url'|'attachment';required?:boolean;choices?:string[];ref?:string;initial?:any;hint?:string;optionalEdit?:boolean;clearable?:boolean;min?:number;max?:number}
export const f=(key:string,label:string,type:Field['type']='text',props:Partial<Field>={}):Field=>({key,label,type,...props})
export const pick=(key:string,label:string,choices:string[],initial=choices[0])=>f(key,label,'select',{choices,initial})
export const ref=(key:string,label:string,path:string,required=true)=>f(key,label,'ref',{ref:path,required})
const dateValue=(date:string)=>date.slice(0,10)
const dateTimeValue=(date:string)=>{
  const local=new Date(date)
  return isNaN(+local)?'':new Date(+local-local.getTimezoneOffset()*60000).toISOString().slice(0,16)
}
const initialValues=(fields:Field[],row?:Row)=>{
  const values:Record<string,any>={}
  for(const field of fields){
    const value=row?.[field.key]
    const initial=value??field.initial??(field.type==='date'?isoToday():field.type==='check'?false:field.type==='multi'?[]:'')
    values[field.key]=field.type==='ref'&&typeof initial==='object'?initial?._id||'':field.type==='lines'&&Array.isArray(initial)?initial.join('\n'):field.type==='date'&&initial?dateValue(initial):field.type==='datetime'&&initial?dateTimeValue(initial):initial
  }
  return values
}
const queryPath=(field:Field,values:Record<string,any>)=>{
  const path=field.ref || ''
  const filters=new URLSearchParams({limit:'100'})
  if(['batch','parent','questions'].includes(field.key)&&values.course)filters.set('course',values.course)
  return path+'?'+filters.toString()
}
function FieldInput({field,value,set,values,editing}:{field:Field;value:any;set:(value:any)=>void;values:Record<string,any>;editing:boolean}){
  const path=queryPath(field,values)
  const options=useQuery({queryKey:['field-options',path],queryFn:()=>api<Page>(path),enabled:Boolean(field.ref)})
  const storage=useQuery({queryKey:['file-storage'],queryFn:()=>api<{enabled:boolean}>('/files/config'),enabled:field.type==='attachment'})
  const [uploading,setUploading]=useState(false)
  const required=field.required&&! (editing&&field.optionalEdit)
  const props={id:'field-'+field.key,name:field.key,required}
  if(field.type==='check')return <label className="check-field"><input type="checkbox" name={field.key} checked={Boolean(value)} onChange={event=>set(event.target.checked)}/>{field.label}</label>
  let control:ReactNode
  if(field.type==='ref'||field.type==='multi'){
    control=<select {...props} multiple={field.type==='multi'} value={value} onChange={event=>set(field.type==='multi'?[...event.target.selectedOptions].map(option=>option.value):event.target.value)}>
      {field.type!=='multi'&&<option value="">{options.isLoading?'Loading…':'Select '+field.label.toLowerCase()}</option>}
      {options.data?.items.map(row=><option key={row._id} value={row._id}>{row.prompt||nameOf(row)}{row.code?' · '+row.code:''}</option>)}
    </select>
  }else if(field.type==='select'){
    control=<select {...props} value={value} onChange={event=>set(event.target.value)}>{field.choices?.map(choice=><option value={choice} key={choice}>{readable(choice)}</option>)}</select>
  }else if(field.type==='attachment'){
    control=<><input {...props} value={value} placeholder="Paste a reference link" onChange={event=>set(event.target.value)}/>{storage.data?.enabled&&<input type="file" aria-label={'Upload '+field.label.toLowerCase()} disabled={uploading} accept=".pdf,.zip,.docx,.png,.jpg,.jpeg,.webp,.txt,.py,.js,.ts,.html,.css,.md,.json,.sql,.java,.cpp,.c" onChange={async event=>{
      const selected=event.target.files?.[0]
      if(!selected)return
      setUploading(true)
      try{const data=new FormData();data.append('file',selected);const file=await api<{url:string;filename:string}>('/files','POST',data);set(file.url);toast.success(file.filename+' uploaded.')}
      catch(error){toast.error((error as Error).message)}finally{setUploading(false)}
    }}/>} {uploading&&<Busy/>}</>
  }else if(field.type==='textarea'||field.type==='lines'){
    control=<textarea {...props} rows={field.type==='lines'?4:5} value={value} onChange={event=>set(event.target.value)}/>
  }else{
    control=<input {...props} type={field.type==='datetime'?'datetime-local':field.type||'text'} value={value} min={field.type==='number'?field.min??0:undefined} max={field.max} step={field.type==='number'?(field.clearable?1:'any'):undefined} minLength={field.type==='password'?12:undefined} autoComplete={field.type==='password'?'new-password':undefined} onChange={event=>set(event.target.value)}/>
  }
  return <label className={field.type==='textarea'||field.type==='lines'?'form-field form-wide':'form-field'} htmlFor={props.id}><span>{field.label}{required&&<span className="required-star" aria-hidden> *</span>}</span>{control}{field.hint&&<small>{field.hint}</small>}{options.error&&<small className="text-danger">Options could not load.</small>}</label>
}
export function DataForm({fields,row,onSubmit,onCancel,label='Save changes',children}:{fields:Field[];row?:Row;onSubmit:(data:Record<string,unknown>)=>Promise<unknown>;onCancel?:()=>void;label?:string;children?:ReactNode}){
  const [values,setValues]=useState(()=>initialValues(fields,row))
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState<unknown>()
  const submit=async(event:FormEvent)=>{
    event.preventDefault()
    setBusy(true);setError(undefined)
    const payload:Record<string,unknown>={}
    try {
      for(const field of fields){
        const value=values[field.key]
        if(value===''&&(field.optionalEdit||field.type==='password'||field.type==='date'||field.type==='datetime')&&!field.required)continue
        if(field.type==='password'&&value===''&&row)continue
        payload[field.key]=field.type==='ref'?value||null:field.type==='number'?(field.clearable&&value===''?null:Number(value)):field.type==='lines'?String(value).split('\n').map(line=>line.trim()).filter(Boolean):field.type==='datetime'&&value?new Date(value).toISOString():value
      }
      await onSubmit(payload)
    }catch(err){setError(err)}finally{setBusy(false)}
  }
  return <form className="data-form" onSubmit={submit}><div className="form-grid">{fields.map(field=><FieldInput key={field.key} field={field} value={values[field.key]} values={values} editing={Boolean(row)} set={value=>setValues(current=>({...current,[field.key]:value}))}/>)}</div>{children}{error!==undefined&&<Failure error={error}/>}<div className="form-actions">{onCancel&&<Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>}<Button type="submit" disabled={busy}>{busy&&<Busy/>}{label}</Button></div></form>
}

