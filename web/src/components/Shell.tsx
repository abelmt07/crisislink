import { ReadOnlyBanner } from "./ReadOnlyBanner";
import { useEffect, useRef, useState } from "react";
import { NavLink, useLocation, useOutlet } from "react-router-dom";
import {
  Database,
  FlowArrow,
  MagnifyingGlass,
  PlusCircle,
  SquaresFour,
} from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { get } from "../lib/api";
import type { Health } from "../lib/types";
import { NotificationBell } from "./ui/notification-bell";

const NAV = [
  { to: "/", label: "Command", icon: SquaresFour, end: true },
  { to: "/matches", label: "Matches", icon: FlowArrow, end: false },
  { to: "/log", label: "Log", icon: PlusCircle, end: false },
  { to: "/records", label: "Records", icon: Database, end: false },
] as const;

const isMac =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad/.test(navigator.platform);

function BrandMark() {
  const reduceMotion = useReducedMotion();

  return (
    <svg
      viewBox="0 0 32 32"
      width="28"
      height="28"
      aria-hidden="true"
      className="shrink-0 overflow-visible"
    >
      <g
        stroke="var(--color-accent)"
        strokeWidth="1.7"
        strokeLinecap="round"
        opacity="0.6"
      >
        <motion.line
          x1="6"
          y1="8"
          x2="16"
          y2="16"
          animate={reduceMotion ? undefined : { opacity: [0.45, 0.95, 0.45] }}
          transition={{ duration: 3.5, repeat: Infinity, ease: "easeInOut" }}
        />
        <motion.line
          x1="26"
          y1="8"
          x2="16"
          y2="16"
          animate={reduceMotion ? undefined : { opacity: [0.95, 0.4, 0.95] }}
          transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
        />
        <line x1="16" y1="26" x2="16" y2="16" />
      </g>

      <circle cx="6" cy="8" r="2.4" fill="var(--color-fg-soft)" />
      <circle cx="26" cy="8" r="2.4" fill="var(--color-fg-soft)" />
      <circle cx="16" cy="26" r="2.4" fill="var(--color-fg-soft)" />
      <circle cx="16" cy="16" r="4" fill="var(--color-accent)" />
    </svg>
  );
}

export default function Shell({
  onOpenPalette,
}: {
  onOpenPalette: () => void;
}) {
  const location = useLocation();
  const outlet = useOutlet();
  const reduceMotion = useReducedMotion();

  const [alertsOpen, setAlertsOpen] = useState(false);
  const alertsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!alertsOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (!alertsRef.current?.contains(event.target as Node)) {
        setAlertsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setAlertsOpen(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [alertsOpen]);

  const health = useQuery({
    queryKey: ["health"],
    queryFn: () => get<Health>("/api/health"),
    refetchInterval: 15_000,
  });

  const services = [
    { key: "mysql", label: "MySQL", probe: health.data?.mysql },
    { key: "mongo", label: "MongoDB", probe: health.data?.mongo },
  ];

  const offlineCount = services.filter(
    (service) => service.probe && !service.probe.ok,
  ).length;

  return (
    <div className="min-h-dvh bg-canvas text-fg">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-md focus:bg-accent focus:px-4 focus:py-2 focus:font-semibold focus:text-canvas"
      >
        Skip to content
      </a>

      {/* Floating Pill Top Navigation Bar */}
      <div className="sticky top-0 z-30 px-4 pt-3 sm:px-6 lg:px-8">
        <header className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-panel/85 px-4 py-2.5 shadow-[0_16px_48px_-24px_rgba(0,0,0,0.85)] backdrop-blur-md md:grid md:grid-cols-[1fr_auto_1fr] md:items-center md:gap-4">
          {/* Brand Zone */}
          <NavLink
            to="/"
            className="flex shrink-0 items-center gap-2.5 justify-self-start no-underline whitespace-nowrap"
          >
            <BrandMark />
            <span className="font-display text-base font-semibold tracking-tight text-fg">
              CrisisLink
            </span>
          </NavLink>

          {/* Center Pill Segmented Navigation */}
          <nav
            aria-label="Main"
            className="order-3 flex w-full items-center justify-center gap-1 overflow-x-auto rounded-full border border-line bg-canvas/80 p-1 md:order-2 md:w-auto md:justify-self-center"
          >
            {NAV.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className="relative flex h-9 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-medium no-underline whitespace-nowrap transition-colors"
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <motion.span
                          layoutId="floating-nav-pill"
                          className="absolute inset-0 rounded-full border border-line-strong bg-hover/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                          transition={{
                            type: "spring",
                            stiffness: 420,
                            damping: 34,
                          }}
                        />
                      )}
                      <Icon
                        size={16}
                        weight={isActive ? "fill" : "regular"}
                        aria-hidden="true"
                        className={`relative z-10 ${
                          isActive ? "text-accent" : "text-fg-faint"
                        }`}
                      />
                      <span
                        className={`relative z-10 ${
                          isActive ? "font-semibold text-fg" : "text-fg-soft hover:text-fg"
                        }`}
                      >
                        {item.label}
                      </span>
                    </>
                  )}
                </NavLink>
              );
            })}
          </nav>

          {/* Right Utility Cluster */}
          <div className="order-2 flex shrink-0 items-center justify-self-end gap-2.5 md:order-3">

            <button
              type="button"
              onClick={onOpenPalette}
              className="group inline-flex h-9 items-center gap-2.5 rounded-full border border-line bg-raised/75 px-3.5 text-sm text-fg-soft transition-colors hover:border-line-strong hover:bg-hover hover:text-fg whitespace-nowrap"
            >
              <MagnifyingGlass
                size={15}
                className="text-fg-faint transition-colors group-hover:text-accent"
                aria-hidden="true"
              />
              <span className="hidden text-xs sm:inline">Search</span>
              <kbd className="rounded-md border border-line bg-canvas/90 px-1.5 py-0.5 font-mono text-[11px] text-fg-faint">
                {isMac ? "⌘K" : "Ctrl K"}
              </kbd>
            </button>

            <div ref={alertsRef} className="relative">
              <NotificationBell
                size={36}
                count={offlineCount}
                color="red"
                aria-label={
                  offlineCount > 0
                    ? `${offlineCount} service alerts`
                    : "Service alerts"
                }
                aria-expanded={alertsOpen}
                aria-controls="service-alerts-panel"
                onClick={() => setAlertsOpen((open) => !open)}
                className="border-line bg-raised/75 text-fg-soft hover:border-line-strong hover:bg-hover hover:text-fg"
              />

              <AnimatePresence>
                {alertsOpen && (
                  <motion.div
                    id="service-alerts-panel"
                    role="dialog"
                    aria-label="Service alerts"
                    initial={
                      reduceMotion
                        ? false
                        : { opacity: 0, y: -7, scale: 0.98 }
                    }
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={
                      reduceMotion
                        ? undefined
                        : { opacity: 0, y: -5, scale: 0.98 }
                    }
                    transition={{ duration: reduceMotion ? 0 : 0.16 }}
                    className="absolute right-0 top-full mt-2.5 w-[min(300px,calc(100vw-2rem))] overflow-hidden rounded-xl border border-line-strong bg-panel shadow-2xl"
                  >
                    <div className="flex items-center justify-between border-b border-line px-4 py-3">
                      <p className="text-sm font-semibold text-fg">
                        Service health
                      </p>
                      <span
                        className={`font-mono text-xs tabular-nums ${
                          offlineCount > 0 ? "text-critical" : "text-low"
                        }`}
                      >
                        {offlineCount > 0 ? `${offlineCount} offline` : "All nominal"}
                      </span>
                    </div>

                    <div className="divide-y divide-line p-2">
                      {services.map((service) => {
                        const ok = service.probe?.ok;
                        const checking = !service.probe;
                        return (
                          <div
                            key={service.key}
                            className="flex items-center justify-between rounded-lg px-3 py-2.5"
                          >
                            <div className="flex items-center gap-2.5">
                              <span
                                className={`h-2 w-2 rounded-full ${
                                  checking
                                    ? "bg-fg-faint"
                                    : ok
                                      ? "bg-low"
                                      : "bg-critical"
                                }`}
                              />
                              <span className="text-sm font-medium text-fg">
                                {service.label}
                              </span>
                            </div>
                            <span className="font-mono text-xs tabular-nums text-fg-faint">
                              {checking
                                ? "—"
                                : ok
                                  ? `${service.probe?.ms ?? "—"} ms`
                                  : "OFFLINE"}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>
      </div>

      {/* Main Content Canvas */}
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto w-full max-w-[1440px] px-4 pt-6 pb-20 focus:outline-none sm:px-6 lg:px-8"
      >
        <ReadOnlyBanner />
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={location.pathname}
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? undefined : { opacity: 0, y: -4 }}
            transition={{
              duration: reduceMotion ? 0 : 0.22,
              ease: [0.22, 1, 0.36, 1],
            }}
          >
            {outlet}
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  );
}