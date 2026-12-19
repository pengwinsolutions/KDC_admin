'use client'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { ChevronDown, KeyRound, Laptop, LogOut, Menu } from 'lucide-react'
import type { ComponentType, ReactNode } from 'react'
import { toast } from 'sonner'
import { Avatar } from '@/components/data/primitives'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { useSessionHydrated } from '@/hooks/useHydrated'
import { LIVE } from '@/lib/api/config'
import { signOutLive } from '@/lib/api/session'
import { cn } from '@/lib/utils'
import { LOGIN, loginUrl } from '@/lib/portal'
import { HOME, kindOf, useSessionStore, type Session } from '@/store/session.store'
import { ChangePasswordDialog, ForcedPasswordChange, SessionsDialog } from './account-dialogs'
import { WrongPortal } from './wrong-portal'
import { NoAccess } from './no-access'
import { GlobalOverlays } from './overlays'
import { Logo } from './sidebar'

export interface PortalNavItem {
  href: string
  label: string
  icon: ComponentType<{ className?: string }>
  /** Pharmacy portal: only the store's owner may open it. */
  ownerOnly?: boolean
  /** Pharmacy portal: needs this portal permission (owners have them all). */
  permission?: string
}

export interface PortalConfig {
  kind: 'pharmacy' | 'patient'
  /** Shown next to the logo. */
  label: string
  nav: { group: string; items: PortalNavItem[] }[]
  /** On phones and tablets: the app's bottom tabs. */
  tabs?: PortalNavItem[]
  /** A line under the account name in the menu (the store, the mobile number). */
  subtitle?: (s: Session) => string | undefined
  /** Pharmacy portal: the signed-in person's permissions for `permission` items; null while they load. */
  permissions?: readonly string[] | null
  /** Shown in the header just before the account menu (the Partner portal's notifications bell). */
  headerExtra?: ReactNode
  /** The menu's sign-out wording, and a question to confirm it first (the patient portal: "Log out of KDC+?"). */
  signOut?: { label: string; confirm?: { title: string; body: string } }
  /** Dark navy sidebar, as in the Admin console (the Partner portal). */
  dark?: boolean
}

const allowed = (item: PortalNavItem, s: Session | null, permissions: readonly string[] | null | undefined) => {
  const owner = s?.pharmacyRole === 'owner'
  if (item.ownerOnly && !owner) return false
  return !item.permission || owner || Boolean(permissions?.includes(item.permission))
}

/** The nav item a path belongs to: the longest href that prefixes it (the portal's home only matches itself). */
function activeItem(config: PortalConfig, pathname: string) {
  const home = HOME[config.kind]
  return config.nav
    .flatMap((g) => g.items.map((i) => ({ ...i, group: g.group })))
    .filter((i) => pathname === i.href || (i.href !== home && pathname.startsWith(i.href + '/')))
    .sort((a, b) => b.href.length - a.href.length)[0]
}

function PortalNav({ config, onNavigate, dark }: { config: PortalConfig; onNavigate?: () => void; dark?: boolean }) {
  const pathname = usePathname()
  const session = useSessionStore((s) => s.session)
  const active = activeItem(config, pathname)?.href
  const groups = config.nav.map((g) => ({ ...g, items: g.items.filter((i) => allowed(i, session, config.permissions)) })).filter((g) => g.items.length)
  return (
    <nav aria-label="Primary" className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-2.5 pb-4">
      {groups.map((g) => (
        <div key={g.group} className="mt-3 first:mt-1">
          <div className={cn('px-2.5 pb-1.5 text-[10.5px] font-bold tracking-[0.1em] uppercase', dark ? 'text-ink-400/80' : 'text-ink-300')}>{g.group}</div>
          <ul className="space-y-px">
            {g.items.map((item) => {
              const isActive = item.href === active
              return (
                <li key={item.href}>
                  <Link href={item.href} onClick={onNavigate} aria-current={isActive ? 'page' : undefined} className={cn('flex h-9 items-center gap-2.5 rounded-[11px] px-2.5 text-body-sm font-medium transition-all', dark ? (isActive ? 'bg-linear-to-r from-brand-600 to-brand-500 text-white shadow-cta' : 'text-ink-300 hover:bg-white/[0.06] hover:text-white') : isActive ? 'bg-brand-50 text-brand-700' : 'text-ink-500 hover:bg-ink-50 hover:text-ink-800')}>
                    <item.icon className={cn('size-[17px] shrink-0', dark && !isActive && 'text-ink-400')} />
                    <span className="truncate">{item.label}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </nav>
  )
}

function PortalTabs({ tabs, kind }: { tabs: PortalNavItem[]; kind: PortalConfig['kind'] }) {
  const pathname = usePathname()
  const active = activeItem({ kind, label: '', nav: [{ group: '', items: tabs }] }, pathname)?.href
  return (
    <nav aria-label="Tabs" className="fixed inset-x-0 bottom-0 z-30 flex border-t border-ink-50 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden print:hidden">
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} aria-current={t.href === active ? 'page' : undefined} className={cn('flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600', t.href === active ? 'text-brand-600' : 'text-ink-400')}>
          <t.icon className="size-5" />
          <span className="max-w-full truncate">{t.label}</span>
        </Link>
      ))}
    </nav>
  )
}

function PortalTopbar({ config }: { config: PortalConfig }) {
  const router = useRouter()
  const pathname = usePathname()
  const session = useSessionStore((s) => s.session)
  const signOut = useSessionStore((s) => s.signOut)
  const [open, setOpen] = useState(false)
  const [dialog, setDialog] = useState<'password' | 'sessions' | null>(null)
  const [confirmingSignOut, setConfirmingSignOut] = useState(false)
  const current = activeItem(config, pathname)
  const subtitle = session ? config.subtitle?.(session) : undefined
  const pharmacy = config.kind === 'pharmacy' ? session?.pharmacy : undefined

  async function handleSignOut() {
    if (LIVE) await signOutLive(config.kind)
    else signOut()
    toast.success('Signed out')
    router.replace(LOGIN[config.kind])
  }

  return (
    <header className={cn('sticky top-0 z-30 flex shrink-0 items-center gap-2 px-3 print:hidden lg:px-6', config.dark ? 'h-16 border-b border-ink-100/60 bg-white/80 backdrop-blur-xl' : 'h-14 border-b border-ink-50 bg-white/95 backdrop-blur')}>
      <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu" onClick={() => setOpen(true)}>
        <Menu />
      </Button>
      {pharmacy ? (
        <div className="flex min-w-0 shrink items-center gap-2 border-r border-ink-50 pr-3" aria-label="Your pharmacy">
          <span className="max-w-[45vw] truncate text-body-sm font-semibold text-ink-800 sm:max-w-64">{pharmacy.name}</span>
          <span className={cn('shrink-0 rounded-chip px-1.5 py-0.5 text-micro font-semibold', session?.pharmacyRole === 'owner' ? 'bg-vital-50 text-vital-700' : 'bg-ink-50 text-ink-600')}>{session?.pharmacyRole === 'owner' ? 'Owner' : 'Staff'}</span>
        </div>
      ) : null}
      <div className="hidden min-w-0 flex-1 truncate text-caption text-ink-400 sm:block">
        {current ? (
          <>
            {current.group} <span className="text-ink-200">/</span> <span className="font-medium text-ink-700">{current.label}</span>
          </>
        ) : null}
      </div>
      {config.headerExtra ? <div className="ml-auto flex shrink-0 items-center">{config.headerExtra}</div> : null}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" className="gap-2 px-1.5" aria-label={`Account menu: ${session?.name ?? ''}, ${session?.role ?? ''}`}>
            {/* A patient without a name yet is shown by their number: no initials to make of that. */}
            <Avatar name={session?.name && !session.name.startsWith('+') ? session.name : (session?.role ?? 'KDC+')} size="sm" />
            <span className="max-w-24 truncate text-micro text-ink-500 sm:hidden">{session?.role}</span>
            <span className="hidden text-left sm:block">
              <span className="block max-w-40 truncate text-caption font-medium text-ink-800">{session?.name}</span>
              <span className="block max-w-40 truncate text-micro text-ink-400">{session?.role}</span>
            </span>
            <ChevronDown className="hidden text-ink-300 sm:block" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuLabel className="max-w-64">
            <span className="block truncate font-medium text-ink-800">{session?.name}</span>
            <span className="block truncate">{session?.role}{subtitle ? ` · ${subtitle}` : ''}</span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {LIVE && config.kind === 'pharmacy' ? (
            <>
              <DropdownMenuItem onSelect={() => setDialog('password')}>
                <KeyRound />
                Change password
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setDialog('sessions')}>
                <Laptop />
                My sessions
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          ) : null}
          <DropdownMenuItem destructive onSelect={() => (config.signOut?.confirm ? setConfirmingSignOut(true) : void handleSignOut())}>
            <LogOut />
            {config.signOut?.label ?? 'Sign out'}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {config.signOut?.confirm ? (
        <Dialog open={confirmingSignOut} onOpenChange={setConfirmingSignOut}>
          <DialogContent title={config.signOut.confirm.title}>
            <DialogBody className="text-body-sm text-ink-600">{config.signOut.confirm.body}</DialogBody>
            <DialogFooter>
              <Button variant="secondary" onClick={() => setConfirmingSignOut(false)}>Cancel</Button>
              <Button variant="destructive" onClick={() => void handleSignOut()}>
                <LogOut />
                {config.signOut.label}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
      <Dialog open={dialog !== null} onOpenChange={(o) => !o && setDialog(null)}>
        {dialog === 'password' ? <ChangePasswordDialog email={session?.email} onDone={() => setDialog(null)} /> : dialog === 'sessions' ? <SessionsDialog onDone={() => setDialog(null)} /> : null}
      </Dialog>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent title={<Logo />} description={config.label} side="left" className="[&>div:nth-of-type(2)]:flex [&>div:nth-of-type(2)]:flex-col [&>div:nth-of-type(2)]:p-0">
          <PortalNav config={config} onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
    </header>
  )
}

/** The forced change-password step; once changed, the portal opens as usual (this tab keeps its session). */
export function MustChangePassword({ session, kind }: { session: Session; kind: PortalConfig['kind'] | 'admin' }) {
  const router = useRouter()
  const signOut = useSessionStore((s) => s.signOut)
  const changed = () => {
    const { accessToken } = useSessionStore.getState()
    useSessionStore.getState().signIn({ ...session, mustChangePassword: false }, accessToken ?? undefined)
  }
  const leave = async () => {
    if (LIVE) await signOutLive(kind)
    else signOut()
    router.replace(LOGIN[kind])
  }
  return <ForcedPasswordChange email={session.email} name={session.name} audience={kind} onChanged={changed} onSignOut={() => void leave()} />
}

/**
 * The frame of the Partner and patient portals: the admin shell's look with its
 * own navigation. Only that portal's session gets in: signed out, to this
 * portal's sign-in page (the proxy usually did that already); another portal's
 * account sees a "this page is for…" screen, never this shell.
 */
export function PortalShell({ config, children }: { config: PortalConfig; children: ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const hydrated = useSessionHydrated()
  const session = useSessionStore((s) => s.session)
  const offline = useSessionStore((s) => s.offline)
  const mine = Boolean(session) && kindOf(session) === config.kind

  useEffect(() => {
    if (hydrated && !session) router.replace(loginUrl(config.kind, pathname + window.location.search)) // keep the page's filters
  }, [hydrated, session, router, pathname, config.kind])

  if (LIVE && !hydrated && offline) {
    return (
      <div className="grid h-dvh place-items-center p-6 text-center" role="alert">
        <div>
          <p className="font-medium text-ink-700">Can’t reach the KDC+ server</p>
          <p className="mt-1 text-body-sm text-ink-500">You’re still signed in. Trying again every few seconds…</p>
        </div>
      </div>
    )
  }

  if (hydrated && session && !mine) return <WrongPortal portal={config.kind} session={session} />

  // A password KDC+ set (a login it created or reset): changed first; the server refuses everything else until then.
  if (hydrated && session && mine && session.mustChangePassword) return <MustChangePassword session={session} kind={config.kind} />

  if (!hydrated || !session || !mine) {
    return (
      <div className="grid h-dvh place-items-center" aria-busy>
        <Skeleton className="h-3 w-40" />
      </div>
    )
  }

  const page = activeItem(config, pathname)
  // A call fills the screen, as in the app.
  const tabs = pathname.endsWith('/call') ? undefined : config.tabs
  // An employee's permissions are still loading (first time only): wait rather than flash "no access".
  const waiting = config.permissions === null && session.pharmacyRole !== 'owner'
  const blocked = !waiting && page && !allowed(page, session, config.permissions)

  return (
    <div className="flex min-h-dvh">
      {config.dark ? (
        <aside className="sidebar-dark sticky top-0 hidden h-dvh w-[248px] shrink-0 flex-col print:hidden lg:flex">
          <div className="flex h-16 shrink-0 items-center gap-2.5 px-4">
            <span className="grid h-10 shrink-0 place-items-center rounded-[12px] bg-white px-3 shadow-[0_6px_16px_-6px_rgba(0,0,0,0.5)]"><Logo /></span>
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-[13px] font-bold text-white">{config.label}</span>
              <span className="block text-[11px] text-ink-400">Partner portal</span>
            </span>
          </div>
          <div className="mx-4 mb-1 h-px bg-white/10" />
          <PortalNav config={config} dark />
        </aside>
      ) : (
        <aside className="sticky top-0 hidden h-dvh w-[232px] shrink-0 flex-col border-r border-ink-50 bg-white print:hidden lg:flex">
          <div className="flex h-14 shrink-0 items-baseline gap-2 pt-5 pl-5">
            <Logo />
            <span className="text-caption font-medium text-ink-400">{config.label}</span>
          </div>
          <PortalNav config={config} />
        </aside>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <PortalTopbar config={config} />
        {/* The Partner portal is a work tool and uses the full width, like the Admin console; the patient portal keeps a reading width. */}
        <main className={cn('w-full min-w-0 flex-1 p-3 sm:p-4 lg:p-6 print:p-0', config.kind === 'patient' && 'mx-auto max-w-[1400px]', tabs?.length && 'pb-24 sm:pb-24')}>
          {waiting ? (
            <div className="space-y-3" aria-busy>
              <Skeleton className="h-8 w-48" />
              <Skeleton className="h-40 w-full" />
            </div>
          ) : blocked ? (
            <NoAccess what={page.label} home={HOME[config.kind]} hint={page.ownerOnly ? 'Only the store’s owner can open this page.' : 'Your account doesn’t include this. Ask the store’s owner to give you access.'} />
          ) : (
            children
          )}
        </main>
      </div>
      {tabs?.length ? <PortalTabs tabs={tabs} kind={config.kind} /> : null}
      <GlobalOverlays />
    </div>
  )
}
