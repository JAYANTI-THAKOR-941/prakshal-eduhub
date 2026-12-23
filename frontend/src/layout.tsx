import { useEffect,useRef,useState } from 'react'
import { Link,NavLink,Outlet,useLocation,useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { motion,useReducedMotion } from 'framer-motion'
import { Bell,Building2,ChevronDown,ChevronLeft,ChevronRight,Command,GraduationCap,LogOut,Menu,PanelLeftClose,PanelLeftOpen,Search,Settings,X } from 'lucide-react'
import { io } from 'socket.io-client'
import { api,dateLabel,queryClient,roleNames,type Role,type Row } from './api'
import { entries,nav } from './nav'
import { useSession } from './session'
import { Avatar,Button,Empty,Failure,Modal,cn } from './ui'
import { toast } from 'sonner'
export function Brand(){
  return <div className="brand"><span className="brand-glyph"><GraduationCap size={25} strokeWidth={2.1}/></span><div><strong>Prakshal <span>EduHub</span></strong><small>LEARN. PRACTICE. ACHIEVE.</small></div></div>
}
export function Layout(){
  const {user,demo,logout,switchRole}=useSession()
  const [collapsed,setCollapsed]=useState(()=>localStorage.getItem('eduhub-sidebar')==='collapsed')
  const [mobile,setMobile]=useState(false)
  const [search,setSearch]=useState(false)
  const [term,setTerm]=useState('')
  const [popover,setPopover]=useState<'alerts'|'profile'|null>(null)
  const [branchDialog,setBranchDialog]=useState(false)
  const location=useLocation()
  const navigate=useNavigate()
  const reduce=useReducedMotion()
  const popRef=useRef<HTMLDivElement>(null)
  const heading=entries.find(item=>item.path===location.pathname)?.label || 'Workspace'
  const notifications=useQuery({queryKey:['notifications'],queryFn:()=>api<Row[]>('/notifications'),refetchInterval:30_000})
  const branches=useQuery({queryKey:['branches'],queryFn:()=>api<Row[]>('/branches'),enabled:user.role==='superAdmin'&&branchDialog})
  const matches=useQuery({queryKey:['global-search',term.trim()],queryFn:()=>api<Row[]>('/search?q='+encodeURIComponent(term.trim())),enabled:search&&term.trim().length>=2})
  const unread=notifications.data?.filter(row=>row.unread).length||0
  useEffect(()=>{
    const onKey=(event:KeyboardEvent)=>{
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();setSearch(current=>!current)}
      if(event.key==='Escape')setPopover(null)
    }
    const outside=(event:PointerEvent)=>{if(!popRef.current?.contains(event.target as Node))setPopover(null)}
    window.addEventListener('keydown',onKey)
    window.addEventListener('pointerdown',outside)
    return()=>{window.removeEventListener('keydown',onKey);window.removeEventListener('pointerdown',outside)}
  },[])
  useEffect(()=>{
    const socket=io({path:'/api/live',transports:['polling'],withCredentials:true,reconnectionAttempts:3})
    socket.on('notice',()=>{queryClient.invalidateQueries({queryKey:['notifications']});queryClient.invalidateQueries({queryKey:['dashboard']})})
    return()=>{socket.disconnect()}
  },[user._id])
  function toggleSidebar(){
    setCollapsed(!collapsed)
    localStorage.setItem('eduhub-sidebar',collapsed?'expanded':'collapsed')
  }
  const move=(path:string)=>{navigate(path);setSearch(false);setPopover(null);setMobile(false);setTerm('')}
  return <div className={cn('layout',collapsed&&'layout-collapsed',mobile&&'layout-mobile-open')}>
    <a className="skip-link" href="#main">Skip to content</a>
    {mobile&&<button className="sidebar-scrim" aria-label="Close menu" onClick={()=>setMobile(false)}/>}
    <aside className="sidebar">
      <Link to="/" className="brand-link" aria-label="Prakshal EduHub dashboard" onClick={()=>setMobile(false)}><Brand/></Link>
      <div className="sidebar-workspace"><span className="workspace-icon"><Building2 size={17}/></span><div><strong>{user.branchInfo?.city || 'Gandhinagar'}</strong><small>IT Academy Campus</small></div>{user.role==='superAdmin'&&<Button size="icon" variant="ghost" onClick={()=>setBranchDialog(true)} aria-label="Switch branch"><ChevronDown size={15}/></Button>}</div>
      <nav className="side-nav" aria-label="Main navigation">{nav.map(group=>{
        const items=group.items.filter(item=>item.roles.includes(user.role))
        if(!items.length)return null
        return <div className="nav-group" key={group.label}><div className="nav-label">{group.label}</div>
          {items.map(({icon:Icon,label,path})=><NavLink key={path} to={path} end={path==='/'} className={({isActive})=>cn('nav-item',isActive&&'nav-active')} title={label} onClick={()=>setMobile(false)}><Icon size={18} strokeWidth={1.85}/><span>{user.role==='student'&&path==='/courses'?'My courses':label}</span></NavLink>)}
        </div>
      })}</nav>
      <div className="sidebar-foot"><Avatar name={user.name} photo={user.photo}/><div><strong>{user.name}</strong><small>{roleNames[user.role]}</small></div><Button variant="ghost" size="icon" aria-label="Sign out" onClick={()=>logout().catch(error=>toast.error(error.message))}><LogOut size={17}/></Button></div>
    </aside>
    <div className="content-shell">
      <header className="topbar">
        <div className="crumbs"><Button className="mobile-menu" variant="ghost" size="icon" aria-label="Open navigation" onClick={()=>setMobile(true)}><Menu size={22}/></Button>
          <Button className="collapse-trigger" variant="ghost" size="icon" aria-label={collapsed?'Expand sidebar':'Collapse sidebar'} onClick={toggleSidebar}>{collapsed?<PanelLeftOpen size={19}/>:<PanelLeftClose size={19}/>}</Button>
          <span className="crumb-divider"/><span className="crumb-root">Workspace</span><ChevronRight size={13}/><strong>{heading}</strong>
        </div>
        <div className="top-actions" ref={popRef}>
          <button className="global-search" onClick={()=>setSearch(true)} aria-label="Global search"><Search size={16}/><span>Search anything...</span><kbd><Command size={11}/> K</kbd></button>
          <button className="icon-box notification-trigger" onClick={()=>setPopover(popover==='alerts'?null:'alerts')} aria-label={unread?'Notifications, '+unread+' unread':'Notifications'} aria-expanded={popover==='alerts'}><Bell size={19}/>{unread>0&&<i/>}</button>
          <span className="top-separator"/>
          <button className="profile-trigger" aria-expanded={popover==='profile'} aria-label="Account menu" onClick={()=>setPopover(popover==='profile'?null:'profile')}><Avatar name={user.name} photo={user.photo}/><ChevronDown size={14}/></button>
          {popover==='alerts'&&<div className="popover notifications"><div className="popover-head"><strong>Notifications</strong>{unread>0&&<span>{unread} unread</span>}</div>{notifications.error?<Failure error={notifications.error}/>:notifications.data?.length?notifications.data.slice(0,6).map(row=><button className="notification-row" key={row._id} onClick={async()=>{try{await api('/notifications/'+row._id,'PUT');notifications.refetch();move((row.path||'/announcements')+'?id='+row._id)}catch(error){toast.error(String(error))}}}><span className={cn('notice-dot',!row.unread&&'notice-read')}/><span><strong>{row.title}</strong><small>{dateLabel(row.createdAt)}</small></span></button>):<Empty title="You’re all caught up"/>}<Button asChild variant="ghost" className="popover-link"><Link onClick={()=>setPopover(null)} to="/announcements">View announcements <ChevronRight size={15}/></Link></Button></div>}
          {popover==='profile'&&<div className="popover profile"><div className="popover-head"><div><strong>{user.name}</strong><small>{roleNames[user.role]}</small></div>{demo&&<span>Demo</span>}</div><button onClick={()=>move('/settings')}><Settings size={16}/> Account settings</button>
          {demo&&<div className="role-picker"><label htmlFor="demo-role">Preview another role</label><select id="demo-role" value={user.role} onChange={event=>{switchRole(event.target.value as Role).then(()=>move('/')).catch(err=>toast.error(err.message))}}>{Object.entries(roleNames).map(([key,label])=><option value={key} key={key}>{label}</option>)}</select></div>}
          <button onClick={()=>logout().catch(err=>toast.error(err.message))}><LogOut size={16}/> Sign out</button></div>}
        </div>
      </header>
      <main id="main" className="main-content">
        <motion.div className="page" key={location.pathname} initial={reduce?false:{opacity:0,y:4}} animate={{opacity:1,y:0}} transition={{duration:0.13}}><Outlet/></motion.div>
      </main>
    </div>
    <Modal open={search} onClose={()=>{setSearch(false);setTerm('')}} title="Global search" description="Find pages, courses, batches and learning materials.">
      <div className="search-modal"><div className="field-with-icon"><Search size={18}/><input autoFocus placeholder="Search workspace..." value={term} onChange={event=>setTerm(event.target.value)} aria-label="Search workspace"/>{term&&<button aria-label="Clear search" onClick={()=>setTerm('')}><X size={16}/></button>}</div>
      <div className="search-results">{entries.filter(entry=>entry.roles.includes(user.role)&&entry.label.toLowerCase().includes(term.toLowerCase())).slice(0,7).map(({label,path,icon:Icon})=><button key={path} onClick={()=>move(path)}><Icon size={17}/><span>{label}</span><ChevronRight size={15}/></button>)}
      {matches.data?.map(row=><button key={row._id} onClick={()=>move(row.path+'?id='+row._id)}><Search size={16}/><span>{row.title}<small>{row.type}</small></span><ChevronRight size={15}/></button>)}
      {term.length>1&&matches.isFetched&&matches.data?.length===0&&!entries.some(row=>row.roles.includes(user.role)&&row.label.toLowerCase().includes(term.toLowerCase()))&&<Empty title="No matching records" detail="Try a course title or a different keyword."/>}</div></div>
    </Modal>
    <Modal open={branchDialog} onClose={()=>setBranchDialog(false)} title="Switch branch"><div className="dialog-body stacked">{branches.data?.filter(branch=>branch.active).map(branch=><Button key={branch._id} variant="outline" onClick={()=>{sessionStorage.setItem('eduhub-branch',branch._id);window.location.assign('/')}}><Building2 size={16}/>{branch.name}</Button>)}</div></Modal>
  </div>
}

