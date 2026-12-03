"use client";

import { useRouter } from "next/navigation";
import type { ReactElement } from "react";
import { createProjectAction, updateProjectAction } from "@/actions/projects";
import { FormField, SelectField, TextareaField } from "@/components/forms/form-field";
import { FormDialog } from "@/components/shared/form-dialog";
import { PACKAGE_LABELS, PROJECT_STATUS_LABELS } from "@/lib/labels";

export interface ProjectFormValues {
  id: string;
  name: string;
  code: string;
  address: string;
  clientName: string;
  clientPhone: string;
  areaSqm: string;
  packageType: keyof typeof PACKAGE_LABELS;
  status: keyof typeof PROJECT_STATUS_LABELS;
  startDate: string;
  targetEndDate: string;
  assignedForemanId: string;
  notes: string;
}

interface Props {
  trigger: ReactElement;
  foremen: { id: string; fullName: string }[];
  /** Create mode: the suggested next project code. */
  suggestedCode?: string;
  /** Edit mode: current values. */
  project?: ProjectFormValues;
}

function ProjectFields({ errors, foremen, suggestedCode, project }: Omit<Props, "trigger"> & { errors?: Record<string, string[]> }) {
  return (
    <>
      {project ? <input type="hidden" name="id" value={project.id} /> : null}
      <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
        <FormField name="name" label="Obyektin adı" placeholder="Ağ Şəhər — 128 m²" defaultValue={project?.name} errors={errors?.name} required />
        <FormField name="code" label="Kod" defaultValue={project?.code ?? suggestedCode} errors={errors?.code} required />
      </div>
      <FormField name="address" label="Ünvan" placeholder="Bakı ş., Xətai r., ..." defaultValue={project?.address} errors={errors?.address} required />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField name="clientName" label="Müştəri" defaultValue={project?.clientName} errors={errors?.clientName} required />
        <FormField
          name="clientPhone"
          label="Müştərinin telefonu"
          type="tel"
          placeholder="+994 50 123 45 67"
          defaultValue={project?.clientPhone}
          errors={errors?.clientPhone}
          required
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField name="areaSqm" label="Sahə (m²)" inputMode="decimal" defaultValue={project?.areaSqm} errors={errors?.areaSqm} required />
        <SelectField name="packageType" label="Paket" defaultValue={project?.packageType ?? "STANDARD"} errors={errors?.packageType}>
          {Object.entries(PACKAGE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
        <SelectField name="status" label="Status" defaultValue={project?.status ?? "ACTIVE"} errors={errors?.status}>
          {Object.entries(PROJECT_STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField name="startDate" label="Başlama tarixi" type="date" defaultValue={project?.startDate} errors={errors?.startDate} />
        <FormField name="targetEndDate" label="Təhvil tarixi" type="date" defaultValue={project?.targetEndDate} errors={errors?.targetEndDate} />
        <SelectField name="assignedForemanId" label="Prorab" defaultValue={project?.assignedForemanId ?? ""} errors={errors?.assignedForemanId}>
          <option value="">— Təyin edilməyib —</option>
          {foremen.map((f) => (
            <option key={f.id} value={f.id}>
              {f.fullName}
            </option>
          ))}
        </SelectField>
      </div>
      <TextareaField name="notes" label="Qeydlər" defaultValue={project?.notes} errors={errors?.notes} />
    </>
  );
}

export function ProjectFormDialog({ trigger, foremen, suggestedCode, project }: Props) {
  const router = useRouter();
  if (project) {
    return (
      <FormDialog trigger={trigger} title="Obyekti redaktə et" action={updateProjectAction} className="sm:max-w-2xl">
        {(errors) => <ProjectFields errors={errors} foremen={foremen} project={project} />}
      </FormDialog>
    );
  }
  return (
    <FormDialog
      trigger={trigger}
      title="Yeni obyekt"
      description="Mərhələlər avtomatik yaradılır. Smetanı sonra kataloqdan avtomatik qura bilərsiniz."
      action={createProjectAction}
      submitLabel="Obyekti yarat"
      className="sm:max-w-2xl"
      onSuccess={(data) => {
        // After creating, jump straight into the new project's command center.
        if (data && typeof data === "object" && "id" in data) router.push(`/projects/${String(data.id)}`);
      }}
    >
      {(errors) => <ProjectFields errors={errors} foremen={foremen} suggestedCode={suggestedCode} />}
    </FormDialog>
  );
}
