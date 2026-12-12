import type { ButtonHTMLAttributes, ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { animate, motion, useReducedMotion } from "motion/react";
import { ArrowClockwise, Warning } from "@phosphor-icons/react";
import { formatNumber } from "../lib/format";

const EASE_OUT = [0.22, 1, 0.36, 1] as const;

type ButtonVariant = "primary" | "secondary" | "ghost";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "border-accent bg-accent text-canvas enabled:hover:bg-accent-hover enabled:hover:border-accent-hover",
  secondary: "border-accent-line bg-transparent text-accent enabled:hover:border-accent enabled:hover:bg-accent-soft",
  ghost: "border-transparent bg-transparent text-fg-soft enabled:hover:bg-raised enabled:hover:text-fg",
};

/** Class string shared by buttons and link-buttons, so both look identical. */
export function buttonClasses(variant: ButtonVariant = "secondary", extra = ""): string {
  return [
    "inline-flex min-h-11 items-center justify-center gap-2 rounded-md border px-4 text-sm font-semibold no-underline",
    "transition-[background-color,border-color,color,transform] duration-200 ease-out-quint",
    "active:scale-[0.98] disabled:cursor-not-allowed disabled:active:scale-100",
    "disabled:border-line disabled:bg-panel disabled:text-fg-faint",
    VARIANTS[variant],
    extra,
  ].join(" ");
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  loading?: boolean;
  icon?: ReactNode;
};

export function Button({
  variant = "secondary",
  loading = false,
  icon,
  disabled,
  className = "",
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClasses(variant, className)}
      {...rest}
    >
      {loading ? <ArrowClockwise size={16} weight="regular" className="animate-spin" aria-hidden="true" /> : icon}
      {children}
    </button>
  );
}

const URGENCY: Record<string, string> = {
  CRITICAL: "border-critical-line bg-critical-soft text-critical",
  HIGH: "border-high-line bg-high-soft text-high",
  MEDIUM: "border-medium-line bg-medium-soft text-medium",
  LOW: "border-low-line bg-low-soft text-low",
};

export function UrgencyPill({ level }: { level: string }) {
  return (
    <span
      className={`inline-flex h-6 shrink-0 items-center rounded-full border px-2.5 font-mono text-xs ${
        URGENCY[level] ?? "border-line-strong text-fg-soft"
      }`}
    >
      {level}
    </span>
  );
}

/** Number that settles to its new value when it changes. Shows the value at once under reduced motion. */
export function Count({ value, className = "" }: { value: number; className?: string }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(reduce ? value : 0);
  const shownRef = useRef(shown);

  useEffect(() => {
    if (reduce) {
      shownRef.current = value;
      setShown(value);
      return;
    }
    const controls = animate(shownRef.current, value, {
      duration: 0.6,
      ease: EASE_OUT,
      onUpdate: (latest) => {
        shownRef.current = latest;
        setShown(Math.round(latest));
      },
    });
    return () => controls.stop();
  }, [value, reduce]);

  return <span className={`font-mono tabular-nums ${className}`}>{formatNumber(shown)}</span>;
}

export function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="text-xs text-fg-faint">{label}</dt>
      <dd className="mt-1 text-lg text-fg">
        <Count value={value} />
      </dd>
    </div>
  );
}

/** Tone for a fulfilment percentage: red when badly short, amber when short, teal when healthy. */
export function meterTone(pct: number): string {
  if (pct < 40) return "bg-critical";
  if (pct < 70) return "bg-high";
  return "bg-accent";
}

/** Labelled bar that grows to its share of max when it mounts or its value changes. */
export function Meter({
  label,
  value,
  max,
  tone,
  suffix = "",
}: {
  label: string;
  value: number;
  max: number;
  tone: string;
  suffix?: string;
}) {
  const reduce = useReducedMotion();
  const fraction = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-xs text-fg-soft">
        <span>{label}</span>
        <span className="font-mono text-fg">
          {formatNumber(value)}
          {suffix}
        </span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-raised">
        <motion.div
          className={`h-full w-full origin-left rounded-full ${tone}`}
          initial={{ scaleX: 0 }}
          animate={{ scaleX: fraction }}
          transition={reduce ? { duration: 0 } : { duration: 0.7, ease: EASE_OUT }}
        />
      </div>
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`skeleton ${className}`} />;
}

export function Panel({
  tone = "default",
  className = "",
  children,
}: {
  tone?: "default" | "critical";
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`rounded-md border bg-panel p-6 ${tone === "critical" ? "border-critical-line" : "border-line"} ${className}`}>
      {children}
    </section>
  );
}

export function SectionHeading({ id, title, detail }: { id?: string; title: string; detail?: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 id={id} className="text-lg font-semibold tracking-tight">
        {title}
      </h2>
      {detail && <p className="text-sm text-fg-faint">{detail}</p>}
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-md border border-dashed border-line-strong px-6 py-8">
      <p className="font-medium text-fg">{title}</p>
      <p className="max-w-[56ch] text-sm text-fg-soft">{body}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-critical-line bg-critical-soft px-6 py-4"
    >
      <div className="flex items-start gap-3">
        <Warning size={20} weight="regular" className="mt-0.5 shrink-0 text-critical" aria-hidden="true" />
        <p className="text-sm text-fg">{message}</p>
      </div>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}
