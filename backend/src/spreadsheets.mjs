import { readSheet } from 'read-excel-file/node'
import { parse } from 'csv-parse/sync'
import multer from 'multer'
import { HttpError } from './config.mjs'

export const spreadsheetUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 650_000, files: 1, fields: 4, fieldSize: 256 },
}).single('file')

export async function spreadsheetRows(file, { required, optional, limit }) {
  if (!file || !/\.(xlsx|csv)$/i.test(file.originalname)) {
    throw new HttpError(400, 'Attach a CSV or XLSX file.')
  }
  try {
    const sheet = /\.xlsx$/i.test(file.originalname)
      ? await readSheet(file.buffer)
      : parse(file.buffer, { bom: true, trim: true, relax_column_count: true, max_record_size: 8192, to: limit + 2 })
    const [heading, ...entries] = sheet
    const headers = (heading || []).map(value => String(value ?? '').trim().toLowerCase())
    const allowed = new Set([...required, ...optional])
    if (!entries.length || entries.length > limit || new Set(headers).size !== headers.length ||
      !required.every(key => headers.includes(key)) || !headers.every(key => allowed.has(key))) throw new Error('Invalid spreadsheet.')

    const rows = entries.flatMap((cells, index) => {
      if (cells.slice(headers.length).some(value => String(value ?? '').trim())) throw new Error('Data has no header.')
      if (!cells.some(value => String(value ?? '').trim())) return []
      const values = Object.fromEntries(headers.map((key, column) => {
        const value = cells[column]
        return [key, value instanceof Date ? value.toISOString().slice(0, 10) : String(value ?? '').trim()]
      }))
      return [{ row: index + 2, values }]
    })
    if (!rows.length) throw new Error('Empty spreadsheet.')
    return rows
  } catch {
    throw new HttpError(400, `Use a valid spreadsheet with up to ${limit} rows. Required headers: ${required.join(', ')}. Optional headers: ${optional.join(', ')}.`)
  }
}
