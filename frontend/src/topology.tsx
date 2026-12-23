import { useEffect,useRef,useState } from 'react'
import { Cable,Plus,Router as RouterIcon } from 'lucide-react'
import { Badge,Button,Empty } from './ui'

type Device={id:number;kind:'Router'|'Switch'|'PC'}
type Link=[number,number]
const initial:Device[]=[{id:1,kind:'Router'},{id:2,kind:'Switch'},{id:3,kind:'PC'}]
const label=(device:Device)=>device.kind+' '+device.id
export function Topology(){
  const [devices,setDevices]=useState<Device[]>(initial)
  const [links,setLinks]=useState<Link[]>([[1,2],[2,3]])
  const [kind,setKind]=useState<Device['kind']>('PC')
  const [source,setSource]=useState(2)
  const [target,setTarget]=useState(3)
  const [dhcp,setDhcp]=useState(true)
  const [leases,setLeases]=useState<{name:string;address:string}[]>()
  const next=useRef(4)
  const canvas=useRef<HTMLCanvasElement>(null)
  useEffect(()=>{
    const element=canvas.current
    if(!element)return
    const ctx=element.getContext('2d')
    if(!ctx)return
    const theme=getComputedStyle(element)
    const color=(token:string)=>theme.getPropertyValue(token).trim()
    const width=640,height=244
    ctx.clearRect(0,0,width,height)
    const layout=new Map(devices.map((device,index)=>[device.id,{x:82+index%4*158,y:61+Math.floor(index/4)*110}]))
    ctx.strokeStyle=color('--primary');ctx.lineWidth=2.5
    for(const [a,b] of links){
      const from=layout.get(a),to=layout.get(b)
      if(!from||!to)continue
      ctx.beginPath();ctx.moveTo(from.x,from.y);ctx.lineTo(to.x,to.y);ctx.stroke()
    }
    for(const device of devices){
      const point=layout.get(device.id)!
      ctx.beginPath()
      ctx.roundRect(point.x-53,point.y-19,106,38,9)
      ctx.fillStyle=color(device.kind==='Router'?'--sidebar-bg':device.kind==='Switch'?'--primary':'--secondary');ctx.fill()
      ctx.fillStyle=color(device.kind==='PC'?'--ink':'--paper');ctx.font='650 15px Inter, sans-serif';ctx.textAlign='center';ctx.textBaseline='middle'
      ctx.fillText(label(device),point.x,point.y)
    }
  },[devices,links])
  const changed=()=>setLeases(undefined)
  const add=()=>{
    setDevices([...devices,{id:next.current++,kind}])
    changed()
  }
  const connect=()=>{
    setLinks([...links,[source,target]])
    changed()
  }
  const simulate=()=>{
    const gateway=devices.find(device=>device.kind==='Router')
    const connected=new Set(gateway?[gateway.id]:[])
    let queue=gateway?[gateway.id]:[]
    while(queue.length){
      const adjacent=links.flatMap(([a,b])=>queue.includes(a)?[b]:queue.includes(b)?[a]:[])
      queue=[...new Set(adjacent.filter(id=>!connected.has(id)))]
      queue.forEach(id=>connected.add(id))
    }
    setLeases(devices.filter(device=>device.kind==='PC').map((device,index)=>({name:label(device),address:!dhcp?'DHCP disabled':connected.has(device.id)?'192.168.10.'+(100+index)+'/24':'Router unreachable'})))
  }
  return <section className="panel topology-panel"><div className="panel-heading"><div><h2>Network topology builder</h2><p>Connect devices and simulate DHCP on a classroom LAN.</p></div></div>
    <div className="dialog-body stacked"><canvas className="topology-canvas" ref={canvas} width={640} height={244} role="img" aria-label={links.map(([a,b])=>label(devices.find(device=>device.id===a)!)+' connected to '+label(devices.find(device=>device.id===b)!)).join(', ')||'No network links'}/>
      <div className="inline-actions"><select aria-label="Device type" value={kind} onChange={event=>setKind(event.target.value as Device['kind'])}>{['Router','Switch','PC'].map(value=><option key={value}>{value}</option>)}</select><Button variant="outline" disabled={devices.length>=8||(kind==='Router'&&devices.some(device=>device.kind==='Router'))} size="small" onClick={add}><Plus size={15}/> Add device</Button></div>
      <div className="inline-actions"><select aria-label="Connection source" value={source} onChange={event=>setSource(Number(event.target.value))}>{devices.map(device=><option key={device.id} value={device.id}>{label(device)}</option>)}</select><select aria-label="Connection destination" value={target} onChange={event=>setTarget(Number(event.target.value))}>{devices.map(device=><option key={device.id} value={device.id}>{label(device)}</option>)}</select>
      <Button variant="outline" size="small" disabled={source===target||links.some(([a,b])=>(a===source&&b===target)||(b===source&&a===target))} onClick={connect}><Cable size={15}/> Connect</Button></div>
      <details className="topology-links"><summary>Manage connections and devices</summary>{links.map(([a,b],index)=><Button key={a+'-'+b} variant="outline" size="small" onClick={()=>{setLinks(links.filter((_,i)=>i!==index));changed()}}>Disconnect {label(devices.find(item=>item.id===a)!)} and {label(devices.find(item=>item.id===b)!)}</Button>)}{devices.length>1&&devices.map(device=><Button key={device.id} variant="outline" size="small" onClick={()=>{const remaining=devices.filter(item=>item.id!==device.id);setDevices(remaining);setLinks(links.filter(pair=>!pair.includes(device.id)));if(source===device.id)setSource(remaining[0].id);if(target===device.id)setTarget(remaining[0].id);changed()}}>Remove {label(device)}</Button>)}</details>
      <div className="inline-actions"><label className="check-field"><input type="checkbox" checked={dhcp} onChange={event=>{setDhcp(event.target.checked);changed()}}/> Enable DHCP on router</label><Button size="small" onClick={simulate}><RouterIcon size={15}/> Simulate address leases</Button></div>
      {leases&&(leases.length?<div className="mini-list">{leases.map(row=><div key={row.name}><strong>{row.name}</strong><Badge>{row.address}</Badge></div>)}</div>:<Empty title="Add a PC to test DHCP"/>)}
    </div>
  </section>
}

