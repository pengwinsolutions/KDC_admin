'use client'
import { StoreSettingsScreen } from './StoreForm'
import { useHouseStore } from './StoreLayout'

export function StoreSettingsPage() {
  const { store, reload } = useHouseStore()
  return <StoreSettingsScreen store={store} onSaved={reload} />
}
