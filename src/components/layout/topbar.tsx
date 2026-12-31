'use client'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { Bell, ChevronDown, LogOut, Menu, Search, Settings, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { Avatar } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { useResource } from '@/hooks/useResource'
import { getNavCounts } from '@/services/dashboard.service'
import { useAppStore } from '@/store/app.store'
import { can, pharmacyTeamOnly, useSessionStore } from '@/store/session.store'
import { LIVE } from '@/lib/api/config'
import { signOutLive } from '@/lib/api/session'
import { forgetReference } from '@/services/live/reference.service'
import { ALL_NAV, activeHref, mayOpen } from './nav'
import { Logo, SidebarNav } from './sidebar'

export function Topbar() {
  const router = useRouter()
  const pathname = usePathname()
  const session = useSessionStore((s) => s.session)
  const signOut = useSessionStore((s) => s.signOut)
  const version = useAppStore((s) => s.dataVersion)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [jump, setJump] = useState(false)
  // Shared with the other bar and reused across page changes; refetched when data changes (version).
  const fetchCounts = useCallback(() => getNavCounts(version), [version])
  const { data: counts } = useResource(fetchCounts, `${pathname}:${version}`)
  const mayManageAdmins = can('admin_users.view') && !pharmacyTeamOnly()
  const current = ALL_NAV.find((n) => n.href === activeHref(pathname))

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setJump(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  async function handleSignOut() {
    if (LIVE) {
      await signOutLive('admin')
      forgetReference()
    } else signOut()
    toast.success('Signed out')
    router.replace('/login')
  }

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-2 border-b border-ink-100/60 bg-white/80 px-3 backdrop-blur-xl lg:px-6">
      <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu" onClick={() => setMobileOpen(true)}>
        <Menu />
      </Button>
      <div className="min-w-0 flex-1">
        <div className="truncate text-caption text-ink-400">
          {current ? (
            <>
              {current.group} <span className="text-ink-200">/</span> <span className="font-medium text-ink-700">{current.label}</span>
            </>
          ) : null}
        </div>
      </div>
      <Button variant="secondary" size="sm" className="hidden w-60 justify-start rounded-full bg-ink-50/70 text-ink-400 shadow-none ring-1 ring-ink-100 hover:bg-white sm:inline-flex" onClick={() => setJump(true)}>
        <Search />
        Search modules…
        <kbd className="ml-auto rounded-md bg-white px-1.5 text-micro text-ink-400 ring-1 ring-ink-100">⌘K</kbd>
      </Button>
      <Button variant="ghost" size="icon" className="relative" aria-label={`Notifications, ${counts?.notifications ?? 0} unread`} asChild>
        <Link href="/notifications">
          <Bell />
          {counts?.notifications ? <span className="tnum absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-chip bg-brand-600 px-1 text-[10px] font-semibold text-white">{counts.notifications}</span> : null}
        </Link>
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" className="gap-2 px-1.5" aria-label="Account menu">
            <Avatar name={session?.name ?? 'Admin'} size="sm" />
            <span className="hidden text-left md:block">
              <span className="block max-w-32 truncate text-caption font-medium text-ink-800">{session?.name}</span>
              <span className="block max-w-32 truncate text-micro text-ink-400">{session?.role}</span>
            </span>
            <ChevronDown className="hidden text-ink-300 md:block" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuLabel className="max-w-64">
            <span className="block truncate font-medium text-ink-800">{session?.name}</span>
            <span className="block truncate">{session?.role} · KDC+ Admin console</span>
            <span className="block truncate text-ink-400">{session?.email}</span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {mayManageAdmins ? (
            <DropdownMenuItem onSelect={() => router.push('/admin-users')}>
              <ShieldCheck />
              Admin users & roles
            </DropdownMenuItem>
          ) : null}
          {can('settings.view') ? (
            <DropdownMenuItem onSelect={() => router.push('/settings')}>
              <Settings />
              System settings
            </DropdownMenuItem>
          ) : null}
          {mayManageAdmins || can('settings.view') ? <DropdownMenuSeparator /> : null}
          <DropdownMenuItem destructive onSelect={handleSignOut}>
            <LogOut />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent title={<Logo />} side="left" className="[&>div:nth-of-type(2)]:p-0 [&>div:nth-of-type(2)]:flex [&>div:nth-of-type(2)]:flex-col">
          <SidebarNav onNavigate={() => setMobileOpen(false)} />
        </SheetContent>
      </Sheet>

      <Dialog open={jump} onOpenChange={setJump}>
        <JumpDialog onDone={() => setJump(false)} />
      </Dialog>
    </header>
  )
}

function JumpDialog({ onDone }: { onDone: () => void }) {
  const router = useRouter()
  const [q, setQ] = useState('')
  const results = ALL_NAV.filter((n) => mayOpen(n) && `${n.group} ${n.label}`.toLowerCase().includes(q.toLowerCase()))
  const go = (href: string) => {
    router.push(href)
    onDone()
  }
  return (
    <DialogContent title="Jump to a module" className="top-[20%] max-w-md translate-y-0 [animation:none]">
      <DialogBody className="pb-5">
        <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type a module name…" aria-label="Module name" onKeyDown={(e) => e.key === 'Enter' && results[0] && go(results[0].href)} />
        <ul className="scrollbar-thin mt-2 max-h-80 overflow-y-auto">
          {results.map((n) => (
            <li key={n.href}>
              <button type="button" onClick={() => go(n.href)} className="flex w-full items-center gap-2.5 rounded-[10px] px-2 py-2 text-left text-body-sm text-ink-700 hover:bg-brand-50">
                <n.icon className="size-4 text-ink-400" />
                {n.label}
                <span className="ml-auto text-caption text-ink-300">{n.group}</span>
              </button>
            </li>
          ))}
          {results.length === 0 ? <li className="px-2 py-3 text-body-sm text-ink-400">No module matches.</li> : null}
        </ul>
      </DialogBody>
    </DialogContent>
  )
}
