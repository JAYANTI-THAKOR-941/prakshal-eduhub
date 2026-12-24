import { motion, useReducedMotion } from 'framer-motion'

const topics = [
  { key: 'hardware', match: /hardware|motherboard|desktop support/i, alt: 'Computer motherboard on a workbench' },
  { key: 'networking', match: /network|ccna|routing/i, alt: 'Ethernet connections on a network switch' },
  { key: 'security', match: /cyber|security|forensic/i, alt: 'Defensive security workstation' },
  { key: 'cloud', match: /cloud|aws|azure|devops/i, alt: 'Server cabinets in a data center' },
  { key: 'ai', match: /\bai\b|artificial intelligence|machine learning/i, alt: 'Microprocessor with patterned circuitry' },
  { key: 'data', match: /data|analytics|excel/i, alt: 'Tablet with data visualizations' },
]
export function CourseArt({ subject, eager = false, informative = false }: { subject: string; eager?: boolean; informative?: boolean }) {
  const topic = topics.find(item => item.match.test(subject)) || { key: 'programming', alt: 'Laptop and notebook on a programming desk' }
  const reduced = useReducedMotion()
  return <div className={'course-art art-' + topic.key}>
    <motion.img src={'/aurora/' + topic.key + '-400.webp'} srcSet={`/aurora/${topic.key}-400.webp 400w, /aurora/${topic.key}-800.webp 800w`}
      sizes="(max-width: 560px) 86vw, (max-width: 1000px) 45vw, 34vw" alt={informative ? topic.alt : ''}
      loading={eager ? 'eager' : 'lazy'} decoding="async" initial={reduced ? false : { opacity: .45, scale: 1.025 }}
      animate={{ opacity: 1, scale: 1 }} whileHover={reduced ? undefined : { scale: 1.05 }} transition={{ duration: .35 }}/>
  </div>
}
