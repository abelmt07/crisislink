import { useState } from "react";
import type { KeyboardEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { get } from "../lib/api";
import type { IntakeDraft, OrgOption } from "../lib/types";
import { Button, EmptyState, ErrorState, Skeleton } from "../components/ui";
import { OrganisationForm, RequestForm, SupplyForm } from "../components/LogForms";
import IntakePanel from "../components/IntakePanel";

type TabKey = "message" | "request" | "supply" | "organisation";

const TABS: { key: TabKey; label: string; blurb: string }[] = [
  { key: "message", label: "From a report", blurb: "Paste a report and check the fields it suggests." },
  { key: "request", label: "Request", blurb: "Something is needed in a zone." },
  { key: "supply", label: "Supply", blurb: "Stock a donor can release." },
  { key: "organisation", label: "Organisation", blurb: "Who is asking, or giving." },
];

const LABELS: Record<string, string> = {
  resource_type: "the resource type",
  resource_name: "the resource name",
  quantity: "the quantity",
  zone: "the zone",
};

/** Which of the fields the form needs the report did not state. */
function missingFields(draft: IntakeDraft): string[] {
  const needed: (keyof IntakeDraft)[] = ["resource_type", "resource_name", "quantity", "zone"];
  return needed.filter((key) => draft[key] === null || draft[key] === "").map((key) => LABELS[key] ?? key);
}

export default function LogPage() {
  const [tab, setTab] = useState<TabKey>("message");
  const [notice, setNotice] = useState<string | null>(null);
  const [draft, setDraft] = useState<IntakeDraft | null>(null);
  const [draftVersion, setDraftVersion] = useState(0);

  const orgs = useQuery({
    queryKey: ["organizations"],
    queryFn: () => get<OrgOption[]>("/api/organizations"),
  });

  const list = orgs.data ?? [];

  const select = (key: TabKey) => {
    setTab(key);
    setNotice(null);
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

  /** A report was read: open the request form with its suggestions, and say what still needs a person. */
  const onDraft = (suggested: IntakeDraft) => {
    const missing = missingFields(suggested);
    setDraft(suggested);
    setDraftVersion((version) => version + 1);
    setTab("request");
    const notes = [
      "Fields filled from the report. Check them before you press Log request.",
      missing.length > 0 ? `The report did not state ${missing.join(", ")}. Fill those in.` : "",
      suggested.urgency === null ? "The report gave no timing, so urgency is blank. Choose one before you log it." : "",
    ].filter(Boolean);
    setNotice(notes.join(" "));
  };

  let content;
  if (tab === "message") {
    content = <IntakePanel onDraft={onDraft} />;
  } else if (tab === "organisation") {
    content = <OrganisationForm orgs={list} onLogged={setNotice} />;
  } else if (orgs.isPending) {
    content = <Skeleton className="h-96" />;
  } else if (orgs.isError) {
    content = (
      <ErrorState
        message={orgs.error instanceof Error ? orgs.error.message : "The organisations could not be loaded."}
        onRetry={() => {
          void orgs.refetch();
        }}
      />
    );
  } else if (list.length === 0) {
    content = (
      <EmptyState
        title="No organisations yet"
        body="Requests and supplies belong to an organisation, so register one first."
        action={
          <Button variant="secondary" onClick={() => select("organisation")}>
            Register an organisation
          </Button>
        }
      />
    );
  } else if (tab === "request") {
    content = <RequestForm key={draftVersion} orgs={list} onLogged={setNotice} initial={draft ?? undefined} />;
  } else {
    content = <SupplyForm orgs={list} onLogged={setNotice} />;
  }

  const current = TABS.find((item) => item.key === tab) ?? TABS[0];

  return (
    <div className="space-y-8">
      <header className="space-y-3">
        <p className="text-base text-fg-soft">Add what is needed, what is available, and who is involved.</p>
        <h1 className="font-display text-3xl leading-none font-semibold tracking-display">Log</h1>
      </header>

      <div className="space-y-4">
        <div
          role="tablist"
          aria-label="What to log"
          onKeyDown={onKeyDown}
          className="flex flex-wrap gap-2 border-b border-line"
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
              className={`-mb-px min-h-11 border-b-2 px-4 text-base font-medium transition-colors duration-200 ${
                tab === item.key ? "border-accent text-fg" : "border-transparent text-fg-soft hover:text-fg"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <p className="text-sm text-fg-soft">{current.blurb}</p>
      </div>

      <div role="status" aria-live="polite">
        {notice && (
          <div className="rounded-md border border-low-line bg-low-soft px-6 py-4 text-sm text-fg">{notice}</div>
        )}
      </div>

      <div role="tabpanel" id="log-panel" aria-labelledby={`tab-${tab}`} className="max-w-2xl space-y-6">
        {content}
      </div>
    </div>
  );
}
