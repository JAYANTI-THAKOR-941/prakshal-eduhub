import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Award,BookOpen,Flame,Medal,Zap } from 'lucide-react'
import { api,fmt,type Row } from './api'
import { Badge,Empty,Failure,PageTitle,Skeleton } from './ui'

type AchievementData={
  xp:number;completed:number;exercises:number;streak:number;weekly:number;
  badges:{name:string;goal:string;earned:boolean}[];skills:Row[];
}
export function Achievements(){
  const query=useQuery({queryKey:['achievements'],queryFn:()=>api<AchievementData>('/achievements')})
  const data=query.data
  const [course,setCourse]=useState('')
  const selected=course||data?.skills[0]?._id||''
  const leaders=useQuery({queryKey:['course-leaderboard',selected],queryFn:()=>api<{name:string;xp:number;mine:boolean}[]>('/achievements/leaderboard/'+selected),enabled:Boolean(selected)})
  return <><PageTitle title="Achievements" description="Track practice milestones, skills and course progress."/>
    {query.error?<Failure error={query.error}/>:!data?<div className="panel"><Skeleton/></div>:<>
      <div className="metrics-grid">{[
        {label:'Learning XP',amount:fmt(data.xp),icon:Zap,tone:'primary'},
        {label:'Current streak',amount:data.streak+' days',icon:Flame,tone:'warning'},
        {label:'Learning items completed',amount:fmt(data.completed),icon:BookOpen,tone:'secondary'},
        {label:'Practical challenges',amount:fmt(data.exercises),icon:Medal,tone:'success'},
      ].map(({label,amount,icon:Icon,tone})=><div key={label} className="panel metric"><span className={'feature-icon tone-'+tone}><Icon size={19}/></span><span className="metric-label">{label}</span><strong>{amount}</strong></div>)}</div>
      <div className="dashboard-grid"><section className="panel"><div className="panel-heading"><div><h2>Learning badges</h2><p>Milestones earned through learning and practice</p></div></div><div className="mini-list">{data.badges.map(badge=><div key={badge.name}><span className={'feature-icon tone-'+(badge.earned?'primary':'secondary')}><Award size={17}/></span><span><strong>{badge.name}</strong><small>{badge.goal}</small></span><Badge tone={badge.earned?'green':'neutral'}>{badge.earned?'Earned':'In progress'}</Badge></div>)}</div></section>
      <section className="panel"><div className="panel-heading"><div><h2>Weekly challenge</h2><p>Complete three learning items by the end of this week.</p></div></div><div className="dialog-body progress-block"><span>{Math.min(data.weekly,3)} of 3 items</span><progress value={data.weekly} max={3}/></div></section></div>
      <div className="dashboard-grid"><section className="panel"><div className="panel-heading"><h2>Skill profile</h2></div><div className="mini-list">{data.skills.map(row=><div key={row._id}><span className="feature-icon tone-secondary"><BookOpen size={17}/></span><span><strong>{row.title}</strong><small>{row.category}</small></span><Badge>{row.completed+' completed'}</Badge></div>)}</div>{!data.skills.length&&<Empty title="No course enrollments"/>}</section>
      <section className="panel"><div className="panel-heading"><div><h2>Course leaderboard</h2><p>Learning XP earned in the selected course</p></div></div><div className="dialog-body stacked">{data.skills.length>0&&<label>Course<select aria-label="Leaderboard course" value={selected} onChange={event=>setCourse(event.target.value)}>{data.skills.map(row=><option key={row._id} value={row._id}>{row.title}</option>)}</select></label>}</div>
      {leaders.error?<Failure error={leaders.error}/>:leaders.isLoading?<Skeleton rows={2}/>:leaders.data?.length?<div className="mini-list">{leaders.data.map((row,index)=><div key={row.name}><Badge tone="neutral">{index+1}</Badge><span><strong>{row.name}{row.mine?' (you)':''}</strong></span><Badge>{row.xp+' XP'}</Badge></div>)}</div>:<Empty title="No leaderboard activity yet"/>}</section></div>
    </>}
  </>
}

