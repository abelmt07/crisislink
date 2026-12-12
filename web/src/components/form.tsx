import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { URGENCY_LEVELS } from "../lib/constants";
import type { Urgency } from "../lib/types";

const BASE =
  "w-full rounded-md border bg-raised px-4 text-base text-fg placeholder:text-fg-faint transition-colors duration-200 focus:border-accent";

const control = (error?: string) => `${BASE} ${error ? "border-critical-line" : "border-line-strong"}`;

/** Label above, hint or error below. The control passes its own id and aria wiring. */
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
    <div className="space-y-2">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-sm text-critical">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-sm text-fg-faint">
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
        className={`${control(error)} h-11`}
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
        className={`${control(error)} h-11`}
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
        className={`${control(error)} min-h-28 py-3`}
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

/** Four native radio buttons styled as a segmented control. Arrow keys and focus work as in any radio group. */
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
      <legend className="text-sm font-medium">Urgency</legend>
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
              className={`flex min-h-11 items-center rounded-md border border-line-strong px-4 font-mono text-sm text-fg-soft transition-colors duration-200 hover:text-fg peer-focus-visible:ring-2 peer-focus-visible:ring-focus peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-canvas ${TONES[level]}`}
            >
              {level}
            </span>
          </label>
        ))}
      </div>
      {error ? (
        <p id={`${idPrefix}-urgency-error`} className="text-sm text-critical">
          {error}
        </p>
      ) : (
        <p className="text-sm text-fg-faint">
          {value === null
            ? "The report gave no timing. Choose how urgent it is."
            : "How soon the stock is needed. Critical requests are matched first."}
        </p>
      )}
    </fieldset>
  );
}
