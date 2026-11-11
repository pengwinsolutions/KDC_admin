import type { Lab, LabBooking, LabTest, Medicine, Member, Patient, Pharmacy, PharmacyOrder } from '@/types'
import { BLUEPRINT_LABS, BLUEPRINT_MEDICINES, BLUEPRINT_TESTS } from './blueprint'
import { CITIES } from './reference'
import { at, mobile, rng } from './random'

export const MEDICINE_CATEGORIES = ['Pain Relief', 'Diabetes Care', 'Cardiac Care', 'Vitamins & Supplements', 'Digestive Care', 'Personal Care', 'Baby & Mother', 'Respiratory']

type Base = [name: string, generic: string, brand: string, category: string, rx: boolean, mrp: number, strengths: string[], form: string]
const BASES: Base[] = [
  ['Glycomet', 'Metformin', 'USV', 'Diabetes Care', true, 48, ['250 mg','500 mg','850 mg','1000 mg'], 'Tablet'],
  ['Amaryl', 'Glimepiride', 'Sanofi', 'Diabetes Care', true, 96, ['1 mg','2 mg','3 mg'], 'Tablet'],
  ['Januvia', 'Sitagliptin', 'MSD', 'Diabetes Care', true, 640, ['25 mg','50 mg','100 mg'], 'Tablet'],
  ['Jardiance', 'Empagliflozin', 'Boehringer', 'Diabetes Care', true, 720, ['10 mg','25 mg'], 'Tablet'],
  ['Galvus', 'Vildagliptin', 'Novartis', 'Diabetes Care', true, 412, ['50 mg'], 'Tablet'],
  ['Telma', 'Telmisartan', 'Glenmark', 'Cardiac Care', true, 92, ['20 mg','80 mg'], 'Tablet'],
  ['Amlong', 'Amlodipine', 'Micro Labs', 'Cardiac Care', true, 58, ['2.5 mg','5 mg','10 mg'], 'Tablet'],
  ['Atorva', 'Atorvastatin', 'Zydus', 'Cardiac Care', true, 164, ['10 mg','20 mg','40 mg','80 mg'], 'Tablet'],
  ['Concor', 'Bisoprolol', 'Merck', 'Cardiac Care', true, 130, ['2.5 mg','5 mg','10 mg'], 'Tablet'],
  ['Clopitab', 'Clopidogrel', 'Lupin', 'Cardiac Care', true, 118, ['75 mg'], 'Tablet'],
  ['Crocin', 'Paracetamol', 'GSK', 'Pain Relief', false, 22, ['500 mg','650 mg'], 'Tablet'],
  ['Combiflam', 'Ibuprofen + Paracetamol', 'Sanofi', 'Pain Relief', false, 40, ['400/325 mg'], 'Tablet'],
  ['Zerodol', 'Aceclofenac', 'Ipca', 'Pain Relief', true, 92, ['100 mg','200 mg'], 'Tablet'],
  ['Volini', 'Diclofenac', 'Sun Pharma', 'Pain Relief', false, 160, ['30 g','75 g'], 'Gel'],
  ['Pantocid', 'Pantoprazole', 'Sun Pharma', 'Digestive Care', true, 138, ['20 mg','40 mg'], 'Tablet'],
  ['Omez', 'Omeprazole', 'Dr. Reddy’s', 'Digestive Care', true, 62, ['10 mg','20 mg','40 mg'], 'Capsule'],
  ['Rantac', 'Ranitidine', 'JB Chemicals', 'Digestive Care', false, 38, ['150 mg','300 mg'], 'Tablet'],
  ['Cremaffin', 'Liquid Paraffin + Milk of Magnesia', 'Abbott', 'Digestive Care', false, 186, ['225 ml'], 'Syrup'],
  ['Eldoper', 'Loperamide', 'Micro Labs', 'Digestive Care', false, 24, ['2 mg'], 'Capsule'],
  ['Limcee', 'Vitamin C', 'Abbott', 'Vitamins & Supplements', false, 26, ['500 mg'], 'Chewable Tablet'],
  ['Neurobion Forte', 'Vitamin B-Complex', 'P&G', 'Vitamins & Supplements', false, 42, ['Regular'], 'Tablet'],
  ['Calcirol', 'Cholecalciferol', 'Cadila', 'Vitamins & Supplements', false, 68, ['60,000 IU'], 'Sachet'],
  ['Becosules', 'B-Complex + Vitamin C', 'Pfizer', 'Vitamins & Supplements', false, 52, ['Regular'], 'Capsule'],
  ['Revital H', 'Multivitamin + Ginseng', 'Sun Pharma', 'Vitamins & Supplements', false, 330, ['Men','Women'], 'Capsule'],
  ['Asthalin', 'Salbutamol', 'Cipla', 'Respiratory', true, 148, ['100 mcg'], 'Inhaler'],
  ['Budecort', 'Budesonide', 'Cipla', 'Respiratory', true, 310, ['100 mcg','200 mcg'], 'Respules'],
  ['Montair', 'Montelukast', 'Cipla', 'Respiratory', true, 224, ['4 mg','10 mg'], 'Tablet'],
  ['Allegra', 'Fexofenadine', 'Sanofi', 'Respiratory', false, 204, ['120 mg','180 mg'], 'Tablet'],
  ['Cetzine', 'Cetirizine', 'Dr. Reddy’s', 'Respiratory', false, 38, ['10 mg'], 'Tablet'],
  ['Calpol', 'Paracetamol Paediatric', 'GSK', 'Baby & Mother', false, 42, ['120 mg/5 ml','250 mg/5 ml'], 'Syrup'],
  ['Ferrum XT', 'Ferrous Ascorbate + Folic Acid', 'Emcure', 'Baby & Mother', false, 164, ['100 mg'], 'Tablet'],
  ['Folvite', 'Folic Acid', 'Pfizer', 'Baby & Mother', false, 28, ['5 mg'], 'Tablet'],
  ['Nasivion', 'Oxymetazoline', 'P&G', 'Baby & Mother', false, 106, ['0.01%','0.025%','0.05%'], 'Nasal Drops'],
  ['Cetaphil', 'Gentle Skin Cleanser', 'Galderma', 'Personal Care', false, 420, ['125 ml','250 ml','500 ml'], 'Lotion'],
  ['Betadine', 'Povidone Iodine', 'Win-Medicare', 'Personal Care', false, 112, ['20 g','50 g','100 g'], 'Ointment'],
  ['Candid', 'Clotrimazole', 'Glenmark', 'Personal Care', false, 138, ['30 g','60 g'], 'Powder'],
  ['Saslic', 'Salicylic Acid', 'Dr. Reddy’s', 'Personal Care', false, 372, ['60 ml','100 ml'], 'Foaming Wash'],
]
const PACKS: [string, number][] = [['Strip of 10', 1], ['Strip of 15', 1.45], ['Bottle of 30', 2.7]]

export function generateMedicines(): Medicine[] {
  const r = rng(707)
  const rows: Medicine[] = []
  let serial = 9
  for (const [name, generic, brand, category, rx, mrp, strengths, form] of BASES) {
    strengths.forEach((strength, si) => {
      const single = form === 'Tablet' || form === 'Capsule' || form === 'Chewable Tablet'
      const packs = single ? PACKS : ([[`1 ${form.toLowerCase()}`, 1]] as [string, number][])
      for (const [pack, mult] of packs) {
        const cost = Math.round(mrp * (1 + si * 0.45) * mult)
        rows.push({
          id: `KDC-MD-${String(serial++).padStart(4, '0')}`, name: `${name} ${strength} ${form}`, generic: `${generic} ${strength}`, brand, category, rx,
          pack: single ? `${pack} ${form.toLowerCase()}s` : pack, mrp: cost, price: Math.round(cost * (0.82 + r.next() * 0.14)), stock: r.chance(0.08) ? 0 : r.int(8, 900),
          status: r.chance(0.04) ? 'discontinued' : 'active',
        })
      }
    })
  }
  return [...BLUEPRINT_MEDICINES, ...rows]
}

export function generatePharmacies(total = 42): Pharmacy[] {
  const r = rng(808)
  const names = ['KDC+ Pharmacy', 'Sanjeevani Medicals', 'MedPlus Partner', 'Aarogya Chemists', 'Lifeline Pharmacy', 'Sri Sai Medicals', 'CityMeds', 'Wellness Point']
  return Array.from({ length: total }, (_, i): Pharmacy => {
    const place = i === 0 ? CITIES[0] : r.weighted(CITIES.map((c) => [c, c.weight] as const))
    const locality = i === 0 ? 'Jubilee Hills' : r.pick(place.localities)
    const name = i === 0 ? 'KDC+ Pharmacy' : r.pick(names)
    return {
      id: `KDC-PS-${200 + i}`, name: `${name}, ${locality}`, city: place.city, locality, licence: `${place.prefix.slice(0, 2)}/DL/20B-${r.digits(5)}`,
      gstin: `36${r.digits(5)}${String.fromCharCode(65 + (i % 26))}1Z${r.digits(1)}`, phone: mobile(r), rating: Math.round((4 + r.next() * 0.9) * 10) / 10,
      coverageKm: r.int(3, 12), commissionPct: r.pick([6, 8, 10]), status: r.chance(0.9) ? 'active' : 'inactive',
    }
  })
}

export function generateOrders(patients: Patient[], medicines: Medicine[], pharmacies: Pharmacy[], members: Member[], total = 540): PharmacyOrder[] {
  const r = rng(909)
  const isMember = new Set(members.filter((m) => m.status === 'active' || m.status === 'expiring').map((m) => m.patientId))
  const active = medicines.filter((m) => m.status === 'active')
  const live = pharmacies.filter((p) => p.status === 'active')
  const makeOrder = (i: number): PharmacyOrder => {
    const day = Math.floor(Math.pow(r.next(), 1.3) * 110)
    const lines = r.sample(active, r.int(1, 5)).map((m) => ({ medicineId: m.id, name: m.name, qty: r.int(1, 3), price: m.price }))
    const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0)
    const patient = r.pick(patients)
    const rate = isMember.has(patient.id) ? r.pick([10, 15, 25]) : 0
    const memberSaving = Math.round((subtotal * rate) / 100)
    const status: PharmacyOrder['status'] = day === 0 ? r.pick(['placed', 'confirmed', 'packed', 'out_for_delivery'] as const) : day <= 1 ? r.pick(['out_for_delivery', 'delivered'] as const) : r.weighted([['delivered', 86], ['cancelled', 9], ['returned', 5]] as const)
    const pharmacy = r.pick(live)
    const rxRequired = lines.some((l) => active.find((m) => m.id === l.medicineId)?.rx)
    const delivery = subtotal - memberSaving >= 300 ? 0 : 39
    return {
      id: `KDC-PH-${94000 + i}`, patientId: patient.id, patientName: patient.name, pharmacyId: pharmacy.id, pharmacyName: pharmacy.name, lines, itemCount: lines.reduce((s, l) => s + l.qty, 0),
      subtotal, memberSaving, delivery, total: subtotal - memberSaving + delivery, status, rxRequired, rxVerified: rxRequired ? status !== 'placed' : true, placedAt: at(day, r.int(8, 21), r.int(0, 59)),
      address: `Flat ${r.int(101, 804)}, ${r.pick(['Lotus Residency', 'Green Meadows', 'Sai Enclave', 'Palm Grove'])}, ${patient.city}`,
      rider: ['out_for_delivery', 'delivered'].includes(status) ? r.pick(['Suresh K.', 'Mahesh B.', 'Ramu G.', 'Anil P.']) : undefined,
      cancelReason: status === 'cancelled' ? r.pick(['Patient cancelled', 'Medicine out of stock', 'Prescription not valid']) : undefined,
    }
  }
  return Array.from({ length: total }, (_, i) => makeOrder(i)).sort((a, b) => b.placedAt.localeCompare(a.placedAt))
}

export function generateLabs(): Lab[] {
  const r = rng(1010)
  const seeded: Lab[] = BLUEPRINT_LABS.map((l) => ({
    ...l, city: 'Hyderabad', nablExpiry: at(-r.int(60, 720), 0, 0), homeCollection: true, phone: mobile(r), commissionPct: 15, tests: 64, status: 'active',
  }))
  const chains = ['Dr. Lal PathLabs', 'Vijaya Diagnostic Centre', 'Apollo Diagnostics', 'Thyrocare', 'Sanjeevani Diagnostics', 'Aarogya Path Labs', 'Pragati Labs & Imaging', 'CityCare Labs']
  const rest: Lab[] = []
  let i = 0
  for (const place of CITIES) {
    for (const locality of place.localities) {
      for (const name of r.sample(chains, r.int(1, 3))) {
        rest.push({
          id: `KDC-LB-${String(5 + i++).padStart(3, '0')}`, name, city: place.city, locality, nabl: `NABL MC-${r.int(1200, 7999)}`, nablExpiry: at(-r.int(-20, 720), 0, 0),
          rating: Math.round((3.9 + r.next()) * 10) / 10, reviews: r.int(120, 4800), homeCollection: r.chance(0.84), phone: mobile(r), commissionPct: r.pick([12, 15, 18]),
          tests: r.int(24, 64), status: r.chance(0.92) ? 'active' : 'inactive',
        })
      }
    }
  }
  return [...seeded, ...rest]
}

type TestBase = [name: string, short: string, category: string, parameters: number, price: number, mrp: number, fasting: string, reportIn: string]
const TESTS: TestBase[] = [
  ['Fasting Blood Sugar','FBS','Diabetes',1,99,180,'8–10 hours','6 hours'],['Post Prandial Blood Sugar','PPBS','Diabetes',1,99,180,'2 hours after meal','6 hours'],['Insulin — Fasting','Insulin','Diabetes',1,599,950,'8–10 hours','24 hours'],['Urine Microalbumin','Microalbumin','Diabetes',1,449,720,'Not required','24 hours'],['Diabetes Care Panel','Diabetes Panel','Diabetes',18,1299,2400,'10–12 hours','24 hours'],
  ['TSH Ultrasensitive','TSH','Thyroid',1,249,420,'Not required','8 hours'],['Free T3','FT3','Thyroid',1,349,560,'Not required','12 hours'],['Free T4','FT4','Thyroid',1,349,560,'Not required','12 hours'],['Anti-TPO Antibodies','Anti-TPO','Thyroid',1,899,1450,'Not required','48 hours'],
  ['Vitamin B12','B12','Vitamin',1,799,1200,'Not required','24 hours'],['Vitamin D & B12 Panel','Vit D + B12','Vitamin',2,420,2400,'Not required','24 hours'],['Folate','Folate','Vitamin',1,699,1100,'Not required','24 hours'],['Iron Studies','Iron Studies','Vitamin',4,699,1150,'8 hours','24 hours'],
  ['Serum Creatinine','Creatinine','Kidney',1,179,300,'Not required','8 hours'],['Serum Creatinine & Electrolytes','Creat + Lytes','Kidney',6,499,820,'Not required','12 hours'],['Uric Acid','Uric Acid','Kidney',1,179,300,'Not required','8 hours'],['Urine Routine & Microscopy','Urine R/M','Kidney',18,149,260,'Not required','6 hours'],
  ['SGOT (AST)','SGOT','Liver',1,179,300,'Not required','8 hours'],['SGPT (ALT)','SGPT','Liver',1,179,300,'Not required','8 hours'],['Hepatitis B Surface Antigen','HBsAg','Liver',1,399,700,'Not required','24 hours'],
  ['ECG — 12 Lead','ECG','Cardiac',1,299,500,'Not required','2 hours'],['hs-CRP','hs-CRP','Cardiac',1,599,960,'Not required','24 hours'],['Troponin I','Troponin I','Cardiac',1,1099,1800,'Not required','6 hours'],['Lipoprotein (a)','Lp(a)','Cardiac',1,899,1500,'Not required','24 hours'],['Cardiac Risk Panel','Cardiac Panel','Cardiac',14,1599,2900,'10–12 hours','24 hours'],
  ['ESR','ESR','Routine',1,99,180,'Not required','6 hours'],['Peripheral Smear','Smear','Routine',3,249,420,'Not required','12 hours'],['Blood Group & Rh','Blood Group','Routine',2,149,250,'Not required','6 hours'],['Malaria Antigen','Malaria','Routine',2,399,650,'Not required','8 hours'],['Dengue NS1 Antigen','Dengue NS1','Routine',1,699,1100,'Not required','12 hours'],['Typhoid IgM','Typhoid','Routine',1,499,800,'Not required','12 hours'],
  ['KDC+ Full Body Checkup — Basic','Full Body Basic','Full Body Checkup',42,1299,2800,'10–12 hours','24 hours'],['KDC+ Full Body Checkup — Women','Full Body Women','Full Body Checkup',72,2699,5900,'10–12 hours','24 hours'],['KDC+ Full Body Checkup — Senior','Full Body Senior','Full Body Checkup',96,3299,6800,'10–12 hours','36 hours'],
  ['Prolactin','Prolactin','Women’s Health',1,399,650,'Not required','12 hours'],['FSH','FSH','Women’s Health',1,399,650,'Not required','12 hours'],['LH','LH','Women’s Health',1,399,650,'Not required','12 hours'],['AMH','AMH','Women’s Health',1,1499,2400,'Not required','48 hours'],['PCOS Panel','PCOS Panel','Women’s Health',12,2199,3900,'8 hours','48 hours'],['Pap Smear','Pap Smear','Women’s Health',1,699,1150,'Not required','72 hours'],['Beta hCG','Beta hCG','Women’s Health',1,499,800,'Not required','12 hours'],
]
export const TEST_CATEGORIES = ['Full Body Checkup', 'Diabetes', 'Thyroid', 'Vitamin', 'Cardiac', 'Liver', 'Kidney', 'Routine', 'Women’s Health']

export function generateLabTests(): LabTest[] {
  return [
    ...BLUEPRINT_TESTS,
    ...TESTS.map(([name, short, category, parameters, price, mrp, fasting, reportIn], i): LabTest => ({
      id: `KDC-LT-${String(9 + i).padStart(3, '0')}`, name, short, category, parameters, price, mrp, fasting, reportIn, homeCollection: !name.startsWith('ECG'),
      description: `${name}, processed at NABL-accredited partner labs.`, status: 'active',
    })),
  ]
}

export function generateBookings(patients: Patient[], tests: LabTest[], labs: Lab[], members: Member[], total = 380): LabBooking[] {
  const r = rng(1111)
  const isMember = new Set(members.filter((m) => m.status === 'active' || m.status === 'expiring').map((m) => m.patientId))
  const live = labs.filter((l) => l.status === 'active')
  return Array.from({ length: total }, (_, i): LabBooking => {
    const day = r.chance(0.1) ? -r.int(1, 6) : Math.floor(Math.pow(r.next(), 1.3) * 100)
    const test = r.pick(tests)
    const lab = r.pick(live)
    const patient = r.pick(patients)
    const rate = isMember.has(patient.id) ? r.pick([10, 15, 25]) : 0
    const memberSaving = Math.round((test.price * rate) / 100)
    const status: LabBooking['status'] = day < 0 ? 'scheduled' : day === 0 ? r.pick(['scheduled', 'sample_collected', 'processing'] as const) : day === 1 ? r.pick(['processing', 'report_ready'] as const) : r.weighted([['report_ready', 90], ['cancelled', 10]] as const)
    const method = r.chance(0.72) ? 'Home Collection' : 'Walk-in'
    return {
      id: `KDC-DX-${77000 + i}`, patientId: patient.id, patientName: patient.name, testId: test.id, testName: test.name, labId: lab.id, labName: `${lab.name}, ${lab.locality}`, method,
      slotAt: at(day, r.int(7, 10), r.pick([0, 30])), price: test.price - memberSaving, memberSaving, status, technician: method === 'Home Collection' ? r.pick(['Ravi Teja', 'Suman P.', 'Deepika N.', 'Arif S.']) : undefined,
      cancelReason: status === 'cancelled' ? r.pick(['Patient unavailable', 'Lab slot full']) : undefined,
    }
  }).sort((a, b) => b.slotAt.localeCompare(a.slotAt))
}
