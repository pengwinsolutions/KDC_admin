"use client";
import Link from "next/link";
import { useCallback, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Copy,
  Download,
  PhoneCall,
  PhoneOutgoing,
  Printer,
} from "lucide-react";
import { toast } from "sonner";
import {
  ErrorState,
  KV,
  PageHeader,
  Panel,
  StatusBadge,
} from "@/components/data/primitives";
import { SimpleTable } from "@/components/data/simple-table";
import { NoAccess } from "@/components/layout/no-access";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useResource } from "@/hooks/useResource";
import { errorText } from "@/lib/api/errors";
import { date, dateTime } from "@/lib/format";
import { act } from "@/lib/task";
import {
  dispenseRx,
  downloadRxPdf,
  getRx,
  logRxCall,
  printRxPdf,
  rxContact,
  type RxCallOutcome,
  type RxDetail,
  type RxItem,
} from "@/services/portal/prescriptions";
import { openForm } from "@/store/overlay.store";
import { useCan } from "../wave5-ui";
import {
  CALL_OUTCOME,
  RX_STATUS,
  ageGender,
  isExpired,
  vitalsLine,
  withStrength,
} from "./shared";

const MODE: Record<string, string> = {
  clinic: "In-clinic consultation",
  video: "Video consultation",
  audio: "Audio consultation",
};

/** One prescription sent to the store: read it, print it, record the dispensing. */
export function PrescriptionDetailScreen({ code }: { code: string }) {
  const { can, ready } = useCan();
  const fetcher = useCallback(() => getRx(code), [code]);
  const res = useResource(fetcher, code, { keepOnError: true });
  const [override, setOverride] = useState<RxDetail | null>(null);
  const data = override ?? res.data;
  const [busy, setBusy] = useState<"print" | "pdf" | null>(null);

  if (ready && !can("prescriptions.view"))
    return (
      <NoAccess
        what="prescriptions"
        home="/pharmacy-portal"
        homeLabel="Back to overview"
        hint="Ask the store’s owner for access to prescriptions."
      />
    );
  if (res.error && !data)
    return <ErrorState message={res.error} onRetry={res.reload} />;
  if (!data)
    return (
      <div className="grid gap-3">
        <Skeleton className="h-16 w-full rounded-card" />
        <Skeleton className="h-64 w-full rounded-card" />
      </div>
    );

  const { prescription: rx, share } = data;
  const expired = isExpired(rx.validUntil);
  const withdrawn = share.status === "withdrawn" || rx.status === "cancelled";
  const canDispense =
    can("prescriptions.approve") &&
    !withdrawn &&
    !expired &&
    share.status !== "dispensed";
  // Calling needs either permission: the standard staff preset has approve, a front-desk caller edit.
  const canCall =
    (can("prescriptions.approve") || can("prescriptions.edit")) &&
    !withdrawn &&
    !expired &&
    share.status !== "dispensed";
  const status = RX_STATUS[share.status];

  const file = async (kind: "print" | "pdf") => {
    setBusy(kind);
    try {
      await (kind === "print" ? printRxPdf(code) : downloadRxPdf(code));
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(null);
    }
  };
  const dispense = () =>
    openForm<{ note: string }>({
      title: "Mark as dispensed",
      description: `Record that you handed over the medicines on ${rx.code} to ${rx.patient.name ?? "the patient"}. This is kept with your name for the drug register.`,
      fields: [
        {
          name: "note",
          label: "Note (optional)",
          type: "textarea",
          full: true,
          placeholder: "e.g. Gave 1 of 2 strips of Telma 40; rest out of stock",
          validate: (v) =>
            String(v ?? "").length > 240 ? "At most 240 characters" : undefined,
        },
      ],
      initial: { note: "" },
      submitLabel: "Mark dispensed",
      onSubmit: async (v) => {
        const next = await act(
          () => dispenseRx(code, v.note),
          "Marked as dispensed",
        );
        if (next) setOverride(next);
      },
    });

  return (
    <>
      <Link
        href="/pharmacy-portal/prescriptions"
        className="mb-3 inline-flex items-center gap-1.5 text-caption font-medium text-ink-500 hover:text-brand-700"
      >
        <ArrowLeft className="size-3.5" aria-hidden />
        All prescriptions
      </Link>
      <PageHeader
        title={
          rx.patient.name ? `${rx.patient.name}’s prescription` : "Prescription"
        }
        description={`${rx.code} · ${MODE[rx.mode] ?? rx.mode} · issued ${dateTime(rx.issuedAt)}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={() => void file("print")}
              disabled={busy !== null}
            >
              <Printer />
              {busy === "print" ? "Opening…" : "Print"}
            </Button>
            <Button
              variant="secondary"
              onClick={() => void file("pdf")}
              disabled={busy !== null}
            >
              <Download />
              {busy === "pdf" ? "Downloading…" : "PDF"}
            </Button>
            {canDispense ? (
              <Button onClick={dispense}>
                <CheckCircle2 />
                Mark dispensed
              </Button>
            ) : null}
          </div>
        }
      />

      {withdrawn ? (
        <Alert tone="danger" title="Withdrawn by the doctor: don’t dispense">
          {rx.cancelReason
            ? `Reason: ${rx.cancelReason}`
            : "The doctor cancelled this prescription."}
        </Alert>
      ) : expired && share.status !== "dispensed" ? (
        <Alert tone="warn" title="This prescription has expired">
          It was valid until {date(rx.validUntil)}. The patient needs a new one
          from their doctor.
        </Alert>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid min-w-0 content-start gap-4">
          <Panel
            title="Medicines"
            description={
              rx.items.length
                ? `${rx.items.length} prescribed`
                : "No medicines: advice and tests only"
            }
            flush
          >
            {rx.items.length ? (
              <>
                {/* Phones: one card per medicine; a five-column table doesn't fit. */}
                <ul className="divide-y divide-ink-50 sm:hidden">
                  {rx.items.map((it, i) => (
                    <li key={i} className="px-4 py-3">
                      <p className="font-semibold text-ink-900">
                        {withStrength(it.name, it.strength)}
                      </p>
                      <p className="text-caption text-ink-500">{it.generic}</p>
                      <p className="mt-1 text-body-sm text-ink-700">
                        {[it.dosage, it.frequency, it.duration]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      {it.food || it.instructions ? (
                        <p className="text-caption text-ink-500">
                          {[it.food, it.instructions]
                            .filter(Boolean)
                            .join(". ")}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
                <div className="hidden sm:block">
                  <SimpleTable<RxItem & { i: number }>
                    rows={rx.items.map((it, i) => ({ ...it, i }))}
                    rowKey={(r) => String(r.i)}
                    columns={[
                      {
                        key: "name",
                        header: "Medicine",
                        cell: (r) => (
                          <div>
                            <p className="font-semibold text-ink-900">
                              {withStrength(r.name, r.strength)}
                            </p>
                            <p className="text-caption text-ink-500">
                              {r.generic}
                            </p>
                          </div>
                        ),
                      },
                      { key: "dose", header: "Dose", cell: (r) => r.dosage },
                      {
                        key: "freq",
                        header: "Frequency",
                        cell: (r) => r.frequency,
                      },
                      {
                        key: "dur",
                        header: "Duration",
                        cell: (r) => r.duration,
                      },
                      {
                        key: "how",
                        header: "Instructions",
                        cell: (r) =>
                          [r.food, r.instructions].filter(Boolean).join(". ") ||
                          "—",
                      },
                    ]}
                  />
                </div>
              </>
            ) : null}
          </Panel>
          <Panel title="Clinical notes">
            <KV
              items={[
                ["Diagnosis", rx.diagnosis.join("; ") || "—"],
                ["Vitals", vitalsLine(rx.vitals) || "—"],
                ["Advice", rx.advice.length ? rx.advice.join("; ") : "—"],
                [
                  "Tests advised",
                  rx.investigations.length ? rx.investigations.join("; ") : "—",
                ],
              ]}
            />
          </Panel>
        </div>
        <div className="grid content-start gap-4">
          <Panel
            title="Status"
            actions={
              <StatusBadge
                label={
                  expired && share.status !== "dispensed" && !withdrawn
                    ? "Expired"
                    : status.label
                }
                tone={
                  expired && share.status !== "dispensed" && !withdrawn
                    ? "neutral"
                    : status.tone
                }
              />
            }
          >
            <KV
              className="sm:grid-cols-1"
              items={[
                ["Received", dateTime(share.sentAt)],
                ["Why your store", share.matchedBy],
                ...(withdrawn
                  ? ([
                      [
                        "Withdrawn",
                        dateTime(share.withdrawnAt ?? rx.cancelledAt),
                      ],
                    ] as [string, string][])
                  : ([["Valid until", date(rx.validUntil)]] as [
                      string,
                      string,
                    ][])),
                ...(share.status === "dispensed"
                  ? ([
                      [
                        "Dispensed",
                        `${dateTime(share.dispensedAt)}${share.dispensedByName ? ` by ${share.dispensedByName}` : ""}`,
                      ],
                      ...(share.dispenseNote
                        ? [["Note", share.dispenseNote]]
                        : []),
                    ] as [string, string][])
                  : []),
              ]}
            />
          </Panel>
          <Panel title="Patient">
            <KV
              className="sm:grid-cols-1"
              items={[
                ["Name", rx.patient.name ?? "—"],
                ["Age / gender", ageGender(rx.patient) || "—"],
              ]}
            />
            <CallPatient
              code={rx.code}
              call={share.call}
              canCall={canCall}
              onLogged={setOverride}
            />
          </Panel>
          <Panel title="Prescriber">
            <KV
              className="sm:grid-cols-1"
              items={[
                [
                  "Doctor",
                  [rx.doctor.name, rx.doctor.qualification]
                    .filter(Boolean)
                    .join(", "),
                ],
                [
                  "Registration",
                  [rx.doctor.regNo, rx.doctor.council]
                    .filter(Boolean)
                    .join(" · ") || "—",
                ],
                ["Clinic", rx.doctor.clinic ?? "—"],
              ]}
            />
          </Panel>
        </div>
      </div>
    </>
  );
}

function Alert({
  tone,
  title,
  children,
}: {
  tone: "danger" | "warn";
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div
      role="alert"
      className={
        tone === "danger"
          ? "mb-4 flex gap-3 rounded-card bg-critical-50 p-4 text-critical-800 ring-1 ring-critical-100"
          : "mb-4 flex gap-3 rounded-card bg-caution-50 p-4 text-caution-800 ring-1 ring-caution-100"
      }
    >
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div>
        <p className="font-semibold">{title}</p>
        <p className="text-body-sm">{children}</p>
      </div>
    </div>
  );
}

const OUTCOMES: { value: RxCallOutcome; label: string }[] = [
  { value: "will_collect", label: "Will come to collect" },
  {
    value: "not_collecting",
    label: "Not collecting (buying elsewhere / not needed)",
  },
  { value: "no_answer", label: "No answer" },
  { value: "call_back", label: "Asked to call back later" },
];

/**
 * Ask the patient whether they will come for the medicines. The number is fetched only
 * when asked for (each reveal is audited) and never kept once the page is left.
 */
function CallPatient({
  code,
  call,
  canCall,
  onLogged,
}: {
  code: string;
  call: RxDetail["share"]["call"];
  canCall: boolean;
  onLogged: (d: RxDetail) => void;
}) {
  const [contact, setContact] = useState<{
    name: string | null;
    mobile: string;
    whose: "patient" | "account_holder";
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const outcome = call.outcome ? CALL_OUTCOME[call.outcome] : null;

  const reveal = async () => {
    setLoading(true);
    try {
      setContact(await rxContact(code));
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setLoading(false);
    }
  };
  const record = () =>
    openForm<{ outcome: string; note: string }>({
      title: "Record the call",
      description: "What did the patient say about collecting the medicines?",
      fields: [
        {
          name: "outcome",
          label: "Result",
          type: "select",
          required: true,
          full: true,
          options: OUTCOMES,
        },
        {
          name: "note",
          label: "Note (optional)",
          type: "textarea",
          full: true,
          placeholder: "e.g. Will come after 6 pm; keep 2 strips aside",
          validate: (v) =>
            String(v ?? "").length > 240 ? "At most 240 characters" : undefined,
        },
      ],
      // No default: the result must be chosen, or start from the last one when calling again.
      initial: { outcome: call.outcome ?? "", note: "" },
      submitLabel: "Save",
      onSubmit: async (v) => {
        const next = await act(
          () => logRxCall(code, v.outcome as RxCallOutcome, v.note),
          "Call recorded",
        );
        if (next) onLogged(next);
      },
    });

  return (
    <div className="mt-4 border-t border-ink-50 pt-4">
      {outcome ? (
        <div className="mb-3 rounded-tile bg-ink-50/70 px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <StatusBadge label={outcome.label} tone={outcome.tone} />
            <span className="tnum text-caption text-ink-400">
              {call.count} call{call.count === 1 ? "" : "s"}
            </span>
          </div>
          {call.note ? (
            <p className="mt-1.5 text-body-sm text-ink-700">{call.note}</p>
          ) : null}
          <p className="mt-1 text-caption text-ink-400">
            {dateTime(call.at)}
            {call.by ? ` · ${call.by}` : ""}
          </p>
        </div>
      ) : null}
      {!canCall ? (
        outcome ? null : (
          <p className="text-caption text-ink-400">Not called.</p>
        )
      ) : contact ? (
        <div className="grid gap-2">
          <div className="flex items-center justify-between gap-2 rounded-tile bg-brand-50 px-3 py-2.5">
            <div className="min-w-0">
              <p className="tnum font-display text-title-sm font-bold text-brand-800">
                {contact.mobile}
              </p>
              <p className="truncate text-caption text-brand-700/80">
                {contact.whose === "patient"
                  ? (contact.name ?? "Patient")
                  : `${contact.name ?? "Account holder"} (account holder)`}
              </p>
            </div>
            <button
              type="button"
              aria-label="Copy number"
              className="grid size-8 shrink-0 place-items-center rounded-full text-brand-700 hover:bg-brand-100"
              onClick={() =>
                void navigator.clipboard
                  ?.writeText(contact.mobile)
                  .then(() => toast.success("Number copied"))
              }
            >
              <Copy className="size-4" aria-hidden />
            </button>
          </div>
          <div className="flex gap-2">
            <Button asChild className="flex-1">
              <a href={`tel:${contact.mobile.replace(/[^\d+]/g, "")}`}>
                <PhoneOutgoing />
                Call
              </a>
            </Button>
            <Button variant="secondary" className="flex-1" onClick={record}>
              Record result
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid gap-2">
          <Button
            variant="secondary"
            onClick={() => void reveal()}
            disabled={loading}
          >
            <PhoneCall />
            {loading ? "Getting number…" : "Call patient"}
          </Button>
          <p className="text-caption text-ink-400">
            Ask whether they’ll come to collect. The number is shown on request
            and the request is logged.
          </p>
        </div>
      )}
    </div>
  );
}
