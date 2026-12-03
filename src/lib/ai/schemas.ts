/**
 * Zod schemas for AI receipt / voice extraction (spec §6.1) plus the equivalent JSON schemas each
 * provider needs for structured output. The provider schema only shapes the reply; the Zod schema
 * is the gate — nothing reaches the database without passing it and the post-processing guards.
 */
import { z } from "zod";

export const COST_CATEGORIES = ["MATERIAL", "LABOR", "LOGISTICS", "SUBCONTRACTOR", "OTHER"] as const;

export const ExtractedLineItemSchema = z.object({
  itemName: z.string().trim().min(1).max(200),
  category: z.enum(COST_CATEGORIES),
  quantity: z.number().positive(),
  unit: z.string().trim().min(1).max(60), // normalized afterwards to: ədəd, kisə, m², metr, gün, komplekt, kq …
  unitPrice: z.number().nonnegative(),
  totalAmount: z.number().positive(),
  matchedEstimateItemId: z.string().nullable(),
  confidence: z.number().min(0).max(1),
});

export const ReceiptExtractionSchema = z.object({
  vendorName: z.string().trim().max(200).nullable(),
  receiptDate: z.string().nullable(), // YYYY-MM-DD
  rawSummaryAz: z.string().max(4000),
  overallConfidence: z.number().min(0).max(1),
  items: z.array(ExtractedLineItemSchema).min(1).max(20),
});

export type ExtractedLineItem = z.infer<typeof ExtractedLineItemSchema>;
export type ReceiptExtraction = z.infer<typeof ReceiptExtractionSchema>;

const lineProperties = {
  itemName: { type: "string", description: "Malın / işin adı, qaimədə yazıldığı kimi (Azərbaycan dilində normallaşdırılmış)." },
  category: { type: "string", enum: [...COST_CATEGORIES] },
  quantity: { type: "number" },
  unit: { type: "string", description: "ədəd, kisə, m², metr, gün, komplekt, kq, ton, reys, vedrə, litr" },
  unitPrice: { type: "number" },
  totalAmount: { type: "number" },
  matchedEstimateItemId: { type: ["string", "null"], description: "Smeta siyahısındakı uyğun sətrin id-si və ya null." },
  confidence: { type: "number", description: "0..1 — bu sətrin oxunuşuna əminlik." },
} as const;

const lineRequired = Object.keys(lineProperties);

/** OpenAI strict structured output: every key required, no extra keys, nullable via type unions. */
export const openAiResponseSchema = {
  type: "object",
  additionalProperties: false,
  required: ["vendorName", "receiptDate", "rawSummaryAz", "overallConfidence", "items"],
  properties: {
    vendorName: { type: ["string", "null"] },
    receiptDate: { type: ["string", "null"], description: "YYYY-MM-DD və ya null" },
    rawSummaryAz: { type: "string", description: "Qaimədə/mesajda nə yazıldığının qısa Azərbaycan dilində xülasəsi." },
    overallConfidence: { type: "number" },
    items: {
      type: "array",
      items: { type: "object", additionalProperties: false, required: lineRequired, properties: lineProperties },
    },
  },
} as const;

/** Gemini responseSchema uses an OpenAPI 3.0 subset: upper-case types and `nullable`. */
export const geminiResponseSchema = {
  type: "OBJECT",
  required: ["vendorName", "receiptDate", "rawSummaryAz", "overallConfidence", "items"],
  properties: {
    vendorName: { type: "STRING", nullable: true },
    receiptDate: { type: "STRING", nullable: true },
    rawSummaryAz: { type: "STRING" },
    overallConfidence: { type: "NUMBER" },
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        required: lineRequired,
        properties: {
          itemName: { type: "STRING" },
          category: { type: "STRING", enum: [...COST_CATEGORIES] },
          quantity: { type: "NUMBER" },
          unit: { type: "STRING" },
          unitPrice: { type: "NUMBER" },
          totalAmount: { type: "NUMBER" },
          matchedEstimateItemId: { type: "STRING", nullable: true },
          confidence: { type: "NUMBER" },
        },
      },
    },
  },
} as const;
