import '@fontsource-variable/inter/wght.css'
import '@fontsource-variable/space-grotesk/wght.css'
import '@fontsource-variable/jetbrains-mono/wght.css'
import './styles.css'
import './pages.css'
import './workspace.css'
import './identity.css'
import './academic.css'
import { Brand,Poster } from './identity'
import { MotionConfig,motion,useReducedMotion } from 'framer-motion'
import { createRoot } from 'react-dom/client'
import { Component,Suspense,lazy,useEffect,useState,type FormEvent,type ReactNode } from 'react'
import { BrowserRouter,Link,Navigate,Route,Routes,useLocation,useSearchParams } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { ArrowRight,GraduationCap,ShieldCheck,Eye,EyeOff,LockKeyhole,Mail,MapPin,UserRound,CircleHelp } from 'lucide-react'
import { Toaster,toast } from 'sonner'
import { api,admin,canAdmit,ApiError,queryClient,type Role,type User } from './api'
import { SessionContext } from './session'
import { Layout } from './layout'
import { entries } from './nav'
import { Button,Busy,Empty,Failure,Modal,Skeleton } from './ui'

const Dashboard=lazy(()=>import('./dashboard').then(module=>({default:module.Dashboard})))
const Records=lazy(()=>import('./records').then(module=>({default:module.Records})))
const Academics=lazy(()=>import('./learning').then(module=>({default:module.LearningRoute})))
const Labs=lazy(()=>import('./labs').then(module=>({default:module.Labs})))
const Manage=lazy(()=>import('./manage').then(module=>({default:module.ManageRoute})))
const Achievements=lazy(()=>import('./achievements').then(module=>({default:module.Achievements})))
type Config={demo:boolean;registration:boolean;email:boolean}
type AuthPage='login'|'register'|'forgot'|'reset'
const authPaths:Record<string,AuthPage>={'/login':'login','/register':'register','/forgot-password':'forgot','/reset-password':'reset'}
class WorkspaceBoundary extends Component<{children:ReactNode},{error:Error|null}>{
  state={error:null}
  static getDerivedStateFromError(error:Error){return {error}}
  render(){
    if(this.state.error)return <div className="verify-shell"><div className="panel verify-card"><h1>The workspace could not open</h1><Button onClick={()=>window.location.reload()}>Reload workspace</Button></div></div>
    return this.props.children
  }
}

function Login({mode,config,onLogin}:{mode:AuthPage;config?:Config;onLogin:(user:User)=>Promise<void>}){
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState<unknown>()
  const [confirmed,setConfirmed]=useState(false)
  const [visible,setVisible]=useState(false)
  const [help,setHelp]=useState(false)
  const [email]=useState(()=>mode==='login'?localStorage.getItem('eduhub-email')||'':'')
  const [remember,setRemember]=useState(Boolean(email))
  const reduced=useReducedMotion()
  const submit=async(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault()
    setBusy(true);setError(undefined)
    const values=Object.fromEntries(new FormData(event.currentTarget))
    if(mode==='reset')values.token=location.hash.slice(1)
    try{
      const result=await api<User>('/auth/'+mode,'POST',values)
      if(mode==='forgot'||mode==='reset')setConfirmed(true)
      else {
        if(mode==='login'&&remember)localStorage.setItem('eduhub-email',String(values.email))
        await onLogin(result)
      }
    }catch(err){setError(err)}finally{setBusy(false)}
  }
  const openDemo=async()=>{
    setBusy(true);setError(undefined)
    try{await onLogin(await api('/auth/demo','POST',{role:'branchAdmin'}))}catch(err){setError(err)}finally{setBusy(false)}
  }
  const titles={login:'Welcome back',register:'Create your account',forgot:'Recover your account',reset:'Set a new password'}
  return <div className="login-shell">
    <main className="login-main">
      <Brand/>
      <motion.div className="login-card" initial={reduced?false:{opacity:0,y:10}} animate={{opacity:1,y:0}} transition={{duration:.32}}>
        <h1>{titles[mode]}<span>.</span></h1>
        <p>{mode==='login'?'Sign in to your Prakshal EduHub account.':mode==='register'?'Register as a student. Your branch will confirm your course enrollment.':mode==='forgot'?'Enter the email address on your account.':'Choose a password for your EduHub account.'}</p>
        {confirmed?<div className="stacked"><p role="status">{mode==='forgot'?'If the account exists, a link was sent to your email.':'Your password has been updated.'}</p><Button asChild><Link to="/login">Return to sign in</Link></Button></div>:<form className="stacked" onSubmit={submit}>
          {mode==='register'&&<label>Full name<span className="field-with-icon"><UserRound size={18}/><input name="name" autoComplete="name" required/></span></label>}
          {mode!=='reset'&&<label>Email address<span className="field-with-icon"><Mail size={18}/><input name="email" autoComplete="email" type="email" required defaultValue={email} placeholder="you@example.com"/></span></label>}
          {mode!=='forgot'&&<div className="password-field"><label htmlFor="password">Password</label>
            <div className="field-with-icon"><LockKeyhole size={18}/><input id="password" name="password" autoComplete={mode==='login'?'current-password':'new-password'} type={visible?'text':'password'} required placeholder={mode==='login'?'Enter your password':'At least 12 characters'} minLength={mode==='login'?undefined:12}/>
            <button type="button" aria-label={visible?'Hide password':'Show password'} onClick={()=>setVisible(!visible)}>{visible?<EyeOff size={18}/>:<Eye size={18}/>}</button></div></div>}
          {mode==='login'&&<div className="login-options">
            <label><input type="checkbox" checked={remember} onChange={e=>{
              setRemember(e.target.checked)
              if(!e.target.checked)localStorage.removeItem('eduhub-email')
            }}/>Remember email</label>
            {config?.email?<Link className="plain-link" to="/forgot-password">Forgot password?</Link>:<button type="button" className="plain-link" onClick={()=>setHelp(true)}>Need help?</button>}
          </div>}
          {error!==undefined&&<Failure error={error}/>}
          <Button disabled={busy}>{busy&&<Busy/>}{mode==='login'?'Sign in':mode==='register'?'Create account':mode==='forgot'?'Send recovery link':'Update password'} <ArrowRight size={19}/></Button>
        </form>}
        <div className="login-links">{mode==='login'?config?.registration&&<Link to="/register">Create a student account</Link>:!confirmed&&<Link to="/login">Back to sign in</Link>}
        {mode==='login'&&config?.demo&&<Button variant="outline" disabled={busy} onClick={openDemo}>Enter demo workspace</Button>}</div>
      </motion.div>
      <footer><span>© {new Date().getFullYear()} Prakshal IT Academy</span><span><MapPin size={14}/>Gandhinagar</span></footer>
    </main>
    <Poster login/>
    <Modal open={help} title="Sign-in help" onClose={()=>setHelp(false)}>
      <div className="dialog-body stacked"><CircleHelp color="var(--primary)"/><p>Use the email address and password provided by your campus. If you forgot your password or need an account, contact your branch administrator.</p>
        <Button onClick={()=>setHelp(false)}>Back to sign in</Button></div>
    </Modal>
  </div>
}
function Verify(){
  const code=location.pathname.split('/').pop()||''
  const [result,setResult]=useState<any>()
  const [error,setError]=useState<unknown>()
  useEffect(()=>{api('/public/verify/'+encodeURIComponent(code)).then(setResult).catch(setError)},[code])
  return <div className="verify-shell"><div className="panel verify-card"><span className="feature-icon tone-primary"><ShieldCheck size={22}/></span><h1>Certificate verification</h1>{error!==undefined?<Failure error={error}/>:!result?<Skeleton rows={2}/>:result.revoked?<p>This certificate has been revoked.</p>:<div className="stacked"><strong>{result.holder}</strong><p>{result.title}</p><p>{result.code}</p><p>Issued by Prakshal IT Academy</p></div>}<Button asChild variant="outline"><Link to="/">Go to EduHub</Link></Button></div></div>
}
function ResourcePage({kind}:{kind:string}){
  const [params]=useSearchParams()
  const filters:Record<string,string>={}
  for(const key of ['batch','course','student','faculty']){const value=params.get(key);if(value)filters[key]=value}
  return <Records key={kind} kind={kind} filters={filters}/>
}
function App(){
  const location=useLocation()
  const [user,setUser]=useState<User>()
  const [config,setConfig]=useState<Config>()
  const [ready,setReady]=useState(false)
  const [failure,setFailure]=useState<unknown>()
  const [retry,setRetry]=useState(0)
  const authPage=authPaths[location.pathname]
  const publicView=location.pathname.startsWith('/verify/')
  useEffect(()=>{
    if(publicView)return
    let active=true
    setReady(false);setFailure(undefined)
    const load=async()=>{
      const settings=await api<Config>('/auth/config')
      if(active)setConfig(settings)
      let account
      try{account=await api<User>('/auth/me')}catch(error){
        if(!(error instanceof ApiError)||error.status!==401)throw error
        if(settings.demo&&!authPage&&sessionStorage.getItem('eduhub-signed-out')!=='true'){
          await api('/auth/demo','POST',{role:'branchAdmin'})
          account=await api<User>('/auth/me')
        }
      }
      if(active){setUser(account);setReady(true)}
    }
    load().catch(error=>{if(active){setFailure(error);setReady(true)}})
    return()=>{active=false}
  },[retry,publicView])
  const login=async(account:User)=>{
    sessionStorage.removeItem('eduhub-signed-out');sessionStorage.removeItem('eduhub-branch')
    queryClient.clear();setUser(await api<User>('/auth/me').catch(()=>account))
  }
  const logout=async()=>{
    await api('/auth/logout','POST')
    sessionStorage.setItem('eduhub-signed-out','true');sessionStorage.removeItem('eduhub-branch')
    queryClient.clear();setUser(undefined);toast.success('Signed out.')
  }
  if(publicView)return <Verify/>
  if(!ready)return <div className="app-loading"><span className="brand-glyph"><GraduationCap size={26}/></span><span>Opening Prakshal EduHub</span><Busy/></div>
  if(failure!==undefined)return <div className="verify-shell"><div className="panel verify-card"><h1>EduHub is unavailable</h1><Failure error={failure} retry={()=>setRetry(value=>value+1)}/></div></div>
  if(authPage){
    if(user&&authPage==='login')return <Navigate to="/" replace/>
    return <Login key={authPage} mode={authPage} config={config} onLogin={login}/>
  }
  if(!user)return <Navigate to="/login" replace/>
  const staff=admin(user.role)
  const allowed=new Set(entries.filter(entry=>entry.roles.includes(user.role)).map(entry=>entry.path))
  const defaultKinds=['students','faculty','courses','batches','lectures','assignments','exams','fees','certificates','announcements','internships','competitions']
  const extra=['enrollments',...(['faculty','superAdmin','branchAdmin'].includes(user.role)?['questions','curriculum','timetable']:[]),...(user.role==='student'?['timetable']:[]),...(staff?['staff','audit-logs']:[])]
  return <SessionContext.Provider value={{user,demo:Boolean(config?.demo),emailEnabled:Boolean(config?.email),logout,switchRole:async role=>login(await api<User>('/auth/demo','POST',{role}))}}>
    <Suspense fallback={<div className="app-loading"><Busy/> Loading workspace</div>}>
      <Routes><Route element={<Layout/>}>
        <Route index element={<Dashboard/>}/>
        {allowed.has('/reports')&&<Route path="/reports" element={<Dashboard reports/>}/>}
        {defaultKinds.filter(kind=>allowed.has('/'+kind)).concat(extra).map(kind=><Route key={kind} path={'/'+kind} element={<ResourcePage kind={kind}/>}/>)}
        {['attendance','calendar','knowledge','discussions'].filter(kind=>allowed.has('/'+kind)).map(kind=><Route key={kind} path={'/'+kind} element={<Academics kind={kind}/>}/>)}
        {allowed.has('/labs')&&<Route path="/labs" element={<Labs/>}/>}
        {user.role==='student'&&<Route path="/achievements" element={<Achievements/>}/>}
        {['settings','career','branches'].filter(kind=>allowed.has('/'+kind)).map(kind=><Route key={kind} path={'/'+kind} element={<Manage kind={kind}/>}/>)}
        {canAdmit(user.role)&&<Route path="/opportunities" element={<ResourcePage kind="opportunities"/>}/>}
        {(canAdmit(user.role)||user.role==='student')&&<Route path="/placements" element={<ResourcePage kind="placements"/>}/>}
        <Route path="*" element={<Empty title="This page is unavailable" detail="Choose a page from your workspace menu."><Button asChild><Link to="/">Back to dashboard</Link></Button></Empty>}/>
      </Route></Routes>
    </Suspense>
  </SessionContext.Provider>
}
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={queryClient}><BrowserRouter><MotionConfig reducedMotion="user"><WorkspaceBoundary><App/></WorkspaceBoundary></MotionConfig><Toaster className="lms-toaster" position="bottom-right" richColors closeButton/></BrowserRouter></QueryClientProvider>)

