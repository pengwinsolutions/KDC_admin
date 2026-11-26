"use client";
import Link from "next/link";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { Download, Printer } from "lucide-react";
import {
  EmptyState,
  ErrorState,
  PageHeader,
  Panel,
} from "@/components/data/primitives";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useResource } from "@/hooks/useResource";
import { saveBlob } from "@/lib/api/http";
import { errorText } from "@/lib/api/errors";
import { count, date } from "@/lib/format";
import {
  getRegister,
  registerCsv,
  type RegisterRow,
  type RegisterSchedule,
} from "@/services/portal/compliance";
import { useSessionStore } from "@/store/session.store";
import { CountTabs, useUrlSync } from "../kdc-store/ui";
import { addDays, FieldError, todayIso, useCan } from "./settings/shared";

const SCHEDULES: RegisterSchedule[] = ["H1", "X"];
const ABOUT: Record<RegisterSchedule, string> = {
  H1: "Schedule H1 drugs (third-generation antibiotics, anti-TB drugs, some habit-forming drugs): keep this register for 3 years and show it on inspection.",
  X: "Schedule X drugs (narcotic and psychotropic substances): keep this register, with the prescription copies, for 2 years.",
};
const MAX_DAYS = 366;

/** Schedule H1 / X registers from delivered orders (reports.view); CSV export with reports.export; print-friendly. */
export function RegistersScreen({
  initialSchedule = "H1",
  initialFrom,
  initialTo,
}: {
  initialSchedule?: RegisterSchedule;
  initialFrom?: string;
  initialTo?: string;
}) {
  const can = useCan();
  const store = useSessionStore((s) => s.session?.pharmacy?.name);
  const sync = useUrlSync();
  const [schedule, setScheduleState] =
    useState<RegisterSchedule>(initialSchedule);
  const [from, setFrom] = useState(initialFrom ?? addDays(todayIso(), -30));
  const [to, setTo] = useState(initialTo ?? todayIso());
  const [busy, setBusy] = useState(false);
  const rangeError =
    !from || !to
      ? "Choose both dates."
      : from > to
        ? "The start date is after the end date."
        : (new Date(to).getTime() - new Date(from).getTime()) / 86_400_000 >
            MAX_DAYS
          ? "Up to a year at a time."
          : to > todayIso()
            ? "The end date is in the future."
            : null;
  const fetch = useCallback(
    () =>
      rangeError ? Promise.resolve(null) : getRegister(schedule, from, to),
    [schedule, from, to, rangeError],
  );
  const res = useResource(fetch, `${schedule}|${from}|${to}`);
  const reg = res.data;
  const setSchedule = (s: RegisterSchedule) => {
    setScheduleState(s);
    sync({ schedule: s === "H1" ? null : s });
  };
  const setRange = (f: string, t: string) => {
    setFrom(f);
    setTo(t);
    sync({ from: f, to: t });
  };

  const exportCsv = async () => {
    setBusy(true);
    try {
      const { blob, name } = await registerCsv(schedule, from, to);
      saveBlob(
        blob,
        name ??
          `schedule-${schedule.toLowerCase()}-register-${from}-to-${to}.csv`,
      );
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const presets: { label: string; days: number }[] = [
    { label: "Last 7 days", days: 7 },
    { label: "Last 30 days", days: 30 },
    { label: "Last 90 days", days: 90 },
  ];

  return (
    <>
      <div className="print:hidden">
        <PageHeader
          title="Drug registers"
          description="The Schedule H1 and Schedule X registers, built from delivered orders: one line per batch dispensed."
          actions={
            <>
              <Button
                variant="secondary"
                onClick={() => window.print()}
                disabled={!reg?.rows.length}
                className="print:hidden"
              >
                <Printer />
                Print
              </Button>
              {can("reports.export") ? (
                <Button
                  variant="secondary"
                  onClick={() => void exportCsv()}
                  disabled={busy || !reg?.rows.length}
                  className="print:hidden"
                >
                  <Download />
                  {busy ? "Exporting…" : "Export CSV"}
                </Button>
              ) : null}
            </>
          }
        />
      </div>
      <div className="print:hidden">
        <CountTabs<RegisterSchedule>
          label="Schedule"
          value={schedule}
          onChange={setSchedule}
          tabs={SCHEDULES.map((s) => ({
            key: s,
            label: `Schedule ${s}`,
            count: s === schedule ? (reg?.total ?? null) : null,
          }))}
        />
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <div>
            <Label htmlFor="reg-from">From</Label>
            <Input
              id="reg-from"
              type="date"
              value={from}
              max={to || todayIso()}
              onChange={(e) => setRange(e.target.value, to)}
              className="tnum w-40"
              aria-invalid={Boolean(rangeError)}
            />
          </div>
          <div>
            <Label htmlFor="reg-to">To</Label>
            <Input
              id="reg-to"
              type="date"
              value={to}
              min={from}
              max={todayIso()}
              onChange={(e) => setRange(from, e.target.value)}
              className="tnum w-40"
              aria-invalid={Boolean(rangeError)}
            />
          </div>
          <div className="flex flex-wrap gap-1">
            {presets.map((p) => (
              <Button
                key={p.days}
                variant="ghost"
                size="sm"
                onClick={() =>
                  setRange(addDays(todayIso(), -p.days), todayIso())
                }
              >
                {p.label}
              </Button>
            ))}
          </div>
          <FieldError>{rangeError}</FieldError>
        </div>
      </div>
      {/* Print header: the register's identity on paper. */}
      <div className="mb-3 hidden print:block">
        <h2 className="text-lg font-bold">
          Drug register: Schedule {schedule}
        </h2>
        <p className="text-sm">
          {store ?? "Store"} · {date(from)} to {date(to)} ·{" "}
          {count(reg?.total ?? 0)} entr{reg?.total === 1 ? "y" : "ies"} ·
          printed {date(new Date().toISOString())}
        </p>
      </div>
      <Panel
        title={`Schedule ${schedule} register`}
        description={ABOUT[schedule]}
        flush
        className="print:shadow-none"
      >
        {res.error ? (
          <ErrorState message={res.error} onRetry={res.reload} />
        ) : res.loading && !reg ? (
          <div className="space-y-2 p-5">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-9 w-full" />
            ))}
          </div>
        ) : !reg?.rows.length ? (
          <EmptyState
            title={`No Schedule ${schedule} medicines dispensed`}
            body={`Nothing on the register between ${date(from)} and ${date(to)}. Lines appear when an order with a Schedule ${schedule} medicine is delivered.`}
          />
        ) : (
          <RegisterTable rows={reg.rows} />
        )}
      </Panel>
      {reg && reg.total > reg.rows.length ? (
        <p className="mt-2 text-caption text-ink-400">
          Showing {count(reg.rows.length)} of {count(reg.total)} lines: export
          the CSV for all of them.
        </p>
      ) : null}
    </>
  );
}

function RegisterTable({ rows }: { rows: RegisterRow[] }) {
  const th =
    "px-3 py-2 text-left font-medium whitespace-nowrap print:px-1.5 print:py-1";
  const td = "px-3 py-2 align-top print:px-1.5 print:py-1";
  return (
    <div className="scrollbar-thin overflow-x-auto print:overflow-visible">
      <table className="w-full text-body-sm print:text-[9pt]">
        <caption className="sr-only">Register lines</caption>
        <thead>
          <tr className="border-b border-ink-50 text-caption text-ink-400 print:border-ink-300 print:text-ink-700">
            <th scope="col" className={th}>
              Date
            </th>
            <th scope="col" className={th}>
              Invoice / order
            </th>
            <th scope="col" className={th}>
              Patient
            </th>
            <th scope="col" className={th}>
              Prescriber
            </th>
            <th scope="col" className={th}>
              Rx date
            </th>
            <th scope="col" className={th}>
              Drug
            </th>
            <th scope="col" className={`${th} text-right`}>
              Qty
            </th>
            <th scope="col" className={th}>
              Batch · expiry
            </th>
            <th scope="col" className={th}>
              Dispensed by
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-50 print:divide-ink-200">
          {rows.map((r, i) => (
            <tr
              key={`${r.orderCode}-${r.drug.code}-${r.batchNo}-${i}`}
              className="break-inside-avoid hover:bg-ink-50/40"
            >
              <td className={`${td} tnum whitespace-nowrap`}>{date(r.date)}</td>
              <td className={td}>
                <div className="tnum whitespace-nowrap text-ink-800">
                  {r.invoiceNo ?? "—"}
                </div>
                <Link
                  href={`/pharmacy-portal/orders/${encodeURIComponent(r.orderCode)}`}
                  className="tnum text-caption text-brand-700 hover:underline print:text-ink-600 print:no-underline"
                >
                  {r.orderCode}
                </Link>
              </td>
              <td className={td}>
                <div className="font-medium text-ink-800">
                  {r.patient.name ?? "—"}
                </div>
                {r.patient.address ? (
                  <div className="max-w-[220px] text-caption text-ink-400 print:max-w-none">
                    {r.patient.address}
                  </div>
                ) : null}
              </td>
              <td className={td}>
                <div className="text-ink-800">
                  {r.prescriber.name ?? (
                    <span className="text-critical-600">Missing</span>
                  )}
                </div>
                {r.prescriber.regNo ? (
                  <div className="tnum text-caption text-ink-400">
                    Reg. {r.prescriber.regNo}
                  </div>
                ) : null}
              </td>
              <td className={`${td} tnum whitespace-nowrap`}>
                {r.rxDate ? date(r.rxDate) : "—"}
              </td>
              <td className={td}>
                <div className="font-medium text-ink-800">{r.drug.name}</div>
                <div className="tnum text-caption text-ink-400">
                  {r.drug.code}
                  {r.drug.schedule ? ` · Sch. ${r.drug.schedule}` : ""}
                </div>
              </td>
              <td className={`${td} tnum text-right font-semibold`}>
                {count(r.quantity)}
              </td>
              <td className={td}>
                <div className="tnum whitespace-nowrap">{r.batchNo ?? "—"}</div>
                <div className="tnum text-caption text-ink-400">
                  {r.expiryDate ? `exp ${date(r.expiryDate)}` : ""}
                </div>
              </td>
              <td className={td}>
                <div className="text-ink-800">{r.dispensedBy.name ?? "—"}</div>
                {r.dispensedBy.regNo ? (
                  <div className="tnum text-caption text-ink-400">
                    Reg. {r.dispensedBy.regNo}
                  </div>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
