import { useState, type FormEvent } from 'react'
import { FileUp } from 'lucide-react'
import { api } from './api'
import { useSession } from './session'
import { Button, Busy, Failure } from './ui'

type Preview = { ready: number; rows: { row: number; name: string; email: string; error?: string }[] }
type ImportResult = {
  imported: number
  errors: { row: number; error: string }[]
  welcomeEmails: { enabled: boolean; sent: number; unsentRows: number[] }
}

export function AccountImport({ kind, onImported }: { kind: string; onImported: () => void }) {
  const { emailEnabled } = useSession()
  const [file, setFile] = useState<File>()
  const [preview, setPreview] = useState<Preview>()
  const [result, setResult] = useState<ImportResult>()
  const [sendWelcome, setSendWelcome] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!file) return
    const form = new FormData(event.currentTarget)
    form.set('file', file)
    setError(undefined)
    setBusy(true)
    try {
      const path = '/reports/' + kind + '/import'
      if (!preview) {
        form.set('preview', 'true')
        setPreview(await api<Preview>(path, 'POST', form))
      } else {
        form.set('sendWelcome', String(sendWelcome))
        setResult(await api<ImportResult>(path, 'POST', form))
        onImported()
      }
    } catch (error) {
      setError(error)
    } finally {
      setBusy(false)
    }
  }

  return <form className="dialog-body stacked" onSubmit={submit}>
    <label>Account spreadsheet<input type="file" accept=".csv,.xlsx" required disabled={busy} onChange={event => {
      setFile(event.target.files?.[0])
      setPreview(undefined)
      setResult(undefined)
      setError(undefined)
      setSendWelcome(false)
    }}/></label>
    {Boolean(error) && <Failure error={error}/>}
    {result ? <div aria-live="polite">
      <p>{result.imported} accounts imported.</p>
      {result.welcomeEmails.enabled && <p>{result.welcomeEmails.sent} welcome emails sent.</p>}
      {result.welcomeEmails.unsentRows.map(row => <p key={row}>Row {row} · Welcome email failed.</p>)}
      {result.errors.map(row => <p key={row.row}>Row {row.row} · {row.error}</p>)}
    </div> : <>
      {preview && <><p>{preview.ready} of {preview.rows.length} rows are ready. Rows with errors will be skipped.</p>
        <div className="table-wrap import-preview"><table><thead><tr><th scope="col">Row</th><th scope="col">Name</th><th scope="col">Email</th><th scope="col">Validation</th></tr></thead>
          <tbody>{preview.rows.map(row => <tr key={row.row}><td>{row.row}</td><td>{row.name}</td><td>{row.email}</td><td>{row.error || 'Ready'}</td></tr>)}</tbody>
        </table></div>
        {preview.ready > 0 && <>
          {emailEnabled && <label className="checkbox-field"><input type="checkbox" checked={sendWelcome} onChange={event => setSendWelcome(event.target.checked)}/> Send welcome emails with unique temporary passwords</label>}
          {!sendWelcome && <label>Temporary password for imported accounts<input type="password" name="password" minLength={12} required autoComplete="new-password"/></label>}
        </>}
      </>}
      <Button disabled={busy || preview?.ready === 0}>{busy ? <Busy/> : <FileUp size={16}/>}
        {preview ? 'Import ' + preview.ready + (preview.ready === 1 ? ' account' : ' accounts') : 'Preview import'}
      </Button>
    </>}
  </form>
}
