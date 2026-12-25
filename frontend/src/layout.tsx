import { useEffect,useRef,useState } from 'react'
import { Link,NavLink,useOutlet,useLocation,useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence,motion,useReducedMotion } from 'framer-motion'
import { Bell,Building2,CalendarDays,ChevronDown,ChevronRight,ClipboardList,Command,LogOut,Megaphone,Menu,PanelLeftClose,PanelLeftOpen,Search,Settings,X } from 'lucide-react'
import { io } from 'socket.io-client'
import { api,isoToday,queryClient,roleNames,shortDate,type Role,type Row } from './api'
import { entries,nav } from './nav'
import { useSession } from './session'
import { Avatar,Button,Empty,Failure,Modal,cn,useMediaQuery } from './ui'
import { Brand } from './identity'
import { toast } from 'sonner'
const mobilePaths: Record<Role, string[]> = {
  superAdmin: ['/students','/attendance','/reports'], branchAdmin: ['/students','/attendance','/reports'],
  faculty: ['/batches','/attendance','/calendar'], student: ['/courses','/assignments','/calendar'],
  accountant: ['/fees','/students','/reports'], counsellor: ['/students','/courses','/reports'],
}
function noticeType(row: Row) {
  return row.path === '/assignments' ? 'Assignments' : row.path ? 'Schedule' : 'Announcements'
}
export function Layout(){
  const {user,demo,logout,switchRole}=useSession()
  const [collapsed,setCollapsed]=useState(()=>localStorage.getItem('eduhub-sidebar')==='collapsed')
  const [mobile,setMobile]=useState(false)
  const compact=useMediaQuery('(max-width: 760px)')
  const [search,setSearch]=useState(false)
  const [term,setTerm]=useState('')
  const [popover,setPopover]=useState<'alerts'|'profile'|null>(null)
  const [branchDialog,setBranchDialog]=useState(false)
  const [noticeFilter,setNoticeFilter]=useState('All')
  const location=useLocation()
  const activeSection=nav.find(group=>group.items.some(item=>item.path===location.pathname))?.label
  const primarySection=user.role==='student'?'Learning':user.role==='accountant'?'Institute':'Academics'
  const [openGroups,setOpenGroups]=useState<string[]>(()=>nav.map(group=>group.label))
  const outlet=useOutlet()
  const navigate=useNavigate()
  const reduce=useReducedMotion()
  const popRef=useRef<HTMLDivElement>(null)
  const mobileTrigger=useRef<HTMLButtonElement>(null)
  const closeTrigger=useRef<HTMLButtonElement>(null)
  const iconRail=collapsed&&!compact
  const heading=entries.find(item=>item.path===location.pathname)?.label || ({
    '/enrollments':'Enrollments','/questions':'Question bank','/curriculum':'Curriculum','/timetable':'Timetable',
    '/staff':'Staff accounts','/audit-logs':'Audit history','/opportunities':'Career opportunities','/placements':'Placement records'
  } as Record<string,string>)[location.pathname] || 'Workspace'
  useEffect(()=>{
    document.title=heading+' · Prakshal EduHub'
    if(!location.hash)window.scrollTo(0,0)
  },[location.pathname,heading])
  const notifications=useQuery({queryKey:['notifications'],queryFn:()=>api<Row[]>('/notifications'),refetchInterval:30_000})
  const branches=useQuery({queryKey:['branches'],queryFn:()=>api<Row[]>('/branches'),enabled:user.role==='superAdmin'&&branchDialog})
  const matches=useQuery({queryKey:['global-search',term.trim()],queryFn:()=>api<Row[]>('/search?q='+encodeURIComponent(term.trim())),enabled:search&&term.trim().length>=2})
  const unread=notifications.data?.filter(row=>row.unread).length||0
  const shortcuts = ['/', ...mobilePaths[user.role]].flatMap(path => entries.filter(item => item.path === path && item.roles.includes(user.role)))
  const groups = new Map<string, Row[]>()
  for (const row of notifications.data || []) {
    if (noticeFilter !== 'All' && noticeType(row) !== noticeFilter) continue
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(row.createdAt))
    groups.set(day, [...(groups.get(day) || []), row])
  }
  useEffect(()=>{if(!compact)setMobile(false)},[compact])
  useEffect(()=>{
    setOpenGroups(groups=>groups.includes(primarySection)?groups:[...groups,primarySection])
  },[primarySection])
  useEffect(()=>{
    if(activeSection)setOpenGroups(groups=>groups.includes(activeSection)?groups:[...groups,activeSection])
  },[activeSection])
  useEffect(()=>{
    if(mobile)closeTrigger.current?.focus()
  },[mobile])
  const closeMenu=()=>{
    setMobile(false)
    requestAnimationFrame(()=>mobileTrigger.current?.focus())
  }
  useEffect(()=>{
    const onKey=(event:KeyboardEvent)=>{
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();setSearch(current=>!current)}
      if(event.key==='Escape'){setPopover(null);if(mobile)closeMenu()}
    }
    const outside=(event:PointerEvent)=>{if(!popRef.current?.contains(event.target as Node))setPopover(null)}
    window.addEventListener('keydown',onKey)
    window.addEventListener('pointerdown',outside)
    return()=>{window.removeEventListener('keydown',onKey);window.removeEventListener('pointerdown',outside)}
  },[mobile])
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
    {mobile&&<button className="sidebar-scrim" aria-label="Dismiss navigation" onClick={closeMenu} tabIndex={-1}/>}
    <aside id="workspace-sidebar" className="sidebar" inert={compact&&!mobile} aria-label="Workspace sidebar">
      <Link to="/" className="brand-link" aria-label="Prakshal EduHub dashboard" onClick={()=>setMobile(false)}>
        <Brand compact={iconRail}/>
      </Link>
      {compact&&<button ref={closeTrigger} type="button" className="sidebar-close" aria-label="Close navigation" onClick={closeMenu}><X size={19}/></button>}
      <nav className="side-nav" aria-label="Main navigation">{nav.map((group,index)=>{
        const items=group.items.filter(item=>item.roles.includes(user.role)&&item.path!=='/settings')
        if(!items.length)return null
        const overview=group.label==='Workspace'
        const isOpen=overview||iconRail||openGroups.includes(group.label)

        return <div className={cn('nav-group',overview&&'nav-overview',activeSection===group.label&&'nav-group-current')} key={group.label}>
          {overview&&!iconRail&&<div className="nav-label">Workspace</div>}
          {!overview&&!iconRail&&<button className="nav-group-trigger" type="button" aria-expanded={isOpen} aria-controls={'nav-group-'+index}
            onClick={()=>setOpenGroups(groups=>groups.includes(group.label)?groups.filter(label=>label!==group.label):[...groups,group.label])}>
            <span>{group.label}</span><ChevronDown size={14} className="group-chevron"/>
          </button>}
          <div className="nav-subgroup" id={'nav-group-'+index} hidden={!isOpen}>
            {items.map(({icon:ItemIcon,label,path})=>{
              const text=user.role==='student'&&path==='/courses'?'My courses':label
              return <NavLink key={path} to={path} end={path==='/'} className={({isActive})=>cn('nav-item',isActive&&'nav-active')} aria-label={text} title={text} onClick={()=>setMobile(false)}>
                {location.pathname===path&&<motion.i className="nav-highlight" layoutId={reduce?undefined:'selected-page'} transition={{type:'spring',stiffness:420,damping:37}}/>}
                <ItemIcon size={18} strokeWidth={1.75}/><span>{text}</span>
              </NavLink>
            })}
          </div>
        </div>
      })}</nav>
      <div className="sidebar-foot">
        <NavLink to="/settings" title="Settings" aria-label="Settings" className={({isActive})=>cn('nav-item',isActive&&'nav-active')} onClick={()=>setMobile(false)}>
          <Settings size={18}/><span>Settings</span>
        </NavLink>
        <div className="sidebar-workspace">
          <span className="workspace-icon"><Building2 size={18}/></span>
          <div><strong>{user.branchInfo?.city || 'Gandhinagar'}</strong><small>Campus workspace</small></div>
          {user.role==='superAdmin'&&!iconRail&&<Button size="icon" variant="ghost" onClick={()=>setBranchDialog(true)} aria-label="Switch branch"><ChevronDown size={15}/></Button>}
          {user.role!=='superAdmin'&&<Button variant="ghost" size="icon" aria-label="Sign out" onClick={()=>logout().catch(error=>toast.error(error.message))}><LogOut size={17}/></Button>}
        </div>
      </div>
    </aside>
    <div className="content-shell" inert={compact&&mobile}>
      <header className="topbar">
        <div className="crumbs"><button ref={mobileTrigger} type="button" className="mobile-menu button btn-ghost btn-icon" aria-label="Open navigation" aria-controls="workspace-sidebar" aria-expanded={mobile} onClick={()=>setMobile(true)}><Menu size={22}/></button>
          <Button className="collapse-trigger" variant="ghost" size="icon" aria-controls="workspace-sidebar" aria-expanded={!collapsed} aria-label={collapsed?'Expand sidebar':'Collapse sidebar'} onClick={toggleSidebar}>{collapsed?<PanelLeftOpen size={19}/>:<PanelLeftClose size={19}/>}</Button>
          <span className="crumb-divider"/><Link className="crumb-root" to="/">Workspace</Link><ChevronRight size={13}/><strong>{heading}</strong>
        </div>
        <div className="top-actions" ref={popRef}>
          <button className="global-search" onClick={()=>setSearch(true)} aria-keyshortcuts="Control+k Meta+k"><Search size={16}/><span className={compact?"sr-only":undefined}>Global search</span><kbd aria-hidden="true"><Command size={11}/> K</kbd></button>
          <button className="icon-box notification-trigger" onClick={()=>setPopover(popover==='alerts'?null:'alerts')} aria-label={unread?'Notifications, '+unread+' unread':'Notifications'} aria-expanded={popover==='alerts'}><Bell size={19}/>{unread>0&&<i/>}</button>
          <span className="top-separator"/>
          <button className="profile-trigger" aria-expanded={popover==='profile'} onClick={()=>setPopover(popover==='profile'?null:'profile')}><span className="sr-only">Account menu </span><Avatar name={user.name} photo={user.photo}/><span className="top-account"><strong>{user.name}</strong><small>{roleNames[user.role]}</small></span><ChevronDown size={14}/></button>
          {popover==='alerts'&&<div className="popover notifications"><div className="popover-head"><strong>Notifications</strong>{unread>0&&<span>{unread} unread</span>}</div>
            <div className="notice-filters">{['All','Announcements','Assignments','Schedule'].map(filter=><Button key={filter} size="small" variant={noticeFilter===filter?'primary':'ghost'} aria-pressed={noticeFilter===filter} onClick={()=>setNoticeFilter(filter)}>{filter}</Button>)}</div>
            <div className="notification-feed">{notifications.error?<Failure error={notifications.error}/>:groups.size?[...groups].sort(([a],[b])=>b.localeCompare(a)).map(([day,rows])=><section key={day}>
              <h3>{day===isoToday()?'Today':shortDate(day)}</h3>
              {rows.map(row=>{
                const Icon=noticeType(row)==='Assignments'?ClipboardList:row.path?CalendarDays:Megaphone
                return <button className={cn('notification-row',row.unread&&'notification-unread')} key={row._id} onClick={async()=>{try{if(row.unread)await api('/notifications/'+row._id,'PUT');notifications.refetch();move((row.path||'/announcements')+'?id='+row._id)}catch(error){toast.error(String(error))}}}>
                  <span className="feature-icon tone-primary"><Icon size={15}/></span><span><strong>{row.title}</strong><small>{noticeType(row)}{row.unread?' · Unread':''}</small></span>
                </button>
              })}
            </section>):<Empty title={notifications.isLoading?'Loading notifications':'No notifications in this view'}/>}</div>
            <Button asChild variant="ghost" className="popover-link"><Link onClick={()=>setPopover(null)} to="/announcements">View announcements <ChevronRight size={15}/></Link></Button>
          </div>}
          {popover==='profile'&&<div className="popover profile"><div className="popover-head"><div><strong>{user.name}</strong><small>{roleNames[user.role]}</small></div>{demo&&<span>Demo</span>}</div><button onClick={()=>move('/settings')}><Settings size={16}/> Account settings</button>
          {demo&&<div className="role-picker"><label htmlFor="demo-role">Preview another role</label><select id="demo-role" value={user.role} onChange={event=>{switchRole(event.target.value as Role).then(()=>move('/')).catch(err=>toast.error(err.message))}}>{Object.entries(roleNames).map(([key,label])=><option value={key} key={key}>{label}</option>)}</select></div>}
          <button onClick={()=>logout().catch(err=>toast.error(err.message))}><LogOut size={16}/> Sign out</button></div>}
        </div>
      </header>
      <main id="main" className="main-content">
        <AnimatePresence initial={false} mode="wait"><motion.div className="page" data-screen={location.pathname.slice(1)} data-role={user.role} key={location.pathname} initial={reduce?false:{opacity:0,y:7}} animate={{opacity:1,y:0}} exit={reduce?undefined:{opacity:0}} transition={{duration:reduce?0:.18}}>{outlet}</motion.div></AnimatePresence>
      </main>
    </div>
    <nav className="mobile-bottom-nav" aria-label="Mobile shortcuts" inert={compact&&mobile}>
      {shortcuts.map(({path,label,icon:Icon})=><NavLink key={path} to={path} end={path==='/'}><Icon size={19}/><span>{path==='/fees'?'Fees':path==='/calendar'?'Calendar':label}</span></NavLink>)}
      <button aria-expanded={mobile} onClick={()=>setMobile(!mobile)}><Menu size={19}/><span>More</span></button>
    </nav>
    <Modal open={search} onClose={()=>{setSearch(false);setTerm('')}} title="Global search" description="Find pages, courses, batches and learning materials.">
      <div className="search-modal"><div className="field-with-icon"><Search size={18}/><input autoFocus placeholder="Search workspace..." value={term} onChange={event=>setTerm(event.target.value)} aria-label="Search workspace"/>{term&&<button aria-label="Clear search" onClick={()=>setTerm('')}><X size={16}/></button>}</div>
      <div className="search-results">{entries.filter(entry=>entry.roles.includes(user.role)&&entry.label.toLowerCase().includes(term.toLowerCase())).slice(0,7).map(({label,path,icon:Icon})=><button key={path} onClick={()=>move(path)}><Icon size={17}/><span>{label}</span><ChevronRight size={15}/></button>)}
      {matches.data?.map(row=><button key={row._id} onClick={()=>move(row.path+'?id='+row._id)}><Search size={16}/><span>{row.title}<small>{row.type}</small></span><ChevronRight size={15}/></button>)}
      {term.length>1&&matches.isFetched&&matches.data?.length===0&&!entries.some(row=>row.roles.includes(user.role)&&row.label.toLowerCase().includes(term.toLowerCase()))&&<Empty title="No matching records" detail="Try a course title or a different keyword."/>}</div></div>
    </Modal>
    <Modal open={branchDialog} onClose={()=>setBranchDialog(false)} title="Switch branch"><div className="dialog-body stacked">{branches.data?.filter(branch=>branch.active).map(branch=><Button key={branch._id} variant="outline" onClick={()=>{sessionStorage.setItem('eduhub-branch',branch._id);window.location.assign('/')}}><Building2 size={16}/>{branch.name}</Button>)}</div></Modal>
  </div>
}

