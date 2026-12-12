import { motion, useReducedMotion } from "motion/react";
import { formatNumber } from "../lib/format";

const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

/**
 * A number whose digits roll to their new values, like a mechanical counter.
 * Digits are keyed by their place from the right, so a change only rolls the places that moved.
 * Under reduced motion the value changes at once.
 */
export function RollingNumber({ value, className = "" }: { value: number; className?: string }) {
  const text = formatNumber(value);
  const chars = text.split("");
  const reduce = useReducedMotion();

  return (
    <span className={`inline-flex items-baseline font-mono tabular-nums ${className}`}>
      <span className="sr-only">{text}</span>
      {chars.map((char, index) => {
        const place = chars.length - index;
        if (/\d/.test(char)) {
          return <Reel key={`reel-${place}`} digit={Number(char)} reduce={Boolean(reduce)} />;
        }
        return (
          <span key={`sep-${place}`} aria-hidden="true" className="opacity-50">
            {char}
          </span>
        );
      })}
    </span>
  );
}

function Reel({ digit, reduce }: { digit: number; reduce: boolean }) {
  return (
    <span aria-hidden="true" className="relative inline-block h-[1em] w-[0.6em] overflow-hidden leading-none">
      <motion.span
        className="absolute inset-x-0 top-0 flex flex-col"
        animate={{ y: `${-digit}em` }}
        transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 170, damping: 24, mass: 0.9 }}
      >
        {DIGITS.map((d) => (
          <span key={d} className="block h-[1em] text-center leading-none">
            {d}
          </span>
        ))}
      </motion.span>
    </span>
  );
}
