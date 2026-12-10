import { StyleSheet } from "@react-pdf/renderer";
import { HtmlStyleSet } from "@/components/pdf-export/types";
import type { ResumeExportSettings } from "@/models/resumeExport.model";
import { MAX_TRACKING_EM, PAGE_NUMBER, SIMPLE_LOOK as LOOK } from "@/models/resumeLook.model";
import { A4_HEIGHT, resumeStyleTokens } from "./tokens";

// The numbers live in resumeLook.model, which the Word file reads as well.
// Letter-spacing above 0.06 em makes a parser read a heading letter by letter:
// "E X P E R I E N C E" (knowledge base, «Каталог шаблонів резюме» §5а).
const color = (hex: string) => `#${hex.toLowerCase()}`;
// Two decimals: 11 × 0.06 is 0.6599999999999999 in floating point.
const tracking = (size: number) => Math.round(size * MAX_TRACKING_EM * 100) / 100;

export function buildSimpleStyles(settings: ResumeExportSettings) {
  const t = resumeStyleTokens(settings);

  const styles = StyleSheet.create({
    page: {
      fontFamily: t.font.regular,
      fontSize: t.fontSize,
      paddingTop: t.marginVertical,
      paddingBottom: t.marginVertical,
      paddingHorizontal: t.marginHorizontal,
      color: color(LOOK.ink),
      lineHeight: t.lineHeight,
    },
    heading: {
      fontSize: t.pt(LOOK.size.name),
      fontFamily: t.font.bold,
      marginBottom: LOOK.space.underName,
    },
    subheading: {
      fontSize: t.pt(LOOK.size.headline),
      marginBottom: LOOK.space.underHeadline,
    },
    contactLine: {
      fontSize: t.pt(LOOK.size.contacts),
      color: color(LOOK.contactsColor),
      marginBottom: 2,
    },
    sectionTitle: {
      fontSize: t.fontSize,
      fontFamily: t.font.bold,
      textTransform: "uppercase",
      letterSpacing: tracking(t.fontSize),
      marginBottom: LOOK.heading.below.padPt,
      marginTop: t.sectionSpacing,
    },
    divider: {
      borderBottomWidth: LOOK.heading.below.width,
      borderBottomColor: color(LOOK.heading.below.color),
      marginBottom: LOOK.space.underHeadingRule,
    },
    bold: { fontFamily: t.font.bold },
    italic: { fontFamily: t.font.italic },
    boldItalic: { fontFamily: t.font.boldItalic },
    bodyText: { fontSize: t.fontSize, marginBottom: 2 },
    entryTitle: {
      fontFamily: t.font.bold,
      fontSize: t.fontSize,
      marginBottom: 1,
    },
    entryMeta: {
      fontSize: t.pt(10),
      color: "#444444",
      marginBottom: 2,
    },
    listRow: {
      flexDirection: "row",
      marginBottom: 1,
    },
    bullet: { width: t.pt(LOOK.size.bullet), fontSize: t.fontSize },
    listText: { flex: 1, fontSize: t.fontSize },
    h2text: {
      fontFamily: t.font.bold,
      fontSize: t.pt(13),
      marginBottom: 3,
      marginTop: 4,
    },
    // R4: one category per line, no label column.
    skillLine: { fontSize: t.fontSize, marginBottom: 3 },
    // Lifted out of SimpleTemplate so the settings can reach them
    headerBlock: { marginBottom: LOOK.space.underHeader },
    contactRow: { flexDirection: "row", flexWrap: "wrap" },
    entryBlock: { marginBottom: t.entrySpacing },
    certBlock: { marginBottom: t.certSpacing },
    link: { color: "#000000", textDecoration: "none" },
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
      color: color(PAGE_NUMBER.simple),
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

export type SimpleStyles = ReturnType<typeof buildSimpleStyles>["styles"];
