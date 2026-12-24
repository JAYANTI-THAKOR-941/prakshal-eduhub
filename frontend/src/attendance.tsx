import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { useReducedMotion } from 'framer-motion'
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ArrowDownToLine, CalendarCheck2, ClipboardCheck, FileUp } from 'lucide-react'
import { toast } from 'sonner'
import { api, canTeach, download, fmt, isoToday, queryClient, searchParams, shortDate, type Page, type Row } from './api'
import { BatchSelect } from './batch-select'
import { Pager } from './records'
import { useSession } from './session'
import { Badge, Button, Busy, Empty, Failure, Modal, PageTitle, Skeleton, useMediaQuery } from './ui'

const statuses = ['present', 'absent', 'late', 'leave'] as const
const abbreviations = { present: 'P', absent: 'A', late: 'L', leave: 'LV' }
type Mark = typeof statuses[number]
type CalendarDay = { day: string; sunday: boolean; status?: 'holiday' | 'cancelled'; note?: string }
type AttendancePage = Page & { percentage: number | null; counts: Record<Mark, number>; threshold: number }
type Register = {
  students: { _id: string; name: string; code: string }[]
  marks: { student: string; day: string; status: Mark; note?: string }[]
  days: CalendarDay[]
  total: number
  limit: number
}
const refresh = () => {
  queryClient.invalidateQueries({ queryKey: ['attendance'] })
  queryClient.invalidateQueries({ queryKey: ['dashboard'] })
}
const weekOf = (value: string) => {
  const monday = new Date(value + 'T00:00:00Z')
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7)
  const from = monday.toISOString().slice(0, 10)
  monday.setUTCDate(monday.getUTCDate() + 6)
  return { from, to: monday.toISOString().slice(0, 10) }
}

export function Attendance() {
  const { user } = useSession()
  const compact = useMediaQuery('(max-width: 570px)')
  const editable = canTeach(user.role)
  const [params, setParams] = useSearchParams()
  const [batch, setBatch] = useState(params.get('batch') || '')
  const [course, setCourse] = useState('')
  const [period, setPeriod] = useState('month')
  const [date, setDate] = useState(params.get('day') || isoToday())
  const [page, setPage] = useState(1)
  const [view, setView] = useState('register')
  const [marking, setMarking] = useState<string | null>(editable && params.has('mark') ? date : null)
  const [importing, setImporting] = useState(false)
  const student = params.get('student') || ''
  const range = date ? period === 'day' ? { day: date } : period === 'week' ? weekOf(date) : { month: date.slice(0, 7) } : {}
  const filter = searchParams({ batch, course: batch ? '' : course, student, ...range })
  const grid = Boolean(batch && view === 'register')
  const summary = useQuery({
    queryKey: ['attendance', 'marks', filter, grid ? 1 : page],
    queryFn: () => api<AttendancePage>('/attendance?' + filter + '&page=' + (grid ? 1 : page) + '&limit=' + (grid ? 1 : 20)),
  })
  const register = useQuery({
    queryKey: ['attendance', 'register', filter, page],
    queryFn: () => api<Register>('/attendance/register/' + batch + '?' + filter + '&page=' + page),
    enabled: grid,
  })
  const courses = useQuery({ queryKey: ['attendance-courses'], queryFn: () => api<Page>('/records/courses?limit=100'), enabled: !batch })
  const exportFile = (format: string) => download('/reports/attendance?' + filter + '&format=' + format, 'attendance.' + format)
    .catch(error => toast.error(error.message))
  const data = summary.data
  return <>
    <PageTitle title="Attendance">
      <Button variant="outline" onClick={() => exportFile('xlsx')}><ArrowDownToLine size={16}/> Excel</Button>
      <Button variant="outline" onClick={() => exportFile('pdf')}><ArrowDownToLine size={16}/> PDF</Button>
      {editable && <>
        <Button variant="outline" onClick={() => setImporting(true)}><FileUp size={16}/> Import marks</Button>
        <Button onClick={() => setMarking(date && date <= isoToday() ? date : isoToday())}><CalendarCheck2 size={17}/> Mark attendance</Button>
      </>}
    </PageTitle>
    <div className="report-filters panel">
      <BatchSelect value={batch} onChange={value => { setBatch(value); setPage(1) }} all/>
      {!batch && <label>Course<select value={course} onChange={event => { setCourse(event.target.value); setPage(1) }}>
        <option value="">All courses</option>{courses.data?.items.map(row => <option key={row._id} value={row._id}>{row.title}</option>)}
      </select></label>}
      <label>Period<select value={period} onChange={event => { setPeriod(event.target.value); setPage(1) }}>
        <option value="day">Day</option><option value="week">Week</option><option value="month">Month</option>
      </select></label>
      {period === 'month'
        ? <label>Month<input type="month" value={date.slice(0, 7)} onChange={event => { if (event.target.value) { setDate(event.target.value + '-01'); setPage(1) } }}/></label>
        : <label>{period === 'week' ? 'Week of' : 'Attendance date'}<input type="date" value={date} onChange={event => { if (event.target.value) { setDate(event.target.value); setPage(1) } }}/></label>}
      {batch && <label>View<select value={view} onChange={event => { setView(event.target.value); setPage(1) }}>
        <option value="register">Register</option><option value="list">Recorded marks</option>
      </select></label>}
    </div>
    {data && <>
      <div className="metrics-grid">{[['Attendance', data.percentage === null ? '—' : data.percentage + '%'],
        ...statuses.map(status => [status, fmt(data.counts[status] || 0)])].map(([label, value]) =>
        <div className="panel metric" key={label}><span className="metric-label">{label}</span><strong>{value}</strong></div>)}</div>
      {user.role === 'student' && data.percentage !== null && data.percentage < data.threshold &&
        <p className="error-box">Your attendance for this period is below the branch threshold of {data.threshold}%.</p>}
      {data.total > 0 && <AttendanceBreakdown counts={data.counts}/>}
    </>}
    {grid ? <section className="panel" aria-label="Batch attendance register">
      {register.error ? <Failure error={register.error} retry={register.refetch}/> : register.isLoading ? <Skeleton/> :
        register.data && <RegisterTable data={register.data} editable={editable} onDay={setMarking}/>}
      {register.data && <Pager page={page} total={register.data.total} limit={register.data.limit} onPage={setPage}/>}
    </section> : <section className="panel" aria-label="Recorded attendance">
      {summary.error ? <Failure error={summary.error} retry={summary.refetch}/> : summary.isLoading ? <Skeleton/> :
        data?.items.length ? compact ? <ul className="record-mobile-list">{data.items.map(row => <li key={row._id}>
          <div className="record-mobile-header"><strong>{row.student?.name}</strong><Badge>{row.status}</Badge></div>
          <dl><div><dt>Batch</dt><dd>{row.batch?.title}</dd></div><div><dt>Date</dt><dd>{shortDate(row.day)}</dd></div>
            {row.note&&<div><dt>Note</dt><dd>{row.note}</dd></div>}
          </dl>
        </li>)}</ul> : <div className="table-wrap"><table>
          <thead><tr>{['Student', 'Batch', 'Date', 'Status', 'Note'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{data.items.map(row => <tr key={row._id}><td>{row.student?.name} <small>{row.student?.code}</small></td>
            <td>{row.batch?.title}</td><td>{shortDate(row.day)}</td><td><Badge>{row.status}</Badge></td><td>{row.note || '—'}</td></tr>)}</tbody>
        </table></div> : <Empty title="No attendance recorded for this period"/>}
      {data && <Pager page={page} total={data.total} limit={data.limit} onPage={setPage}/>}
    </section>}
    <Modal open={marking !== null} onClose={() => {
      setMarking(null)
      if (params.has('mark')) { const next = new URLSearchParams(params); next.delete('mark'); setParams(next, { replace: true }) }
    }} title="Batch attendance" wide>
      {marking !== null && <MarkAttendance initialBatch={batch} initialDate={marking}/>}
    </Modal>
    <Modal open={importing} onClose={() => setImporting(false)} title="Import attendance"
      description="Upload an Excel workbook or Google Sheets CSV export. Use code, day and status headers, plus an optional note. Enter dates as YYYY-MM-DD." wide>
      {importing && <AttendanceImport initialBatch={batch}/>}
    </Modal>
  </>
}

function AttendanceBreakdown({ counts }: { counts: AttendancePage['counts'] }) {
  const [open,setOpen]=useState(false)
  const reduced=useReducedMotion()
  const values=statuses.map((status,index)=>({
    name:status.charAt(0).toUpperCase()+status.slice(1), marks:counts[status]||0, color:['#226d44','#b54b3d','#ae7b1a','#57829c'][index],
  }))
  return <details className="panel attendance-breakdown" onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary>Attendance breakdown</summary>
    {open&&<div className="chart-area"><ResponsiveContainer width="100%" height="100%">
      <BarChart data={values} aria-label="Recorded attendance by status">
        <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fontSize:12}}/>
        <YAxis allowDecimals={false} axisLine={false} tickLine={false} width={42} tick={{fontSize:11}}/>
        <Tooltip formatter={value=>[value,'Marks']}/>
        <Bar dataKey="marks" maxBarSize={65} radius={[7,7,0,0]} isAnimationActive={!reduced} animationDuration={360}>
          {values.map(item=><Cell key={item.name} fill={item.color}/>)}
        </Bar>
      </BarChart>
    </ResponsiveContainer></div>}
  </details>
}

function RegisterTable({ data, editable, onDay }: { data: Register; editable: boolean; onDay: (day: string) => void }) {
  const marks = new Map(data.marks.map(row => [row.student + '/' + row.day, row]))
  return <>
    <div className="attendance-legend">P Present · A Absent · L Late · LV Leave · — Unmarked</div>
    <div className="table-wrap" tabIndex={0} aria-label="Scrollable attendance register"><table className="attendance-grid">
      <thead><tr><th scope="col">Student</th>{data.days.map(({ day, sunday, status, note }) =>
        <th scope="col" key={day} className={status || sunday ? 'non-teaching-day' : undefined} title={note}>
          {editable ? <button className="cell-button" onClick={() => onDay(day)} aria-label={'Open attendance for ' + shortDate(day)}>{day.slice(8)}</button> : day.slice(8)}
          {(status || sunday) && <small>{status || 'Sun'}</small>}
        </th>)}</tr></thead>
      <tbody>{data.students.map(student => <tr key={student._id}><th scope="row">{student.name}<small>{student.code}</small></th>
        {data.days.map(({ day, sunday, status }) => {
          const mark = marks.get(student._id + '/' + day)
          return <td key={day} className={status || sunday ? 'non-teaching-day' : undefined}>
            {mark ? <span className={'mark-chip mark-' + mark.status} title={mark.note || mark.status}>
              <span aria-hidden="true">{abbreviations[mark.status]}</span><span className="sr-only">{mark.status}</span>
            </span> : <span aria-label={status || (sunday ? 'Sunday, unmarked' : 'Unmarked')}>—</span>}
          </td>
        })}
      </tr>)}</tbody>
    </table></div>
    {!data.students.length && <Empty title="No students in this register"/>}
  </>
}

function MarkAttendance({ initialBatch, initialDate }: { initialBatch: string; initialDate: string }) {
  const [batch, setBatch] = useState(initialBatch)
  const [day, setDay] = useState(initialDate)
  return <div className="dialog-body stacked">
    <div className="form-grid"><BatchSelect value={batch} onChange={setBatch}/>
      <label>Attendance date<input type="date" value={day} onChange={event => setDay(event.target.value)}/></label>
    </div>
    {batch && day ? <DailyRegister key={batch + '/' + day} batch={batch} day={day}/> : <Empty title="Choose a batch and date"/>}
  </div>
}

function DailyRegister({ batch, day }: { batch: string; day: string }) {
  const [edits, setEdits] = useState<Record<string, { status: string; note: string }>>({})
  const [busy, setBusy] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [calendarEdit, setCalendarEdit] = useState<{ status: string; note: string }>()
  const key = '/attendance/register/' + batch
  const query = useQuery({ queryKey: ['attendance', 'roster', batch, day], queryFn: () => api<Row[]>('/attendance/roster/' + batch + '?day=' + day) })
  const calendar = useQuery({ queryKey: ['attendance', 'day', batch, day], queryFn: () => api<Register>(key + '?day=' + day + '&limit=1') })
  const history = useQuery({
    queryKey: ['attendance', 'history', batch, day],
    queryFn: () => api<Page>('/attendance/history/' + batch + '?day=' + day), enabled: showHistory,
  })
  const info = calendar.data?.days[0]
  const current = calendarEdit || { status: info?.status || 'class', note: info?.note || '' }
  const rows = query.data || []
  const save = async (calendarStatus: boolean) => {
    setBusy(true)
    try {
      if (calendarStatus) {
        await api(key + '/day', 'PUT', { day, ...current })
        setCalendarEdit(undefined)
      } else {
        const changed = Object.entries(edits).filter(([, mark]) => mark.status).map(([student, mark]) => ({ student, ...mark }))
        for (let start = 0; start < changed.length; start += 1000) {
          await api('/attendance/roster/' + batch, 'PUT', { day, rows: changed.slice(start, start + 1000) })
        }
        setEdits({})
      }
      toast.success(calendarStatus ? 'Class status saved.' : 'Attendance saved.')
    } catch (error) {
      toast.error((error as Error).message)
    } finally {
      refresh()
      setBusy(false)
    }
  }
  if (query.error || calendar.error) return <Failure error={query.error || calendar.error}/>
  if (query.isLoading || calendar.isLoading) return <Skeleton/>
  return <>
    <div className="form-grid">
      <label>Class status<select value={current.status} disabled={busy} onChange={event => setCalendarEdit({ ...current, status: event.target.value })}>
        <option value="class">{info?.sunday ? 'Class · Sunday' : 'Class'}</option><option value="holiday">Holiday</option><option value="cancelled">Cancelled</option>
      </select></label>
      {current.status !== 'class' && <label>Calendar note<input maxLength={300} value={current.note} disabled={busy} onChange={event => setCalendarEdit({ ...current, note: event.target.value })}/></label>}
    </div>
    {calendarEdit && <Button variant="outline" disabled={busy} onClick={() => save(true)}>Save class status</Button>}
    {info?.status ? <Empty title={info.status === 'holiday' ? 'Holiday' : 'Class cancelled'} detail={info.note}/>
      : day > isoToday() ? <Empty title="Attendance opens on the class date"/>
      : rows.length ? <>
        <Button variant="outline" disabled={busy} onClick={() => setEdits(Object.fromEntries(rows.map(row => [row._id, {
          status: 'present', note: edits[row._id]?.note ?? row.note,
        }])))}>Mark everyone present</Button>
        <div className="table-wrap import-preview"><table><thead><tr><th scope="col">Student</th><th scope="col">Status</th><th scope="col">Note</th></tr></thead>
          <tbody>{rows.map(row => {
            const mark = edits[row._id] || { status: row.status, note: row.note }
            return <tr key={row._id}><th scope="row">{row.name}</th>
              <td><select aria-label={'Status for ' + row.name} disabled={busy} value={mark.status} onChange={event => setEdits({ ...edits, [row._id]: { ...mark, status: event.target.value } })}>
                {!row.status && <option value="">Unmarked</option>}{statuses.map(status => <option key={status} value={status}>{status}</option>)}
              </select></td>
              <td><input aria-label={'Note for ' + row.name} disabled={busy} maxLength={300} value={mark.note} onChange={event => setEdits({ ...edits, [row._id]: { ...mark, note: event.target.value } })}/></td>
            </tr>
          })}</tbody></table></div>
        <Button disabled={busy || !Object.values(edits).some(row => row.status)} onClick={() => save(false)}>{busy ? <Busy/> : <ClipboardCheck size={16}/>} Save attendance</Button>
      </> : <Empty title="No students on this date"/>}
    <Button variant="ghost" aria-expanded={showHistory} onClick={() => setShowHistory(!showHistory)}>Correction history</Button>
    {showHistory && (history.error ? <Failure error={history.error}/> : history.isLoading ? <Skeleton rows={2}/> :
      history.data?.items.length ? <div className="mini-list">{history.data.items.map(row => <div key={row._id}><span>
        <strong>{row.actor?.name || 'Staff'} · {row.action === 'attendance.saved' ? (row.detail.after?.length || 0) + ' marks saved' : 'Class status updated'}</strong>
        <small>{new Date(row.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</small>
        {row.action === 'attendance.saved' && row.detail.after?.map((mark: { student: string; status: string }) => {
          const before = row.detail.before?.find((previous: { student: string }) => previous.student === mark.student)
          return <small key={mark.student}>{rows.find(student => student._id === mark.student)?.name || 'Student'} · {before?.status || 'Unmarked'} → {mark.status}</small>
        })}
      </span></div>)}</div> : <Empty title="No recorded changes for this day"/>)}
  </>
}

type ImportPreview = { ready: number; rows: { row: number; code: string; day: string; status: string; error?: string }[] }
type ImportResult = { imported: number; errors: { row: number; error: string }[] }
function AttendanceImport({ initialBatch }: { initialBatch: string }) {
  const [batch, setBatch] = useState(initialBatch)
  const [preview, setPreview] = useState<ImportPreview>()
  const [result, setResult] = useState<ImportResult>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()
  const reset = () => { setPreview(undefined); setResult(undefined); setError(undefined) }
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    form.set('preview', String(!preview))
    setBusy(true)
    setError(undefined)
    try {
      const route = '/attendance/import/' + batch
      if (preview) {
        setResult(await api<ImportResult>(route, 'POST', form))
        refresh()
      } else setPreview(await api<ImportPreview>(route, 'POST', form))
    } catch (error) {
      setError(error)
    } finally {
      setBusy(false)
    }
  }
  return <form className="dialog-body stacked" onSubmit={submit}>
    <fieldset disabled={busy} className="stacked attendance-import-fields">
      <BatchSelect value={batch} onChange={value => { setBatch(value); reset() }}/>
      <label>Attendance spreadsheet<input name="file" type="file" accept=".csv,.xlsx" required onChange={reset}/></label>
    </fieldset>
    {Boolean(error) && <Failure error={error}/>}
    {result ? <div aria-live="polite"><p>{result.imported} marks imported.</p>
      {result.errors.map(row => <p key={row.row}>Row {row.row} · {row.error}</p>)}
    </div> : <>
      {preview && <><p>{preview.ready} rows ready to import.</p>
        <div className="table-wrap import-preview"><table>
          <thead><tr>{['Row', 'Student code', 'Date', 'Status', 'Validation'].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{preview.rows.map(row => <tr key={row.row}><td>{row.row}</td><td>{row.code}</td><td>{row.day}</td><td>{row.status}</td><td>{row.error || 'Ready'}</td></tr>)}</tbody>
        </table></div></>}
      <Button disabled={!batch || busy || preview?.ready === 0}>{busy ? <Busy/> : <FileUp size={16}/>}
        {preview ? 'Import ' + preview.ready + ' marks' : 'Preview import'}
      </Button>
    </>}
  </form>
}
