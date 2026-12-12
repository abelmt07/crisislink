import type { KeyboardEvent } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { MagnifyingGlass } from "@phosphor-icons/react";
import gsap from "gsap";

type Props = { open: boolean; onClose: () => void };
type Item = { id: string; label: string; hint: string; run: () => void };

export default function CommandPalette({ open, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const items: Item[] = useMemo(
    () => [
      { id: "go-command", label: "Go to Command", hint: "Dashboard", run: () => navigate("/") },
      { id: "go-matches", label: "Go to Matches", hint: "Match board", run: () => navigate("/matches") },
      { id: "go-log", label: "Go to Log", hint: "Add data", run: () => navigate("/log") },
      { id: "go-records", label: "Go to Records", hint: "Tables and audit", run: () => navigate("/records") },
      {
        id: "refresh",
        label: "Refresh all data",
        hint: "Reload from the databases",
        run: () => {
          void queryClient.invalidateQueries();
        },
      },
    ],
    [navigate, queryClient],
  );

  const term = query.trim().toLowerCase();
  const filtered = items.filter((item) => item.label.toLowerCase().includes(term));
  const current = filtered[active];

  // Open and close the native dialog to match the open prop.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // Each opening starts with an empty search, and the results fan in one after another.
  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActive(0);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const rows = listRef.current?.querySelectorAll<HTMLElement>("[role='option']");
    if (rows && rows.length > 0 && !reduce) {
      gsap.fromTo(
        rows,
        { opacity: 0, y: 8 },
        { opacity: 1, y: 0, duration: 0.4, stagger: 0.035, ease: "power2.out", clearProps: "opacity,transform" },
      );
    }
  }, [open]);

  const choose = (item: Item) => {
    onClose();
    item.run();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((i) => Math.min(i + 1, Math.max(filtered.length - 1, 0)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (event.key === "Enter" && current) {
      event.preventDefault();
      choose(current);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-label="Search and actions"
      className="palette"
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
    >
      <div className="flex items-center gap-3 border-b border-line px-6">
        <MagnifyingGlass size={18} weight="regular" className="shrink-0 text-fg-faint" aria-hidden="true" />
        <input
          autoFocus
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-options"
          aria-autocomplete="list"
          aria-activedescendant={current ? `palette-${current.id}` : undefined}
          placeholder="Jump to a page or run an action"
          className="h-16 w-full bg-transparent text-base text-fg placeholder:text-fg-faint focus:outline-none"
        />
      </div>

      <ul
        id="palette-options"
        ref={listRef}
        role="listbox"
        aria-label="Results"
        className="max-h-80 overflow-y-auto p-2"
      >
        {filtered.map((item, index) => (
          <li
            key={item.id}
            id={`palette-${item.id}`}
            role="option"
            aria-selected={index === active}
            onMouseEnter={() => setActive(index)}
            onClick={() => choose(item)}
            className={`flex min-h-11 cursor-pointer items-center justify-between gap-4 rounded-md px-4 text-base transition-colors duration-150 ${
              index === active ? "bg-raised text-fg" : "text-fg-soft"
            }`}
          >
            <span>{item.label}</span>
            <span className="text-xs text-fg-faint">{item.hint}</span>
          </li>
        ))}
        {filtered.length === 0 && (
          <li className="px-3 py-6 text-sm text-fg-faint">Nothing matches that. Try a shorter word.</li>
        )}
      </ul>
    </dialog>
  );
}
