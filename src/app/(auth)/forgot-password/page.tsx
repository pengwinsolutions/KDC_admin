import type { Metadata } from 'next'
import { ForgotPasswordScreen } from '@/features/auth/ForgotPasswordScreen'

export const metadata: Metadata = { title: { absolute: 'Reset password · KDC+ Admin' } }

export default function ForgotPasswordPage() {
  return <ForgotPasswordScreen portal="admin" />
}
