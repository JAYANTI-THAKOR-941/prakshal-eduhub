import { useQuery } from '@tanstack/react-query'
import { useState,type FormEvent } from 'react'
import { Sparkles } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import { api,canTeach,type Row } from './api'
import { useSession } from './session'
import { Busy,Button,Failure,Modal } from './ui'

export function LearningAssistant({lesson}:{lesson:Row}){
  const {user}=useSession()
  const [open,setOpen]=useState(false)
  const [mode,setMode]=useState('explain')
  const [question,setQuestion]=useState('')
  const [answer,setAnswer]=useState('')
  const [error,setError]=useState<unknown>()
  const [busy,setBusy]=useState(false)
  const config=useQuery({queryKey:['learning-assistant-config'],queryFn:()=>api<{enabled:boolean}>('/assistant/config')})
  if(!config.data?.enabled)return null
  const ask=async(event:FormEvent)=>{
    event.preventDefault();setBusy(true);setAnswer('');setError(undefined)
    try{const result=await api<{answer:string}>('/assistant','POST',{lesson:lesson._id,mode,question});setAnswer(result.answer)}
    catch(err){setError(err)}finally{setBusy(false)}
  }
  return <><Button variant="outline" onClick={()=>setOpen(true)}><Sparkles size={16}/> Learning assistant</Button><Modal open={open} onClose={()=>setOpen(false)} title="Learning assistant" description={lesson.title} wide>
    <form onSubmit={ask} className="dialog-body stacked"><label>What would you like to do?<select value={mode} onChange={event=>setMode(event.target.value)}><option value="explain">Explain the topic</option><option value="programming">Get programming help</option><option value="practice">Create practice questions</option><option value="revision">Plan a revision session</option>{canTeach(user.role)&&<option value="draft">Draft course content</option>}</select></label>
      <label>Question or learning goal<textarea required rows={4} maxLength={1800} value={question} onChange={event=>setQuestion(event.target.value)} placeholder="What would you like help understanding?"/></label>
      <small>Ask about the lesson. Keep personal details and credentials out of your question.</small>
      {error!==undefined&&<Failure error={error}/>}
      <Button disabled={busy}>{busy?<Busy/>:<Sparkles size={16}/>} Generate response</Button>
      {answer&&<div className="markdown" aria-live="polite"><ReactMarkdown>{answer}</ReactMarkdown></div>}
    </form>
  </Modal></>
}

