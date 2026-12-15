/**
 * The KDC+ Assistant (the app's services/live/assistant.ts): an AI chat for app and general health
 * questions. Nothing is stored on the server. Until an admin switches the AI on, answers come from
 * the Help FAQs.
 */
import { api } from '@/lib/api/http'
import { listFaqs } from './patient-account'

export interface AssistantTurn {
  role: 'user' | 'assistant'
  text: string
}
/** The server's limits: turns per request, characters per message. */
const HISTORY = 20
export const MAX_LENGTH = 2000

export const getAssistantStatus = () => api.get<{ available: boolean }>('/patient/assistant')
export const askAssistant = (turns: AssistantTurn[]) => api.post<{ reply: string }>('/patient/assistant/chat', { messages: turns.slice(-HISTORY) })

interface QA {
  question: string
  answer: string
}
const STOP = new Set('a an and are can do does for from how i in is it me my of on or the to was what when where which who why will with you your'.split(' '))
const words = (s: string) => s.toLowerCase().match(/[a-z0-9]+/g)?.filter((w) => w.length > 1 && !STOP.has(w)).map((w) => w.replace(/(ing|ed|es|s)$/, '')) ?? []

/** The FAQs that share the most keywords with the question (question words count double), best first. */
function matchFaqs(question: string, faqs: QA[]): QA[] {
  const asked = new Set(words(question))
  return faqs
    .map((f) => {
      const q = new Set(words(f.question))
      const a = new Set(words(f.answer))
      return { f, n: [...asked].reduce((n, w) => n + (q.has(w) ? 2 : a.has(w) ? 1 : 0), 0) }
    })
    .filter((x) => x.n >= 2)
    .sort((x, y) => y.n - x.n)
    .map((x) => x.f)
}

/** The app's built-in answers, in the website's words. */
const BUILT_IN: QA[] = [
  { question: 'How do I book a lab test or home blood test?', answer: 'Open Lab tests, choose your test or package, then pick a lab, home sample collection or a lab visit, and a time slot, and pay. Track the booking under Orders.' },
  { question: 'How do I prepare for a fasting test?', answer: 'Most fasting blood tests need 8–12 hours without food; plain water is usually fine. Follow the instructions on your booking, and ask your doctor before skipping any regular medicine.' },
  { question: 'What is the collection code for home sample collection?', answer: 'When the KDC+ agent arrives, tell them the 4-digit collection code shown on your lab booking under Orders. Never share it with anyone else.' },
  { question: 'Where are my lab test reports?', answer: 'Reports appear under Lab reports as soon as the lab uploads them, and the booking under Orders links to them.' },
  { question: 'How do I order medicines?', answer: 'Open Pharmacy, search for your medicines or upload a prescription, then choose delivery or store pickup and pay. Prescription medicines need a valid prescription.' },
  { question: 'Where is my medicine order? How do I track delivery?', answer: 'Open Orders and choose your order to see its status and delivery updates.' },
  { question: 'How do I upload a prescription?', answer: 'Open Pharmacy, choose “Upload a prescription” and add a clear photo or PDF of it. We’ll prepare your order from it.' },
  { question: 'How do I book a doctor consultation or appointment?', answer: 'Open Book a doctor, pick a doctor, choose a video or clinic visit, select a date and time slot, and pay. Your booking then appears under Appointments.' },
  { question: 'How do I join my video consultation call?', answer: 'At the booked time, open Appointments, choose your appointment and join the waiting room from there. Allow camera and microphone access when the browser asks.' },
  { question: 'How do I share reports with my doctor?', answer: 'Add them on the booking summary, or open the appointment and use “Reports for your doctor”. You can add or remove reports until the consultation ends.' },
  { question: 'How do I cancel or reschedule an appointment or booking?', answer: 'Open the booking under Appointments or Orders to see the options available for it. Refunds follow the Cancellation & Refund Policy in Settings. If you can’t find what you need, choose “Talk to support”.' },
  { question: 'Where is my prescription from the doctor?', answer: 'Open Prescriptions, or the consultation under Appointments.' },
  { question: 'How do refunds work? When will I get my refund money?', answer: 'Refunds follow the Cancellation & Refund Policy in Settings and go back to the way you paid. If a refund hasn’t reached you, choose “Talk to support”.' },
  { question: 'What payment methods can I use to pay?', answer: 'You can pay with UPI, cards, net banking and wallets. Cash is accepted for some home collections and deliveries.' },
  { question: 'How do I add a family member?', answer: 'Open Profile & family, then Family members. You can then book consultations, tests and medicines for them.' },
  { question: 'How do I change my address?', answer: 'Open Profile & family, then Saved addresses, to add, edit or remove an address.' },
  { question: 'What is KDC+ Plus membership?', answer: 'KDC+ Plus gives you lower prices on consultations, medicines and lab tests. See your plan and savings under KDC+ Plus.' },
  { question: 'How do I contact customer support or customer care?', answer: 'Choose “Talk to support” to send our team a message, or “Call support” to phone them. Replies appear under Help & support.' },
]

const EMERGENCY = /chest pain|can['’]?t breathe|breathing|unconscious|faint|stroke|seizure|fits|bleeding|overdose|poison|heart attack|emergency|accident/i
const SELF_HARM = /suicid|kill myself|end my life|self.?harm|hurt myself/i

/** Answers from the Help FAQs (published ones first, then the built-in ones). */
export async function answerFromHelp(question: string): Promise<string> {
  if (SELF_HARM.test(question)) return 'I’m really sorry you’re feeling this way. Please call Tele-MANAS on 14416 (free, 24×7), or 112 if you’re in immediate danger, and reach out to someone you trust.'
  if (EMERGENCY.test(question)) return 'This may be an emergency. Call 108 for an ambulance or go to the nearest emergency department right now.'
  const published: QA[] = await listFaqs().catch(() => [])
  const [best, ...rest] = matchFaqs(question, [...published, ...BUILT_IN])
  if (!best) return 'I couldn’t find an answer to that. Choose “Talk to support” below and our team will help you. For health concerns, please book a consultation with a KDC+ doctor.'
  const related = rest.slice(0, 2).map((f) => `• ${f.question}`)
  return [best.answer, ...(related.length ? ['', 'Related:', ...related] : [])].join('\n')
}
