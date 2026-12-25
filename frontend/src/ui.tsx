import * as Dialog from '@radix-ui/react-dialog'
import { Slot } from '@radix-ui/react-slot'
import { clsx } from 'clsx'
import { cva, type VariantProps } from 'class-variance-authority'
import { twMerge } from 'tailwind-merge'
import { AlertCircle, Inbox, LoaderCircle, X } from 'lucide-react'
import { useEffect,useRef,useState,type ReactNode,type ComponentProps } from 'react'
import { initials, readable } from './api'

export const cn=(...values:Parameters<typeof clsx>)=>twMerge(clsx(...values))
export function useMediaQuery(query:string){
  const [matches,setMatches]=useState(()=>window.matchMedia(query).matches)
  useEffect(()=>{
    const media=window.matchMedia(query)
    const update=()=>setMatches(media.matches)
    update()
    media.addEventListener('change',update)
    return()=>media.removeEventListener('change',update)
  },[query])
  return matches
}
const button=cva('button',{variants:{variant:{primary:'btn-primary',outline:'btn-outline',ghost:'btn-ghost',danger:'btn-danger',light:'btn-light'},size:{normal:'',small:'btn-small',icon:'btn-icon'}},defaultVariants:{variant:'primary',size:'normal'}})
export function Button({ variant,size,asChild=false,className,...props }:ComponentProps<'button'> & VariantProps<typeof button> & {asChild?:boolean}) {
  const Comp=asChild?Slot:'button'
  return <Comp className={cn(button({variant,size}),className)} {...props}/>
}
export function Avatar({name,photo,tone=0}:{name:string;photo?:string;tone?:number}) {
  return <span aria-hidden className={cn('avatar','avatar-'+tone%5)}>{photo?<img alt="" src={photo} referrerPolicy="no-referrer"/>:initials(name)}</span>
}
export function Badge({children,tone}:{children:ReactNode;tone?:string}) {
  const status=String(children).toLowerCase()
  const color=tone??(['active','present','published','graded','approved','completed','valid','results'].includes(status)?'green':['draft','leave','archived','withdrawn','inactive'].includes(status)?'neutral':['absent','revoked','returned'].includes(status)?'red':['upcoming','late','pending','review','important'].includes(status)?'amber':'primary')
  return <span className={'badge badge-'+color}>{typeof children==='string'?readable(children):children}</span>
}
export function PageTitle({title,description,children}:{title:string;description?:string;children?:ReactNode}) {
  return <div className="page-title"><div><h1>{title}</h1>{description&&<p>{description}</p>}</div>{children&&<div className="page-actions">{children}</div>}</div>
}
export function Empty({title='No records yet',detail,children}:{title?:string;detail?:string;children?:ReactNode}) {
  return <div className="empty"><span className="empty-icon"><Inbox size={22}/></span><strong>{title}</strong>{detail&&<p>{detail}</p>}{children}</div>
}
export function Failure({error,retry}:{error:unknown;retry?:()=>unknown}) {
  return <div className="error-box" role="alert"><AlertCircle size={18}/><span>{error instanceof Error ? error.message : 'Something went wrong.'}</span>{retry&&<Button variant="outline" size="small" onClick={retry}>Try again</Button>}</div>
}
export function Skeleton({rows=4}:{rows?:number}) {
  return <div className="skeleton-stack" aria-label="Loading">{Array.from({length:rows},(_,i)=><div className="skeleton" key={i}/>)}</div>
}
export function Busy(){return <LoaderCircle size={17} className="spin" aria-label="Working"/>}
export function Modal({open,onClose,title,description,children,wide=false,drawer=false}:{open:boolean;onClose:()=>void;title:string;description?:string;children:ReactNode;wide?:boolean;drawer?:boolean}){
  const opener=useRef<Element|null>(null)
  return <Dialog.Root open={open} onOpenChange={value=>{if(!value)onClose()}}><Dialog.Portal><Dialog.Overlay className="modal-overlay"/><Dialog.Content
    onOpenAutoFocus={()=>{opener.current=document.activeElement}}
    onCloseAutoFocus={event=>{if(opener.current instanceof HTMLElement&&opener.current.isConnected){event.preventDefault();opener.current.focus()}}}
    className={cn('modal-content',wide&&'modal-wide',drawer&&'detail-drawer')}>
    <header><div><Dialog.Title>{title}</Dialog.Title><Dialog.Description className={description?undefined:'sr-only'}>{description||title}</Dialog.Description></div><Dialog.Close asChild><Button aria-label="Close dialog" variant="ghost" size="icon"><X size={20}/></Button></Dialog.Close></header>{children}
  </Dialog.Content></Dialog.Portal></Dialog.Root>
}

