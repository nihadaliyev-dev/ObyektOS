/**
 * Azerbaijani bot texts (Telegram HTML parse mode) and callback-data codecs. Pure — unit tested.
 * Every interpolated value goes through `esc()`.
 */
import type { AnomalyReason } from "@/lib/engines/anomaly-engine";
import { ANOMALY_CODE_LABELS, CATEGORY_LABELS } from "@/lib/labels";
import { formatNumber, formatQty } from "@/lib/money";
import type { IntakeResultDTO } from "@/lib/services/receipt-intake";
import type { InlineButton } from "./api";

export const esc = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const azn = (value: string) => `${formatNumber(value)} ₼`;

/* ---------- Callback data (≤ 64 bytes) ---------- */

export type CallbackAction =
  | { kind: "project"; id: string }
  | { kind: "approve"; batchId: string }
  | { kind: "reject"; batchId: string }
  | { kind: "publish"; logId: string };

const ID = /^[A-Za-z0-9-]{1,40}$/;

export function encodeCallback(action: CallbackAction): string {
  switch (action.kind) {
    case "project":
      return `pj:${action.id}`;
    case "approve":
      return `ap:${action.batchId}`;
    case "reject":
      return `rj:${action.batchId}`;
    case "publish":
      return `pub:${action.logId}`;
  }
}

export function decodeCallback(data: string | undefined): CallbackAction | null {
  const m = /^(pj|ap|rj|pub):(.+)$/.exec(data ?? "");
  if (!m || !ID.test(m[2]!)) return null;
  const id = m[2]!;
  return m[1] === "pj" ? { kind: "project", id } : m[1] === "ap" ? { kind: "approve", batchId: id } : m[1] === "rj" ? { kind: "reject", batchId: id } : { kind: "publish", logId: id };
}

/* ---------- Commands ---------- */

export type Command = { name: "start"; arg: string | null } | { name: "obyekt" } | { name: "hesabat"; arg: string | null } | { name: "help" } | { name: "unknown" };

/** Parses "/start OBY7K2", "/obyekt@MyBot", "/hesabat Elektrik bitdi" … Returns null for plain text. */
export function parseCommand(text: string | undefined): Command | null {
  const m = /^\/([a-z_]+)(?:@\w+)?(?:\s+([\s\S]*))?$/i.exec((text ?? "").trim());
  if (!m) return null;
  const arg = m[2]?.trim() || null;
  switch (m[1]!.toLowerCase()) {
    case "start":
      return { name: "start", arg };
    case "obyekt":
    case "obyekt_sec":
      return { name: "obyekt" };
    case "hesabat":
      return { name: "hesabat", arg };
    case "help":
    case "komek":
      return { name: "help" };
    default:
      return { name: "unknown" };
  }
}

/** Link codes are typed by hand: accept lower case and stray spaces ("oby 7k2"). */
export const normalizeLinkCode = (raw: string) => raw.replace(/\s+/g, "").toUpperCase();

/* ---------- Markers for stateless follow-ups (reply-to messages authored by the bot) ---------- */

export const HESABAT_MARKER = "#hesabat";
const REJECT_MARKER = "Qaimə ID:";

export function rejectPrompt(batchId: string, summary: string): string {
  return `❌ <b>Rədd səbəbini</b> bu mesaja cavab olaraq yazın.\n${esc(summary)}\n<code>${REJECT_MARKER} ${esc(batchId)}</code>`;
}

export function batchIdFromRejectPrompt(text: string | undefined): string | null {
  const m = new RegExp(`${REJECT_MARKER}\\s*([A-Za-z0-9-]{1,40})`).exec(text ?? "");
  return m ? m[1]! : null;
}

export const hesabatPrompt = () =>
  `📸 Bu mesaja <b>cavab olaraq</b> sahədən şəkil göndərin, izahı şəklin altına yazın (məs. “Elektrik naqilləri çəkilib bitdi”).\n${HESABAT_MARKER}`;

/* ---------- Texts ---------- */

export const HELP = [
  "🤖 <b>ObyektOS Prorab Bot</b>",
  "",
  "📷 <b>Qaimənin şəkli</b>, 🎙 <b>səsli mesaj</b> və ya mətn göndərin — məs. <i>“10 kisə sement 9 manatdan, 30 manat fəhlə”</i>. Bot sətirləri ayırıb direktora təsdiqə göndərəcək.",
  "",
  "/obyekt — aktiv obyekti seçmək",
  "/hesabat — sahədən şəkilli gündəlik hesabat",
  "/help — bu kömək",
].join("\n");

export const NOT_LINKED = "🔒 Telegram hesabınız ObyektOS-a bağlı deyil.\nDirektordan <b>bağlantı kodu</b> alın və bota <code>/start KOD</code> göndərin (məs. <code>/start OBY7K2</code>).";

export const NO_ACTIVE_PROJECT = "📍 Əvvəlcə obyekti seçin: /obyekt";

export const ANALYZING = "⏳ Qaimə analiz edilir...";

export function welcome(fullName: string, organizationName: string, projects: { name: string; code: string }[], activeProjectName: string | null): string {
  const list = projects.length > 0 ? projects.map((p) => `• ${esc(p.code)} — ${esc(p.name)}`).join("\n") : "Hələ sizə təyin edilmiş aktiv obyekt yoxdur.";
  const active = activeProjectName ? `\n\n📍 Aktiv obyekt: <b>${esc(activeProjectName)}</b>` : projects.length > 0 ? "\n\n📍 Obyekti seçin: /obyekt" : "";
  return `✅ Xoş gəldiniz, <b>${esc(fullName)}</b>!\n${esc(organizationName)} hesabına bağlandınız.\n\n<b>Obyektləriniz:</b>\n${list}${active}\n\n${HELP}`;
}

export function projectKeyboard(projects: { id: string; name: string; code: string }[], activeId: string | null): { inline_keyboard: InlineButton[][] } {
  return {
    inline_keyboard: projects.map((p) => [{ text: `${p.id === activeId ? "✅ " : ""}${p.code} · ${p.name}`.slice(0, 60), callback_data: encodeCallback({ kind: "project", id: p.id }) }]),
  };
}

function anomalyLines(reasons: AnomalyReason[]): string[] {
  return reasons.map((r) => `   ${r.severity === "CRITICAL" ? "🚨" : "⚠️"} ${esc(r.messageAz)}`);
}

function itemLines(result: IntakeResultDTO, withAnomalyText: boolean): string[] {
  return result.lines.flatMap((l, i) => {
    const head = `${i + 1}. ${esc(l.itemName)} — ${formatQty(l.quantity)} ${esc(l.unit)} × ${azn(l.unitPrice)} = <b>${azn(l.totalAmount)}</b>`;
    const meta = `   ${CATEGORY_LABELS[l.category]} · ${l.estimateItemName ? `smeta: ${esc(l.estimateItemName)}` : "smetadan kənar"}${l.mathCorrected ? " · qiymət cəmdən hesablandı" : ""}`;
    const flags = withAnomalyText ? anomalyLines(l.anomalies) : l.anomalies.length ? [`   ⚠️ ${l.anomalies.map((a) => ANOMALY_CODE_LABELS[a.code] ?? a.code).join(", ")}`] : [];
    return [head, meta, ...flags];
  });
}

const confidencePct = (value: string) => `${formatNumber(Number(value) * 100, 0)}%`;

/** Reply to the person who sent the receipt (foremen receive the redacted result). */
export function submitterSummary(result: IntakeResultDTO, projectName: string): string {
  const anomalies = result.lines.filter((l) => l.anomalies.length > 0).length;
  return [
    `✅ <b>${result.lines.length} xərc sətri təsdiqə göndərildi</b>`,
    `📍 ${esc(projectName)}${result.vendorName ? ` · ${esc(result.vendorName)}` : ""}`,
    "",
    ...itemLines(result, true),
    "",
    `Cəmi: <b>${azn(result.total)}</b> · AI: ${confidencePct(result.overallConfidence)}`,
    anomalies > 0 ? `🚨 ${anomalies} sətirdə anomaliya — direktor yoxlayacaq.` : "Direktor təsdiqlədikdə xəbər veriləcək.",
  ].join("\n");
}

/** Owner alert with the full anomaly breakdown (spec §7.3). */
export function ownerAlert(result: IntakeResultDTO, projectName: string, submitterName: string): string {
  const anomalies = result.lines.filter((l) => l.anomalies.length > 0).length;
  return [
    anomalies > 0 ? `🚨 <b>ANOMALİYA</b> · yeni qaimə təsdiq gözləyir` : `🧾 <b>Yeni qaimə</b> təsdiq gözləyir`,
    `📍 ${esc(projectName)} · 👷 ${esc(submitterName)}${result.vendorName ? ` · ${esc(result.vendorName)}` : ""}`,
    result.sourceText ? `💬 <i>${esc(result.sourceText.slice(0, 300))}</i>` : "",
    "",
    ...itemLines(result, true),
    "",
    `Cəmi: <b>${azn(result.total)}</b> · AI: ${confidencePct(result.overallConfidence)}`,
  ]
    .filter((line, i, all) => line !== "" || all[i - 1] !== "")
    .join("\n");
}

export function approvalKeyboard(batchId: string, panelUrl: string | null): { inline_keyboard: InlineButton[][] } {
  const row: InlineButton[] = [
    { text: "✅ Təsdiqlə", callback_data: encodeCallback({ kind: "approve", batchId }) },
    { text: "❌ Rədd et", callback_data: encodeCallback({ kind: "reject", batchId }) },
  ];
  return { inline_keyboard: panelUrl ? [row, [{ text: "🌐 Paneldə aç", url: panelUrl }]] : [row] };
}

export function decisionNotice(decision: "APPROVED" | "REJECTED", items: { itemName: string; totalAmount: string }[], projectName: string, deciderName: string, reason: string | null): string {
  const total = items.reduce((acc, i) => acc + Number(i.totalAmount), 0).toFixed(2);
  const list = items.slice(0, 10).map((i) => `• ${esc(i.itemName)} — ${azn(i.totalAmount)}`);
  if (items.length > 10) list.push(`… və daha ${items.length - 10} sətir`);
  const head = decision === "APPROVED" ? `✅ <b>Xərcləriniz təsdiqləndi</b>` : `❌ <b>Xərcləriniz rədd edildi</b>`;
  return [head, `📍 ${esc(projectName)} · ${esc(deciderName)}`, ...list, `Cəmi: <b>${azn(total)}</b>`, reason ? `Səbəb: <i>${esc(reason)}</i>` : ""].filter(Boolean).join("\n");
}

export function decidedSuffix(decision: "APPROVED" | "REJECTED", deciderName: string, reason?: string): string {
  return decision === "APPROVED" ? `\n\n✅ <b>Təsdiqləndi</b> — ${esc(deciderName)}` : `\n\n❌ <b>Rədd edildi</b> — ${esc(deciderName)}${reason ? `: <i>${esc(reason)}</i>` : ""}`;
}

export function siteLogAlert(projectName: string, authorName: string, summary: string): string {
  return `📸 <b>Yeni gündəlik hesabat</b>\n📍 ${esc(projectName)} · 👷 ${esc(authorName)}\n\n${esc(summary)}\n\nMüştəri portalında göstərmək üçün təsdiqləyin.`;
}

export function publishKeyboard(logId: string): { inline_keyboard: InlineButton[][] } {
  return { inline_keyboard: [[{ text: "👁 Müştəriyə göstər", callback_data: encodeCallback({ kind: "publish", logId }) }]] };
}
