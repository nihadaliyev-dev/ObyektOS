import "server-only";
import type { DecidedExpense } from "@/lib/dal/expenses";
import { botForOrganization, telegramChatIdsFor } from "@/lib/dal/telegram";
import { TelegramClient } from "@/lib/telegram/api";
import { decisionNotice } from "@/lib/telegram/format";

/**
 * Tells each submitter (if they linked Telegram) that their expenses were approved or rejected —
 * whether the decision was made in the web panel or with the bot's inline buttons.
 * Best-effort: a Telegram outage must never undo or fail the decision itself.
 */
export async function notifyDecision(
  organizationId: string,
  decided: readonly DecidedExpense[],
  decision: "APPROVED" | "REJECTED",
  decider: { userId: string; fullName: string },
  reason: string | null,
  clientOverride?: TelegramClient,
): Promise<void> {
  try {
    const bySubmitter = new Map<string, DecidedExpense[]>();
    for (const d of decided) {
      if (d.submittedById === decider.userId) continue; // no need to tell people about their own decision
      bySubmitter.set(d.submittedById, [...(bySubmitter.get(d.submittedById) ?? []), d]);
    }
    if (bySubmitter.size === 0) return;
    const chats = await telegramChatIdsFor(organizationId, [...bySubmitter.keys()]);
    if (chats.size === 0) return;
    const client = clientOverride ?? (await botForOrganization(organizationId).then((b) => (b ? new TelegramClient(b.token) : null)));
    if (!client) return;
    await Promise.all(
      [...bySubmitter.entries()].map(async ([userId, items]) => {
        const chatId = chats.get(userId);
        if (!chatId) return;
        const projects = [...new Set(items.map((i) => i.projectName))].join(", ");
        await client.sendMessage(chatId, decisionNotice(decision, items, projects, decider.fullName, reason)).catch((error) => console.error("[telegram] decision notice failed", error));
      }),
    );
  } catch (error) {
    console.error("[telegram] notifyDecision failed", error);
  }
}
