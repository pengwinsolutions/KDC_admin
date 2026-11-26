import Link from 'next/link'
import { Button } from '@/components/ui/button'

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <p className="tnum font-display text-title-xl text-ink-900">404</p>
        <p className="mt-1 text-ink-500">This page doesn’t exist.</p>
        <Button asChild className="mt-4">
          <Link href="/">Back to my home page</Link>
        </Button>
      </div>
    </main>
  )
}
