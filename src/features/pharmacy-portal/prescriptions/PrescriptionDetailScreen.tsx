"use client";
import Link from "next/link";
import { useCallback, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  CalendarClock,
  CheckCircle2,
  Copy,
  Download,
  FlaskConical,
  HeartPulse,
  Inbox,
  Info,
  MapPin,
  MessageSquareText,
  PackageCheck,
  PhoneCall,
  PhoneOutgoing,
  Pill,
  Printer,
  ShieldCheck,
  Stethoscope,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  ErrorState,
  Panel,
  StatusBadge,
} from "@/components/data/primitives";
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

  const expiredOpen = expired && share.status !== "dispensed" && !withdrawn;
  const statusLabel = expiredOpen ? "Expired" : status.label;
  const dot = withdrawn
    ? "bg-critical-500"
    : expiredOpen
      ? "bg-ink-300"
      : share.status === "dispensed"
        ? "bg-vital-400"
        : "bg-caution-300";
  const initials = (name: string | null | undefined) =>
    (name ?? "?")
      .replace(/^Dr\.?\s+/i, "")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("");
  const steps: Step[] = [
    {
      icon: Inbox,
      label: "Received",
      value: dateTime(share.sentAt),
      sub: share.matchedBy ? `Why your store: ${share.matchedBy}` : undefined,
      tone: "brand",
    },
    withdrawn
      ? {
          icon: XCircle,
          label: "Withdrawn by the doctor",
          value: dateTime(share.withdrawnAt ?? rx.cancelledAt),
          sub: rx.cancelReason ?? undefined,
          tone: "danger",
        }
      : share.status === "dispensed"
        ? {
            icon: CheckCircle2,
            label: "Dispensed",
            value: `${dateTime(share.dispensedAt)}${share.dispensedByName ? ` by ${share.dispensedByName}` : ""}`,
            sub: share.dispenseNote ?? undefined,
            tone: "success",
          }
        : {
            icon: PackageCheck,
            label: "Not dispensed yet",
            value: expired ? "Can’t be dispensed: expired" : "Waiting for the patient",
            tone: "muted",
          },
    ...(withdrawn
      ? []
      : [
          {
            icon: CalendarClock,
            label: expired ? "Expired on" : "Valid until",
            value: date(rx.validUntil),
            tone: expiredOpen ? "danger" : "muted",
          } as Step,
        ]),
  ];

  return (
    <>
      <Link
        href="/pharmacy-portal/prescriptions"
        className="mb-3 inline-flex items-center gap-1.5 text-caption font-medium text-ink-500 hover:text-brand-700"
      >
        <ArrowLeft className="size-3.5" aria-hidden />
        All prescriptions
      </Link>

      {/* Header: who it's for, where it stands, and what to do with it. */}
      <section className="hero-gradient relative mb-5 overflow-hidden rounded-[24px] px-6 py-6 text-white shadow-card sm:px-8">
        <span className="pointer-events-none absolute -top-16 right-24 size-56 rounded-full bg-white/10 blur-2xl" aria-hidden />
        <span className="pointer-events-none absolute -bottom-20 -left-10 size-48 rounded-full bg-violet-400/20 blur-2xl" aria-hidden />
        <div className="relative flex flex-wrap items-center justify-between gap-6">
          <div className="flex min-w-0 items-center gap-4">
            <span className="grid size-14 shrink-0 place-items-center rounded-[18px] bg-white/15 font-display text-[28px] font-extrabold ring-1 ring-white/25 backdrop-blur" aria-hidden>
              ℞
            </span>
            <div className="min-w-0">
              <p className="tnum flex flex-wrap items-center gap-x-2 text-caption font-medium text-white/75">
                <span>{rx.code}</span>
                <span aria-hidden>·</span>
                <span>{MODE[rx.mode] ?? rx.mode}</span>
              </p>
              <h1 className="mt-0.5 truncate font-display text-[28px] leading-9 font-extrabold tracking-tight">
                {rx.patient.name ? `${rx.patient.name}’s prescription` : "Prescription"}
              </h1>
              <div className="mt-2.5 flex flex-wrap gap-2 text-caption font-semibold">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 ring-1 ring-white/25 backdrop-blur">
                  <span className={`size-2 rounded-full ${dot}`} aria-hidden />
                  {statusLabel}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 ring-1 ring-white/20">
                  <CalendarClock className="size-3.5" aria-hidden />
                  Issued {dateTime(rx.issuedAt)}
                </span>
                {!withdrawn ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 ring-1 ring-white/20">
                    <ShieldCheck className="size-3.5" aria-hidden />
                    {expired ? "Expired" : "Valid until"} {date(rx.validUntil)}
                  </span>
                ) : null}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 [&_button]:shadow-none">
            <Button
              variant="secondary"
              className="bg-white/10 text-white ring-1 ring-white/25 hover:bg-white/20"
              onClick={() => void file("print")}
              disabled={busy !== null}
            >
              <Printer />
              {busy === "print" ? "Opening…" : "Print"}
            </Button>
            <Button
              variant="secondary"
              className="bg-white/10 text-white ring-1 ring-white/25 hover:bg-white/20"
              onClick={() => void file("pdf")}
              disabled={busy !== null}
            >
              <Download />
              {busy === "pdf" ? "Downloading…" : "PDF"}
            </Button>
            {canDispense ? (
              <Button className="bg-white text-brand-700 hover:bg-white/90" onClick={dispense}>
                <CheckCircle2 />
                Mark dispensed
              </Button>
            ) : null}
          </div>
        </div>
      </section>

      {withdrawn ? (
        <Alert tone="danger" title="Withdrawn by the doctor: don’t dispense">
          {rx.cancelReason
            ? `Reason: ${rx.cancelReason}`
            : "The doctor cancelled this prescription."}
        </Alert>
      ) : expiredOpen ? (
        <Alert tone="warn" title="This prescription has expired">
          It was valid until {date(rx.validUntil)}. The patient needs a new one
          from their doctor.
        </Alert>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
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
              <ol className="grid gap-3 p-4">
                {rx.items.map((it, i) => (
                  <li
                    key={i}
                    className="flex gap-4 rounded-[16px] bg-linear-to-br from-brand-50/70 to-white p-4 ring-1 ring-brand-100/70"
                  >
                    <span className="relative grid size-11 shrink-0 place-items-center rounded-[14px] bg-white text-brand-600 shadow-tile ring-1 ring-brand-100">
                      <Pill className="size-5" aria-hidden />
                      <span className="tnum absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-brand-600 text-[10px] font-bold text-white ring-2 ring-white">
                        {i + 1}
                      </span>
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-display text-[15px] font-bold text-ink-900">
                        {withStrength(it.name, it.strength)}
                      </p>
                      {it.generic ? (
                        <p className="text-caption text-ink-500">{it.generic}</p>
                      ) : null}
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        {(
                          [
                            ["Dose", it.dosage],
                            ["Frequency", it.frequency],
                            ["Duration", it.duration],
                          ] as const
                        )
                          .filter(([, v]) => v)
                          .map(([k, v]) => (
                            <span
                              key={k}
                              className="inline-flex items-baseline gap-1.5 rounded-full bg-white px-3 py-1 text-body-sm ring-1 ring-ink-100"
                            >
                              <span className="text-micro font-semibold tracking-wide text-ink-400 uppercase">{k}</span>
                              <span className="font-semibold text-ink-800">{v}</span>
                            </span>
                          ))}
                      </div>
                      {it.food || it.instructions ? (
                        <p className="mt-2 flex items-start gap-1.5 text-body-sm text-ink-600">
                          <Info className="mt-0.5 size-3.5 shrink-0 text-brand-500" aria-hidden />
                          {[it.food, it.instructions].filter(Boolean).join(". ")}
                        </p>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ol>
            ) : null}
          </Panel>
          <Panel title="Clinical notes">
            <div className="grid gap-3 sm:grid-cols-2">
              {(
                [
                  [Stethoscope, "Diagnosis", rx.diagnosis.join("; "), "text-brand-600 bg-brand-50"],
                  [HeartPulse, "Vitals", vitalsLine(rx.vitals), "text-critical-600 bg-critical-50"],
                  [MessageSquareText, "Advice", rx.advice.join("; "), "text-vital-600 bg-vital-50"],
                  [FlaskConical, "Tests advised", rx.investigations.join("; "), "text-violet-600 bg-violet-50"],
                ] as const
              ).map(([Icon, label, value, tint]) => (
                <div key={label} className="flex gap-3 rounded-[16px] bg-ink-50/60 p-3.5 ring-1 ring-ink-50">
                  <span className={`grid size-9 shrink-0 place-items-center rounded-[12px] ${tint}`}>
                    <Icon className="size-4.5" aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <p className="text-micro font-semibold tracking-wide text-ink-400 uppercase">{label}</p>
                    <p className={value ? "text-body-sm font-medium text-ink-800" : "text-body-sm text-ink-400"}>
                      {value || "None recorded"}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </div>
        <div className="grid content-start gap-4">
          <Panel
            title="Status"
            actions={<StatusBadge label={statusLabel} tone={expiredOpen ? "neutral" : status.tone} />}
          >
            <Timeline steps={steps} />
          </Panel>
          <Panel title="Patient">
            <div className="flex items-center gap-3">
              <span className="grid size-12 shrink-0 place-items-center rounded-full bg-linear-to-br from-brand-500 to-violet-500 font-display text-[15px] font-bold text-white shadow-tile">
                {initials(rx.patient.name)}
              </span>
              <div className="min-w-0">
                <p className="truncate font-display text-[15px] font-bold text-ink-900">{rx.patient.name ?? "—"}</p>
                <p className="text-caption text-ink-500">{ageGender(rx.patient) || "Age and gender not given"}</p>
              </div>
            </div>
            <CallPatient
              code={rx.code}
              call={share.call}
              canCall={canCall}
              onLogged={setOverride}
            />
          </Panel>
          <Panel title="Prescriber">
            <div className="flex items-center gap-3">
              <span className="grid size-12 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-600 ring-1 ring-brand-100">
                <Stethoscope className="size-5" aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="font-display text-[15px] font-bold text-ink-900">{rx.doctor.name}</p>
                {rx.doctor.qualification ? <p className="text-caption text-ink-500">{rx.doctor.qualification}</p> : null}
              </div>
            </div>
            {rx.doctor.regNo || rx.doctor.council ? (
              <p className="mt-3 flex items-start gap-2 rounded-[12px] bg-vital-50 px-3 py-2 text-caption text-vital-700 ring-1 ring-vital-100">
                <BadgeCheck className="mt-px size-4 shrink-0" aria-hidden />
                <span>
                  <span className="font-semibold">Reg. {rx.doctor.regNo ?? "—"}</span>
                  {rx.doctor.council ? ` · ${rx.doctor.council}` : ""}
                </span>
              </p>
            ) : null}
            {rx.doctor.clinic ? (
              <p className="mt-2.5 flex items-start gap-2 text-caption text-ink-600">
                <MapPin className="mt-px size-4 shrink-0 text-ink-400" aria-hidden />
                {rx.doctor.clinic}
              </p>
            ) : null}
          </Panel>
        </div>
      </div>
    </>
  );
}

type Step = {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  sub?: string;
  tone: "brand" | "success" | "danger" | "muted";
};

const STEP_TONE: Record<Step["tone"], string> = {
  brand: "bg-brand-50 text-brand-600 ring-brand-100",
  success: "bg-vital-50 text-vital-600 ring-vital-100",
  danger: "bg-critical-50 text-critical-600 ring-critical-100",
  muted: "bg-ink-50 text-ink-400 ring-ink-100",
};

/** The prescription's life at this store, top to bottom. */
function Timeline({ steps }: { steps: Step[] }) {
  return (
    <ol className="relative">
      {steps.map((s, i) => (
        <li key={s.label} className="relative flex gap-3 pb-4 last:pb-0">
          {i < steps.length - 1 ? (
            <span className="absolute top-9 bottom-0 left-[17px] w-px bg-ink-100" aria-hidden />
          ) : null}
          <span className={`relative grid size-9 shrink-0 place-items-center rounded-full ring-1 ${STEP_TONE[s.tone]}`}>
            <s.icon className="size-4" aria-hidden />
          </span>
          <div className="min-w-0 pt-0.5">
            <p className="text-body-sm font-semibold text-ink-900">{s.label}</p>
            <p className="tnum text-caption text-ink-600">{s.value}</p>
            {s.sub ? <p className="mt-0.5 text-caption text-ink-400">{s.sub}</p> : null}
          </div>
        </li>
      ))}
    </ol>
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
