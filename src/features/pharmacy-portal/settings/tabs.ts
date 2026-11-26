/** Store settings tabs (shared by the page, a server component, and the screen). */
export const SETTINGS_TABS = ['profile', 'hours', 'holidays', 'area'] as const
export type SettingsTab = (typeof SETTINGS_TABS)[number]
