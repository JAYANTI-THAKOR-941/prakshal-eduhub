import { motion, useReducedMotion } from 'framer-motion'

const newTopics = [
  { key: 'python', match: /python/i, alt: 'Debugging duck on a Python developer’s desk' },
  { key: 'django', match: /django|back.end/i, alt: 'Developer working on a server application' },
  { key: 'web', match: /web|frontend|design/i, alt: 'Website prototype on a desktop display' },
  { key: 'generative', match: /generative|genai/i, alt: 'Generated wave visualization on a laptop' },
]
const topics = [
  ...newTopics,
  { key: 'campus', match: /career|internship|foundations|\bCCC\b/i, alt: 'Sunlit computer lab with desktop workstations' },
  { key: 'hardware', match: /hardware|motherboard|desktop support/i, alt: 'Computer motherboard on a workbench' },
  { key: 'networking', match: /network|ccna|routing/i, alt: 'Ethernet connections on a network switch' },
  { key: 'security', match: /cyber|security|forensic/i, alt: 'Defensive security workstation' },
  { key: 'cloud', match: /cloud|aws|azure|devops|server|mcsa/i, alt: 'Server cabinets in a data center' },
  { key: 'ai', match: /\bai\b|artificial intelligence|machine learning/i, alt: 'Microprocessor with patterned circuitry' },
  { key: 'data', match: /data|analytics|excel|sql|power bi/i, alt: 'Tablet with data visualizations' },
]
export function CourseArt({ subject, eager = false, informative = false }: { subject: string; eager?: boolean; informative?: boolean }) {
  const topic = topics.find(item => item.match.test(subject)) || { key: 'programming', alt: 'Laptop and notebook on a programming desk' }
  const widths = topic.key==='campus'?[640,1280]:[400,800]
  const folder = newTopics.some(item=>item.key===topic.key)?'/swiss/':'/aurora/'
  const source = (size:number) => folder+topic.key+'-'+size+'.webp'
  const reduced = useReducedMotion()
  return <div className={'course-art art-' + topic.key}>
    <motion.img src={source(widths[0])} srcSet={widths.map(size=>source(size)+' '+size+'w').join(', ')}
      sizes="(max-width: 560px) 86vw, (max-width: 1000px) 45vw, 34vw" alt={informative ? topic.alt : ''}
      loading={eager ? 'eager' : 'lazy'} decoding="async" initial={reduced ? false : { clipPath:'inset(0 100% 0 0)' }}
      whileInView={{ clipPath:'inset(0 0% 0 0)', scale: 1 }} viewport={{once:true}} whileHover={reduced ? undefined : { scale: 1.05 }} transition={{ duration: .35 }}/>
  </div>
}
