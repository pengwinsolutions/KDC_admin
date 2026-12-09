"use client";
import Link from "next/link";
import { useCallback, useDeferredValue, useState } from "react";
import { ChevronRight, FileText, Search, Stethoscope } from "lucide-react";
import {
  EmptyState,
  ErrorState,
  PageHeader,
  StatusBadge,
} from "@/components/data/primitives";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useResource } from "@/hooks/useResource";
import { date, dateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  listRxInbox,
  type RxInboxFilter,
  type RxInboxRow,
} from "@/services/portal/prescriptions";
import { CountTabs } from "../../kdc-store/ui";
import { CALL_OUTCOME, RX_STATUS, ageGender, isExpired } from "./shared";

const TABS: { key: 'open' | 'dispensed' | 'withdrawn' | ''; label: string }[] = [
  { key: "open", label: "To dispense" },
  { key: "dispensed", label: "Dispensed" },
  { key: "withdrawn", label: "Withdrawn" },
  { key: "", label: "All" },
];

/**
 * Partner portal → Prescriptions: what doctors issued after in-clinic consultations near
 * this store. The patient may walk in to collect the medicines; the pharmacist checks the
 * prescription here (or scans the code on the patient's PDF) and records the dispensing.
 */
export function PrescriptionsInboxScreen() {
  const [tab, setTab] = useState<RxInboxFilter>("open");
  const [q, setQ] = useState("");
  const term = useDeferredValue(q);
  const fetcher = useCallback(
    () => listRxInbox({ status: tab, q: term, limit: 50 }),
    [tab, term],
  );
  const res = useResource(fetcher, `${tab}:${term}`, { keepOnError: true });
  const rows = res.data?.rows ?? [];
  return (
    <>
      <PageHeader
        title="Prescriptions"
        description="Prescriptions doctors issued after in-clinic visits near your store. The patient may come to collect the medicines: check the prescription, dispense, and mark it dispensed."
      />
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <CountTabs<RxInboxFilter>
            label="Prescriptions"
            value={tab}
            onChange={setTab}
            tabs={TABS.map((t) => ({
              ...t,
              count: res.data?.counts
                ? res.data.counts[t.key || "all"]
                : t.key === tab && res.data
                  ? res.data.total
                  : null,
            }))}
          />
        </div>
        <div className="relative w-full sm:w-72">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-300"
            aria-hidden
          />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Patient, doctor, medicine or code"
            aria-label="Search prescriptions"
            className="pl-9"
          />
        </div>
      </div>
      {res.error && !res.data ? (
        <ErrorState message={res.error} onRetry={res.reload} />
      ) : !res.data ? (
        <div className="grid gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-24 w-full rounded-card" />
          ))}
        </div>
      ) : !rows.length ? (
        <div className="rounded-card bg-white shadow-tile">
          <EmptyState
            title={
              term
                ? "No matches"
                : tab === "open"
                  ? "Nothing to dispense"
                  : "No prescriptions"
            }
            body={
              term
                ? "Try the patient’s name, the doctor, a medicine or the prescription code."
                : "When a doctor near your store issues a prescription after an in-clinic consultation, it appears here and you get a notification."
            }
          />
        </div>
      ) : (
        <ul className="grid gap-2.5">
          {rows.map((r) => (
            <RxRow key={r.code} r={r} />
          ))}
        </ul>
      )}
    </>
  );
}

function RxRow({ r }: { r: RxInboxRow }) {
  const s = RX_STATUS[r.status];
  const expired =
    r.status !== "dispensed" &&
    r.status !== "withdrawn" &&
    isExpired(r.validUntil);
  const fresh = r.status === "new";
  return (
    <li>
      <Link
        href={`/pharmacy-portal/prescriptions/${encodeURIComponent(r.code)}`}
        className={cn(
          "group flex items-center gap-4 rounded-card bg-white p-4 shadow-tile ring-1 transition hover:ring-brand-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500",
          fresh ? "ring-brand-200" : "ring-ink-100",
        )}
      >
        <span
          className={cn(
            "grid size-11 shrink-0 place-items-center rounded-tile",
            fresh ? "bg-brand-600 text-white" : "bg-ink-50 text-ink-500",
          )}
        >
          <FileText className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-display text-title-sm font-bold text-ink-900">
              {r.patient.name ?? "Patient"}
            </p>
            {ageGender(r.patient) ? (
              <span className="text-caption text-ink-500">
                {ageGender(r.patient)}
              </span>
            ) : null}
            <StatusBadge
              label={expired ? "Expired" : s.label}
              tone={expired ? "neutral" : s.tone}
            />
            {r.call?.outcome &&
            r.status !== "dispensed" &&
            r.status !== "withdrawn" ? (
              <StatusBadge
                label={`Called: ${CALL_OUTCOME[r.call.outcome].label}`}
                tone={CALL_OUTCOME[r.call.outcome].tone}
              />
            ) : null}
          </div>
          <p className="mt-0.5 truncate text-body-sm text-ink-700">
            {r.medicines.length
              ? r.medicines.slice(0, 3).join(" · ") +
                (r.medicines.length > 3
                  ? ` +${r.medicines.length - 3} more`
                  : "")
              : "Advice and tests only"}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-caption text-ink-400">
            <span className="inline-flex items-center gap-1">
              <Stethoscope className="size-3.5" aria-hidden />
              {r.doctor.name}
              {r.doctor.clinic ? `, ${r.doctor.clinic}` : ""}
            </span>
            <span className="tnum">· {r.code}</span>
          </p>
          {/* On phones the dates sit under the details; on wider screens, in their own column. */}
          <p className="tnum mt-0.5 text-caption text-ink-500 sm:hidden">
            {when(r)}
          </p>
        </div>
        <div className="tnum hidden shrink-0 text-right sm:block">
          <p className="text-caption text-ink-500">{when(r)}</p>
          {r.validUntil &&
          r.status !== "withdrawn" &&
          r.status !== "dispensed" ? (
            <p className="text-caption text-ink-400">
              Valid until {date(r.validUntil)}
            </p>
          ) : null}
        </div>
        <ChevronRight
          className="size-4 shrink-0 text-ink-300 transition group-hover:text-brand-600"
          aria-hidden
        />
      </Link>
    </li>
  );
}

function when(r: RxInboxRow): string {
  if (r.status === "dispensed") return `Dispensed ${dateTime(r.dispensedAt)}`;
  if (r.status === "withdrawn")
    return `Withdrawn ${dateTime(r.withdrawnAt ?? r.sentAt)}`;
  return `Received ${dateTime(r.sentAt)}`;
}
