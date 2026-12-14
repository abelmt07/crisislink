import NumberFlow from "@number-flow/react";

export function RollingNumber({
  value,
  className = "",
}: {
  value: number;
  className?: string;
}) {
  const numeric = Number(value);

  return (
    <NumberFlow
      value={Number.isFinite(numeric) ? numeric : 0}
      locales="en-US"
      format={{ useGrouping: true, maximumFractionDigits: 0 }}
      className={`font-mono tabular-nums ${className}`}
      respectMotionPreference
    />
  );
}