/**
 * Prescriptions doctors sent to this pharmacy after in-clinic consultations (the nearest
 * partner pharmacy gets them, so the patient can collect the medicines). Partner portal:
 * `/pharmacy-portal/prescriptions`. Live only.
 */
import { api, saveBlob } from "@/lib/api/http";
import type { Paged } from "@/types";
import { printPdf } from "./documents";

export type RxShareStatus = "new" | "viewed" | "dispensed" | "withdrawn";
export type RxInboxFilter = "open" | RxShareStatus | "";
export type RxCallOutcome =
  "will_collect" | "not_collecting" | "no_answer" | "call_back";

export interface RxInboxRow {
  code: string;
  status: RxShareStatus;
  /** The prescription itself: issued, or cancelled by the doctor. */
  rxStatus: "issued" | "cancelled" | "draft";
  patient: { name: string | null; age: number | null; gender: string | null };
  doctor: { name: string; clinic: string | null };
  items: number;
  medicines: string[];
  matchedBy: string;
  sentAt: string;
  viewedAt: string | null;
  dispensedAt: string | null;
  dispensedByName: string | null;
  dispenseNote: string | null;
  validUntil: string | null;
  withdrawnAt: string | null;
  /** The latest call to the patient about collecting. */
  call: {
    outcome: RxCallOutcome | null;
    note: string | null;
    count: number;
    at: string | null;
    by: string | null;
  };
}

/** How many prescriptions sit in each inbox tab (ignores the search). */
export interface RxInboxCounts {
  open: number;
  dispensed: number;
  withdrawn: number;
  all: number;
}

export interface RxItem {
  name: string;
  strength: string | null;
  generic: string;
  dosage: string;
  frequency: string;
  duration: string;
  food: string | null;
  instructions: string | null;
}

export interface RxDocument {
  code: string;
  status: "issued" | "cancelled" | "draft";
  active: boolean;
  appointmentCode: string;
  mode: "video" | "audio" | "clinic";
  doctor: {
    code: string;
    name: string;
    qualification: string | null;
    specialty: string | null;
    regNo: string | null;
    council: string | null;
    clinic: string | null;
  };
  patient: { name: string | null; age: number | null; gender: string | null };
  vitals: { bp?: string; pulse?: string; weight?: string; spo2?: string };
  diagnosis: string[];
  items: RxItem[];
  advice: string[];
  investigations: string[];
  followUp: {
    required: boolean;
    date: string | null;
    mode: string | null;
    note: string | null;
  };
  issuedAt: string | null;
  validUntil: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
}

export interface RxDetail {
  prescription: RxDocument;
  share: RxInboxRow;
}

const BASE = "/pharmacy-portal/prescriptions";
const one = (code: string) => `${BASE}/${encodeURIComponent(code)}`;

export function listRxInbox(params: {
  status?: RxInboxFilter;
  q?: string;
  page?: number;
  limit?: number;
}) {
  const query: Record<string, string> = {};
  if (params.status) query.status = params.status;
  if (params.q?.trim()) query.q = params.q.trim();
  query.page = String(params.page ?? 1);
  query.limit = String(params.limit ?? 25);
  return api.get<Paged<RxInboxRow> & { counts?: RxInboxCounts }>(BASE, query);
}

/** Opening it marks it viewed (the doctor and patient see that the pharmacy has it). */
export function getRx(code: string) {
  return api.get<RxDetail>(one(code));
}

export function dispenseRx(code: string, note?: string) {
  return api.post<RxDetail>(
    `${one(code)}/dispense`,
    note?.trim() ? { note: note.trim() } : {},
  );
}

/** The patient's number (audited on the server); only while the prescription is open here. */
export function rxContact(code: string) {
  return api.post<{
    name: string | null;
    mobile: string;
    whose: "patient" | "account_holder";
  }>(`${one(code)}/contact`, {});
}

export function logRxCall(code: string, outcome: RxCallOutcome, note?: string) {
  return api.post<RxDetail>(`${one(code)}/call`, {
    outcome,
    ...(note?.trim() ? { note: note.trim() } : {}),
  });
}

export async function downloadRxPdf(code: string) {
  const { blob, name } = await api.file(`${one(code)}/pdf`);
  saveBlob(blob, name ?? `Prescription-${code}.pdf`);
}

export function printRxPdf(code: string) {
  return printPdf(`${one(code)}/pdf`, `Prescription ${code}`);
}
