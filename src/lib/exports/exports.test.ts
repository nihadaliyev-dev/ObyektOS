import { readFileSync } from "node:fs";
import ExcelJS from "exceljs";
import * as fontkitModule from "fontkit";
import { renderToBuffer } from "@react-pdf/renderer";
import { describe, expect, it } from "vitest";
import { EstimatePdf } from "@/components/pdf/estimate-pdf";
import { amountInWordsAz, integerToWordsAz } from "./amount-in-words";
import { isPrivateAddress, sniffImageFormat } from "./logo";
import { buildProposal, exportFileName, MAX_PROPOSAL_TERMS, proposalTerms, type ProposalInput } from "./proposal";
import { buildProjectWorkbook, type WorkbookInput } from "./workbook";

describe("amountInWordsAz", () => {
  it.each([
    ["0", "Sıfır manat 00 qəpik"],
    ["1", "Bir manat 00 qəpik"],
    ["15.5", "On beş manat 50 qəpik"],
    ["100", "Yüz manat 00 qəpik"],
    ["240.07", "İki yüz qırx manat 07 qəpik"],
    ["1000", "Min manat 00 qəpik"],
    ["1100", "Min yüz manat 00 qəpik"],
    ["2019.99", "İki min on doqquz manat 99 qəpik"],
    ["73989.40", "Yetmiş üç min doqquz yüz səksən doqquz manat 40 qəpik"],
    ["115008", "Yüz on beş min səkkiz manat 00 qəpik"],
    ["1000000", "Bir milyon manat 00 qəpik"],
    ["2001500.5", "İki milyon min beş yüz manat 50 qəpik"],
  ])("%s → %s", (value, words) => {
    expect(amountInWordsAz(value)).toBe(words);
  });

  it("rounds to qəpik half-up and rejects negatives", () => {
    expect(amountInWordsAz("9.995")).toBe("On manat 00 qəpik");
    expect(() => amountInWordsAz("-1")).toThrow(RangeError);
  });

  it("handles every scale without the leading 'bir' only for yüz and min", () => {
    expect(integerToWordsAz("1001001")).toBe("bir milyon min bir");
    expect(integerToWordsAz("100100")).toBe("yüz min yüz");
  });
});

const proposalInput: ProposalInput = {
  project: {
    code: "OBY-2026-01",
    name: "Ağ Şəhər — 128 m² Mənzil",
    address: "Bakı ş., Xətai r., Ağ Şəhər bulvarı 7",
    clientName: "Fərid Quliyev",
    clientPhone: "+994 50 412 33 87",
    areaSqm: "128.00",
    packageType: "STANDARD",
    startDate: new Date(2026, 8, 19),
    targetEndDate: null,
  },
  organization: { name: "Bakı Təmir & Dizayn MMC", voen: "1405829101", phone: "+994 12 555 00 00", address: "Bakı ş., Xətai r.", bankDetails: "Kapital Bank\nH/h: AZ00...", proposalTerms: null },
  items: [
    { name: "Malyar işi", unit: "m²", plannedQty: "358.4", unitClientPrice: "18.00", stage: { name: "Alçıpan/Malyar", orderIndex: 4 } },
    { name: "Söküntü işi", unit: "m²", plannedQty: "128", unitClientPrice: "7.00", stage: { name: "Söküntü", orderIndex: 0 } },
    { name: "Daşınma", unit: "reys", plannedQty: "7", unitClientPrice: "80", stage: { name: "Söküntü", orderIndex: 0 } },
    { name: "Gözlənilməz işlər", unit: "komplekt", plannedQty: "1", unitClientPrice: "250.505", stage: null },
  ],
  preparedBy: "Rəşad Məmmədov",
};

describe("buildProposal", () => {
  const model = buildProposal(proposalInput, new Date(2026, 11, 3));

  it("groups lines by stage order, numbers them continuously and puts unstaged lines last", () => {
    expect(model.groups.map((g) => g.title)).toEqual(["Söküntü", "Alçıpan/Malyar", "Digər işlər"]);
    expect(model.groups.flatMap((g) => g.lines.map((l) => [l.no, l.name]))).toEqual([
      [1, "Söküntü işi"],
      [2, "Daşınma"],
      [3, "Malyar işi"],
      [4, "Gözlənilməz işlər"],
    ]);
    expect(model.lineCount).toBe(4);
  });

  it("computes subtotals and the total with per-line rounding", () => {
    // 896.00 + 560.00 = 1 456.00; 358.4 × 18 = 6 451.20; 250.505 → 250.51 (half-up per line)
    expect(model.groups.map((g) => g.subtotal)).toEqual(["1 456.00 ₼", "6 451.20 ₼", "250.51 ₼"]);
    expect(model.total).toBe("8 157.71 ₼");
    expect(model.totalWords).toBe("Səkkiz min yüz əlli yeddi manat 71 qəpik");
  });

  it("builds number, dates and the object description", () => {
    expect(model.number).toBe("OBY-2026-01/20261203");
    expect(model.date).toBe("3 Dek 2026");
    expect(model.validUntil).toBe("18 Dek 2026");
    expect(model.object).toMatchObject({ area: "128 m²", packageLabel: "Standart", period: "19 Sen 2026 — —" });
  });

  it("never carries cost prices, even if the caller passes them", () => {
    const leaky = { ...proposalInput, items: proposalInput.items.map((i) => ({ ...i, unitCostPrice: "777.77" })) };
    const json = JSON.stringify(buildProposal(leaky, new Date(2026, 11, 3)));
    expect(json).not.toContain("777");
    expect(json).not.toMatch(/cost/i);
  });

  it("produces ASCII-safe export file names", () => {
    expect(exportFileName("Teklif", "OBY-2026-01", "pdf")).toBe("Teklif-OBY-2026-01.pdf");
    expect(exportFileName("Teklif", "Ağ/Şəhər 1", "pdf")).toBe("Teklif-A-h-r-1.pdf");
  });
});

describe("estimate PDF", () => {
  const fontkit = (fontkitModule as unknown as { default?: typeof fontkitModule }).default ?? fontkitModule;

  it("embedded Noto Sans covers every Azerbaijani letter and the manat sign", () => {
    for (const weight of ["Regular", "Bold"]) {
      const font = fontkit.create(readFileSync(`assets/fonts/NotoSans-${weight}.ttf`)) as { hasGlyphForCodePoint(cp: number): boolean };
      const missing = [..."əğışçöüƏĞİÖŞÜÇ₼№—"].filter((c) => !font.hasGlyphForCodePoint(c.codePointAt(0)!));
      expect(missing, weight).toEqual([]);
    }
  });

  it("renders a valid multi-page A4 PDF with the fonts embedded", async () => {
    const many: ProposalInput = {
      ...proposalInput,
      items: Array.from({ length: 70 }, (_, i) => ({
        name: `Şüşə, ölçü və çəkiliş işi №${i + 1} — ğ ı ç ü`,
        unit: "ədəd",
        plannedQty: String(i + 1),
        unitClientPrice: "12.50",
        stage: { name: i < 35 ? "Elektrik" : "Döşəmə/Kafel", orderIndex: i < 35 ? 2 : 5 },
      })),
    };
    const pdf = await renderToBuffer(EstimatePdf({ model: buildProposal(many), logo: null }));
    const text = pdf.toString("latin1");
    expect(text.startsWith("%PDF-")).toBe(true);
    expect(text).toMatch(/\/BaseFont\s*\/[A-Z]{6}\+NotoSans-Regular/);
    expect(text).toMatch(/\/BaseFont\s*\/[A-Z]{6}\+NotoSans-Bold/);
    expect(text).toContain("/FontFile2");
    expect(text).toContain("/ToUnicode");
    expect((text.match(/\/Type\s*\/Page\b/g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect(text).toMatch(/\/MediaBox \[0 0 595\.28\d* 841\.89\d*\]/); // A4 in points
  }, 30_000);
});

describe("project workbook", () => {
  const input: WorkbookInput = {
    project: { code: "T-1", name: "Test mənzil", address: "Bakı", clientName: "Müştəri", areaSqm: "100", organization: { name: "Test MMC" } },
    estimate: [
      { id: "e1", name: "Sement", category: "MATERIAL", unit: "kisə", plannedQty: "35", unitCostPrice: "8.50", unitClientPrice: "10.50", stage: { name: "Hörgü/Suvaq" } },
      { id: "e2", name: "Malyar işi", category: "LABOR", unit: "m²", plannedQty: "280", unitCostPrice: "12", unitClientPrice: "18", stage: { name: "Alçıpan/Malyar" } },
    ],
    expenses: [
      {
        expenseDate: new Date(2026, 10, 1), itemName: "Sement", category: "MATERIAL", quantity: "40", unit: "kisə", unitPrice: "8.50", totalAmount: "340.00",
        vendorName: "Bazar", source: "WEB", status: "APPROVED", isAnomaly: true, anomalySeverity: "WARNING", rejectionReason: null, estimateItemId: "e1",
        submittedBy: { fullName: "Prorab" }, approvedBy: { fullName: "Direktor" },
      },
      {
        expenseDate: new Date(2026, 10, 2), itemName: "Taksi", category: "LOGISTICS", quantity: "1", unit: "reys", unitPrice: "15", totalAmount: "15.00",
        vendorName: null, source: "TELEGRAM_TEXT", status: "APPROVED", isAnomaly: false, anomalySeverity: null, rejectionReason: null, estimateItemId: null,
        submittedBy: { fullName: "Prorab" }, approvedBy: { fullName: "Direktor" },
      },
      {
        expenseDate: new Date(2026, 10, 3), itemName: "Boya", category: "MATERIAL", quantity: "2", unit: "vedrə", unitPrice: "50", totalAmount: "100.00",
        vendorName: null, source: "WEB", status: "REJECTED", isAnomaly: false, anomalySeverity: null, rejectionReason: "Smetada yoxdur", estimateItemId: null,
        submittedBy: { fullName: "Prorab" }, approvedBy: { fullName: "Direktor" },
      },
    ],
    payments: [{ paidAt: new Date(2026, 10, 5), amount: "1000", paymentMethod: "CASH", referenceNo: null, note: "Avans" }],
    ledger: [
      { entryDate: new Date(2026, 10, 6), type: "ADVANCE", amount: "200", description: "Avans", worker: { fullName: "Usta", specialty: "Malyar" } },
      { entryDate: new Date(2026, 10, 7), type: "DEDUCTION", amount: "20", description: "Cərimə", worker: { fullName: "Usta", specialty: "Malyar" } },
    ],
    exportedBy: "Direktor",
  };

  it("writes all sheets and reads back with correct totals, formulas and number formats", async () => {
    const buffer = await buildProjectWorkbook(input).xlsx.writeBuffer();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Xülasə", "Smeta", "Faktiki xərclər", "Plan-Fakt", "Ödənişlər", "Usta kassası"]);

    const smeta = wb.getWorksheet("Smeta")!;
    const smetaTotal = smeta.getRow(smeta.rowCount);
    expect(smetaTotal.getCell(9).value).toMatchObject({ formula: "SUM(I2:I3)", result: 5407.5 }); // 367.50 + 5 040
    expect(smetaTotal.getCell(8).value).toMatchObject({ result: 3657.5 }); // 297.50 + 3 360
    expect(smeta.getCell("H2").numFmt).toBe('#,##0.00 "₼"');

    const expenses = wb.getWorksheet("Faktiki xərclər")!;
    const approvedTotal = expenses.getRow(expenses.rowCount).getCell(7).value;
    expect(approvedTotal).toMatchObject({ formula: 'SUMIF(J2:J4,"Təsdiqlənib",G2:G4)', result: 355 });
    expect(expenses.getCell("A2").value).toBeInstanceOf(Date);

    const pf = wb.getWorksheet("Plan-Fakt")!;
    // Sement: plan 297.50, fact 340.00 → overrun −42.50 shown in red.
    expect(pf.getCell("G2").value).toBe(340);
    expect(pf.getCell("H2").value).toBe(-42.5);
    expect(pf.getCell("H2").font?.color?.argb).toBe("FFDC2626");
    expect(pf.getCell("B4").value).toBe("Smetaya bağlanmamış təsdiqlənmiş xərclər");
    expect(pf.getCell("G4").value).toBe(15);
    expect(pf.getCell("G5").value).toBe(200); // advances + payouts; deductions are not cash out
    expect(pf.getRow(pf.rowCount).getCell(7).value).toMatchObject({ result: 555 });

    const summary = wb.getWorksheet("Xülasə")!;
    const values = new Map<string, unknown>();
    summary.eachRow((r) => values.set(String(r.getCell(1).value), r.getCell(2).value));
    expect(values.get("Müqavilə dəyəri (smeta, müştəri qiyməti)")).toBe(5407.5);
    expect(values.get("Faktiki xərc")).toBe(555); // 355 approved expenses + 200 worker cash-out
  });
});

describe("logo loader guards", () => {
  it.each([
    ["10.0.0.5", true],
    ["127.0.0.1", true],
    ["169.254.169.254", true],
    ["172.20.1.1", true],
    ["192.168.1.10", true],
    ["100.64.0.1", true],
    ["::1", true],
    ["fd00::1", true],
    ["fe80::1", true],
    ["::ffff:127.0.0.1", true],
    ["8.8.8.8", false],
    ["172.32.0.1", false],
    ["2a00:1450::1", false],
  ])("isPrivateAddress(%s) = %s", (ip, expected) => {
    expect(isPrivateAddress(ip)).toBe(expected);
  });

  it("accepts only PNG and JPEG by magic bytes", () => {
    expect(sniffImageFormat(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe("png");
    expect(sniffImageFormat(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("jpg");
    expect(sniffImageFormat(Buffer.from("<svg></svg>"))).toBeNull();
  });
});

describe("proposal terms", () => {
  it("uses the standard terms when the organization has none", () => {
    const terms = proposalTerms(null, "18.12.2026");
    expect(terms).toHaveLength(3);
    expect(terms.at(-1)).toBe("Təklif 18.12.2026 tarixinədək qüvvədədir.");
    expect(proposalTerms("  \n \r\n", "18.12.2026")).toEqual(terms);
  });

  it("prints the organization's own terms line by line, bullets stripped, validity always last", () => {
    expect(proposalTerms("• 30% avans\r\n- Qalan məbləğ mərhələlər üzrə\n\n  Materiallara 12 ay zəmanət  ", "18.12.2026")).toEqual([
      "30% avans",
      "Qalan məbləğ mərhələlər üzrə",
      "Materiallara 12 ay zəmanət",
      "Təklif 18.12.2026 tarixinədək qüvvədədir.",
    ]);
    const many = Array.from({ length: 20 }, (_, i) => `Şərt ${i + 1}`).join("\n");
    expect(proposalTerms(many, "x")).toHaveLength(MAX_PROPOSAL_TERMS + 1);
  });

  it("reaches the proposal model", () => {
    const model = buildProposal({ ...proposalInput, organization: { ...proposalInput.organization, proposalTerms: "50% avans" } }, new Date(2026, 11, 3));
    expect(model.terms).toEqual(["50% avans", `Təklif ${model.validUntil} tarixinədək qüvvədədir.`]);
  });
});
