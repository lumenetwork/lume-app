/** Form controls inside their label, as the members' app draws them, with what's wrong shown underneath. */
import { useId } from "react";

import { FieldError } from "~/components/messages";
import { countries } from "~/content/countries";

/** The label of a control it wraps. */
export const FIELD_LABEL = "block text-sm font-medium text-ink";

type LabelledProps = { label: React.ReactNode; error?: string; className?: string };

const invalid = (error: string | undefined) => (error ? true : undefined);

/** What ties a control to its label and to the message saying what's wrong with it. */
export type ControlProps = { id: string; "aria-invalid"?: true; "aria-describedby"?: string };

export function TextField({ label, error, className = "", ...input }: LabelledProps & React.ComponentProps<"input">) {
  return (
    <label className={FIELD_LABEL}>
      {label}
      <input aria-invalid={invalid(error)} className={`field mt-1 ${className}`} {...input} />
      <FieldError>{error}</FieldError>
    </label>
  );
}

export function TextAreaField({ label, error, className = "", ...textarea }: LabelledProps & React.ComponentProps<"textarea">) {
  return (
    <label className={FIELD_LABEL}>
      {label}
      <textarea aria-invalid={invalid(error)} className={`field mt-1 ${className}`} {...textarea} />
      <FieldError>{error}</FieldError>
    </label>
  );
}

export function SelectField({ label, error, className = "", ...select }: LabelledProps & React.ComponentProps<"select">) {
  return (
    <label className={FIELD_LABEL}>
      {label}
      <select aria-invalid={invalid(error)} className={`field mt-1 py-1.5 ${className}`} {...select} />
      <FieldError>{error}</FieldError>
    </label>
  );
}

/**
 * A control under its `.field-label`, with what's wrong shown underneath. `children` draws the control
 * with the props that tie it to both.
 */
export function Labelled({
  label,
  error,
  children,
}: {
  label: React.ReactNode;
  error?: string;
  children: (control: ControlProps) => React.ReactNode;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div>
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      {children({ id, "aria-invalid": invalid(error), "aria-describedby": error && errorId })}
      <FieldError id={errorId}>{error}</FieldError>
    </div>
  );
}

/** Every country, as a select's options. */
export function CountryOptions() {
  return countries.map(([code, name]) => (
    <option key={code} value={code}>
      {name}
    </option>
  ));
}
