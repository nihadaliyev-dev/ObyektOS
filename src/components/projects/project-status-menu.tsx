"use client";

import type { ProjectStatus } from "@prisma/client";
import { ChevronDown, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { deleteProjectAction, setProjectStatusAction } from "@/actions/projects";
import { ConfirmDialog, useAction } from "@/components/shared/form-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PROJECT_STATUS_LABELS } from "@/lib/labels";

const ORDER: ProjectStatus[] = ["DRAFT", "ACTIVE", "PAUSED", "COMPLETED", "CANCELLED"];

export function ProjectStatusMenu({ projectId, status }: { projectId: string; status: ProjectStatus }) {
  const router = useRouter();
  const setStatus = useAction(setProjectStatusAction);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button variant="outline" disabled={setStatus.pending}>
              Status <ChevronDown />
            </Button>
          }
        />
        <DropdownMenuContent align="end">
          {ORDER.filter((s) => s !== status).map((s) => (
            <DropdownMenuItem key={s} onClick={() => setStatus.run(projectId, s)}>
              {PROJECT_STATUS_LABELS[s]}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        trigger={
          <Button variant="outline" size="icon" aria-label="Obyekti sil" className="size-8 text-danger">
            <Trash2 />
          </Button>
        }
        title="Obyekt silinsin?"
        description="Obyektin smetası, bütün xərcləri, ödənişləri, usta əməliyyatları və hesabatları birdəfəlik silinəcək. Bu əməliyyat geri qaytarılmır. Arxivləşdirmək üçün statusu “Tamamlanıb” və ya “Ləğv edilib” edin."
        confirmLabel="Birdəfəlik sil"
        destructive
        onConfirm={async () => {
          const result = await deleteProjectAction(projectId);
          if (result.ok) router.push("/projects");
          return result;
        }}
      />
    </>
  );
}
