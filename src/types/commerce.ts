export type ActiveStatus = 'active' | 'inactive'

export interface Pharmacy {
  id: string
  name: string
  city: string
  locality: string
  licence: string
  gstin: string
  phone: string
  rating: number
  coverageKm: number
  commissionPct: number
  status: ActiveStatus
}

export type OrderStatus = 'placed' | 'confirmed' | 'packed' | 'out_for_delivery' | 'delivered' | 'cancelled' | 'returned'

export interface OrderLine {
  medicineId: string
  name: string
  qty: number
  price: number
}

export interface PharmacyOrder {
  id: string
  patientId: string
  patientName: string
  pharmacyId: string
  pharmacyName: string
  lines: OrderLine[]
  itemCount: number
  subtotal: number
  memberSaving: number
  delivery: number
  total: number
  status: OrderStatus
  rxRequired: boolean
  rxVerified: boolean
  placedAt: string
  address: string
  rider?: string
  cancelReason?: string
}

export type MedicineStatus = 'active' | 'discontinued'

export interface Medicine {
  id: string
  name: string
  generic: string
  brand: string
  pack: string
  mrp: number
  price: number
  rx: boolean
  stock: number
  category: string
  status: MedicineStatus
}

export interface Lab {
  id: string
  name: string
  city: string
  locality: string
  nabl: string
  nablExpiry: string
  rating: number
  reviews: number
  homeCollection: boolean
  phone: string
  commissionPct: number
  tests: number
  status: ActiveStatus
}

export type LabTestStatus = 'active' | 'inactive'

export interface LabTest {
  id: string
  name: string
  short: string
  category: string
  parameters: number
  price: number
  mrp: number
  fasting: string
  reportIn: string
  homeCollection: boolean
  description: string
  status: LabTestStatus
}

export type BookingStatus = 'scheduled' | 'sample_collected' | 'processing' | 'report_ready' | 'cancelled'

export interface LabBooking {
  id: string
  patientId: string
  patientName: string
  testId: string
  testName: string
  labId: string
  labName: string
  method: 'Home Collection' | 'Walk-in'
  slotAt: string
  price: number
  memberSaving: number
  status: BookingStatus
  technician?: string
  cancelReason?: string
}
