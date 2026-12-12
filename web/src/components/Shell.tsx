import { NavLink, Outlet, useLocation } from "react-router-dom";
import { Database, FlowArrow, PlusCircle, SquaresFour } from "@phosphor-icons/react";
import StatusStrip from "./StatusStrip";

const NAV = [
  { to: "/", label: "Command", icon: SquaresFour, end: true },
  { to: "/matches", label: "Matches", icon: FlowArrow, end: false },
  { to: "/log", label: "Log", icon: PlusCircle, end: false },
  { to: "/records", label: "Records", icon: Database, end: false },
] as const;

const PAGE_TITLES: Record<string, string> = {
  "/": "Command",
  "/matches": "Matches",
  "/log": "Log",
  "/records": "Records",
};

/** Navigation item. Minimum 44px tall for touch, 16px text, clear active state. */
const navClass = ({ isActive }: { isActive: boolean }) =>
  [
    "relative flex min-h-11 shrink-0 items-center gap-3 px-3 text-base font-medium",
    "transition-colors duration-200 ease-out-quint",
    isActive ? "text-fg" : "text-fg-soft hover:text-fg",
  ].join(" ");

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

export default function Shell({ onOpenPalette }: { onOpenPalette: () => void }) {
  const { pathname } = useLocation();
  const title = PAGE_TITLES[pathname] ?? "CrisisLink";

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[224px_minmax(0,1fr)]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-md focus:bg-accent focus:px-4 focus:py-2 focus:font-semibold focus:text-canvas"
      >
        Skip to content
      </a>

      <aside className="flex flex-col border-b border-line lg:sticky lg:top-0 lg:h-dvh lg:border-r lg:border-b-0">
        <div className="px-6 pt-8 pb-8">
          <p className="font-display text-lg leading-none font-semibold tracking-tight">CrisisLink</p>
          <p className="mt-2 text-xs text-fg-faint">Disaster resource coordination</p>
        </div>

        <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-3 pb-4 lg:flex-col lg:overflow-visible lg:pb-0">
          {NAV.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink key={item.to} to={item.to} end={item.end} className={navClass}>
                {({ isActive }) => (
                  <>
                    <span
                      aria-hidden="true"
                      className={`absolute top-1/2 left-0 hidden h-5 w-0.5 -translate-y-1/2 rounded-full bg-accent transition-opacity duration-200 lg:block ${
                        isActive ? "opacity-100" : "opacity-0"
                      }`}
                    />
                    <Icon size={18} weight="regular" aria-hidden="true" />
                    <span>{item.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 lg:px-12">
          <p className="text-sm text-fg-faint">{title}</p>
          <div className="flex flex-wrap items-center gap-6">
            <StatusStrip />
            <button
              type="button"
              onClick={onOpenPalette}
              className="inline-flex min-h-11 items-center gap-3 rounded-md border border-line px-4 text-sm text-fg-soft transition-colors duration-200 enabled:hover:border-line-strong enabled:hover:text-fg"
            >
              <span>Search</span>
              <kbd className="rounded border border-line-strong px-2 font-mono text-xs text-fg-faint">
                {isMac ? "⌘K" : "Ctrl K"}
              </kbd>
            </button>
          </div>
        </header>

        <main
          id="main"
          tabIndex={-1}
          className="mx-auto w-full max-w-[1200px] flex-1 px-6 pt-8 pb-24 focus:outline-none lg:px-12 lg:pt-12"
        >
          <Outlet />
        </main>
      </div>
    </div>
  );
}
