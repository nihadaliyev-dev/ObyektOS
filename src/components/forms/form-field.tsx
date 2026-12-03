import type { ComponentProps } from "react";
import { NativeSelect } from "@/components/shared/primitives";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

interface FormFieldProps extends ComponentProps<"input"> {
  name: string;
  label: string;
  hint?: string;
  errors?: string[];
}

/** Labelled input with inline validation errors (Azerbaijani messages come from zod). */
export function FormField({ name, label, hint, errors, className, id, ...props }: FormFieldProps) {
  const inputId = id ?? `field-${name}`;
  const errorId = `${inputId}-error`;
  const hasError = Boolean(errors?.length);
  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label htmlFor={inputId}>{label}</Label>
      <Input
        id={inputId}
        name={name}
        aria-invalid={hasError || undefined}
        aria-describedby={hasError ? errorId : undefined}
        className="h-10"
        {...props}
      />
      {hasError ? (
        <p id={errorId} className="text-xs text-danger">
          {errors?.[0]}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

interface TextareaFieldProps extends ComponentProps<"textarea"> {
  name: string;
  label: string;
  errors?: string[];
}

export function TextareaField({ name, label, errors, className, id, ...props }: TextareaFieldProps) {
  const inputId = id ?? `field-${name}`;
  const hasError = Boolean(errors?.length);
  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label htmlFor={inputId}>{label}</Label>
      <textarea
        id={inputId}
        name={name}
        aria-invalid={hasError || undefined}
        className="min-h-20 w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
        {...props}
      />
      {hasError ? <p className="text-xs text-danger">{errors?.[0]}</p> : null}
    </div>
  );
}

export function FormError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <div role="alert" className="rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">
      {message}
    </div>
  );
}

interface SelectFieldProps extends ComponentProps<"select"> {
  name: string;
  label: string;
  errors?: string[];
}

/** Labelled native select with inline validation errors. */
export function SelectField({ name, label, errors, className, id, children, ...props }: SelectFieldProps) {
  const inputId = id ?? `field-${name}`;
  const hasError = Boolean(errors?.length);
  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label htmlFor={inputId}>{label}</Label>
      <NativeSelect id={inputId} name={name} aria-invalid={hasError || undefined} {...props}>
        {children}
      </NativeSelect>
      {hasError ? <p className="text-xs text-danger">{errors?.[0]}</p> : null}
    </div>
  );
}
