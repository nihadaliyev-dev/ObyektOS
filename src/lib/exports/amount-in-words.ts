/**
 * Azerbaijani amount in words for commercial documents:
 *   73989.40 → "Yetmiş üç min doqquz yüz səksən doqquz manat 40 qəpik"
 *
 * Rules: "yüz" and "min" take no "bir" prefix (100 = "yüz", 1 000 = "min", 1 100 = "min yüz"),
 * larger scales do ("bir milyon"). Qəpik are written as two digits, as on Azerbaijani invoices.
 */
import { roundMoney, toDecimal, type DecimalLike } from "@/lib/money";

const ONES = ["", "bir", "iki", "üç", "dörd", "beş", "altı", "yeddi", "səkkiz", "doqquz"];
const TENS = ["", "on", "iyirmi", "otuz", "qırx", "əlli", "altmış", "yetmiş", "səksən", "doxsan"];
const SCALES = ["", "min", "milyon", "milyard", "trilyon"];

/** 0–999 → words ("" for 0). */
function triplet(n: number): string {
  const h = Math.floor(n / 100);
  const t = Math.floor((n % 100) / 10);
  const o = n % 10;
  const parts: string[] = [];
  if (h === 1) parts.push("yüz");
  else if (h > 1) parts.push(`${ONES[h]} yüz`);
  if (t > 0) parts.push(TENS[t]!);
  if (o > 0) parts.push(ONES[o]!);
  return parts.join(" ");
}

/** Non-negative integer (as a digit string, so values beyond 2^53 stay exact) → words. */
export function integerToWordsAz(digits: string): string {
  const clean = digits.replace(/^0+/, "");
  if (clean === "") return "sıfır";
  const groups: number[] = [];
  for (let end = clean.length; end > 0; end -= 3) groups.unshift(Number(clean.slice(Math.max(0, end - 3), end)));
  if (groups.length > SCALES.length) throw new RangeError("Məbləğ çox böyükdür.");

  const words: string[] = [];
  groups.forEach((value, i) => {
    if (value === 0) return;
    const scale = SCALES[groups.length - 1 - i]!;
    if (scale === "min" && value === 1) words.push("min");
    else words.push([triplet(value), scale].filter(Boolean).join(" "));
  });
  return words.join(" ");
}

function capitalizeAz(s: string): string {
  return s.charAt(0).toLocaleUpperCase("az") + s.slice(1);
}

export function amountInWordsAz(value: DecimalLike): string {
  const d = roundMoney(toDecimal(value));
  if (d.isNegative()) throw new RangeError("Mənfi məbləğ sözlə yazılmır.");
  const [manat = "0", qepik = "00"] = d.toFixed(2).split(".");
  return `${capitalizeAz(integerToWordsAz(manat))} manat ${qepik} qəpik`;
}
