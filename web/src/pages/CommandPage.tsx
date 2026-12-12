import { useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";
import gsap from "gsap";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { get } from "../lib/api";
import { formatNumber, formatTime } from "../lib/format";
import type { CommandSnapshot, Fulfilment, QueueItem, ZoneSituation } from "../lib/types";
import { Button, buttonClasses, EmptyState, ErrorState, meterTone, Skeleton, UrgencyPill } from "../components/ui";
import { RollingNumber } from "../components/RollingNumber";
import { Heatmap } from "../components/Heatmap";
import { ActivityList } from "../components/ActivityList";

/** How many rows each list shows on this page. The rest live on their own pages. */
const PREVIEW = 5;

export default function CommandPage() {
  const query = useQuery({
    queryKey: ["command"],
    queryFn: () => get<CommandSnapshot>("/api/command"),
    refetchInterval: 15_000,
  });

  const data = query.data;
  const rootRef = useRef<HTMLDivElement>(null);
  useIntro(rootRef, Boolean(data));

  const updatedAt = query.dataUpdatedAt ? new Date(query.dataUpdatedAt).toISOString() : undefined;

  return (
    <div ref={rootRef} className="space-y-12">
      <Header
        summary={data ? summarise(data) : "Loading the current picture."}
        updatedAt={updatedAt}
        refreshing={query.isFetching}
        onRefresh={() => {
          void query.refetch();
        }}
      />

      {query.isError && (
        <ErrorState
          message={query.error instanceof Error ? query.error.message : "The API could not be reached."}
          onRetry={() => {
            void query.refetch();
          }}
        />
      )}

      {query.isPending && <CommandSkeleton />}

      {data && <Body data={data} />}
    </div>
  );
}

/** One sentence that says what matters most right now. */
function summarise(data: CommandSnapshot): string {
  const critical = data.totals.critical_requests;
  const open = data.totals.open_requests;
  const zones = data.zones.length;
  const zoneText = zones === 1 ? "1 zone" : `${zones} zones`;
  if (critical > 0) {
    return `${critical} ${critical === 1 ? "request needs" : "requests need"} action now, across ${zoneText}.`;
  }
  if (open > 0) {
    return `Nothing critical. ${open} ${open === 1 ? "request is" : "requests are"} waiting for stock.`;
  }
  return "Nothing is waiting for stock.";
}

/** One short intro, so the eye lands on the totals first. Skipped under reduced motion. */
function useIntro(rootRef: RefObject<HTMLDivElement>, ready: boolean) {
  const played = useRef(false);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!ready || !root || played.current) return;
    played.current = true;

    const ctx = gsap.context(() => {
      gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
        const tl = gsap.timeline({ defaults: { ease: "power3.out" } });
        tl.from("[data-intro='head']", { y: 12, opacity: 0, duration: 0.5 })
          .from("[data-intro='total']", { y: 20, opacity: 0, duration: 0.6, stagger: 0.07 }, "-=0.3")
          .from("[data-intro='row']", { x: -12, opacity: 0, duration: 0.45, stagger: 0.04 }, "-=0.3")
          .from("[data-intro='ledger']", { y: 10, opacity: 0, duration: 0.5 }, "-=0.2");
      });
    }, root);

    return () => ctx.revert();
  }, [ready, rootRef]);
}

function Header({
  summary,
  updatedAt,
  refreshing,
  onRefresh,
}: {
  summary: string;
  updatedAt?: string;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  return (
    <header data-intro="head" className="flex flex-wrap items-end justify-between gap-6">
      <div className="space-y-3">
        <p className="text-base text-fg-soft">{summary}</p>
        <h1 className="font-display text-3xl leading-none font-semibold tracking-display">Command</h1>
      </div>
      <div className="flex items-center gap-4">
        <p aria-live="polite" className="font-mono text-sm text-fg-faint">
          {updatedAt ? `Synced ${formatTime(updatedAt)}` : "Waiting for data"}
        </p>
        <Button variant="secondary" loading={refreshing} onClick={onRefresh}>
          Refresh
        </Button>
      </div>
    </header>
  );
}

function Body({ data }: { data: CommandSnapshot }) {
  return (
    <>
      <Totals totals={data.totals} />

      <div className="grid gap-12 lg:grid-cols-2">
        <ZoneList zones={data.zones} fulfilment={data.fulfilment} />
        <Queue items={data.queue.slice(0, PREVIEW)} total={data.queue.length} />
      </div>

      <section aria-labelledby="stock-heading" className="space-y-6">
        <SectionTitle id="stock-heading" title="Where stock is short" detail="Units still needed, by zone and resource" />
        {data.grid.length === 0 ? (
          <EmptyState title="No stock picture yet" body="Add a request or a supply to see where stock is short." />
        ) : (
          <Heatmap cells={data.grid} />
        )}
      </section>

      <section aria-labelledby="activity-heading" data-intro="ledger" className="space-y-6">
        <SectionTitle
          id="activity-heading"
          title="Recent activity"
          detail={`Latest ${Math.min(PREVIEW, data.events.length)} changes`}
        />
        <ActivityList events={data.events.slice(0, PREVIEW)} />
      </section>
    </>
  );
}

function Totals({ totals }: { totals: CommandSnapshot["totals"] }) {
  const items = [
    { label: "Open requests", value: totals.open_requests, critical: false },
    { label: "Critical", value: totals.critical_requests, critical: totals.critical_requests > 0 },
    { label: "Active matches", value: totals.active_matches, critical: false },
    { label: "Units matched", value: totals.matched_qty, critical: false },
  ];

  return (
    <section aria-label="Totals" className="grid grid-cols-2 gap-x-10 gap-y-8 lg:grid-cols-4">
      {items.map((item) => (
        <div key={item.label} data-intro="total" className="border-t border-line pt-6">
          <p className="text-base text-fg-soft">{item.label}</p>
          <RollingNumber
            value={item.value}
            className={`mt-4 text-3xl leading-none font-medium tracking-display lg:text-display ${
              item.critical ? "text-critical" : "text-fg"
            }`}
          />
        </div>
      ))}
    </section>
  );
}

function ZoneList({ zones, fulfilment }: { zones: ZoneSituation[]; fulfilment: Fulfilment[] }) {
  const covered = new Map(fulfilment.map((row) => [row.zone, Number(row.fulfillment_pct)]));

  return (
    <section aria-labelledby="zones-heading" className="space-y-6">
      <SectionTitle id="zones-heading" title="Zones" detail="How much of each zone's need is covered" />
      {zones.length === 0 ? (
        <EmptyState
          title="No zones yet"
          body="Zones appear once an organisation has a request or a supply in them."
          action={
            <Link to="/log" className={buttonClasses("secondary")}>
              Add data
            </Link>
          }
        />
      ) : (
        <ul className="divide-y divide-line">
          {zones.map((zone) => {
            const pct = covered.get(zone.zone) ?? 0;
            return (
              <li key={zone.zone} data-intro="row" className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-3 py-4">
                <div className="flex items-center gap-3">
                  <h3 className="font-display text-base font-semibold">{zone.zone}</h3>
                  {zone.critical_requests > 0 && <UrgencyPill level="CRITICAL" />}
                </div>
                <p className="font-mono text-lg text-fg">
                  {Math.round(pct)}
                  <span className="text-fg-faint">%</span>
                </p>
                <p className="text-sm text-fg-soft">
                  {zone.open_requests} open, {zone.critical_requests} critical, {zone.active_matches} matched
                </p>
                <div className="col-span-2 h-1 overflow-hidden rounded-full bg-raised">
                  <div
                    className={`${meterTone(pct)} h-full rounded-full transition-[width] duration-700 ease-out-quint`}
                    style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Queue({ items, total }: { items: QueueItem[]; total: number }) {
  return (
    <section aria-labelledby="queue-heading" className="space-y-6">
      <SectionTitle
        id="queue-heading"
        title="Needs a decision"
        detail={total > 0 ? `${total} open, most urgent first` : undefined}
      />
      {items.length === 0 ? (
        <EmptyState
          title="Nothing needs a decision"
          body="Requests that still lack stock appear here, most urgent first."
          action={
            <Link to="/log" className={buttonClasses("secondary")}>
              Log a request
            </Link>
          }
        />
      ) : (
        <>
          <ol className="divide-y divide-line">
            {items.map((item, index) => (
              <li
                key={item.request_id}
                data-intro="row"
                className="queue-row grid grid-cols-[32px_minmax(0,1fr)_auto] items-start gap-4 py-4"
              >
                <span className="pt-1 font-mono text-sm text-fg-faint">{String(index + 1).padStart(2, "0")}</span>
                <div className="min-w-0 space-y-1">
                  <p className="truncate font-medium">{item.resource_name}</p>
                  <p className="truncate text-sm text-fg-soft">
                    {formatNumber(item.unmet_qty ?? item.quantity)} units short, {item.org_name}, {item.zone}
                  </p>
                </div>
                <UrgencyPill level={item.urgency} />
              </li>
            ))}
          </ol>
          {total > items.length && (
            <p className="text-sm text-fg-faint">
              Showing the {items.length} most urgent of {total}.{" "}
              <Link to="/matches" className="text-accent underline-offset-4 hover:underline">
                See all on Matches
              </Link>
            </p>
          )}
        </>
      )}
    </section>
  );
}

function SectionTitle({ id, title, detail }: { id: string; title: string; detail?: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
      <h2 id={id} className="font-display text-xl font-semibold">
        {title}
      </h2>
      {detail && <p className="text-sm text-fg-faint">{detail}</p>}
    </div>
  );
}

function CommandSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading the command view" className="space-y-12">
      <div className="grid grid-cols-2 gap-x-10 gap-y-8 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-32" />
        ))}
      </div>
      <div className="grid gap-12 lg:grid-cols-2">
        <Skeleton className="h-72" />
        <Skeleton className="h-72" />
      </div>
    </div>
  );
}
