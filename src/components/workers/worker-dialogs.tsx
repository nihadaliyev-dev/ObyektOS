"use client";

import { Pencil, Plus } from "lucide-react";
import { createWorkerAction, setWorkerActiveAction, updateWorkerAction } from "@/actions/finance";
import { FormField } from "@/components/forms/form-field";
import { FormDialog, useAction } from "@/components/shared/form-dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";

export interface WorkerValues {
  id: string;
  fullName: string;
  specialty: string;
  phone: string;
  dailyRate: string;
}

const SPECIALTIES = ["Malyar", "Elektrik", "Santexnik", "Kafelçi", "Alçıpançı", "Suvaqçı", "Dülgər", "Qaynaqçı", "Fəhlə briqadası"];

function WorkerFields({ errors, worker }: { errors?: Record<string, string[]>; worker?: WorkerValues }) {
  return (
    <>
      {worker ? <input type="hidden" name="id" value={worker.id} /> : null}
      <FormField name="fullName" label="Ad və soyad" defaultValue={worker?.fullName} errors={errors?.fullName} required />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField name="specialty" label="İxtisas" list="worker-specialties" defaultValue={worker?.specialty} errors={errors?.specialty} required />
        <datalist id="worker-specialties">
          {SPECIALTIES.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
        <FormField name="phone" label="Telefon" type="tel" placeholder="+994 55 123 45 67" defaultValue={worker?.phone} errors={errors?.phone} />
      </div>
      <FormField name="dailyRate" label="Günlük haqq (₼)" hint="İstəyə görə — gündəlik işləyən ustalar üçün" inputMode="decimal" defaultValue={worker?.dailyRate} errors={errors?.dailyRate} />
    </>
  );
}

export function WorkerDialog({ worker }: { worker?: WorkerValues }) {
  if (worker) {
    return (
      <FormDialog
        trigger={
          <Button variant="ghost" size="icon-sm" aria-label={`${worker.fullName} — redaktə`} className="text-muted-foreground">
            <Pencil />
          </Button>
        }
        title="Usta məlumatları"
        action={updateWorkerAction}
      >
        {(errors) => <WorkerFields errors={errors} worker={worker} />}
      </FormDialog>
    );
  }
  return (
    <FormDialog
      trigger={
        <Button size="lg">
          <Plus /> Yeni usta
        </Button>
      }
      title="Yeni usta"
      action={createWorkerAction}
      submitLabel="Əlavə et"
    >
      {(errors) => <WorkerFields errors={errors} />}
    </FormDialog>
  );
}

export function WorkerActiveSwitch({ workerId, active, name }: { workerId: string; active: boolean; name: string }) {
  const toggle = useAction(setWorkerActiveAction);
  return <Switch checked={active} disabled={toggle.pending} onCheckedChange={(next) => toggle.run(workerId, next)} aria-label={`${name} — aktiv`} />;
}
