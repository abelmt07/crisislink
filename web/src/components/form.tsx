import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { URGENCY_LEVELS } from "../lib/constants";
import type { Urgency } from "../lib/types";

const BASE =
  "w-full rounded-lg border bg-raised px-3.5 text-sm text-fg placeholder:text-fg-faint transition-colors duration-200 focus:border-accent focus:outline-none";

const control = (error?: string) =>
  `${BASE} ${error ? "border-critical-line" : "border-line-strong"}`;

export function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-xs font-medium text-fg-soft">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-xs text-critical">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-fg-faint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

const describedBy = (id: string, error?: string, hint?: string) =>
  error ? `${id}-error` : hint ? `${id}-hint` : undefined;

type TextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "id"> & {
  id: string;
  label: string;
  hint?: string;
  error?: string;
};

export function TextField({ id, label, hint, error, ...rest }: TextFieldProps) {
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, error, hint)}
        className={`${control(error)} h-10`}
        {...rest}
      />
    </Field>
  );
}

type SelectFieldProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, "id"> & {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  options: { value: string; label: string }[];
  placeholder?: string;
};

export function SelectField({ id, label, hint, error, options, placeholder, ...rest }: SelectFieldProps) {
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <select
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, error, hint)}
        className={`${control(error)} h-10`}
        {...rest}
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

type TextAreaFieldProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "id"> & {
  id: string;
  label: string;
  hint?: string;
  error?: string;
};

export function TextAreaField({ id, label, hint, error, ...rest }: TextAreaFieldProps) {
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <textarea
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, error, hint)}
        className={`${control(error)} min-h-28 py-2.5`}
        {...rest}
      />
    </Field>
  );
}

const TONES: Record<Urgency, string> = {
  LOW: "peer-checked:border-low-line peer-checked:bg-low-soft peer-checked:text-low",
  MEDIUM: "peer-checked:border-medium-line peer-checked:bg-medium-soft peer-checked:text-medium",
  HIGH: "peer-checked:border-high-line peer-checked:bg-high-soft peer-checked:text-high",
  CRITICAL: "peer-checked:border-critical-line peer-checked:bg-critical-soft peer-checked:text-critical",
};

export function UrgencyField({
  idPrefix,
  value,
  onChange,
  error,
}: {
  idPrefix: string;
  value: Urgency | null;
  onChange: (value: Urgency) => void;
  error?: string;
}) {
  return (
    <fieldset id={`${idPrefix}-urgency`} tabIndex={-1} className="space-y-2">
      <legend className="text-xs font-medium text-fg-soft">Urgency</legend>
      <div className="flex flex-wrap gap-2">
        {URGENCY_LEVELS.map((level) => (
          <label key={level} className="cursor-pointer">
            <input
              id={`${idPrefix}-urgency-${level}`}
              type="radio"
              name={`${idPrefix}-urgency`}
              value={level}
              checked={value === level}
              onChange={() => onChange(level)}
              aria-invalid={error ? true : undefined}
              className="peer sr-only"
            />
            <span
              className={`flex h-9 items-center rounded-lg border border-line-strong bg-raised/70 px-3.5 font-mono text-xs text-fg-soft transition-colors hover:text-fg peer-focus-visible:ring-2 peer-focus-visible:ring-focus ${TONES[level]}`}
            >
              {level}
            </span>
          </label>
        ))}
      </div>
      {error && (
        <p id={`${idPrefix}-urgency-error`} className="text-xs text-critical">
          {error}
        </p>
      )}
    </fieldset>
  );
}
