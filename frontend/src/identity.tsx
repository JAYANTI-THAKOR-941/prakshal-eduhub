import { motion, useReducedMotion } from 'framer-motion'

export function Brand({compact=false}:{compact?:boolean}) {
  const custom = import.meta.env.VITE_BRAND_LOGO
  return custom ? <img className="workspace-logo" src={custom} alt="Prakshal IT Academy"/> :
    <span className="wordmark"><img src="/swiss/mark.svg" alt="Prakshal IT Academy" width="39" height="39"/>
      {!compact && <span>Prakshal <b>EduHub</b></span>}
    </span>
}

export function Poster({login=false}:{login?:boolean}) {
  const reduce = useReducedMotion()
  return <div className={login?'poster auth-poster':'poster campus-poster'} aria-hidden>
    <svg className="graph-paper" width="100%" height="100%">
      <defs><pattern id="grid-lines" width="78" height="78" patternUnits="userSpaceOnUse">
        <path d="M78 0H0V78" fill="none" stroke="currentColor" strokeOpacity=".18"/>
      </pattern></defs>
      <rect width="100%" height="100%" fill="url(#grid-lines)"/>
    </svg>
    <motion.div className="sun" initial={reduce?false:{scale:.8}} animate={{scale:1}} transition={{type:'spring',damping:21,stiffness:115}}/>
    {login && <>
      <div className="poster-copy">Learn.<br/>Practice.<br/><span>Achieve.</span></div>
      <svg viewBox="0 0 100 100" className="sunburst" fill="none" stroke="currentColor" strokeWidth="5">
        {Array.from({length:12},(_,i)=><path key={i} d="M50 1V99" transform={'rotate('+15*i+' 50 50)'}/>)}
      </svg>
    </>}
    <motion.img src={login?'/swiss/students.webp':'/swiss/architecture.webp'} alt="" fetchPriority="high"
      initial={reduce?false:{clipPath:'inset(0 100% 0 0)'}} animate={{clipPath:'inset(0 0% 0 0)'}}
      transition={{duration:.65,ease:[.25,.9,.3,1]}}/>
    <span className="register-cross"/><span className="register-cross"/>
  </div>
}
