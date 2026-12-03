import { Pill } from "@/components/shared/primitives";
import type { WorkerBalance } from "@/lib/engines/finance-engine";

/** Worker balance state with a text label (never colour alone). */
export function BalancePill({ status }: { status: WorkerBalance["status"] }) {
  if (status === "SETTLED") return <Pill tone="success">Hesablaşılıb</Pill>;
  if (status === "COMPANY_OWES") return <Pill tone="info">Borcumuz</Pill>;
  return <Pill tone="warning">Avans borcu</Pill>;
}
