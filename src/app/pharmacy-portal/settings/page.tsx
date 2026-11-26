import type { Metadata } from 'next'
import { StoreSettingsScreen } from '@/features/pharmacy-portal/settings/StoreSettingsScreen'
import { SETTINGS_TABS, type SettingsTab } from '@/features/pharmacy-portal/settings/tabs'

export const metadata: Metadata = { title: 'Store settings' }

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = (await searchParams).tab
  const tab = (Array.isArray(raw) ? raw[0] : raw) as SettingsTab | undefined
  return <StoreSettingsScreen initialTab={tab && SETTINGS_TABS.includes(tab) ? tab : undefined} />
}
