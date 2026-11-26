import { LabsNav } from '@/features/labs/shared'

/** Labs: Operations, Partner labs, Tests, Field agents and Analytics, as tabs. */
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <LabsNav />
      {children}
    </>
  )
}
