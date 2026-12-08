import { StyleSheet } from "@react-pdf/renderer";
import { HtmlStyleSet } from "@/components/pdf-export/types";
import type { ResumeExportSettings } from "@/models/resumeExport.model";
import type { CatalogTemplateSpec } from "@/models/resumeCatalog.model";
import { A4_HEIGHT, resumeStyleTokens } from "./tokens";

// ATS rules every catalog sheet follows (the owner's ATS check, D169):
//   - letter-spacing at most 0.06 em: wider, and a parser reads "E X P …";
//   - capitals by textTransform, never small caps drawn from smaller capitals;
//   - one column: no label gutter, no right-aligned date column — a date sits
//     on its employer's line;
//   - black text on white; grey only for secondary lines.
const MAX_TRACKING_EM = 0.06;

export function buildCatalogStyles(
  settings: ResumeExportSettings,
  spec: CatalogTemplateSpec,
) {
  const t = resumeStyleTokens(settings);
  const fs = t.fontSize;
  const tracking = fs * MAX_TRACKING_EM;
  const caps = { textTransform: "uppercase" as const, letterSpacing: tracking };
  const nameSize =
    spec.header === "left-small" ? fs * 1.5 : spec.header === "left-big" ? fs * 3 : fs * 2.25;

  const headingBase = {
    fontFamily: t.font.bold,
    fontSize: fs * 1.06,
    lineHeight: 1.25,
    marginBottom: fs * 0.35,
  };
  const headingByStyle: Record<CatalogTemplateSpec["heading"], object> = {
    bold: {},
    caps: caps,
    "caps-grey": { ...caps, color: "#555555" },
    "caps-rule": { ...caps, borderBottomWidth: 0.75, borderBottomColor: "#111111", paddingBottom: fs * 0.15 },
    "caps-over": { ...caps, borderTopWidth: 0.75, borderTopColor: "#111111", paddingTop: fs * 0.35 },
    "center-short": { ...caps, letterSpacing: fs * 0.05, textAlign: "center", fontSize: fs * 1.02, marginBottom: 0 },
    "serif-center": { textAlign: "center", fontSize: fs * 1.25 },
    "short-left": { marginBottom: 0 },
    "side-rule": { marginBottom: 0 },
    "rule-caps": { ...caps, letterSpacing: fs * 0.05, fontSize: fs * 0.98, borderBottomWidth: 0.5, borderBottomColor: "#555555" },
    underline: { textDecoration: "underline" },
    thick: { ...caps, letterSpacing: fs * 0.05, borderBottomWidth: 2.25, borderBottomColor: "#111111", paddingBottom: fs * 0.1 },
    leftbar: {},
    divider: { ...caps, fontSize: fs * 0.95, color: "#444444" },
  };

  const styles = StyleSheet.create({
    page: {
      fontFamily: t.font.regular,
      fontSize: fs,
      paddingTop: t.marginVertical,
      paddingBottom: t.marginVertical,
      paddingHorizontal: t.marginHorizontal,
      color: "#111111",
      lineHeight: t.lineHeight,
    },
    topBand: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      height: 5,
      backgroundColor: "#111111",
    },
    header: {
      marginBottom: fs * 1.1,
      textAlign: spec.header === "center" ? "center" : "left",
      ...(spec.header === "left-rule"
        ? { borderBottomWidth: 0.75, borderBottomColor: "#111111", paddingBottom: fs * 0.7 }
        : {}),
      ...(spec.header === "letter"
        ? { borderTopWidth: 1.5, borderTopColor: "#111111", paddingTop: fs * 0.7 }
        : {}),
    },
    name: {
      fontFamily: spec.header === "left-big" ? t.font.regular : t.font.bold,
      fontSize: nameSize,
      lineHeight: 1.08,
    },
    headline: { fontSize: fs * 1.12, marginTop: fs * 0.2, color: "#222222" },
    contacts: {
      fontSize: fs * 0.92,
      marginTop: fs * 0.35,
      color: "#333333",
      ...(spec.header === "letter"
        ? { borderTopWidth: 0.75, borderTopColor: "#999999", paddingTop: fs * 0.4, marginTop: fs * 0.6 }
        : {}),
    },
    contactSep: { color: "#888888" },
    link: { color: "#333333", textDecoration: "none" },
    section: {
      marginTop: t.sectionSpacing,
      ...(spec.heading === "leftbar"
        ? { borderLeftWidth: 2.25, borderLeftColor: "#111111", paddingLeft: fs * 0.8 }
        : {}),
      ...(spec.heading === "divider"
        ? { borderTopWidth: 0.75, borderTopColor: "#bbbbbb", paddingTop: fs * 0.45 }
        : {}),
    },
    firstSection: { marginTop: 0 },
    heading: { ...headingBase, ...headingByStyle[spec.heading] },
    // The rule beside or under a heading is a shape, never a character a
    // parser could read into the heading.
    sideRuleRow: { flexDirection: "row", alignItems: "center", marginBottom: fs * 0.35 },
    sideRule: { flexGrow: 1, borderBottomWidth: 0.75, borderBottomColor: "#111111", marginLeft: fs * 0.6 },
    shortRuleCenter: {
      alignSelf: "center",
      width: 52,
      borderBottomWidth: 0.75,
      borderBottomColor: "#111111",
      marginTop: fs * 0.25,
      marginBottom: fs * 0.35,
    },
    shortRuleLeft: {
      width: 33,
      borderBottomWidth: 1.5,
      borderBottomColor: "#111111",
      marginTop: fs * 0.25,
      marginBottom: fs * 0.35,
    },
    entry: { marginTop: t.entrySpacing },
    firstEntry: { marginTop: 0 },
    entryTitle: { fontFamily: t.font.bold },
    org: { fontFamily: t.font.italic, color: "#222222" },
    dates: { fontFamily: t.font.regular, color: "#333333" },
    datesBelow: { fontSize: fs * 0.92, color: "#555555" },
    orgSep: { fontFamily: t.font.regular, color: "#888888" },
    summary: spec.bigSummary ? { fontSize: fs * 1.18, lineHeight: 1.5 } : {},
    skillLine: { marginBottom: 1 },
    skillCat: { fontFamily: t.font.bold },
    bold: { fontFamily: t.font.bold },
    italic: { fontFamily: t.font.italic },
    boldItalic: { fontFamily: t.font.boldItalic },
    bodyText: { marginBottom: 2 },
    listRow: { flexDirection: "row", marginTop: 1.5 },
    bullet: { width: fs * 1.15 },
    listText: { flex: 1 },
    h2text: { fontFamily: t.font.bold, marginTop: 3, marginBottom: 2 },
    pageNumber: {
      position: "absolute",
      top: A4_HEIGHT - (t.marginVertical + t.pt(9)) / 2,
      left: t.marginHorizontal,
      right: t.marginHorizontal,
      textAlign: "right",
      fontSize: t.pt(9),
      lineHeight: 1,
      color: "#444444",
    },
  });

  const htmlStyles: HtmlStyleSet = {
    bodyText: styles.bodyText,
    bold: styles.bold,
    italic: styles.italic,
    boldItalic: styles.boldItalic,
    h2text: styles.h2text,
    listRow: styles.listRow,
    bullet: styles.bullet,
    listText: styles.listText,
    bulletChar: "•",
  };

  return { styles, htmlStyles };
}

export type CatalogStyles = ReturnType<typeof buildCatalogStyles>["styles"];
