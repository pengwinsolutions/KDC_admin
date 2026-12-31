'use client'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useCallback, useState } from 'react'
import { ChevronDown, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { useResource } from '@/hooks/useResource'
import { cn } from '@/lib/utils'
import { getNavCounts } from '@/services/dashboard.service'
import { useAppStore } from '@/store/app.store'
import { activeHref, hospitalTeam, visibleNav } from './nav'

export function SidebarNav({ collapsed, onNavigate, dark }: { collapsed?: boolean; onNavigate?: () => void; dark?: boolean }) {
  const pathname = usePathname()
  const version = useAppStore((s) => s.dataVersion)
  // Shared with the other bar and reused across page changes; refetched when data changes (version).
  const fetchCounts = useCallback(() => getNavCounts(version), [version])
  const { data: counts } = useResource(fetchCounts, `${pathname}:${version}`)
  const active = activeHref(pathname)
  const groups = visibleNav()
  // A long menu (Super Admin, Admin) folds: only the section of the page you're on is open, plus any you open yourself.
  const folds = !collapsed && groups.length > 3
  const [toggled, setToggled] = useState<Record<string, boolean>>({})
  return (
    <nav aria-label="Primary" className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-2.5 pb-4">
      {groups.map((g) => {
        const open = !folds || (toggled[g.group] ?? g.items.some((i) => i.href === active))
        const waiting = open || !counts ? 0 : g.items.reduce((sum, i) => sum + (i.badge ? counts[i.badge] : 0), 0)
        return (
        <div key={g.group} className={folds ? 'mt-1' : 'mt-3 first:mt-1'}>
          {folds ? (
            <button type="button" aria-expanded={open} onClick={() => setToggled((t) => ({ ...t, [g.group]: !open }))} className={cn('flex h-9 w-full items-center gap-2 rounded-[11px] px-2.5 text-left text-body-sm font-semibold transition-colors', dark ? 'text-white hover:bg-white/[0.06]' : 'text-ink-800 hover:bg-ink-50')}>
              <span className="truncate">{g.group}</span>
              {waiting ? <span className={cn('tnum ml-auto grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-micro font-bold', dark ? 'bg-critical-500 text-white' : 'bg-ink-50 text-ink-500')}>{waiting}<span className="sr-only"> waiting</span></span> : null}
              <ChevronDown className={cn('size-4 shrink-0 text-ink-400 transition-transform', !waiting && 'ml-auto', !open && '-rotate-90')} />
            </button>
          ) : !collapsed ? <div className={cn('px-2.5 pb-1.5 text-[10.5px] font-bold tracking-[0.1em] uppercase', dark ? 'text-ink-400/80' : 'text-ink-300')}>{g.group}</div> : <div className={cn('mx-3 mb-1.5 h-px', dark ? 'bg-white/10' : 'bg-ink-50')} />}
          {open ? <ul className="space-y-px">
            {g.items.map((item) => {
              const isActive = item.href === active
              const n = item.badge && counts ? counts[item.badge] : 0
              return (
                <li key={item.href}>
                  <Link href={item.href} onClick={onNavigate} title={collapsed ? item.label : undefined} aria-current={isActive ? 'page' : undefined} className={cn(
                      'relative flex h-9 items-center gap-2.5 rounded-[11px] px-2.5 text-body-sm font-medium transition-all',
                      collapsed && 'justify-center px-0',
                      dark
                        ? isActive
                          ? item.gold
                            ? 'bg-gold-400/20 text-gold-200 ring-1 ring-gold-300/30'
                            : 'bg-linear-to-r from-brand-600 to-brand-500 text-white shadow-cta'
                          : 'text-ink-300 hover:bg-white/[0.06] hover:text-white'
                        : isActive
                          ? item.gold
                            ? 'bg-gold-100 text-gold-700'
                            : 'bg-brand-50 text-brand-700'
                          : 'text-ink-500 hover:bg-ink-50 hover:text-ink-800',
                    )}>
                    <item.icon className={cn('size-[17px] shrink-0', item.gold && (dark ? 'text-gold-300' : 'text-gold-600'), dark && !isActive && !item.gold && 'text-ink-400')} />
                    {!collapsed ? <span className="truncate">{item.label}</span> : null}
                    {n ? (
                      collapsed ? (
                        <span className={cn('absolute top-1 right-2 size-1.5 rounded-full', dark ? 'bg-critical-500' : 'bg-brand-600')} />
                      ) : (
                        <span className={cn('tnum ml-auto grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-micro font-bold', dark ? (isActive ? 'bg-white/25 text-white' : 'bg-critical-500 text-white') : 'bg-ink-50 text-ink-500')}>{n}</span>
                      )
                    ) : null}
                  </Link>
                </li>
              )
            })}
          </ul> : null}
        </div>
        )
      })}
    </nav>
  )
}

export function Logo({ collapsed }: { collapsed?: boolean }) {
  return collapsed ? <Image src="/brand/kdc-mark.png" alt="KDC+" width={40} height={16} className="h-auto w-9" style={{ height: 'auto' }} priority /> : <Image src="/brand/kdc-wordmark.png" alt="KDC+" width={72} height={20} style={{ width: 72, height: 'auto' }} priority />
}

export function Sidebar() {
  const collapsed = useAppStore((s) => s.sidebarCollapsed)
  const toggle = useAppStore((s) => s.toggleSidebar)
  const hospital = visibleNav()[0]?.group === 'Hospital'
  return (
    <aside className={cn('sidebar-dark sticky top-0 hidden h-dvh shrink-0 flex-col transition-[width] lg:flex', collapsed ? 'w-[72px]' : 'w-[248px]')}>
      <div className={cn('flex h-16 shrink-0 items-center', collapsed ? 'justify-center' : 'gap-2.5 px-4')}>
        <span className={cn('grid shrink-0 place-items-center rounded-[12px] bg-white shadow-[0_6px_16px_-6px_rgba(0,0,0,0.5)]', collapsed ? 'h-10 w-12 px-1.5' : 'h-10 px-3')}>
          <Logo collapsed={collapsed} />
        </span>
        {!collapsed ? (
          <span className="min-w-0 leading-tight">
            <span className="block text-[13px] font-bold text-white">{hospital ? 'Hospital panel' : 'Admin console'}</span>
            <span className="block text-[11px] text-ink-400">{hospital ? hospitalTeam() : 'Operations'}</span>
          </span>
        ) : null}
      </div>
      <div className="mx-4 mb-1 h-px bg-white/10" />
      <SidebarNav collapsed={collapsed} dark />
      <button type="button" onClick={toggle} className="flex h-12 shrink-0 items-center justify-center gap-2 border-t border-white/10 text-caption font-medium text-ink-400 transition-colors hover:text-white">
        {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
        {!collapsed ? 'Collapse' : <span className="sr-only">Expand sidebar</span>}
      </button>
    </aside>
  )
}
