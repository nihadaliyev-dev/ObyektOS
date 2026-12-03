"use client";

import { useActionState, useEffect, useRef, useState, useTransition, type ReactElement, type ReactNode } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/** Mirrors `ActionResult` from src/actions/_result.ts (that module is server-only). */
export type ClientActionResult<T = unknown> =
  | { ok: true; data: T; message?: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };
export type ClientFormState = ClientActionResult | null;
/** A Server Action usable with useActionState: its previous state is always its own last result (or null). */
export type FormAction<S extends ClientActionResult = ClientActionResult> = (prev: S | null, formData: FormData) => Promise<S | null>;

interface FormDialogProps<S extends ClientActionResult> {
  trigger: ReactElement;
  title: string;
  description?: string;
  action: FormAction<S>;
  submitLabel?: string;
  className?: string;
  /** Render prop receives field errors from zod for inline display. */
  children: (fieldErrors: Record<string, string[]> | undefined) => ReactNode;
  onSuccess?: (data: unknown) => void;
  /** Open on first render (deep links such as ?new=1). */
  defaultOpen?: boolean;
}

/**
 * Dialog wrapping a Server Action form. Shows inline field errors, toasts the result and
 * closes on success. The form is remounted on each open so stale errors never linger.
 */
export function FormDialog<S extends ClientActionResult>({ trigger, title, description, action, submitLabel = "Yadda saxla", className, children, onSuccess, defaultOpen = false }: FormDialogProps<S>) {
  const [open, setOpen] = useState(defaultOpen);
  const [instance, setInstance] = useState(0);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setInstance((i) => i + 1);
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent className={cn("max-h-[90dvh] overflow-y-auto sm:max-w-lg", className)}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <DialogForm
          key={instance}
          action={action}
          submitLabel={submitLabel}
          onDone={(data) => {
            setOpen(false);
            onSuccess?.(data);
          }}
        >
          {children}
        </DialogForm>
      </DialogContent>
    </Dialog>
  );
}

function DialogForm<S extends ClientActionResult>({
  action,
  submitLabel,
  children,
  onDone,
}: {
  action: FormAction<S>;
  submitLabel: string;
  children: FormDialogProps<S>["children"];
  onDone: (data: unknown) => void;
}) {
  const [state, formAction, pending] = useActionState<S | null, FormData>(action, null);
  const handled = useRef<S | null>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  useEffect(() => {
    // Each result object is handled exactly once, even if the parent re-renders.
    if (state?.ok && handled.current !== state) {
      handled.current = state;
      toast.success(state.message ?? "Yadda saxlanıldı.");
      onDoneRef.current(state.data);
    }
  }, [state]);
  const fieldErrors = state && !state.ok ? state.fieldErrors : undefined;
  return (
    <form action={formAction} className="grid gap-4" noValidate>
      <FormError message={state && !state.ok ? state.error : null} />
      {children(fieldErrors)}
      <DialogFooter>
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? "Gözləyin..." : submitLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Runs a Server Action on click (approve, toggle, delete…) with pending state and a toast. */
export function useAction<TArgs extends unknown[]>(action: (...args: TArgs) => Promise<ClientActionResult>) {
  const [pending, startTransition] = useTransition();
  const run = (...args: TArgs) =>
    new Promise<ClientActionResult>((resolve) => {
      startTransition(async () => {
        const result = await action(...args);
        if (result.ok) {
          if (result.message) toast.success(result.message);
        } else {
          toast.error(result.error);
        }
        resolve(result);
      });
    });
  return { run, pending };
}

/** Two-step confirm inside a dialog (never a browser `confirm()`). */
export function ConfirmDialog({
  trigger,
  title,
  description,
  confirmLabel = "Təsdiqlə",
  destructive = false,
  onConfirm,
}: {
  trigger: ReactElement;
  title: string;
  description?: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => Promise<ClientActionResult>;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger} />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Ləğv et
          </Button>
          <Button
            variant={destructive ? "destructive" : "default"}
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await onConfirm();
                if (result.ok) {
                  toast.success(result.message ?? "Hazırdır.");
                  setOpen(false);
                } else {
                  toast.error(result.error);
                }
              })
            }
          >
            {pending ? "Gözləyin..." : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
