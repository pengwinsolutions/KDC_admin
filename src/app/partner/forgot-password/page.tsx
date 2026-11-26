import type { Metadata } from 'next'
import { ForgotPasswordScreen } from '@/features/auth/ForgotPasswordScreen'

export const metadata: Metadata = { title: { absolute: 'Reset password · KDC+ Partner portal' } }

export default function PartnerForgotPasswordPage() {
  return <ForgotPasswordScreen portal="pharmacy" />
}
