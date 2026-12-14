import type { ButtonHTMLAttributes, ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import NumberFlow from "@number-flow/react";
import { ArrowClockwise, Warning } from "@phosphor-icons/react";
import { formatNumber } from "../lib/format";

const EASE_OUT = [0.22, 1, 0.36, 1] as const;

type ButtonVariant = "primary" | "secondary" | "ghost";
type ButtonSize = "sm" | "md";

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "border-[#9D8BFF]/40 bg-[#6652D9] text-[#F8F9FC] shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_1px_2px_rgba(0,0,0,0.45)] enabled:hover:border-[#B0A1FF]/55 enabled:hover:bg-[#725EE4]",
  secondary:
    "border-line-strong bg-raised text-fg enabled:hover:border-accent-line enabled:hover:bg-hover enabled:hover:text-fg",
  ghost:
    "border-transparent bg-transparent text-fg-soft enabled:hover:bg-raised enabled:hover:text-fg",
};

const SIZES: Record<ButtonSize, string> = {
  sm: "min-h-8 px-2.5 text-xs",
  md: "min-h-10 px-4 text-sm",
};

/** Shared class string for buttons and link-buttons. */
export function buttonClasses(
  variant: ButtonVariant = "secondary",
  extra = "",
  size: ButtonSize = "md",
): string {
  return [
    "inline-flex items-center justify-center gap-2 rounded-md border font-semibold no-underline",
    "transition-[background-color,border-color,color,box-shadow] duration-200 ease-out-quint",
    "disabled:cursor-not-allowed disabled:opacity-45",
    SIZES[size],
    VARIANTS[variant],
    extra,
  ].join(" ");
}

type ButtonProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  | "onAnimationStart"
  | "onAnimationEnd"
  | "onAnimationIteration"
  | "onDrag"
  | "onDragStart"
  | "onDragEnd"
> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
};

export function Button({
  variant = "secondary",
  size = "md",
  loading = false,
  icon,
  disabled,
  className = "",
  children,
  ...rest
}: ButtonProps) {
  const reduce = useReducedMotion();

  return (
    <motion.button
      type="button"
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClasses(variant, className, size)}
      whileHover={reduce ? undefined : { y: -1 }}
      whileTap={reduce ? undefined : { scale: 0.975 }}
      transition={{ duration: 0.16, ease: EASE_OUT }}
      {...rest}
    >
      {loading ? (
        <ArrowClockwise
          size={16}
          weight="regular"
          className="animate-spin"
          aria-hidden="true"
        />
      ) : (
        icon
      )}
      {children}
    </motion.button>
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

/** Animated, accessible number display powered by NumberFlow. */
export function Count({
  value,
  className = "",
}: {
  value: number;
  className?: string;
}) {
  return (
    <NumberFlow
      value={Number.isFinite(value) ? value : 0}
      locales="en-US"
      format={{ useGrouping: true, maximumFractionDigits: 0 }}
      className={`font-mono tabular-nums ${className}`}
      respectMotionPreference
    />
  );
}

export function Stat({
  label,
  value,
}: {
  label: string;
  value: number;
}) {
  return (
    <div>
      <dt className="text-xs text-fg-faint">{label}</dt>
      <dd className="mt-1 text-lg text-fg">
        <Count value={value} />
      </dd>
    </div>
  );
}

/** Tone for fulfilment: urgency colours remain reserved for meaningful states. */
export function meterTone(pct: number): string {
  if (pct < 40) return "bg-critical";
  if (pct < 70) return "bg-high";
  return "bg-low";
}

/** Labelled bar that animates to its share of max. */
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
  const fraction =
    max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;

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
          transition={
            reduce
              ? { duration: 0 }
              : { duration: 0.7, ease: EASE_OUT }
          }
        />
      </div>
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`skeleton ${className}`} />
  );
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
    <section
      className={`rounded-lg border bg-panel p-6 ${
        tone === "critical" ? "border-critical-line" : "border-line"
      } ${className}`}
    >
      {children}
    </section>
  );
}

export function SectionHeading({
  id,
  title,
  detail,
}: {
  id?: string;
  title: string;
  detail?: string;
}) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2
        id={id}
        className="font-display text-lg font-semibold tracking-tight"
      >
        {title}
      </h2>
      {detail && (
        <p className="text-sm text-fg-faint">{detail}</p>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed border-line-strong px-6 py-8">
      <p className="font-medium text-fg">{title}</p>
      <p className="max-w-[56ch] text-sm text-fg-soft">{body}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-critical-line bg-critical-soft px-6 py-4"
    >
      <div className="flex items-start gap-3">
        <Warning
          size={20}
          weight="regular"
          className="mt-0.5 shrink-0 text-critical"
          aria-hidden="true"
        />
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
