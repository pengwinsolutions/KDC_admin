'use client'
import { useState } from 'react'
import { Copy, Eye, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { errorText } from '@/lib/api/errors'
import { revealOrderPatientContact } from '@/services/pharmacy.service'
import { can } from '@/store/session.store'

/**
 * KDC+ operations: the order's patient mobile, masked by the server ('98•••••001'), with a Reveal
 * button that fetches the full number (each reveal is audited). An unmasked number is just a tel: link.
 */
export function PatientMobileReveal({ code, mobile }: { code: string; mobile?: string | null }) {
  const [shown, setShown] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const masked = Boolean(mobile?.includes('•'))
  const full = shown ?? (masked ? null : mobile)

  async function reveal() {
    setBusy(true)
    try {
      const r = await revealOrderPatientContact(code)
      if (r.mobile) setShown(r.mobile)
      else toast.error('No mobile on file')
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  if (!mobile) return <>—</>
  if (full)
    return (
      <span className="inline-flex flex-wrap items-center gap-1.5">
        <a href={`tel:+91${full}`} className="tnum font-semibold text-brand-700 hover:underline">+91 {full}</a>
        <button type="button" onClick={() => void navigator.clipboard?.writeText(full).then(() => toast.success('Copied'), () => toast.error('Couldn’t copy'))} aria-label="Copy the mobile" title="Copy" className="grid size-7 place-items-center rounded-full text-ink-400 hover:bg-ink-50 hover:text-ink-700">
          <Copy className="size-3.5" />
        </button>
        {shown ? <span className="text-caption text-ink-400">Recorded in the audit log</span> : null}
      </span>
    )
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className="tnum">{mobile}</span>
      {can('pharmacy.view') ? (
        <button type="button" onClick={() => void reveal()} disabled={busy} title="Reveal (recorded in the audit log)" className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-caption font-semibold text-brand-700 hover:bg-brand-50 disabled:opacity-50">
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Eye className="size-3.5" />}Reveal
        </button>
      ) : null}
    </span>
  )
}
