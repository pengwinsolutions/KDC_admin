'use client'
import { useRef, useState } from 'react'
import { ImagePlus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { errorText } from '@/lib/api/errors'
import { toDataUrl, toJpeg } from '@/lib/picture'

/** Picks one picture. The value is what an <img> shows: the saved picture's address, a data: URL once a new one is picked, or ''. */
export function ImageField({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const pick = async (file: File | undefined) => {
    if (!file) return
    setBusy(true)
    try {
      onChange(await toDataUrl(await toJpeg(file)))
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex items-center gap-3">
      <span className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-tile bg-ink-50 text-ink-300 ring-1 ring-ink-100 ring-inset">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {value ? <img src={value} alt="Selected picture" className="size-full object-contain" /> : <ImagePlus className="size-6" />}
      </span>
      <Button id={id} variant="secondary" disabled={busy} onClick={() => input.current?.click()}>
        <ImagePlus />
        {busy ? 'Reading…' : value ? 'Change picture' : 'Add picture'}
      </Button>
      {value ? (
        <Button variant="secondary" disabled={busy} onClick={() => onChange('')}>
          <Trash2 />
          Remove
        </Button>
      ) : null}
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          void pick(e.target.files?.[0])
          e.target.value = ''
        }}
      />
    </div>
  )
}
