import Link from 'next/link'
import { Button } from '@/components/ui/button'

/** A page the signed-in person's role can't open: said plainly, with a way back. */
export function NoAccess({ what, home, homeLabel = 'Go to my home page', hint = 'Ask an administrator to add it to your role.' }: { what: string; home?: string; homeLabel?: string; hint?: string }) {
  return (
    <div className="grid min-h-[50vh] place-items-center p-4 text-center" role="alert">
      <div>
        <p className="font-display text-title text-ink-900">You don’t have access to {what}</p>
        <p className="mt-1 text-body-sm text-ink-500">{hint}</p>
        {home ? (
          <Button asChild variant="secondary" className="mt-4">
            <Link href={home}>{homeLabel}</Link>
          </Button>
        ) : null}
      </div>
    </div>
  )
}
