import React from "react";
import { Document, Link, Page, Text, View } from "@react-pdf/renderer";
import { Resume, ResumeSection, SectionType } from "@/models/profile.model";
import { coerceResumeLang, resumeLevelText, resumeMonthYear, resumePageText, resumeTexts, type ResumeLang } from "@/models/resumeLanguage.model";
import {
  catalogSectionOrder,
  type CatalogSection,
  type CatalogTemplateId,
  type CatalogTemplateSpec,
} from "@/models/resumeCatalog.model";
import { CATALOG_SEPARATOR } from "@/models/resumeLook.model";
import { buildContactParts } from "../pdf-contact-parts";
import type { CatalogStyles } from "./styles/catalog.styles";
import type { ResumeHtmlNodes } from "./generateResumePdf";

// Dates and headings stay English whatever the interface language (D37).
function formatDate(date: Date | undefined | null, lang: ResumeLang): string {
  if (!date) return resumeTexts(lang).present;
  return resumeMonthYear(lang, date);
}

function formatLocation(label: string | undefined): string {
  return label && label !== "Not specified" ? label : "";
}

function Heading({
  title,
  spec,
  styles,
}: {
  title: string;
  spec: CatalogTemplateSpec;
  styles: CatalogStyles;
}) {
  if (spec.heading === "side-rule") {
    return (
      <View style={styles.sideRuleRow} minPresenceAhead={40}>
        <Text style={styles.heading}>{title}</Text>
        <View style={styles.sideRule} />
      </View>
    );
  }
  if (spec.heading === "center-short" || spec.heading === "short-left") {
    return (
      <View minPresenceAhead={40}>
        <Text style={styles.heading}>{title}</Text>
        <View
          style={
            spec.heading === "center-short"
              ? styles.shortRuleCenter
              : styles.shortRuleLeft
          }
        />
      </View>
    );
  }
  return (
    <Text style={styles.heading} minPresenceAhead={40}>
      {title}
    </Text>
  );
}

// "Employer, City  |  Jan 2026 – Apr 2026": the date range rides on the
// employer's line, so a parser keeps it with the job it belongs to.
function OrgLine({
  place,
  dates,
  spec,
  styles,
}: {
  place: string;
  dates: string;
  spec: CatalogTemplateSpec;
  styles: CatalogStyles;
}) {
  if (spec.datesBelow) {
    return (
      <>
        {place ? <Text style={styles.org}>{place}</Text> : null}
        <Text style={styles.datesBelow}>{dates}</Text>
      </>
    );
  }
  return (
    <Text style={styles.org}>
      {place}
      {place ? <Text style={styles.orgSep}>{CATALOG_SEPARATOR}</Text> : null}
      <Text style={styles.dates}>{dates}</Text>
    </Text>
  );
}

// Plain-text descriptions of the R1 sections: a line that starts with "-", "*"
// or "•" is a bullet, any other line a paragraph.
function PlainText({ text, styles }: { text: string | null | undefined; styles: CatalogStyles }) {
  const lines = (text ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return (
    <>
      {lines.map((line, i) => {
        const bullet = /^[-*•]\s*/.exec(line);
        return bullet ? (
          <View key={i} style={styles.listRow}>
            <Text style={styles.bullet}>•</Text>
            <Text style={styles.listText}>{line.slice(bullet[0].length)}</Text>
          </View>
        ) : (
          <Text key={i} style={styles.bodyText}>
            {line}
          </Text>
        );
      })}
    </>
  );
}


type Props = {
  resume: Resume;
  templateId: CatalogTemplateId;
  spec: CatalogTemplateSpec;
  htmlNodes: ResumeHtmlNodes;
  styles: CatalogStyles;
  showPageNumbers: boolean;
};

export function CatalogResumeDocument({
  resume,
  templateId,
  spec,
  htmlNodes,
  styles,
  showPageNumbers,
}: Props) {
  const lang = coerceResumeLang(resume.language);
  const { ContactInfo, ResumeSections } = resume;
  const find = (type: SectionType): ResumeSection | undefined =>
    ResumeSections?.find((s) => s.sectionType === type);

  const skills = [...(find(SectionType.SKILLS)?.skills ?? [])].sort(
    (a, b) => a.order - b.order,
  );
  const experiences = find(SectionType.EXPERIENCE)?.workExperiences ?? [];
  const educations = find(SectionType.EDUCATION)?.educations ?? [];
  const certs = find(SectionType.CERTIFICATION)?.licenseOrCertifications ?? [];
  const projects = find(SectionType.PROJECT)?.projects ?? [];
  const languages = find(SectionType.LANGUAGE)?.languages ?? [];
  const volunteering = find(SectionType.VOLUNTEERING)?.volunteering ?? [];
  const contactParts = buildContactParts(ContactInfo);

  const body = (key: CatalogSection): React.ReactNode => {
    switch (key) {
      case "summary":
      case "profile":
      case "quals":
        return htmlNodes.summary.length > 0 ? (
          <View style={styles.summary}>{htmlNodes.summary}</View>
        ) : null;
      case "skills": {
        if (skills.length === 0) return null;
        const groups = new Map<string, string[]>();
        for (const s of skills) {
          const label = s.Tag?.label;
          if (!label) continue;
          const cat = s.category ?? "";
          groups.set(cat, [...(groups.get(cat) ?? []), label]);
        }
        return [...groups.entries()].map(([cat, labels]) => (
          <Text key={cat || "__flat"} style={styles.skillLine}>
            {cat ? <Text style={styles.skillCat}>{`${cat}: `}</Text> : null}
            {labels.join(", ")}
          </Text>
        ));
      }
      case "experience":
        if (experiences.length === 0) return null;
        return experiences.map((exp, i) => (
          <View key={exp.id ?? i} style={i === 0 ? styles.firstEntry : styles.entry}>
            <View wrap={false}>
              <Text style={styles.entryTitle}>{exp.jobTitle?.label}</Text>
              <OrgLine
                place={[exp.Company?.label, formatLocation(exp.location?.label)]
                  .filter(Boolean)
                  .join(", ")}
                dates={`${formatDate(exp.startDate, lang)} – ${formatDate(exp.endDate, lang)}`}
                spec={spec}
                styles={styles}
              />
            </View>
            {htmlNodes.experiences[i]}
          </View>
        ));
      case "education":
        if (educations.length === 0) return null;
        return educations.map((edu, i) => (
          <View key={edu.id ?? i} style={i === 0 ? styles.firstEntry : styles.entry}>
            <View wrap={false}>
              <Text style={styles.entryTitle}>
                {[edu.degree, edu.fieldOfStudy].filter(Boolean).join(", ") ||
                  edu.institution}
              </Text>
              <OrgLine
                place={[edu.institution, formatLocation(edu.location?.label)]
                  .filter(Boolean)
                  .join(", ")}
                dates={`${formatDate(edu.startDate, lang)} – ${formatDate(edu.endDate, lang)}`}
                spec={spec}
                styles={styles}
              />
            </View>
            {htmlNodes.educations[i]}
          </View>
        ));
      case "projects":
        if (projects.length === 0) return null;
        return projects.map((p, i) => {
          // A project may have no dates; then only the role, if any, rides on
          // the second line.
          const dates = p.startDate
            ? `${formatDate(p.startDate, lang)} – ${p.endDate ? formatDate(p.endDate, lang) : resumeTexts(lang).present}`
            : "";
          return (
            <View key={p.id ?? i} style={i === 0 ? styles.firstEntry : styles.entry}>
              <View wrap={false}>
                <Text style={styles.entryTitle}>{p.name}</Text>
                {dates ? (
                  <OrgLine place={p.role ?? ""} dates={dates} spec={spec} styles={styles} />
                ) : p.role ? (
                  <Text style={styles.org}>{p.role}</Text>
                ) : null}
                {p.url ? <Text>{p.url}</Text> : null}
              </View>
              <PlainText text={p.description} styles={styles} />
            </View>
          );
        });
      case "volunteering":
        if (volunteering.length === 0) return null;
        return volunteering.map((v, i) => (
          <View key={v.id ?? i} style={i === 0 ? styles.firstEntry : styles.entry}>
            <View wrap={false}>
              <Text style={styles.entryTitle}>{v.role}</Text>
              <OrgLine
                place={v.organization}
                dates={`${formatDate(v.startDate, lang)} – ${formatDate(v.endDate, lang)}`}
                spec={spec}
                styles={styles}
              />
            </View>
            <PlainText text={v.description} styles={styles} />
          </View>
        ));
      case "languages":
        if (languages.length === 0) return null;
        return languages.map((l, i) => (
          <Text key={l.id ?? i} style={styles.skillLine}>
            <Text style={styles.skillCat}>{`${l.name}: `}</Text>
            {resumeLevelText(lang, l.level)}
          </Text>
        ));
      case "courses":
      case "certifications":
        if (certs.length === 0) return null;
        return certs.map((cert, i) => {
          const dates = [cert.issueDate, cert.expirationDate]
            .filter(Boolean)
            .map((d) => formatDate(d, lang))
            .join(" – ");
          return (
            <View key={cert.id ?? i} style={i === 0 ? styles.firstEntry : styles.entry} wrap={false}>
              <Text style={styles.entryTitle}>{cert.title}</Text>
              {cert.organization || dates ? (
                <Text style={styles.org}>
                  {cert.organization}
                  {cert.organization && dates ? (
                    <Text style={styles.orgSep}>{CATALOG_SEPARATOR}</Text>
                  ) : null}
                  {dates ? <Text style={styles.dates}>{dates}</Text> : null}
                </Text>
              ) : null}
              {cert.credentialUrl ? <Text>{cert.credentialUrl}</Text> : null}
            </View>
          );
        });
    }
  };

  const sections = catalogSectionOrder(templateId)
    .map((key) => ({ key, content: body(key) }))
    .filter((s) => s.content !== null);

  return (
    <Document
      author={`${ContactInfo?.firstName ?? ""} ${ContactInfo?.lastName ?? ""}`.trim()}
      creator="SkillKlan Job"
      producer="react-pdf"
      title={resume.title}
    >
      <Page size="A4" style={styles.page} wrap>
        {spec.topBand ? <View style={styles.topBand} /> : null}
        {ContactInfo && (
          <View style={styles.header}>
            <Text style={styles.name}>
              {`${ContactInfo.firstName ?? ""} ${ContactInfo.lastName ?? ""}`.trim()}
            </Text>
            {ContactInfo.headline ? (
              <Text style={styles.headline}>{ContactInfo.headline}</Text>
            ) : null}
            {contactParts.length > 0 ? (
              <Text style={styles.contacts}>
                {contactParts.map((part, i) => (
                  <React.Fragment key={i}>
                    {i > 0 ? <Text style={styles.contactSep}>{CATALOG_SEPARATOR}</Text> : null}
                    {part.href ? (
                      <Link src={part.href} style={styles.link}>
                        {part.text}
                      </Link>
                    ) : (
                      part.text
                    )}
                  </React.Fragment>
                ))}
              </Text>
            ) : null}
          </View>
        )}

        {sections.map(({ key, content }, i) => (
          <View key={key} style={i === 0 ? [styles.section, styles.firstSection] : styles.section}>
            <Heading title={resumeTexts(lang).headings[key]} spec={spec} styles={styles} />
            {content}
          </View>
        ))}

        {showPageNumbers && (
          <Text
            fixed
            style={styles.pageNumber}
            render={({ pageNumber, totalPages }) =>
              totalPages > 1 ? resumePageText(lang, pageNumber, totalPages) : ""
            }
          />
        )}
      </Page>
    </Document>
  );
}
