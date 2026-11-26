import type { Metadata, Viewport } from 'next'
import { Inter, Manrope } from 'next/font/google'
import { Toaster } from 'sonner'
import { TopProgress } from '@/components/layout/top-progress'
import './globals.css'

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' })
const manrope = Manrope({ subsets: ['latin'], variable: '--font-manrope', display: 'swap' })

export const metadata: Metadata = {
  title: { default: 'KDC+ Admin', template: '%s · KDC+ Admin' },
  description: 'Operations console for the KDC+ telehealth platform.',
  icons: { icon: '/brand/kdc-mark.png' },
  robots: { index: false, follow: false },
}

export const viewport: Viewport = { themeColor: '#0068C8' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={`${inter.variable} ${manrope.variable}`}>
      <body>
        <TopProgress />
        {children}
        <Toaster position="bottom-right" richColors closeButton toastOptions={{ style: { borderRadius: 14, fontFamily: 'var(--font-sans)' } }} />
      </body>
    </html>
  )
}
