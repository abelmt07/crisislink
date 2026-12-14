import { useMemo, useState } from "react";
import type { KeyboardEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle, WarningCircle, X } from "@phosphor-icons/react";
import { get } from "../lib/api";
import { formatNumber, titleCase } from "../lib/format";
import type { IntakeDraft, OrgOption, Urgency } from "../lib/types";
import { Button, EmptyState, ErrorState, Skeleton, UrgencyPill } from "../components/ui";
import { OrganisationForm, RequestForm, SupplyForm } from "../components/LogForms";
import IntakePanel from "../components/IntakePanel";

type TabKey = "message" | "request" | "supply" | "organisation";

const TABS: { key: TabKey; label: string }[] = [
  { key: "message", label: "From report" },
  { key: "request", label: "Request" },
  { key: "supply", label: "Supply" },
  { key: "organisation", label: "Organisation" },
];

const LABELS: Record<string, string> = {
  resource_type: "Resource type",
  resource_name: "Resource name",
  quantity: "Quantity",
  zone: "Zone",
};

function missingFields(draft: IntakeDraft): string[] {
  const needed: (keyof IntakeDraft)[] = [
    "resource_type",
    "resource_name",
    "quantity",
    "zone",
  ];

  return needed
    .filter((key) => draft[key] === null || draft[key] === "")
    .map((key) => LABELS[key] ?? key);
}

/** Client-side live preview parser so the Structured Request Draft card responds as the operator types. */
function previewDraftFromText(text: string): IntakeDraft {
  const trimmed = text.trim();
  if (!trimmed) {
    return {
      resource_type: null,
      resource_name: null,
      quantity: null,
      unit: null,
      urgency: null,
      zone: null,
      description: null,
    };
  }

  const lower = trimmed.toLowerCase();
  const qtyMatch = trimmed.match(/(\d[\d,]*)/);
  const quantity = qtyMatch ? Number(qtyMatch[1].replace(/,/g, "")) : null;
  const zoneMatch = trimmed.match(/zone[-\s]?([a-z0-9]+)/i);
  const zone = zoneMatch ? `Zone-${zoneMatch[1].toUpperCase()}` : null;

  const urgency: Urgency | null =
    lower.includes("critical") || lower.includes("cut off") || lower.includes("outage") || lower.includes("immediate")
      ? "CRITICAL"
      : lower.includes("urgent")
        ? "HIGH"
        : lower.includes("soon")
          ? "MEDIUM"
          : null;

  const resource_type = lower.includes("water")
    ? "WATER"
    : lower.includes("kit") || lower.includes("medical") || lower.includes("trauma") || lower.includes("insulin")
      ? "MEDICAL"
      : lower.includes("generator") || lower.includes("power")
        ? "POWER"
        : lower.includes("blanket") || lower.includes("tarp") || lower.includes("tent")
          ? "SHELTER"
          : lower.includes("food") || lower.includes("ration")
            ? "FOOD"
            : null;

  const resource_name = lower.includes("water")
    ? "Drinking water"
    : lower.includes("trauma")
      ? "Trauma surgical kits"
      : lower.includes("generator")
        ? "Diesel field generators"
        : lower.includes("blanket")
          ? "Thermal blankets"
          : null;

  const unit = lower.includes("litre") || lower.includes("liter")
    ? "litres"
    : lower.includes("kit")
      ? "kits"
      : lower.includes("can")
        ? "cans"
        : "units";

  return {
    resource_type,
    resource_name,
    quantity,
    unit,
    urgency,
    zone,
    description: trimmed,
  };
}

export default function LogPage() {
  const [tab, setTab] = useState<TabKey>("message");
  const [notice, setNotice] = useState<string | null>(null);
  const [draft, setDraft] = useState<IntakeDraft | null>(null);
  const [draftVersion, setDraftVersion] = useState(0);
  const [sourceReport, setSourceReport] = useState<string | null>(null);
  const [liveReportText, setLiveReportText] = useState("");

  const orgs = useQuery({
    queryKey: ["organizations"],
    queryFn: () => get<OrgOption[]>("/api/organizations"),
  });

  const list = orgs.data ?? [];
  const livePreview = useMemo(
    () => previewDraftFromText(liveReportText),
    [liveReportText],
  );

  const select = (key: TabKey) => {
    setTab(key);
    setNotice(null);

    if (key !== "request") {
      setSourceReport(null);
    }
  };

  const moveTo = (index: number) => {
    const next = TABS[(index + TABS.length) % TABS.length];
    select(next.key);
    document.getElementById(`tab-${next.key}`)?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = TABS.findIndex((item) => item.key === tab);

    if (event.key === "ArrowRight") {
      event.preventDefault();
      moveTo(index + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      moveTo(index - 1);
    }
  };

  const onDraft = (suggested: IntakeDraft, originalReport: string) => {
    const missing = missingFields(suggested);

    setDraft(suggested);
    setSourceReport(originalReport);
    setDraftVersion((version) => version + 1);
    setTab("request");

    const notes = [
      "Draft extracted. Review before saving.",
      missing.length > 0 ? `Missing: ${missing.join(", ")}.` : "",
      suggested.urgency === null ? "Select urgency level." : "",
    ].filter(Boolean);

    setNotice(notes.join(" "));
  };

  let content;

  if (tab === "message") {
    content = (
      <IntakePanel
        value={liveReportText}
        onDraft={onDraft}
        onMessageChange={setLiveReportText}
      />
    );
  } else if (tab === "organisation") {
    content = <OrganisationForm orgs={list} onLogged={setNotice} />;
  } else if (orgs.isPending) {
    content = <Skeleton className="h-96 rounded-2xl" />;
  } else if (orgs.isError) {
    content = (
      <ErrorState
        message={
          orgs.error instanceof Error
            ? orgs.error.message
            : "The organisations could not be loaded."
        }
        onRetry={() => {
          void orgs.refetch();
        }}
      />
    );
  } else if (list.length === 0) {
    content = (
      <EmptyState
        title="No organisations yet"
        body="Register an organisation before logging requests or supplies."
        action={
          <Button variant="secondary" onClick={() => select("organisation")}>
            Register organisation
          </Button>
        }
      />
    );
  } else if (tab === "request") {
    content = (
      <RequestForm
        key={draftVersion}
        orgs={list}
        onLogged={setNotice}
        initial={draft ?? undefined}
      />
    );
  } else {
    content = <SupplyForm orgs={list} onLogged={setNotice} />;
  }

  const reviewingReport = tab === "request" && Boolean(sourceReport);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-fg sm:text-3xl">
            Log
          </h1>
          <span className="inline-flex items-center rounded-full border border-line bg-panel px-3 py-1 font-mono text-xs tabular-nums text-fg-soft">
            {formatNumber(list.length)} registered{" "}
            {list.length === 1 ? "organisation" : "organisations"}
          </span>
        </div>

        {/* Segmented Pill Tabs */}
        <div
          role="tablist"
          aria-label="What to log"
          onKeyDown={onKeyDown}
          className="inline-flex flex-wrap items-center gap-1 rounded-full border border-line bg-panel p-1"
        >
          {TABS.map((item) => (
            <button
              key={item.key}
              id={`tab-${item.key}`}
              type="button"
              role="tab"
              aria-selected={tab === item.key}
              aria-controls="log-panel"
              tabIndex={tab === item.key ? 0 : -1}
              onClick={() => select(item.key)}
              className={`rounded-full border px-4 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                tab === item.key
                  ? "border-line-strong bg-raised text-fg"
                  : "border-transparent text-fg-soft hover:text-fg"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      <div role="status" aria-live="polite">
        {notice && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-low-line bg-low-soft px-4 py-3 text-sm text-fg">
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss notice"
              className="text-fg-faint hover:text-fg"
            >
              <X size={15} />
            </button>
          </div>
        )}
      </div>

      {/* Balanced 2-Column Workspace */}
      <div
        role="tabpanel"
        id="log-panel"
        aria-labelledby={`tab-${tab}`}
        className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(340px,0.85fr)]"
      >
        <div className="min-w-0">{content}</div>

        <aside className="min-w-0 xl:sticky xl:top-24">
          {tab === "message" ? (
            <StructuredDraftCard
              draft={livePreview}
              hasInput={liveReportText.trim().length > 0}
            />
          ) : reviewingReport && sourceReport ? (
            <SourceReportCard sourceReport={sourceReport} draft={draft} />
          ) : (
            <ActiveRegisterCard orgs={list} tab={tab} />
          )}
        </aside>
      </div>
    </div>
  );
}

function StructuredDraftCard({
  draft,
  hasInput,
}: {
  draft: IntakeDraft;
  hasInput: boolean;
}) {
  const missing = missingFields(draft);
  const ready = hasInput && missing.length === 0 && draft.urgency !== null;

  const fields = [
    { label: "Resource", value: draft.resource_name },
    {
      label: "Category",
      value: draft.resource_type ? titleCase(draft.resource_type) : null,
    },
    {
      label: "Quantity",
      value:
        draft.quantity !== null
          ? `${formatNumber(draft.quantity)} ${draft.unit ?? "units"}`
          : null,
    },
    { label: "Zone", value: draft.zone },
  ];

  return (
    <div className="space-y-4 rounded-2xl border border-line bg-panel p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-fg">
            Structured request draft
          </h2>
          <p className="mt-0.5 text-xs text-fg-faint">Live intake preview</p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
            !hasInput
              ? "border-line bg-raised text-fg-faint"
              : ready
                ? "border-low-line bg-low-soft text-low"
                : "border-high-line bg-high-soft text-sand"
          }`}
        >
          {!hasInput ? (
            "Waiting for report"
          ) : ready ? (
            <>
              <CheckCircle size={13} weight="fill" aria-hidden="true" />
              Ready to review
            </>
          ) : (
            <>
              <WarningCircle size={13} weight="fill" aria-hidden="true" />
              Partial fields
            </>
          )}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {fields.map((field) => (
          <div
            key={field.label}
            className="rounded-xl border border-line bg-raised/55 p-3"
          >
            <p className="text-[11px] text-fg-faint">{field.label}</p>
            <p
              className={`mt-1 truncate text-sm font-medium ${
                field.value ? "text-fg" : "text-fg-muted"
              }`}
            >
              {field.value ?? "—"}
            </p>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between rounded-xl border border-line bg-raised/55 px-3.5 py-2.5">
        <span className="text-xs text-fg-faint">Detected urgency</span>
        {draft.urgency ? (
          <UrgencyPill level={draft.urgency} />
        ) : (
          <span className="font-mono text-xs text-fg-muted">Unspecified</span>
        )}
      </div>

      {hasInput && (missing.length > 0 || draft.urgency === null) && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
          <span className="text-xs text-fg-faint">Flags:</span>
          {missing.map((label) => (
            <span
              key={label}
              className="rounded-full border border-high-line/60 bg-high-soft px-2.5 py-0.5 text-[11px] text-sand"
            >
              {label}
            </span>
          ))}
          {draft.urgency === null && (
            <span className="rounded-full border border-high-line/60 bg-high-soft px-2.5 py-0.5 text-[11px] text-sand">
              Urgency
            </span>
          )}
        </div>
      )}
    </div>
  );
}

function SourceReportCard({
  sourceReport,
  draft,
}: {
  sourceReport: string;
  draft: IntakeDraft | null;
}) {
  const missing = draft ? missingFields(draft) : [];

  return (
    <div className="space-y-4 rounded-2xl border border-line bg-panel p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-base font-semibold text-fg">
          Source report
        </h2>
        <span className="rounded-full border border-accent-line bg-accent-soft px-2.5 py-0.5 text-xs text-accent">
          Extracted
        </span>
      </div>

      <p className="rounded-xl border border-line bg-raised/50 p-4 text-sm leading-relaxed whitespace-pre-wrap break-words text-fg">
        {sourceReport}
      </p>

      {missing.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
          <span className="text-xs text-fg-faint">Needs input:</span>
          {missing.map((item) => (
            <span
              key={item}
              className="rounded-full border border-high-line/60 bg-high-soft px-2.5 py-0.5 text-[11px] text-sand"
            >
              {item}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function ActiveRegisterCard({
  orgs,
  tab,
}: {
  orgs: OrgOption[];
  tab: TabKey;
}) {
  const zones = [...new Set(orgs.map((o) => o.zone))].sort();

  return (
    <div className="space-y-4 rounded-2xl border border-line bg-panel p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-fg">
            Active directory
          </h2>
          <p className="mt-0.5 text-xs text-fg-faint">
            {tab === "request"
              ? "Ready for matching"
              : tab === "supply"
                ? "Live supply pool"
                : "Registered relief partners"}
          </p>
        </div>
        <span className="rounded-full border border-line bg-raised px-2.5 py-1 font-mono text-xs tabular-nums text-fg-soft">
          {zones.length} {zones.length === 1 ? "zone" : "zones"}
        </span>
      </div>

      <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-raised/35">
        {orgs.slice(0, 6).map((org) => (
          <div
            key={org.org_id}
            className="flex items-center justify-between gap-3 px-3.5 py-2.5"
          >
            <span className="truncate text-xs font-medium text-fg">
              {org.org_name}
            </span>
            <span className="shrink-0 rounded-full border border-line bg-panel px-2 py-0.5 font-mono text-[11px] text-fg-faint">
              {org.zone}
            </span>
          </div>
        ))}
        {orgs.length === 0 && (
          <p className="px-4 py-5 text-xs text-fg-faint">
            No organisations registered yet.
          </p>
        )}
      </div>
    </div>
  );
}
