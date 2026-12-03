/**
 * A4 commercial proposal ("Kommersiya təklifi"). Rendered on the server with @react-pdf/renderer.
 * Shows client prices only — the model it receives (`ProposalModel`) has no cost fields.
 */
import path from "node:path";
import { Document, Font, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { ProposalModel } from "@/lib/exports/proposal";

const FONT_DIR = path.join(process.cwd(), "assets", "fonts");
Font.register({
  family: "NotoSans",
  fonts: [
    { src: path.join(FONT_DIR, "NotoSans-Regular.ttf"), fontWeight: 400 },
    { src: path.join(FONT_DIR, "NotoSans-Bold.ttf"), fontWeight: 700 },
  ],
});
// The default hyphenator is English-only; Azerbaijani words are kept whole.
Font.registerHyphenationCallback((word) => [word]);

export interface PdfLogo {
  data: Buffer;
  format: "png" | "jpg";
}

const INK = "#0f172a";
const MUTED = "#64748b";
const LINE = "#e2e8f0";
const BRAND = "#1d4ed8";
const SOFT = "#f1f5f9";

/** A4 height (841.89pt) minus a 24pt bottom margin and one 7.5pt footer line. */
const FOOTER_TOP = 841.89 - 24 - 10;

const COLS = { no: "6%", name: "46%", unit: "10%", qty: "11%", price: "12%", total: "15%" } as const;

const s = StyleSheet.create({
  page: { paddingTop: 36, paddingBottom: 54, paddingHorizontal: 36, fontFamily: "NotoSans", fontSize: 9, color: INK, lineHeight: 1.35 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", paddingBottom: 12, borderBottomWidth: 2, borderBottomColor: BRAND },
  logo: { maxWidth: 140, maxHeight: 52, objectFit: "contain" },
  brandName: { fontSize: 15, fontWeight: 700, color: BRAND },
  companyBox: { alignItems: "flex-end", maxWidth: 260 },
  companyName: { fontSize: 10, fontWeight: 700 },
  muted: { color: MUTED },
  title: { marginTop: 18, fontSize: 16, lineHeight: 1.2, fontWeight: 700, letterSpacing: 0.5 },
  meta: { marginTop: 6, color: MUTED },
  infoRow: { flexDirection: "row", marginTop: 14, gap: 10 },
  infoBox: { flex: 1, borderWidth: 1, borderColor: LINE, borderRadius: 4, padding: 8 },
  infoLabel: { fontSize: 7.5, color: MUTED, letterSpacing: 0.6, marginBottom: 3 },
  infoStrong: { fontWeight: 700 },
  table: { marginTop: 16, borderTopWidth: 1, borderTopColor: LINE },
  headRow: { flexDirection: "row", backgroundColor: SOFT, borderBottomWidth: 1, borderBottomColor: LINE, fontWeight: 700, fontSize: 8 },
  stageRow: { flexDirection: "row", backgroundColor: "#f8fafc", borderBottomWidth: 1, borderBottomColor: LINE },
  stageTitle: { paddingVertical: 4, paddingHorizontal: 5, fontWeight: 700, color: BRAND },
  row: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: LINE },
  subtotalRow: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: LINE },
  cell: { paddingVertical: 4, paddingHorizontal: 5 },
  right: { textAlign: "right" },
  totalBox: { marginTop: 12, alignSelf: "flex-end", width: "58%", borderWidth: 1, borderColor: INK, borderRadius: 4, padding: 9 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  totalLabel: { fontSize: 10, fontWeight: 700 },
  totalValue: { fontSize: 14, fontWeight: 700 },
  words: { marginTop: 4, color: MUTED, fontSize: 8.5 },
  notes: { marginTop: 16, gap: 2, color: MUTED, fontSize: 8.5 },
  bank: { marginTop: 12, padding: 8, backgroundColor: SOFT, borderRadius: 4 },
  signRow: { flexDirection: "row", marginTop: 34, gap: 30 },
  signBox: { flex: 1 },
  signLine: { marginTop: 26, borderBottomWidth: 1, borderBottomColor: INK },
  signCaption: { marginTop: 3, fontSize: 8, color: MUTED, flexDirection: "row", justifyContent: "space-between" },
  // Footer is anchored from the top: react-pdf 4.x silently drops bottom-anchored dynamic
  // (render-prop) text on this page style, so both footer texts share an explicit A4 offset.
  footerLeft: { position: "absolute", top: FOOTER_TOP, left: 36, fontSize: 7.5, color: MUTED },
  footerRight: { position: "absolute", top: FOOTER_TOP, left: 36, right: 36, textAlign: "right", fontSize: 7.5, color: MUTED },
});

/** CSS-style uppercase is locale-blind (i → I); Azerbaijani needs i → İ. */
const upperAz = (text: string) => text.toLocaleUpperCase("az");

function Cells({ values, bold }: { values: [string, string, string, string, string, string]; bold?: boolean }) {
  const widths = [COLS.no, COLS.name, COLS.unit, COLS.qty, COLS.price, COLS.total];
  return (
    <>
      {values.map((v, i) => (
        <Text key={i} style={[s.cell, { width: widths[i] }, i >= 3 ? s.right : {}, bold ? { fontWeight: 700 } : {}]}>
          {v}
        </Text>
      ))}
    </>
  );
}

export function EstimatePdf({ model, logo }: { model: ProposalModel; logo: PdfLogo | null }) {
  const c = model.company;
  return (
    <Document title={`Kommersiya təklifi ${model.number}`} author={c.name} subject={model.object.name} creator="ObyektOS" producer="ObyektOS" language="az-AZ">
      <Page size="A4" style={s.page}>
        <Text style={s.footerLeft} fixed>
          {c.name} · № {model.number} · hazırladı: {model.preparedBy}
        </Text>
        <Text style={s.footerRight} fixed render={({ pageNumber, totalPages }) => `Səhifə ${pageNumber} / ${totalPages}`} />

        <View style={s.header}>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt attribute */}
          {logo ? <Image src={logo} style={s.logo} /> : <Text style={s.brandName}>{c.name}</Text>}
          <View style={s.companyBox}>
            {logo ? <Text style={s.companyName}>{c.name}</Text> : null}
            {c.voen ? <Text style={s.muted}>VÖEN: {c.voen}</Text> : null}
            {c.address ? <Text style={[s.muted, { textAlign: "right" }]}>{c.address}</Text> : null}
            {c.phone ? <Text style={s.muted}>Tel.: {c.phone}</Text> : null}
          </View>
        </View>

        <Text style={s.title}>KOMMERSİYA TƏKLİFİ</Text>
        <Text style={s.meta}>
          № {model.number} · {model.date} · {model.validUntil} tarixinədək qüvvədədir
        </Text>

        <View style={s.infoRow}>
          <View style={s.infoBox}>
            <Text style={s.infoLabel}>{upperAz("Sifarişçi")}</Text>
            <Text style={s.infoStrong}>{model.client.name}</Text>
            <Text>{model.client.phone}</Text>
          </View>
          <View style={[s.infoBox, { flex: 1.6 }]}>
            <Text style={s.infoLabel}>{upperAz("Obyekt")}</Text>
            <Text style={s.infoStrong}>{model.object.name}</Text>
            <Text>{model.object.address}</Text>
            <Text style={s.muted}>
              Sahə: {model.object.area} · Paket: {model.object.packageLabel}
              {model.object.period ? ` · Müddət: ${model.object.period}` : ""}
            </Text>
          </View>
        </View>

        <View style={s.table}>
          <View style={s.headRow} fixed>
            <Cells values={["№", "İş / material", "Vahid", "Miqdar", "Qiymət, ₼", "Məbləğ, ₼"]} />
          </View>
          {model.groups.map((g) => (
            <View key={g.title}>
              <View style={s.stageRow} wrap={false}>
                <Text style={s.stageTitle}>{g.title}</Text>
              </View>
              {g.lines.map((l) => (
                <View key={l.no} style={s.row} wrap={false}>
                  <Cells values={[String(l.no), l.name, l.unit, l.qty, l.price, l.total]} />
                </View>
              ))}
              <View style={s.subtotalRow} wrap={false}>
                <Text style={[s.cell, { width: "85%", textAlign: "right", color: MUTED }]}>{g.title} üzrə cəmi:</Text>
                <Text style={[s.cell, s.right, { width: COLS.total, fontWeight: 700 }]}>{g.subtotal}</Text>
              </View>
            </View>
          ))}
        </View>

        <View style={s.totalBox} wrap={false}>
          <View style={s.totalRow}>
            <Text style={s.totalLabel}>Ümumi məbləğ</Text>
            <Text style={s.totalValue}>{model.total}</Text>
          </View>
          <Text style={s.words}>{model.totalWords}</Text>
        </View>

        <View style={s.notes} wrap={false}>
          {model.terms.map((term, i) => (
            <Text key={i}>• {term}</Text>
          ))}
        </View>

        {c.bankDetails ? (
          <View style={s.bank} wrap={false}>
            <Text style={s.infoLabel}>{upperAz("Bank rekvizitləri")}</Text>
            <Text>{c.bankDetails}</Text>
          </View>
        ) : null}

        <View style={s.signRow} wrap={false}>
          <View style={s.signBox}>
            <Text style={s.infoLabel}>{upperAz("İcraçı")}</Text>
            <Text style={s.infoStrong}>{c.name}</Text>
            <View style={s.signLine} />
            <View style={s.signCaption}>
              <Text>imza</Text>
              <Text>M.Y.</Text>
            </View>
          </View>
          <View style={s.signBox}>
            <Text style={s.infoLabel}>{upperAz("Sifarişçi")}</Text>
            <Text style={s.infoStrong}>{model.client.name}</Text>
            <View style={s.signLine} />
            <View style={s.signCaption}>
              <Text>imza</Text>
              <Text>tarix</Text>
            </View>
          </View>
        </View>
      </Page>
    </Document>
  );
}
