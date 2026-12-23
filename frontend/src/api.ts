import { QueryClient } from '@tanstack/react-query'

export type Role = 'superAdmin' | 'branchAdmin' | 'faculty' | 'student' | 'accountant' | 'counsellor'
export type Row = { _id: string; [key: string]: any }
export type Page = { items: Row[]; total: number; page: number; limit: number }
export type User = { _id: string; name: string; email: string; branch: string; role: Role; code: string; phone?: string; photo?: string; branchInfo?: { name: string; city: string; code: string } }
export const roleNames: Record<Role,string> = {superAdmin:'Super Admin',branchAdmin:'Branch Admin',faculty:'Faculty',student:'Student',accountant:'Accountant',counsellor:'Counsellor'}
export const admin = (role: Role) => ['superAdmin','branchAdmin'].includes(role)
export const canTeach = (role: Role) => admin(role) || role === 'faculty'
export const canFinance = (role: Role) => admin(role) || role === 'accountant'
export const canAdmit = (role: Role) => admin(role) || role === 'counsellor'
export const queryClient = new QueryClient({defaultOptions:{queries:{staleTime:20_000,retry:false,refetchOnWindowFocus:false}}})
const apiBase = String(import.meta.env.VITE_API_BASE || '/api').replace(/\/$/,'')
let refreshRequest: Promise<Response> | undefined
export class ApiError extends Error {
  status: number
  constructor(status:number,message:string) { super(message); this.status=status }
}
function headersFor(body?: BodyInit | null) {
  const headers: Record<string,string> = {'X-EduHub-Request':'1'}
  if (body && !(body instanceof FormData)) headers['Content-Type']='application/json'
  const branch = sessionStorage.getItem('eduhub-branch')
  if(branch) headers['X-EduHub-Branch']=branch
  return headers
}
async function response(path: string,method: string,body?: unknown,retry=true): Promise<Response> {
  const payload = body===undefined?undefined:body instanceof FormData?body:JSON.stringify(body)
  const res = await fetch(apiBase+path,{method,body:payload,headers:headersFor(payload),credentials:'include'})
  if(res.status===401 && retry && (path==='/auth/me' || !path.startsWith('/auth/'))){
    refreshRequest ||= fetch(apiBase+'/auth/refresh',{method:'POST',headers:headersFor(),credentials:'include'}).finally(()=>{refreshRequest=undefined})
    if((await refreshRequest).ok) return response(path,method,body,false)
  }
  if(!res.ok){
    const data=await res.json().catch(()=>({}))
    throw new ApiError(res.status,data.issues?.[0] ? [data.issues[0].field,data.issues[0].message].filter(Boolean).join(' · ') : data.error || 'The request could not be completed.')
  }
  return res
}
export async function api<T = Row>(path: string, method='GET', body?: unknown): Promise<T> {
  const res=await response(path,method,body)
  return res.status===204 ? undefined as T : await res.json() as T
}
export async function download(path:string,name:string){
  const res=await response(path,'GET')
  const url=URL.createObjectURL(await res.blob())
  const link=document.createElement('a')
  link.href=url
  link.download=name
  link.click()
  window.setTimeout(()=>URL.revokeObjectURL(url),3000)
}
export const fmt = (value:number) => new Intl.NumberFormat('en-IN').format(value)
export const currency = (value:number) => new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(value)
export const shortDate=(date?:string) => date ? new Date(date.length===10?date+'T00:00:00+05:30':date).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'}) : '—'
export const dateLabel=(date?:string) => date ? new Date(date.length===10?date+'T00:00:00+05:30':date).toLocaleDateString('en-IN',{day:'numeric',month:'short',timeZone:'Asia/Kolkata'}) : '—'
export const isoToday=() => new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Asia/Kolkata'}).format(new Date())
export const nameOf=(value:unknown) => typeof value==='object' && value!==null ? String((value as Row).name||(value as Row).title||(value as Row).code||'') : String(value||'')
export const initials=(name:string) => name.split(/\s+/).slice(0,2).map(part=>part[0]).join('').toUpperCase()
export const readable=(status:string) => status.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/^./,v=>v.toUpperCase())
export const searchParams=(values:Record<string,string|number|undefined>) => {
  const result=new URLSearchParams()
  Object.entries(values).forEach(([key,value])=>{if(value!==undefined && value!=='') result.set(key,String(value))})
  return result.toString()
}

