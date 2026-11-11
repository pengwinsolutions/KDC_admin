/**
 * Records carried over from the KDC+ blueprint (patient and doctor prototypes) so
 * the three products read as one story. All people and identifiers are fictional.
 */
import type { Doctor, LabTest, Medicine, Plan, PlanConfig } from '@/types'
import { at } from './random'

const TSMC = 'Telangana State Medical Council'
const HDFC = { name: 'HDFC Bank', ifsc: 'HDFC0001204' }

type SeedDoctor = Omit<Doctor, 'status' | 'joinedAt' | 'verifiedAt' | 'commissionPct' | 'city' | 'council'>
const d = (doc: SeedDoctor): Doctor => ({
  ...doc, city: 'Hyderabad', council: TSMC, commissionPct: 12, status: 'active', joinedAt: at(980), verifiedAt: at(975),
})
const bank = (holder: string, account: string) => ({ ...HDFC, holder, account })

export const BLUEPRINT_DOCTORS: Doctor[] = [
  d({ id: 'KDC-DR-10482', name: 'Dr. Arjun Mehta', qualification: 'MBBS, MD (Medicine), DM (Cardiology)', specialty: 'Cardiologist', experience: 16, rating: 4.9, reviews: 1284, languages: ['English','Hindi','Telugu'], hospital: 'Apollo Hospitals', locality: 'Jubilee Hills', gender: 'Male', regNo: 'TSMC/FMR/48219', mobile: '+91 98490 11204', email: 'arjun.mehta@kdcplus.in', fees: { video: 800, audio: 600, clinic: 1000 }, consults: 11400, availableToday: true, bank: bank('Arjun Mehta', '•••• •••• 7412'), about: 'Senior Interventional Cardiologist with 16 years of clinical experience in preventive cardiology, coronary intervention and heart failure management. Leads the structural heart programme at Apollo Hospitals, Jubilee Hills.' }),
  d({ id: 'KDC-DR-10483', name: 'Dr. Priya Raghavan', qualification: 'MBBS, MD (Dermatology)', specialty: 'Dermatologist', experience: 11, rating: 4.8, reviews: 932, languages: ['English','Tamil','Hindi'], hospital: 'KIMS Hospitals', locality: 'Secunderabad', gender: 'Female', regNo: 'TSMC/FMR/51880', mobile: '+91 98490 22318', email: 'priya.raghavan@kdcplus.in', fees: { video: 650, audio: 500, clinic: 850 }, consults: 8600, availableToday: true, bank: bank('Priya Raghavan', '•••• •••• 3381'), about: 'Specialises in medical and procedural dermatology, with a focused practice in acne, pigmentation disorders and paediatric skin conditions.' }),
  d({ id: 'KDC-DR-10484', name: 'Dr. Rohan Deshmukh', qualification: 'MBBS, MS (Orthopaedics)', specialty: 'Orthopaedic Surgeon', experience: 14, rating: 4.7, reviews: 745, languages: ['English','Hindi','Marathi'], hospital: 'Yashoda Hospitals', locality: 'Somajiguda', gender: 'Male', regNo: 'TSMC/FMR/44037', mobile: '+91 90000 44102', email: 'rohan.deshmukh@kdcplus.in', fees: { video: 700, audio: 550, clinic: 900 }, consults: 6900, availableToday: false, bank: bank('Rohan Deshmukh', '•••• •••• 1190'), about: 'Joint replacement and sports injury specialist with a sub-speciality interest in arthroscopic knee and shoulder surgery.' }),
  d({ id: 'KDC-DR-10485', name: 'Dr. Kavya Nair', qualification: 'MBBS, DNB (Paediatrics)', specialty: 'Paediatrician', experience: 9, rating: 4.9, reviews: 1120, languages: ['English','Malayalam','Hindi'], hospital: 'Rainbow Children’s Hospital', locality: 'Banjara Hills', gender: 'Female', regNo: 'TSMC/FMR/57244', mobile: '+91 99490 77120', email: 'kavya.nair@kdcplus.in', fees: { video: 600, audio: 450, clinic: 800 }, consults: 9800, availableToday: true, bank: bank('Kavya Nair', '•••• •••• 6620'), about: 'Consultant paediatrician and neonatologist managing newborn care, childhood immunisation and developmental paediatrics.' }),
  d({ id: 'KDC-DR-10486', name: 'Dr. Sanjay Iyer', qualification: 'MBBS, MD (General Medicine)', specialty: 'General Physician', experience: 18, rating: 4.8, reviews: 2043, languages: ['English','Hindi','Telugu','Tamil'], hospital: 'Care Hospitals', locality: 'Banjara Hills', gender: 'Male', regNo: 'TSMC/FMR/39116', mobile: '+91 93910 61288', email: 'sanjay.iyer@kdcplus.in', fees: { video: 500, audio: 400, clinic: 650 }, consults: 21500, availableToday: true, bank: bank('Sanjay Iyer', '•••• •••• 0457'), about: 'Consultant physician with a broad internal medicine practice covering diabetes, hypertension, thyroid disorders and infectious disease.' }),
  d({ id: 'KDC-DR-10487', name: 'Dr. Neha Kulkarni', qualification: 'MBBS, MS (Obstetrics & Gynaecology)', specialty: 'Gynaecologist', experience: 12, rating: 4.8, reviews: 864, languages: ['English','Hindi','Marathi'], hospital: 'Fernandez Hospital', locality: 'Hyderguda', gender: 'Female', regNo: 'TSMC/FMR/49903', mobile: '+91 97000 30945', email: 'neha.kulkarni@kdcplus.in', fees: { video: 750, audio: 600, clinic: 950 }, consults: 7400, availableToday: false, bank: bank('Neha Kulkarni', '•••• •••• 2208'), about: 'Consultant obstetrician and gynaecologist with special interest in high-risk pregnancy, PCOS management and minimally invasive surgery.' }),
  d({ id: 'KDC-DR-10488', name: 'Dr. Vikram Shetty', qualification: 'MBBS, MD, DM (Neurology)', specialty: 'Neurologist', experience: 20, rating: 4.9, reviews: 658, languages: ['English','Kannada','Hindi'], hospital: 'AIG Hospitals', locality: 'Gachibowli', gender: 'Male', regNo: 'TSMC/FMR/31722', mobile: '+91 94900 18276', email: 'vikram.shetty@kdcplus.in', fees: { video: 1000, audio: 800, clinic: 1200 }, consults: 5200, availableToday: false, bank: bank('Vikram Shetty', '•••• •••• 9134'), about: 'Senior neurologist managing epilepsy, movement disorders and stroke rehabilitation.' }),
  d({ id: 'KDC-DR-10489', name: 'Dr. Meera Krishnan', qualification: 'MBBS, MD, DM (Endocrinology)', specialty: 'Diabetologist', experience: 15, rating: 4.7, reviews: 991, languages: ['English','Tamil','Telugu'], hospital: 'Medicover Hospitals', locality: 'Madhapur', gender: 'Female', regNo: 'TSMC/FMR/42558', mobile: '+91 99590 40716', email: 'meera.krishnan@kdcplus.in', fees: { video: 750, audio: 600, clinic: 900 }, consults: 10200, availableToday: true, bank: bank('Meera Krishnan', '•••• •••• 5573'), about: 'Consultant endocrinologist practising in diabetes reversal, thyroid disease and metabolic bone disorders.' }),
]

export const BLUEPRINT_PATIENTS = [
  { id: 'KDC-PT-4821905', name: 'Aarav Sharma', age: 34, gender: 'Male', blood: 'O+', mobile: '+91 98490 42187', email: 'aarav.sharma@gmail.com', city: 'Hyderabad', conditions: ['Hypertension — diagnosed 2022'], allergies: ['Penicillin', 'Dust mite'], consults: 17, since: 620, last: 0, family: [
    { name: 'Priya Sharma', relation: 'Spouse', age: 31, gender: 'Female', blood: 'B+' },
    { name: 'Vihaan Sharma', relation: 'Son', age: 6, gender: 'Male', blood: 'O+' },
    { name: 'Sudha Sharma', relation: 'Mother', age: 62, gender: 'Female', blood: 'A+' },
    { name: 'Ramesh Sharma', relation: 'Father', age: 66, gender: 'Male', blood: 'B+' },
  ] },
  { id: 'KDC-PT-7741208', name: 'Rahul Sharma', age: 34, gender: 'Male', blood: 'O+', mobile: '+91 98490 31187', email: 'rahul.sharma@gmail.com', city: 'Hyderabad', conditions: ['Essential hypertension — Stage 1', 'Dyslipidaemia'], allergies: ['Penicillin'], consults: 4, since: 930, last: 17 },
  { id: 'KDC-PT-6620915', name: 'Meera Pillai', age: 52, gender: 'Female', blood: 'B+', mobile: '+91 99490 22012', email: 'meera.pillai@gmail.com', city: 'Secunderabad', conditions: ['Type 2 diabetes mellitus', 'Hypothyroidism'], allergies: [], consults: 9, since: 1580, last: 3 },
  { id: 'KDC-PT-5519034', name: 'Imran Qureshi', age: 41, gender: 'Male', blood: 'A+', mobile: '+91 90000 71045', email: 'imran.qureshi@gmail.com', city: 'Hyderabad', conditions: ['Post-angioplasty follow-up (LAD stent, 2024)'], allergies: ['Sulfa drugs'], consults: 12, since: 2100, last: 14 },
  { id: 'KDC-PT-4482176', name: 'Sunita Rao', age: 63, gender: 'Female', blood: 'AB+', mobile: '+91 98661 90433', email: 'sunita.rao@gmail.com', city: 'Kompally', conditions: ['Chronic heart failure — NYHA II', 'Atrial fibrillation'], allergies: ['Iodinated contrast'], consults: 21, since: 2600, last: 7 },
  { id: 'KDC-PT-3390841', name: 'Vikram Chandra', age: 28, gender: 'Male', blood: 'O−', mobile: '+91 93910 26770', email: 'vikram.chandra@gmail.com', city: 'Madhapur', conditions: ['Palpitations — under evaluation'], allergies: [], consults: 2, since: 30, last: 1 },
  { id: 'KDC-PT-2284590', name: 'Lakshmi Narayan', age: 47, gender: 'Female', blood: 'B−', mobile: '+91 97000 54218', email: 'lakshmi.narayan@gmail.com', city: 'Gachibowli', conditions: ['Hypertension', 'Obesity — Class I'], allergies: [], consults: 6, since: 1320, last: 20 },
  { id: 'KDC-PT-1176302', name: 'Kavitha Reddy', age: 38, gender: 'Female', blood: 'A−', mobile: '+91 94900 67126', email: 'kavitha.reddy@gmail.com', city: 'Banjara Hills', conditions: ['Mitral valve prolapse'], allergies: ['Aspirin'], consults: 5, since: 1060, last: 5 },
  { id: 'KDC-PT-9903517', name: 'Prakash Menon', age: 58, gender: 'Male', blood: 'O+', mobile: '+91 99590 11961', email: 'prakash.menon@gmail.com', city: 'Kukatpally', conditions: ['Ischaemic heart disease', 'Type 2 diabetes mellitus'], allergies: [], consults: 17, since: 2360, last: 23 },
] as const

/** Doctor-app appointments for 4–5 Oct 2026, kept with their original IDs. Index into BLUEPRINT_PATIENTS (offset 1). */
export const BLUEPRINT_APPOINTMENTS = [
  { id: 'KDC-AP-88412', p: 2, mode: 'video', day: 0, h: 11, m: 30, dur: 15, status: 'waiting', reason: 'HbA1c review and dose adjustment', fee: 800, fu: true },
  { id: 'KDC-AP-88419', p: 5, mode: 'audio', day: 0, h: 11, m: 50, dur: 12, status: 'waiting', reason: 'Palpitations — Holter report discussion', fee: 600, fu: false },
  { id: 'KDC-AP-88431', p: 1, mode: 'video', day: 0, h: 17, m: 30, dur: 15, status: 'upcoming', reason: 'Blood pressure not controlled on current medication', fee: 800, fu: true },
  { id: 'KDC-AP-88437', p: 7, mode: 'clinic', day: 0, h: 18, m: 15, dur: 20, status: 'upcoming', reason: 'Echocardiogram review', fee: 1000, fu: false },
  { id: 'KDC-AP-88444', p: 8, mode: 'video', day: 0, h: 19, m: 0, dur: 15, status: 'upcoming', reason: 'Chest discomfort on exertion', fee: 800, fu: false },
  { id: 'KDC-AP-88390', p: 4, mode: 'video', day: 0, h: 9, m: 30, dur: 15, status: 'completed', reason: 'Heart failure review', fee: 800, fu: true },
  { id: 'KDC-AP-88392', p: 3, mode: 'clinic', day: 0, h: 10, m: 0, dur: 20, status: 'completed', reason: 'Post-stent six-month review', fee: 1000, fu: true },
  { id: 'KDC-AP-88396', p: 6, mode: 'audio', day: 0, h: 10, m: 30, dur: 12, status: 'completed', reason: 'Medication side-effect query', fee: 600, fu: false },
  { id: 'KDC-AP-88311', p: 5, mode: 'video', day: 1, h: 16, m: 0, dur: 15, status: 'cancelled', reason: 'Cancelled by patient · 2 hours before', fee: 800, fu: false },
  { id: 'KDC-AP-88307', p: 8, mode: 'video', day: 1, h: 12, m: 0, dur: 15, status: 'no_show', reason: 'Patient did not join', fee: 800, fu: false },
] as const

const m = (id: string, name: string, generic: string, brand: string, pack: string, mrp: number, price: number, rx: boolean, inStock: boolean, category: string): Medicine => ({ id, name, generic, brand, pack, mrp, price, rx, category, stock: inStock ? 240 : 0, status: 'active' })
export const BLUEPRINT_MEDICINES: Medicine[] = [
  m('KDC-MD-0001', 'Telma 40 Tablet', 'Telmisartan 40 mg', 'Glenmark', 'Strip of 15 tablets', 138, 118, true, true, 'Cardiac Care'),
  m('KDC-MD-0002', 'Rosuvas 10 Tablet', 'Rosuvastatin 10 mg', 'Sun Pharma', 'Strip of 10 tablets', 224, 189, true, true, 'Cardiac Care'),
  m('KDC-MD-0003', 'Ecosprin 75 Tablet', 'Aspirin 75 mg', 'USV', 'Strip of 14 tablets', 12, 10, true, true, 'Cardiac Care'),
  m('KDC-MD-0004', 'Dolo 650 Tablet', 'Paracetamol 650 mg', 'Micro Labs', 'Strip of 15 tablets', 34, 31, false, true, 'Pain Relief'),
  m('KDC-MD-0005', 'Pan 40 Tablet', 'Pantoprazole 40 mg', 'Alkem', 'Strip of 15 tablets', 165, 142, true, true, 'Digestive Care'),
  m('KDC-MD-0006', 'Shelcal 500 Tablet', 'Calcium + Vitamin D3', 'Torrent', 'Strip of 15 tablets', 158, 142, false, true, 'Vitamins & Supplements'),
  m('KDC-MD-0007', 'Zincovit Tablet', 'Multivitamin + Zinc', 'Apex Labs', 'Strip of 15 tablets', 118, 105, false, true, 'Vitamins & Supplements'),
  m('KDC-MD-0008', 'Montek LC Tablet', 'Montelukast + Levocetirizine', 'Sun Pharma', 'Strip of 10 tablets', 212, 189, true, false, 'Respiratory'),
]

const t = (id: string, name: string, short: string, category: string, parameters: number, price: number, mrp: number, fasting: string, reportIn: string, description: string): LabTest => ({ id, name, short, category, parameters, price, mrp, fasting, reportIn, homeCollection: true, description, status: 'active' })
export const BLUEPRINT_TESTS: LabTest[] = [
  t('KDC-LT-001', 'HbA1c (Glycosylated Haemoglobin)', 'HbA1c', 'Diabetes', 2, 549, 790, 'Not required', '12 hours', 'Measures average blood glucose over the previous 8–12 weeks.'),
  t('KDC-LT-002', 'Lipid Profile — Complete', 'Lipid Profile', 'Cardiac', 9, 699, 1100, '10–12 hours', '12 hours', 'Evaluates total cholesterol, triglycerides, HDL, LDL and VLDL.'),
  t('KDC-LT-003', 'Complete Blood Count (CBC)', 'CBC', 'Routine', 24, 399, 600, 'Not required', '8 hours', 'A broad screen of red cells, white cells and platelets.'),
  t('KDC-LT-004', 'Thyroid Profile (T3, T4, TSH)', 'Thyroid Profile', 'Thyroid', 3, 499, 800, 'Not required', '12 hours', 'Assesses thyroid function and monitors thyroxine replacement.'),
  t('KDC-LT-005', 'Vitamin D (25-OH)', 'Vitamin D', 'Vitamin', 1, 999, 1500, 'Not required', '24 hours', 'The standard marker of vitamin D sufficiency and deficiency.'),
  t('KDC-LT-006', 'Liver Function Test (LFT)', 'LFT', 'Liver', 12, 649, 980, '8 hours', '12 hours', 'Evaluates liver enzymes, bilirubin and proteins.'),
  t('KDC-LT-007', 'Kidney Function Test (KFT)', 'KFT', 'Kidney', 10, 699, 1050, '8 hours', '12 hours', 'Assesses urea, creatinine, uric acid and electrolytes.'),
  t('KDC-LT-008', 'KDC+ Full Body Checkup — Advanced', 'Full Body Advanced', 'Full Body Checkup', 84, 2499, 5600, '10–12 hours', '24 hours', 'A comprehensive 84-parameter screen with a free physician report review.'),
]

export const BLUEPRINT_LABS = [
  { id: 'KDC-LB-001', name: 'Dr. Lal PathLabs', rating: 4.8, reviews: 4210, locality: 'Banjara Hills', nabl: 'NABL MC-2184' },
  { id: 'KDC-LB-002', name: 'Vijaya Diagnostic Centre', rating: 4.7, reviews: 3860, locality: 'Somajiguda', nabl: 'NABL MC-3307' },
  { id: 'KDC-LB-003', name: 'Apollo Diagnostics', rating: 4.6, reviews: 2940, locality: 'Jubilee Hills', nabl: 'NABL MC-2750' },
  { id: 'KDC-LB-004', name: 'Thyrocare', rating: 4.5, reviews: 5120, locality: 'Madhapur', nabl: 'NABL MC-1982' },
]

export const BLUEPRINT_PLANS: Plan[] = [
  { id: 'annual', name: '12 months', price: 2500, months: 12, discount: 25, tag: 'Best value', best: true, active: true },
  { id: 'half', name: '6 months', price: 1499, months: 6, discount: 15, active: true },
  { id: 'quarter', name: '3 months', price: 849, months: 3, discount: 10, active: true },
]

export const BLUEPRINT_PLAN_CONFIG: PlanConfig = {
  discount: { consultations: 25, pharmacy: 25, diagnostics: 25 },
  headlineDiscount: 25,
}

/** Aarav's real savings ledger from the patient app, summed per category at 25%. */
export const AARAV_SAVED = { consultations: 1225, pharmacy: 1218, diagnostics: 932 }
