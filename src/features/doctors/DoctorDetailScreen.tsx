'use client'
import { DoctorProfile } from './DoctorProfile'

export function DoctorDetailScreen({ id }: { id: string }) {
  return <DoctorProfile id={id} />
}
