
import { useQuery } from "@tanstack/react-query";
import { get } from "../lib/api";
import type { Health } from "../lib/types";

const LABELS: Record<keyof Health, string> = {
  mysql: "MySQL",
  mongo: "MongoDB",
};

export default function StatusStrip() {
  const health = useQuery({
    queryKey: ["health"],
    queryFn: () => get<Health>("/api/health"),
    refetchInterval: 15_000,
  });

  const summary = (Object.keys(LABELS) as (keyof Health)[]).map((key) => {
    const probe = health.data?.[key];

    const dot = !probe
      ? "bg-fg-faint"
      : probe.ok
        ? "bg-accent"
        : "bg-critical";

    const text = !probe
      ? "checking"
      : probe.ok
        ? `${probe.ms} ms`
        : "offline";

    return { key, dot, text };
  });

  return (
    <div
      role="group"
      aria-label="Service health"
      className="flex items-center gap-4 text-xs text-fg-soft"
    >
      {summary.map((item) => (
        <span key={item.key} className="flex items-center gap-2">
          <span
            className={`size-2 rounded-full ${item.dot}`}
            aria-hidden="true"
          />
          <span>{LABELS[item.key]}</span>
          <span className="font-mono text-fg-faint">{item.text}</span>
        </span>
      ))}
    </div>
  );
}
