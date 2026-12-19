import { BLUEPRINT_PLAN_CONFIG, BLUEPRINT_PLANS } from './blueprint'
import { generateAppointments, generateApplications, generateConsultations, generateDoctors, generateMembers, generatePatients } from './generators-core'
import { generateBookings, generateLabs, generateLabTests, generateMedicines, generateOrders, generatePharmacies } from './generators-commerce'
import { COMMISSION_RULES, generatePayouts, generateTransactions } from './generators-finance'
import { DEFAULT_SETTINGS, generateAdminUsers, generateArticles, generateAudit, generateBanners, generateBreaches, generateCampaigns, generateFaqs, generatePages, generateNotifications, generateRoles, generateScheduledReports, generateTickets } from './generators-platform'
import type { PlanChange, PlanConfig, Plan, SystemSettings } from '@/types'

export { ADMIN_MODULES } from './generators-platform'
export { MEDICINE_CATEGORIES, TEST_CATEGORIES } from './generators-commerce'
export { CITIES, SPECIALTIES, REVIEWERS, SUPPORT_AGENTS } from './reference'

/** Builds the whole fictional dataset from fixed seeds. Same output every time. */
export function seedDatabase() {
  const patients = generatePatients()
  const doctors = generateDoctors()
  const plans: Plan[] = BLUEPRINT_PLANS.map((p) => ({ ...p }))
  const members = generateMembers(patients, plans)
  const memberIds = new Set(members.filter((m) => m.status === 'active' || m.status === 'expiring').map((m) => m.patientId))
  patients.forEach((p) => (p.isMember = memberIds.has(p.id)))
  const appointments = generateAppointments(doctors, patients, members)
  const consultations = generateConsultations(appointments)
  const medicines = generateMedicines()
  const pharmacies = generatePharmacies()
  const orders = generateOrders(patients, medicines, pharmacies, members)
  const labs = generateLabs()
  const labTests = generateLabTests()
  const bookings = generateBookings(patients, labTests, labs, members)
  const transactions = generateTransactions(appointments, orders, bookings, members)
  const planConfig: PlanConfig = JSON.parse(JSON.stringify(BLUEPRINT_PLAN_CONFIG))
  const settings: SystemSettings = { ...DEFAULT_SETTINGS }
  return {
    patients, doctors, applications: generateApplications(), appointments, consultations, medicines, pharmacies, orders, labs, labTests, bookings, members, plans,
    planHistory: [] as PlanChange[], transactions, commissionRules: COMMISSION_RULES.map((c) => ({ ...c })), payouts: generatePayouts(doctors, appointments),
    notifications: generateNotifications(), campaigns: generateCampaigns(), banners: generateBanners(), articles: generateArticles(), faqs: generateFaqs(), pages: generatePages(), tickets: generateTickets(),
    adminUsers: generateAdminUsers(), roles: generateRoles(), audit: generateAudit(), breaches: generateBreaches(), scheduledReports: generateScheduledReports(), planConfig, settings,
  }
}

export type Database = ReturnType<typeof seedDatabase>
