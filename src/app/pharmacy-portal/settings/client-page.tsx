'use client'
import { useSearchRecord } from '@/lib/static-route'
import { StoreSettingsScreen } from '@/features/pharmacy-portal/settings/StoreSettingsScreen'
import { SETTINGS_TABS, type SettingsTab } from '@/features/pharmacy-portal/settings/tabs'

export function ClientPage() {
  const raw = useSearchRecord().tab
  const tab = (Array.isArray(raw) ? raw[0] : raw) as SettingsTab | undefined
  return <StoreSettingsScreen initialTab={tab && SETTINGS_TABS.includes(tab) ? tab : undefined} />
}
