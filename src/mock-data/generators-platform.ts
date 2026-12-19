import type { AdminNotification, AdminUser, Article, AuditEntry, Banner, Breach, Campaign, CmsPage, Faq, Role, ScheduledReport, SupportTicket, SystemSettings, TicketMessage } from '@/types'
import { BLUEPRINT_DOCTORS, BLUEPRINT_PATIENTS } from './blueprint'
import { FIRST_FEMALE, FIRST_MALE, LAST_NAMES, REVIEWERS, SUPPORT_AGENTS } from './reference'
import { at, mobile, rng } from './random'

export const ADMIN_MODULES = ['Dashboard','Patients','Doctors','Verification','Appointments','Consultations','Pharmacy','Labs','Membership','Payments','Commissions','Payouts','Reports','Notifications','Content','Support','Admin users','Settings']

const TOPICS = ['Appointments', 'Payments & Refunds', 'Video Consultation', 'Pharmacy', 'Diagnostics', 'Account & Privacy', 'Payments & Payouts', 'Verification']
const SUBJECTS: Record<string, string[]> = {
  Appointments: ['Unable to reschedule appointment', 'Doctor did not join on time', 'Wrong slot shown after booking'],
  'Payments & Refunds': ['Refund not received after cancellation', 'Charged twice for one consultation', 'Failed payment still debited'],
  'Video Consultation': ['Video call dropped mid-consultation', 'No audio during consultation', 'Waiting room stuck on connecting'],
  Pharmacy: ['Order delayed beyond promised time', 'Wrong medicine delivered', 'Prescription rejected without reason'],
  Diagnostics: ['Technician did not arrive for home collection', 'Report not uploaded after 48 hours', 'Wrong patient name on report'],
  'Account & Privacy': ['Cannot add family member', 'Request to delete my account', 'Mobile number change'],
  'Payments & Payouts': ['Payout not credited this cycle', 'TDS certificate for last quarter', 'Bank details update'],
  Verification: ['Registration renewal upload failing', 'Verification pending for over a week', 'Clinic details need correction'],
}

export function generateTickets(total = 240): SupportTicket[] {
  const r = rng(1414)
  const pinned: SupportTicket = {
    id: 'KDC-ST-4471', subject: 'Video call dropped mid-consultation', requesterType: 'Doctor', requesterName: 'Dr. Arjun Mehta', category: 'Video Consultation', priority: 'High', status: 'in_progress', assignee: 'Nithya Raman',
    createdAt: at(1, 16, 22), updatedAt: at(0, 10, 5),
    thread: [
      { id: 'm1', from: 'requester', name: 'Dr. Arjun Mehta', at: at(1, 16, 22), text: 'The video call with patient KDC-AP-88307 disconnected twice and would not reconnect. The consultation had to be completed over a phone call.' },
      { id: 'm2', from: 'support', name: 'Nithya · KDC+ Support', at: at(1, 17, 1), text: 'Thank you for reporting this, Dr. Mehta. We can see two failed reconnect attempts on that session. Our engineering team is reviewing the call logs now.' },
      { id: 'm3', from: 'support', name: 'Nithya · KDC+ Support', at: at(0, 10, 5), text: 'The issue was traced to a relay server in the South region. A fix has been deployed. The consultation fee for KDC-AP-88307 has been credited in full to your October settlement.' },
    ],
  }
  const rest = Array.from({ length: total - 1 }, (_, i): SupportTicket => {
    const category = r.pick(TOPICS)
    const isDoctor = category === 'Payments & Payouts' || category === 'Verification' || (category === 'Video Consultation' && r.chance(0.3))
    const requesterName = isDoctor ? r.pick(BLUEPRINT_DOCTORS).name : r.chance(0.2) ? r.pick(BLUEPRINT_PATIENTS).name : `${r.pick(r.chance(0.5) ? FIRST_MALE : FIRST_FEMALE)} ${r.pick(LAST_NAMES)}`
    const day = Math.floor(Math.pow(r.next(), 1.4) * 60)
    const status: SupportTicket['status'] = day < 3 ? r.weighted([['open', 50], ['in_progress', 34], ['waiting', 16]] as const) : day < 10 ? r.weighted([['open', 12], ['in_progress', 22], ['waiting', 16], ['resolved', 50]] as const) : r.weighted([['resolved', 56], ['closed', 44]] as const)
    const assignee = status === 'open' && r.chance(0.7) ? undefined : r.pick(SUPPORT_AGENTS)
    const createdAt = at(day, r.int(8, 21), r.int(0, 59))
    const thread: TicketMessage[] = [{ id: 'm1', from: 'requester', name: requesterName, at: createdAt, text: `Hello, I need help with this: ${r.pick(SUBJECTS[category]).toLowerCase()}. Please look into it at the earliest.` }]
    if (status !== 'open' && assignee) thread.push({ id: 'm2', from: 'support', name: `${assignee.split(' ')[0]} · KDC+ Support`, at: at(Math.max(day - 1, 0), r.int(9, 20), r.int(0, 59)), text: 'Thank you for writing in. We are checking this with the team and will update you shortly.' })
    return {
      id: `KDC-ST-${3400 + i}`, subject: r.pick(SUBJECTS[category]), requesterType: isDoctor ? 'Doctor' : 'Patient', requesterName, category,
      priority: r.weighted([['Low', 22], ['Medium', 48], ['High', 22], ['Urgent', 8]] as const), status, assignee, createdAt, updatedAt: thread[thread.length - 1].at, thread,
    }
  })
  return [pinned, ...rest].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export function generateNotifications(): AdminNotification[] {
  const r = rng(1515)
  const templates: Omit<AdminNotification, 'id' | 'at' | 'unread'>[] = [
    { category: 'Verification', title: 'New doctor application', body: 'A new application has been submitted for review.', href: '/doctors/verification' },
    { category: 'Verification', title: 'Verification SLA breached', body: 'An application has passed its 48-hour review window.', href: '/doctors/verification' },
    { category: 'Payments', title: 'Payout failed', body: 'Beneficiary account validation failed for a doctor payout.', href: '/finance/payouts' },
    { category: 'Payments', title: 'Payment gateway latency', body: 'UPI success rate dipped below 94% in the last hour.', href: '/finance/transactions' },
    { category: 'Support', title: 'Urgent ticket opened', body: 'An urgent support ticket is waiting to be assigned.', href: '/support' },
    { category: 'Pharmacy', title: 'Prescription awaiting verification', body: 'A pharmacy order is on hold until the prescription is verified.', href: '/pharmacy' },
    { category: 'Pharmacy', title: 'Medicine out of stock', body: 'Montek LC Tablet is out of stock across partner stores.', href: '/pharmacy/store/inventory' },
    { category: 'Diagnostics', title: 'NABL certificate expiring', body: 'A partner lab’s NABL accreditation expires within 30 days.', href: '/labs' },
    { category: 'System', title: 'Scheduled maintenance', body: 'Video relay maintenance on Sunday, 2:00–3:00 AM IST.' },
  ]
  return Array.from({ length: 64 }, (_, i): AdminNotification => {
    const t = r.pick(templates)
    return { ...t, id: `KDC-NT-${9000 + i}`, at: at(Math.floor(i / 5), r.int(8, 21), r.int(0, 59)), unread: i < 11 }
  })
}

export function generateCampaigns(): Campaign[] {
  const r = rng(1616)
  const ideas = [['Flu season: book a physician', 'Sneezing and fever on the rise. Consult a General Physician from home.'], ['Your full body checkup is due', 'KDC+ Full Body Checkup — Advanced with free physician report review.'], ['KDC+ Plus: 25% off every bill', 'Subscribe to KDC+ Plus for 25% off consultations, medicines and tests.'], ['Diabetes care week', 'HbA1c at home with free doctor review this week.'], ['Medicine refill reminder', 'Reorder your regular medicines in two taps.'], ['New: Psychiatry consultations', 'Private video consultations with verified psychiatrists.'], ['Payout cycle update', 'Weekly payouts now credit by noon on cycle day.']]
  return Array.from({ length: 38 }, (_, i): Campaign => {
    const [title, body] = r.pick(ideas)
    const status: Campaign['status'] = i < 3 ? 'draft' : i < 7 ? 'scheduled' : r.chance(0.92) ? 'sent' : 'cancelled'
    return { id: `KDC-CP-${700 + i}`, title, body, audience: r.pick(['All patients', 'KDC+ Plus subscribers', 'Non-subscribers', 'All doctors', 'Hyderabad patients']), channel: r.pick(['Push', 'SMS', 'Email', 'WhatsApp']), status, scheduledAt: status === 'scheduled' ? at(-r.int(1, 12), 10, 0) : at(i * 3, 10, 0), reached: status === 'sent' ? r.int(1800, 42000) : 0 }
  })
}

export function generateBanners(): Banner[] {
  const r = rng(1717)
  const titles = ['Consult a specialist in 15 minutes', 'KDC+ Plus — save 25% on every bill', 'Full body checkup at home', 'Diabetes care week', 'Free delivery over ₹300', 'Monsoon fever clinic', 'New on KDC+: Psychiatry', 'Refer a friend, earn credits']
  return titles.map((title, i) => ({ id: `KDC-BN-${100 + i}`, title, placement: r.pick(['Home hero', 'Pharmacy top', 'Diagnostics top', 'Membership']), link: '/app/offers', status: r.weighted([['published', 6], ['draft', 2], ['archived', 1]] as const), startsAt: at(r.int(5, 40), 0, 0), endsAt: at(-r.int(5, 40), 0, 0), clicks: r.int(400, 18000) }))
}

export function generateArticles(): Article[] {
  const r = rng(1818)
  const titles = ['Understanding your lipid profile','How to prepare for a fasting blood test','HbA1c: what the number means','Managing blood pressure at home','Thyroid health for women','Vitamin D deficiency in India','When to see a cardiologist','Childhood immunisation schedule','Monsoon infections and prevention','Eating well with Type 2 diabetes','Is telemedicine right for you?','Reading a medicine label','Sleep and heart health','First aid for burns','Antibiotics: finish the course','Managing PCOS through lifestyle','What is NABL accreditation?','Tips for a good video consultation','Caring for ageing parents','Migraine triggers to watch']
  return titles.map((title, i) => ({ id: `KDC-AR-${300 + i}`, title, category: r.pick(['Heart Health', 'Diabetes', 'Women’s Health', 'Preventive Care', 'Using KDC+']), author: r.pick(BLUEPRINT_DOCTORS).name, summary: `${title}, explained by KDC+ clinicians.`, status: r.weighted([['published', 7], ['draft', 2], ['archived', 1]] as const), updatedAt: at(r.int(1, 120), 11, 0), reads: r.int(300, 26000) }))
}

export function generateFaqs(): Faq[] {
  const faqs: [string, string, string][] = [
    ['Appointments', 'How do I reschedule a consultation?', 'Open the appointment and choose Reschedule, up to 2 hours before the slot.'],
    ['Appointments', 'What happens if the doctor does not join?', 'You are refunded in full to the original payment method within 3 days.'],
    ['Payments & Refunds', 'How long do refunds take?', 'Refunds reach the source account within 3 working days.'],
    ['Payments & Refunds', 'Is the ₹49 platform fee refundable?', 'It is refunded when a booking is cancelled by the doctor or by KDC+.'],
    ['Video Consultation', 'My video call dropped. What should I do?', 'Rejoin from the waiting room. Your slot is held for 5 minutes.'],
    ['Video Consultation', 'Can I consult from a laptop?', 'Yes. Any recent browser with camera and microphone access works.'],
    ['Pharmacy', 'Do I need a prescription?', 'Prescription medicines are dispensed only against a valid prescription.'],
    ['Pharmacy', 'Which areas do you deliver to?', 'Delivery coverage depends on the partner pharmacy nearest your address.'],
    ['Diagnostics', 'Are partner labs accredited?', 'All partner labs on KDC+ are NABL accredited.'],
    ['Diagnostics', 'When will I get my report?', 'Most reports are ready within 12 to 24 hours of sample collection.'],
    ['Account & Privacy', 'Can I add family members?', 'Yes, add family members under Profile and book on their behalf.'],
    ['Account & Privacy', 'How is my health data stored?', 'Your records are encrypted and shared only with your treating doctors.'],
    ['KDC+ Plus', 'How does the KDC+ Plus discount work?', 'Your plan discount applies automatically on consultations, medicines and tests.'],
    ['KDC+ Plus', 'Can I cancel my subscription?', 'You can cancel any time. Benefits continue until the end of your paid period.'],
  ]
  return faqs.map(([topic, question, answer], i) => ({ id: `KDC-FQ-${100 + i}`, topic, question, answer, status: i % 11 === 10 ? 'draft' : 'published', updatedAt: at(i * 4 + 2, 12, 0) }))
}

const ALL: Record<string, ('view' | 'edit' | 'approve')[]> = Object.fromEntries(ADMIN_MODULES.map((m) => [m, ['view', 'edit', 'approve']]))
const only = (modules: Record<string, ('view' | 'edit' | 'approve')[]>) => Object.fromEntries(ADMIN_MODULES.map((m) => [m, modules[m] ?? []]))

export function generateRoles(): Role[] {
  return [
    { id: 'super-admin', name: 'Super Admin', description: 'Full access to every module and setting.', system: true, permissions: ALL },
    { id: 'ops-manager', name: 'Operations Manager', description: 'Runs patients, doctors, care and commerce day to day.', permissions: only({ Dashboard: ['view'], Patients: ['view', 'edit'], Doctors: ['view', 'edit'], Verification: ['view', 'edit'], Appointments: ['view', 'edit'], Consultations: ['view', 'edit'], Pharmacy: ['view', 'edit'], Labs: ['view', 'edit'], Reports: ['view'], Support: ['view', 'edit'] }) },
    { id: 'medical-reviewer', name: 'Medical Reviewer', description: 'Verifies doctor credentials and decides applications.', permissions: only({ Dashboard: ['view'], Doctors: ['view'], Verification: ['view', 'edit', 'approve'] }) },
    { id: 'finance', name: 'Finance', description: 'Payments, commissions, payouts and TDS.', permissions: only({ Dashboard: ['view'], Payments: ['view', 'edit', 'approve'], Commissions: ['view', 'edit'], Payouts: ['view', 'edit', 'approve'], Reports: ['view'] }) },
    { id: 'support', name: 'Support Agent', description: 'Handles tickets and reads patient context.', permissions: only({ Patients: ['view'], Appointments: ['view'], Support: ['view', 'edit'], Notifications: ['view'] }) },
    { id: 'content', name: 'Content Editor', description: 'Publishes banners, articles and FAQs.', permissions: only({ Content: ['view', 'edit', 'approve'], Notifications: ['view', 'edit'] }) },
  ]
}

export function generateAdminUsers(): AdminUser[] {
  const r = rng(1919)
  const staff: [string, string][] = [['Anirudh Varma','super-admin'],['Nithya Raman','support'],['Farah Siddiqui','medical-reviewer'],['Vivek Bhargava','medical-reviewer'],['Lakshmi Prabhu','medical-reviewer'],['Tarun Khanna','support'],['Asha Fernandes','support'],['Imtiaz Ali','support'],['Pooja Bhatt','support'],['Rajat Malhotra','ops-manager'],['Sowmya Iyer','ops-manager'],['Harsha Vardhan','ops-manager'],['Geeta Menon','finance'],['Abdul Rahman','finance'],['Ritika Ahuja','finance'],['Nanda Kishore','content'],['Mira D’Souza','content'],['Sameer Gill','super-admin']]
  return staff.map(([name, roleId], i): AdminUser => {
    const status: AdminUser['status'] = i === 16 ? 'invited' : i === 13 ? 'disabled' : 'active'
    return { id: `KDC-AD-${100 + i}`, name, email: `${name.toLowerCase().replace(/[^a-z]+/g, '.')}@kdcplus.in`, mobile: mobile(r), roleId, status, twoFactor: r.chance(0.7), lastLoginAt: status === 'active' ? at(r.int(0, 9), r.int(8, 20), r.int(0, 59)) : undefined }
  })
}

export const DEFAULT_SETTINGS: SystemSettings = {
  id: 'settings', companyName: 'KDC+ Healthcare Pvt. Ltd.', supportEmail: 'support@kdcplus.in', supportPhone: '+91 40 4000 1234', gstin: '36AAACK1234M1Z5', timezone: 'Asia/Kolkata (IST)',
  platformFee: 49, cancellationHours: 2, videoMinutes: 15, audioMinutes: 12, clinicMinutes: 20, defaultCommission: 12, tdsRate: 10, tdsThreshold: 50000, payoutCycle: 'Weekly', gstOnPlatformFee: 18, memberFreeConsultations: true,
  sessionTimeoutMin: 30, enforce2fa: true, ipAllowlist: '', notifyPush: true, notifyEmail: true, notifySms: true, notifyWhatsapp: false, maintenanceMode: false, storageProvider: 'storage.local',
  appName: 'KDC+', websiteUrl: 'https://kdcplus.com', logoUrl: '', maintenanceMessage: 'KDC+ is undergoing scheduled maintenance. Please try again shortly.',
  minAppPatient: '1.0.0', minAppDoctor: '1.0.0', minAppAgent: '1.0.0',
  otpLengthPatient: 6, otpLengthDoctor: 6, otpLengthAgent: 4, otpLengthAdmin: 6, otpTtlSeconds: 300, otpMaxAttempts: 5, otpResendSeconds: 30, otpMaxSendsPerHour: 5,
  passwordMinLength: 8, passwordMaxFailedAttempts: 5, passwordLockMinutes: 15,
  sessionPatientMin: 60, sessionDoctorMin: 60, sessionAgentMin: 60, refreshPatientDays: 30, refreshDoctorDays: 30, refreshAgentDays: 30, refreshAdminDays: 1, doctorChallengeMinutes: 10,
  lateCancelFeePercent: 50, bookingHorizonDays: 60, slotHoldMinutes: 10, paymentHoldMinutes: 15, noShowAfterMinutes: 10, waitingRoomOpensMinutes: 10, doctorLateRefundMinutes: 15,
  freeFollowUpDays: 7, recordAccessDays: 90, prescriptionValidityDays: 30, doctorFeeMin: 100, doctorFeeMax: 10000, membershipGst: 18, payoutWeekday: '3', payoutClearanceHours: 48,
  pharmacyDeliveryFee: 39, pharmacyFreeDeliveryAbove: 300, pharmacyAcceptMinutes: 15, pharmacyPackLeadMinutes: 60, pharmacyAutoRoute: true, pharmacyFulfilment: 'delivery', pharmacyCommission: 8,
  homeCollectionFee: 0, labVisitDiscount: 50, agentCashAlertAbove: 10000, diagnosticsCommission: 15,
  verificationSlaHours: 48, verifyRegistration: true, verifyQualification: true, verifyPhoto: true, verifyGovernmentId: true,
  maxFileSizeMb: 10, uploadJpeg: true, uploadPng: true, uploadHeic: true, uploadWebp: false, uploadPdf: true,
  officerName: '', officerEmail: '', officerPhone: '', cin: '', jurisdictionCity: 'Hyderabad', guardianIdRequired: false, deletedAccountDays: 0, clinicalYears: '', retentionApprovedOn: '',
  backupsEnabled: true, backupKeepDays: 30, incidentLead: '', breachPlanApprovedOn: '', breachPlanRehearsedOn: '',
}

export function generateAudit(): AuditEntry[] {
  const r = rng(2020)
  const actions: [string, string][] = [['Approved doctor application','KDC-VR-5148'],['Updated commission rule','KDC-CR-04'],['Released payout batch','Cycle 01 Oct 2026'],['Edited subscription plan','12 months'],['Suspended patient','KDC-PT-1176302'],['Published article','KDC-AR-305'],['Changed role permissions','Finance'],['Refunded transaction','KDC-TX-700112'],['Updated system settings','Finance & tax'],['Rejected doctor application','KDC-VR-5163']]
  return Array.from({ length: 140 }, (_, i) => {
    const [action, entity] = r.pick(actions)
    return { id: `KDC-AU-${90000 + i}`, at: at(Math.floor(i / 6), r.int(8, 21), r.int(0, 59)), actor: r.pick([...REVIEWERS, 'Anirudh Varma', 'Geeta Menon']), action, entity }
  })
}

export function generateBreaches(): Breach[] {
  const base = { occurredAt: null, location: null, affectedCount: null, likelyImpact: null, mitigation: null, safetySteps: null, cause: null, remedialMeasures: null, certInReportedAt: null, boardIntimatedAt: null, boardReportedAt: null, peopleNotifiedAt: null, peopleNotified: 0 }
  return [
    { ...base, id: 'KDC-DB-2', title: 'Lab report emailed to the wrong patient', description: 'A partner lab attached another patient’s report to an email. The recipient told support.', discoveredAt: at(0, 8, 30), affectedCount: 1, status: 'open', deadlines: { certIn: at(0, 14, 30), boardReport: at(-3, 8, 30) }, createdAt: at(0, 8, 45), updatedAt: at(0, 8, 45) },
    {
      ...base, id: 'KDC-DB-1', title: 'Support laptop lost', description: 'A support laptop was left in a taxi. Its disk is encrypted and its sessions were ended the same day.', occurredAt: at(41, 19), discoveredAt: at(40, 9, 15), location: 'Hyderabad', affectedCount: 0, status: 'closed',
      likelyImpact: 'None expected: the disk is encrypted.', mitigation: 'Sessions ended and the device wiped remotely.', safetySteps: 'No action is needed.', cause: 'Device lost while travelling.', remedialMeasures: 'Laptops now lock after 2 minutes.',
      certInReportedAt: at(40, 12, 5), boardIntimatedAt: at(40, 12, 30), boardReportedAt: at(38, 11), deadlines: { certIn: at(40, 15, 15), boardReport: at(37, 9, 15) }, createdAt: at(40, 9, 30), updatedAt: at(38, 11),
    },
  ]
}

export function generateScheduledReports(): ScheduledReport[] {
  return [
    { id: 'KDC-RP-1', name: 'Weekly revenue summary', frequency: 'Weekly', recipients: 'finance@kdcplus.in', nextRun: at(-7, 8, 0) },
    { id: 'KDC-RP-2', name: 'Monthly TDS statement', frequency: 'Monthly', recipients: 'finance@kdcplus.in', nextRun: at(-26, 8, 0) },
    { id: 'KDC-RP-3', name: 'Daily consultation volume', frequency: 'Daily', recipients: 'ops@kdcplus.in', nextRun: at(-1, 8, 0) },
  ]
}

export function generatePages(): CmsPage[] {
  const page = (slug: string, title: string, sections: [string, string][], day: number): CmsPage => ({
    id: `${slug}:all`,
    slug,
    audience: 'all',
    title,
    sections: sections.map(([heading, body]) => ({ heading, body })),
    status: 'published',
    updatedAt: at(day, 10, 0),
  })
  return [
    page('privacy-policy', 'Privacy policy', [['What we collect', 'Your name, contact details and the health records you share with your doctor.'], ['Who can see it', 'Only the doctors, labs and pharmacies serving your request, and KDC+ staff who need to.']], 40),
    page('terms', 'Terms of use', [['Using KDC+', 'KDC+ connects you with registered doctors, labs and pharmacies.'], ['Payments', 'Prices include GST where stated. Refunds follow the refund policy.']], 38),
    page('refund-policy', 'Refund policy', [['Cancellations', 'Cancel up to the time shown on your booking for a full refund.']], 36),
  ]
}
