import { StyleSheet } from "@react-pdf/renderer";
import { HtmlStyleSet } from "@/components/pdf-export/types";
import type { ResumeExportSettings } from "@/models/resumeExport.model";
import { MAX_TRACKING_EM, PAGE_NUMBER, PROFESSIONAL_LOOK as LOOK } from "@/models/resumeLook.model";
import { A4_HEIGHT, resumeStyleTokens } from "./tokens";

// The numbers live in resumeLook.model, which the Word file reads as well.
// Letter-spacing above 0.06 em makes a parser read a heading letter by letter:
// "E X P E R I E N C E" (knowledge base, «Каталог шаблонів резюме» §5а).
const color = (hex: string) => `#${hex.toLowerCase()}`;
const ACCENT = color(LOOK.accent);
const NEAR_BLACK = color(LOOK.ink);
const GRAY = color(LOOK.grey);
// Two decimals: 11 × 0.06 is 0.6599999999999999 in floating point.
const tracking = (size: number) => Math.round(size * MAX_TRACKING_EM * 100) / 100;

export function buildProfessionalStyles(settings: ResumeExportSettings) {
  const t = resumeStyleTokens(settings);

  const styles = StyleSheet.create({
    page: {
      fontFamily: t.font.regular,
      fontSize: t.fontSize,
      paddingTop: t.marginVertical,
      paddingBottom: t.marginVertical,
      paddingHorizontal: t.marginHorizontal,
      color: NEAR_BLACK,
      lineHeight: t.lineHeight,
    },
    // Header — one column: name, headline, contacts under each other
    header: { marginBottom: LOOK.headerRule.padPt },
    name: {
      fontFamily: t.font.bold,
      fontSize: t.pt(LOOK.size.name),
      color: NEAR_BLACK,
      marginBottom: LOOK.space.underName,
    },
    headline: {
      fontFamily: t.font.regular,
      fontSize: t.pt(LOOK.size.headline),
      color: ACCENT,
      textTransform: "uppercase",
      letterSpacing: tracking(t.pt(LOOK.size.headline)),
      marginBottom: LOOK.space.underHeadline,
    },
    contactLine: {
      fontFamily: t.font.regular,
      fontSize: t.pt(LOOK.size.contacts),
      color: NEAR_BLACK,
      marginBottom: 1,
    },
    thickRule: {
      borderBottomWidth: LOOK.headerRule.width,
      borderBottomColor: color(LOOK.headerRule.color),
      marginBottom: LOOK.space.underHeaderRule,
    },
    // Section heading
    sectionHeadingRow: {
      flexDirection: "row",
      alignItems: "center",
      marginBottom: LOOK.space.underHeading,
      marginTop: t.sectionSpacing,
    },
    sectionHeadingLabel: {
      fontFamily: t.font.bold,
      fontSize: t.fontSize,
      color: ACCENT,
      textTransform: "uppercase",
      letterSpacing: tracking(t.fontSize),
      marginRight: LOOK.space.headingToRule,
    },
    sectionHeadingRule: {
      flex: 1,
      borderBottomWidth: LOOK.heading.shape.rule.width,
      borderBottomColor: color(LOOK.heading.shape.rule.color),
    },
    // Body
    bodyText: {
      fontSize: t.fontSize,
      marginBottom: 2,
    },
    bold: { fontFamily: t.font.bold },
    italic: { fontFamily: t.font.italic },
    boldItalic: { fontFamily: t.font.boldItalic },
    h2text: {
      fontFamily: t.font.bold,
      fontSize: t.pt(13),
      marginBottom: 3,
      marginTop: 4,
    },
    // Entry rows
    entryTitleBlock: {
      fontFamily: t.font.bold,
      fontSize: t.fontSize,
      color: NEAR_BLACK,
    },
    entryMeta: {
      fontSize: t.pt(LOOK.size.meta),
      color: GRAY,
      marginBottom: 3,
    },
    // List
    listRow: {
      flexDirection: "row",
      marginBottom: 1,
    },
    bullet: {
      width: t.pt(LOOK.size.bullet),
      fontSize: t.fontSize,
      color: ACCENT,
    },
    listText: {
      flex: 1,
      fontSize: t.fontSize,
    },
    // Two-column section
    // Lifted out of ProfessionalTemplate so the settings can reach them
    summaryBlock: { marginBottom: 4 },
    entryBlock: { marginBottom: t.entrySpacing },
    certBlock: { marginBottom: t.certSpacing },
    skillLine: { fontSize: t.fontSize, marginBottom: 2 },
    link: { color: NEAR_BLACK, textDecoration: "none" },
    // Absolute offsets run from the page edge, not the padding; lineHeight 1
    // keeps the number centred in the bottom margin.
    pageNumber: {
      position: "absolute",
      top: A4_HEIGHT - (t.marginVertical + t.pt(9)) / 2,
      left: t.marginHorizontal,
      right: t.marginHorizontal,
      textAlign: "right",
      fontSize: t.pt(PAGE_NUMBER.size),
      lineHeight: 1,
      color: color(PAGE_NUMBER.professional),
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

export type ProfessionalStyles = ReturnType<
  typeof buildProfessionalStyles
>["styles"];
