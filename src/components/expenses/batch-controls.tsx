"use client";

import { Check, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { approveBatchAction, rejectBatchAction } from "@/actions/expenses";
import { ConfirmDialog } from "@/components/shared/form-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";

export function BatchControls({ batchId, count, hasAnomalies }: { batchId: string; count: number; hasAnomalies: boolean }) {
  return (
    <div className="flex gap-2">
      <RejectBatchDialog batchId={batchId} count={count} />
      <ConfirmDialog
        trigger={
          <Button size="sm" className="bg-success text-white hover:bg-success/90">
            <Check /> Hamısını təsdiqlə
          </Button>
        }
        title={`${count} xərc təsdiqlənsin?`}
        description={
          hasAnomalies
            ? "Bu qaimədə anomaliyalı sətirlər var. Təsdiq etsəniz, anomaliyaların nəzərdən keçirildiyi audit jurnalında qeyd olunacaq."
            : "Qaimədəki bütün sətirlər təsdiqlənəcək və xərclərə yazılacaq."
        }
        confirmLabel="Təsdiqlə"
        onConfirm={() => approveBatchAction(batchId)}
      />
    </div>
  );
}

function RejectBatchDialog({ batchId, count }: { batchId: string; count: number }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);

  const submit = async () => {
    setPending(true);
    const result = await rejectBatchAction(batchId, reason);
    setPending(false);
    if (result.ok) {
      toast.success(result.message ?? "Rədd edildi.");
      setOpen(false);
      setReason("");
    } else {
      toast.error(result.error);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button size="sm" variant="outline">
            <X /> Hamısını rədd et
          </Button>
        }
      />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{count} xərc rədd edilsin?</DialogTitle>
          <DialogDescription>Səbəb hər xərcin qeydində saxlanılır və göndərənə görünür.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor={`reject-${batchId}`}>Səbəb</Label>
          <textarea
            id={`reject-${batchId}`}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Qaimə oxunmur, yenidən şəkil çəkin."
            className="min-h-20 w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Ləğv et
          </Button>
          <Button variant="destructive" onClick={submit} disabled={pending || reason.trim().length === 0}>
            {pending ? "Gözləyin..." : "Rədd et"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
