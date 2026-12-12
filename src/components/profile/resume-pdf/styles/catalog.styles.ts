import { StyleSheet } from "@react-pdf/renderer";
import { HtmlStyleSet } from "@/components/pdf-export/types";
import type { ResumeExportSettings } from "@/models/resumeExport.model";
import type { CatalogTemplateSpec } from "@/models/resumeCatalog.model";
import {
  CATALOG_BIG_SUMMARY,
  CATALOG_BULLET_WIDTH,
  PAGE_NUMBER,
  CATALOG_HEADING_GAP,
  CATALOG_HEADING_LOOK,
  CATALOG_INK,
  CATALOG_SHORT_RULE,
  CATALOG_SIDE_RULE,
  CATALOG_TEXT,
  CATALOG_TOP_BAND,
  MAX_TRACKING_EM,
  catalogHeaderRules,
  catalogNameScale,
  catalogSectionRules,
  type HeadingLook,
  type ShortRule,
} from "@/models/resumeLook.model";
import { A4_HEIGHT, resumeStyleTokens } from "./tokens";

// ATS rules every catalog sheet follows (the owner's ATS check, D169):
//   - letter-spacing at most 0.06 em: wider, and a parser reads "E X P …";
//   - capitals by textTransform, never small caps drawn from smaller capitals;
//   - one column: no label gutter, no right-aligned date column — a date sits
//     on its employer's line;
//   - black text on white; grey only for secondary lines.
// The numbers live in resumeLook.model, which the Word file reads as well.
const color = (hex: string) => `#${hex.toLowerCase()}`;

function headingStyle(look: HeadingLook, fs: number) {
  return {
    fontSize: fs * look.scale,
    ...(look.caps
      ? { textTransform: "uppercase" as const, letterSpacing: fs * (look.tracking ?? MAX_TRACKING_EM) }
      : {}),
    ...(look.color ? { color: color(look.color) } : {}),
    ...(look.center ? { textAlign: "center" as const } : {}),
    ...(look.underline ? { textDecoration: "underline" as const } : {}),
    // A heading with a rule shape leaves the space under it to the shape.
    ...(look.shape ? { marginBottom: 0 } : {}),
    ...(look.below
      ? {
          borderBottomWidth: look.below.width,
          borderBottomColor: color(look.below.color),
          ...(look.below.pad ? { paddingBottom: fs * look.below.pad } : {}),
        }
      : {}),
    ...(look.above
      ? {
          borderTopWidth: look.above.width,
          borderTopColor: color(look.above.color),
          ...(look.above.pad ? { paddingTop: fs * look.above.pad } : {}),
        }
      : {}),
  };
}

export function buildCatalogStyles(
  settings: ResumeExportSettings,
  spec: CatalogTemplateSpec,
) {
  const t = resumeStyleTokens(settings);
  const fs = t.fontSize;
  const nameSize = fs * catalogNameScale(spec.header);
  const look = CATALOG_HEADING_LOOK[spec.heading];
  const headerRules = catalogHeaderRules(spec);
  const sectionRules = catalogSectionRules(spec);
  const shortRule = (r: ShortRule) => ({
    width: r.length,
    borderBottomWidth: r.rule.width,
    borderBottomColor: color(r.rule.color),
    marginTop: fs * r.above,
    marginBottom: fs * r.below,
  });

  const headingBase = {
    fontFamily: t.font.bold,
    lineHeight: 1.25,
    marginBottom: fs * CATALOG_HEADING_GAP,
  };

  const styles = StyleSheet.create({
    page: {
      fontFamily: t.font.regular,
      fontSize: fs,
      paddingTop: t.marginVertical,
      paddingBottom: t.marginVertical,
      paddingHorizontal: t.marginHorizontal,
      color: color(CATALOG_INK),
      lineHeight: t.lineHeight,
    },
    topBand: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      height: CATALOG_TOP_BAND.width,
      backgroundColor: color(CATALOG_TOP_BAND.color),
    },
    header: {
      marginBottom: fs * CATALOG_TEXT.headerGap,
      textAlign: spec.header === "center" ? "center" : "left",
      ...(headerRules.below
        ? {
            borderBottomWidth: headerRules.below.width,
            borderBottomColor: color(headerRules.below.color),
            paddingBottom: fs * (headerRules.below.pad ?? 0),
          }
        : {}),
      ...(headerRules.above
        ? {
            borderTopWidth: headerRules.above.width,
            borderTopColor: color(headerRules.above.color),
            paddingTop: fs * (headerRules.above.pad ?? 0),
          }
        : {}),
    },
    name: {
      fontFamily: spec.header === "left-big" ? t.font.regular : t.font.bold,
      fontSize: nameSize,
      lineHeight: 1.08,
    },
    headline: {
      fontSize: fs * CATALOG_TEXT.headline.scale,
      marginTop: fs * CATALOG_TEXT.headline.gap,
      color: color(CATALOG_TEXT.headline.color),
    },
    contacts: {
      fontSize: fs * CATALOG_TEXT.contacts.scale,
      marginTop: fs * CATALOG_TEXT.contacts.gap,
      color: color(CATALOG_TEXT.contacts.color),
      ...(headerRules.contactsAbove
        ? {
            borderTopWidth: headerRules.contactsAbove.width,
            borderTopColor: color(headerRules.contactsAbove.color),
            paddingTop: fs * (headerRules.contactsAbove.pad ?? 0),
            marginTop: fs * headerRules.contactsAbove.gap,
          }
        : {}),
    },
    contactSep: { color: color(CATALOG_TEXT.separator) },
    link: { color: color(CATALOG_TEXT.contacts.color), textDecoration: "none" },
    section: {
      marginTop: t.sectionSpacing,
      ...(sectionRules.leftBar
        ? {
            borderLeftWidth: sectionRules.leftBar.width,
            borderLeftColor: color(sectionRules.leftBar.color),
            paddingLeft: fs * (sectionRules.leftBar.pad ?? 0),
          }
        : {}),
      ...(sectionRules.divider
        ? {
            borderTopWidth: sectionRules.divider.width,
            borderTopColor: color(sectionRules.divider.color),
            paddingTop: fs * (sectionRules.divider.pad ?? 0),
          }
        : {}),
    },
    firstSection: { marginTop: 0 },
    heading: { ...headingBase, ...headingStyle(look, fs) },
    // The rule beside or under a heading is a shape, never a character a
    // parser could read into the heading.
    sideRuleRow: { flexDirection: "row", alignItems: "center", marginBottom: fs * CATALOG_HEADING_GAP },
    sideRule: {
      flexGrow: 1,
      borderBottomWidth: CATALOG_SIDE_RULE.rule.width,
      borderBottomColor: color(CATALOG_SIDE_RULE.rule.color),
      marginLeft: fs * CATALOG_SIDE_RULE.gap,
    },
    shortRuleCenter: { alignSelf: "center", ...shortRule(CATALOG_SHORT_RULE.center) },
    shortRuleLeft: shortRule(CATALOG_SHORT_RULE.left),
    entry: { marginTop: t.entrySpacing },
    firstEntry: { marginTop: 0 },
    entryTitle: { fontFamily: t.font.bold },
    org: { fontFamily: t.font.italic, color: color(CATALOG_TEXT.org) },
    dates: { fontFamily: t.font.regular, color: color(CATALOG_TEXT.dates) },
    datesBelow: {
      fontSize: fs * CATALOG_TEXT.datesBelow.scale,
      color: color(CATALOG_TEXT.datesBelow.color),
    },
    orgSep: { fontFamily: t.font.regular, color: color(CATALOG_TEXT.separator) },
    summary: spec.bigSummary
      ? { fontSize: fs * CATALOG_BIG_SUMMARY.scale, lineHeight: CATALOG_BIG_SUMMARY.lineHeight }
      : {},
    skillLine: { marginBottom: 1 },
    skillCat: { fontFamily: t.font.bold },
    bold: { fontFamily: t.font.bold },
    italic: { fontFamily: t.font.italic },
    boldItalic: { fontFamily: t.font.boldItalic },
    bodyText: { marginBottom: 2 },
    listRow: { flexDirection: "row", marginTop: 1.5 },
    bullet: { width: fs * CATALOG_BULLET_WIDTH },
    listText: { flex: 1 },
    h2text: { fontFamily: t.font.bold, marginTop: 3, marginBottom: 2 },
    pageNumber: {
      position: "absolute",
      top: A4_HEIGHT - (t.marginVertical + t.pt(9)) / 2,
      left: t.marginHorizontal,
      right: t.marginHorizontal,
      textAlign: "right",
      fontSize: t.pt(PAGE_NUMBER.size),
      lineHeight: 1,
      color: color(PAGE_NUMBER.catalog),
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
