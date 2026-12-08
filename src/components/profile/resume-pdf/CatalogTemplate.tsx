import React from "react";
import { Document, Link, Page, Text, View } from "@react-pdf/renderer";
import { format } from "date-fns";
import { Resume, ResumeSection, SectionType } from "@/models/profile.model";
import {
  CATALOG_HEADINGS,
  catalogSectionOrder,
  type CatalogSection,
  type CatalogTemplateId,
  type CatalogTemplateSpec,
} from "@/models/resumeCatalog.model";
import { buildContactParts } from "../pdf-contact-parts";
import type { CatalogStyles } from "./styles/catalog.styles";
import type { ResumeHtmlNodes } from "./generateResumePdf";

// Dates and headings stay English whatever the interface language (D37).
function formatDate(date: Date | undefined | null): string {
  if (!date) return "Present";
  return format(new Date(date), "MMM yyyy");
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
      {place ? <Text style={styles.orgSep}>{" | "}</Text> : null}
      <Text style={styles.dates}>{dates}</Text>
    </Text>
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
  const { ContactInfo, ResumeSections } = resume;
  const find = (type: SectionType): ResumeSection | undefined =>
    ResumeSections?.find((s) => s.sectionType === type);

  const skills = [...(find(SectionType.SKILLS)?.skills ?? [])].sort(
    (a, b) => a.order - b.order,
  );
  const experiences = find(SectionType.EXPERIENCE)?.workExperiences ?? [];
  const educations = find(SectionType.EDUCATION)?.educations ?? [];
  const certs = find(SectionType.CERTIFICATION)?.licenseOrCertifications ?? [];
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
                dates={`${formatDate(exp.startDate)} – ${formatDate(exp.endDate)}`}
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
                dates={`${formatDate(edu.startDate)} – ${formatDate(edu.endDate)}`}
                spec={spec}
                styles={styles}
              />
            </View>
            {htmlNodes.educations[i]}
          </View>
        ));
      case "courses":
      case "certifications":
        if (certs.length === 0) return null;
        return certs.map((cert, i) => {
          const dates = [cert.issueDate, cert.expirationDate]
            .filter(Boolean)
            .map((d) => formatDate(d))
            .join(" – ");
          return (
            <View key={cert.id ?? i} style={i === 0 ? styles.firstEntry : styles.entry} wrap={false}>
              <Text style={styles.entryTitle}>{cert.title}</Text>
              {cert.organization || dates ? (
                <Text style={styles.org}>
                  {cert.organization}
                  {cert.organization && dates ? (
                    <Text style={styles.orgSep}>{" | "}</Text>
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
                    {i > 0 ? <Text style={styles.contactSep}>{" | "}</Text> : null}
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
            <Heading title={CATALOG_HEADINGS[key]} spec={spec} styles={styles} />
            {content}
          </View>
        ))}

        {showPageNumbers && (
          <Text
            fixed
            style={styles.pageNumber}
            render={({ pageNumber, totalPages }) =>
              totalPages > 1 ? `Page ${pageNumber} of ${totalPages}` : ""
            }
          />
        )}
      </Page>
    </Document>
  );
}
