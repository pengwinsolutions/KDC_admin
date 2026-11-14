'use client'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useCallback } from 'react'
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { useResource } from '@/hooks/useResource'
import { cn } from '@/lib/utils'
import { getNavCounts } from '@/services/dashboard.service'
import { useAppStore } from '@/store/app.store'
import { activeHref, visibleNav } from './nav'

export function SidebarNav({ collapsed, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const pathname = usePathname()
  const version = useAppStore((s) => s.dataVersion)
  const fetchCounts = useCallback(() => getNavCounts(), [])
  const { data: counts } = useResource(fetchCounts, `${pathname}:${version}`)
  const active = activeHref(pathname)
  return (
    <nav aria-label="Primary" className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-2.5 pb-4">
      {visibleNav().map((g) => (
        <div key={g.group} className="mt-3 first:mt-1">
          {!collapsed ? <div className="px-2.5 pb-1 text-micro font-semibold tracking-wide text-ink-300 uppercase">{g.group}</div> : <div className="mx-3 mb-1.5 h-px bg-ink-50" />}
          <ul className="space-y-px">
            {g.items.map((item) => {
              const isActive = item.href === active
              const n = item.badge && counts ? counts[item.badge] : 0
              return (
                <li key={item.href}>
                  <Link href={item.href} onClick={onNavigate} title={collapsed ? item.label : undefined} aria-current={isActive ? 'page' : undefined} className={cn('relative flex h-8.5 items-center gap-2.5 rounded-[10px] px-2.5 text-body-sm font-medium transition-colors', collapsed && 'justify-center px-0', isActive ? (item.gold ? 'bg-gold-100 text-gold-700' : 'bg-brand-50 text-brand-700') : 'text-ink-500 hover:bg-ink-50 hover:text-ink-800')}>
                    <item.icon className={cn('size-[17px] shrink-0', item.gold && 'text-gold-600')} />
                    {!collapsed ? <span className="truncate">{item.label}</span> : null}
                    {n ? (
                      collapsed ? (
                        <span className="absolute top-1 right-2 size-1.5 rounded-full bg-brand-600" />
                      ) : (
                        <span className="tnum ml-auto rounded-chip bg-ink-50 px-1.5 text-micro font-semibold text-ink-500">{n}</span>
                      )
                    ) : null}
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

export function Logo({ collapsed }: { collapsed?: boolean }) {
  return collapsed ? <Image src="/brand/kdc-mark.png" alt="KDC+" width={40} height={16} className="h-auto w-10" priority /> : <Image src="/brand/kdc-wordmark.png" alt="KDC+" width={88} height={24} style={{ width: 88, height: 'auto' }} priority />
}

export function Sidebar() {
  const collapsed = useAppStore((s) => s.sidebarCollapsed)
  const toggle = useAppStore((s) => s.toggleSidebar)
  return (
    <aside className={cn('sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-ink-50 bg-white transition-[width] lg:flex', collapsed ? 'w-[68px]' : 'w-[232px]')}>
      <div className={cn('flex h-14 shrink-0 items-center', collapsed ? 'justify-center' : 'justify-between gap-2 pr-2 pl-5')}>
        <div className="flex items-baseline gap-2">
          <Logo collapsed={collapsed} />
          {!collapsed ? <span className="text-caption font-medium text-ink-400">Admin</span> : null}
        </div>
      </div>
      <SidebarNav collapsed={collapsed} />
      <button type="button" onClick={toggle} className="flex h-11 shrink-0 items-center justify-center gap-2 border-t border-ink-50 text-caption font-medium text-ink-400 hover:text-ink-700">
        {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
        {!collapsed ? 'Collapse' : <span className="sr-only">Expand sidebar</span>}
      </button>
    </aside>
  )
}
