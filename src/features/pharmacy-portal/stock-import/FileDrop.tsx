'use client'
import { useRef, useState } from 'react'
import { FileSpreadsheet, Upload } from 'lucide-react'
import { cn } from '@/lib/utils'

/** A drop zone for one .xlsx or .csv file (click to browse, or drag it in). */
export function FileDrop({ onFile, busy, hint }: { onFile: (file: File) => void; busy?: boolean; hint?: string }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const take = (files: FileList | null) => {
    const f = files?.[0]
    if (f) onFile(f)
  }
  return (
    <div
      role="button"
      tabIndex={0}
      aria-disabled={busy}
      onClick={() => !busy && input.current?.click()}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && !busy && (e.preventDefault(), input.current?.click())}
      onDragOver={(e) => (e.preventDefault(), setOver(true))}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        if (!busy) take(e.dataTransfer.files)
      }}
      className={cn('flex cursor-pointer flex-col items-center justify-center gap-2 rounded-[14px] border-2 border-dashed px-6 py-10 text-center transition-colors', over ? 'border-brand-500 bg-brand-50' : 'border-ink-100 bg-ink-50/40 hover:border-brand-300', busy && 'cursor-wait opacity-60')}
    >
      <span className="grid size-11 place-items-center rounded-full bg-white text-brand-600 shadow-tile">{busy ? <FileSpreadsheet className="size-5 animate-pulse" /> : <Upload className="size-5" />}</span>
      <div className="text-body-sm font-semibold text-ink-800">{busy ? 'Reading the file…' : 'Drop the .xlsx file here, or click to choose'}</div>
      <div className="text-caption text-ink-400">{hint ?? 'Excel (.xlsx) or CSV, first sheet with a header row.'}</div>
      <input
        ref={input}
        type="file"
        accept=".xlsx,.xls,.csv,.tsv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
        className="hidden"
        onChange={(e) => {
          take(e.target.files)
          e.target.value = ''
        }}
      />
    </div>
  )
}
