import '@fontsource-variable/inter'
import '@fontsource-variable/manrope'
import './styles.css'
import './pages.css'
import { createRoot } from 'react-dom/client'
import { Component,Suspense,lazy,useEffect,useState,type FormEvent,type ReactNode } from 'react'
import { BrowserRouter,Link,Navigate,Route,Routes,useLocation,useSearchParams } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { ArrowRight,GraduationCap,ShieldCheck } from 'lucide-react'
import { Toaster,toast } from 'sonner'
import { api,admin,canAdmit,ApiError,queryClient,type Role,type User } from './api'
import { SessionContext } from './session'
import { Layout } from './layout'
import { entries } from './nav'
import { Button,Busy,Empty,Failure,Skeleton } from './ui'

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
  const submit=async(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault()
    setBusy(true);setError(undefined)
    const values=Object.fromEntries(new FormData(event.currentTarget))
    if(mode==='reset')values.token=location.hash.slice(1)
    try{
      const result=await api<User>('/auth/'+mode,'POST',values)
      if(mode==='forgot'||mode==='reset')setConfirmed(true)
      else await onLogin(result)
    }catch(err){setError(err)}finally{setBusy(false)}
  }
  const openDemo=async()=>{
    setBusy(true);setError(undefined)
    try{await onLogin(await api('/auth/demo','POST',{role:'branchAdmin'}))}catch(err){setError(err)}finally{setBusy(false)}
  }
  const titles={login:'Welcome to EduHub',register:'Create your account',forgot:'Recover your account',reset:'Set a new password'}
  return <div className="login-shell">
    <div className="login-visual"><div><span className="brand-glyph"><GraduationCap size={32}/></span><h2>Learn. Practice. Achieve.</h2><p>Your learning and institute workspace at Prakshal IT Academy, Gandhinagar.</p></div></div>
    <main className="login-main"><div className="login-card">
      <img className="official-logo" src={import.meta.env.VITE_BRAND_LOGO||'/prakshal-logo.png'} alt="Prakshal IT Academy"/>
      <h1>{titles[mode]}</h1><p>{mode==='login'?'Sign in to access your campus workspace.':mode==='register'?'Register as a student. Your branch will confirm your course enrollment.':mode==='forgot'?'Enter the email address on your account.':'Choose a password for your EduHub account.'}</p>
      {confirmed?<div className="stacked"><p>{mode==='forgot'?'If the account exists, a link was sent to your email.':'Your password has been updated.'}</p><Button asChild><Link to="/login">Return to sign in</Link></Button></div>:<form className="stacked" onSubmit={submit}>
        {mode==='register'&&<label>Full name<input name="name" autoComplete="name" required/></label>}
        {mode!=='reset'&&<label>Email address<input name="email" autoComplete="email" type="email" required placeholder="you@example.com"/></label>}
        {mode!=='forgot'&&<label>Password<input name="password" autoComplete={mode==='login'?'current-password':'new-password'} type="password" minLength={mode==='login'?undefined:12} required/></label>}
        {mode==='login'&&config?.email&&<Link className="plain-link" to="/forgot-password">Forgot password?</Link>}
        {error!==undefined&&<Failure error={error}/>}
        <Button disabled={busy}>{busy?<Busy/>:null}{mode==='login'?'Sign in':mode==='register'?'Create account':mode==='forgot'?'Send recovery link':'Update password'} <ArrowRight size={16}/></Button>
      </form>}
      <div className="login-links">{mode==='login'?config?.registration&&<Link to="/register">Create a student account</Link>:!confirmed&&<Link to="/login">Back to sign in</Link>}
      {mode==='login'&&config?.demo&&<Button variant="outline" disabled={busy} onClick={openDemo}>Enter demo workspace</Button>}</div>
    </div></main>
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
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={queryClient}><BrowserRouter><WorkspaceBoundary><App/></WorkspaceBoundary><Toaster className="lms-toaster" position="bottom-right" richColors closeButton/></BrowserRouter></QueryClientProvider>)

