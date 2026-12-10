import React from "react";
import { Document, Link, Page, Text, View } from "@react-pdf/renderer";
import { Resume, SectionType } from "@/models/profile.model";
import { coerceResumeLang, resumeLevelText, resumeMonthYear, resumePageText, resumeTexts, type ResumeLang } from "@/models/resumeLanguage.model";
import { buildContactParts } from "../pdf-contact-parts";
import type { SimpleStyles } from "./styles/simple.styles";
import { ResumeHtmlNodes } from "./generateResumePdf";
import { extraBlocks } from "./extraEntries";

function formatDate(date: Date | undefined | null, lang: ResumeLang): string {
  if (!date) return resumeTexts(lang).present;
  return resumeMonthYear(lang, date);
}

function formatLocation(label: string | undefined): string {
  return label && label !== "Not specified" ? label : "";
}

// Resume builder R4 (2026-12-09): plain one column, as the ATS rules ask
// (plan «Конструктор резюме» §5, checked by resumeBuiltinTemplatesAts.spec):
// a job's employer, place and dates in one line, skills one category per
// line with no label column.
const SEP = " · ";
const joined = (...parts: (string | null | undefined | false)[]) =>
  parts.filter(Boolean).join(SEP);

function SectionHeading({
  title,
  styles,
}: {
  title: string;
  styles: SimpleStyles;
}) {
  return (
    <View>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.divider} />
    </View>
  );
}

type Props = {
  resume: Resume;
  htmlNodes: ResumeHtmlNodes;
  styles: SimpleStyles;
  showPageNumbers: boolean;
};

export function SimpleResumeDocument({
  resume,
  htmlNodes,
  styles,
  showPageNumbers,
}: Props) {
  const lang = coerceResumeLang(resume.language);
  const { ContactInfo, ResumeSections } = resume;

  const skillsSection = ResumeSections?.find(
    (s) => s.sectionType === SectionType.SKILLS,
  );
  const experienceSection = ResumeSections?.find(
    (s) => s.sectionType === SectionType.EXPERIENCE,
  );
  const educationSection = ResumeSections?.find(
    (s) => s.sectionType === SectionType.EDUCATION,
  );
  const certificationSection = ResumeSections?.find(
    (s) => s.sectionType === SectionType.CERTIFICATION,
  );

  const contactParts = buildContactParts(ContactInfo);

  return (
    <Document
      author={`${ContactInfo?.firstName ?? ""} ${ContactInfo?.lastName ?? ""}`.trim()}
      creator="SkillKlan Job"
      producer="react-pdf"
      title={resume.title}
    >
      <Page size="A4" style={styles.page} wrap>
        {/* Header */}
        {ContactInfo && (
          <View style={styles.headerBlock}>
            <Text style={styles.heading}>
              {ContactInfo.firstName} {ContactInfo.lastName}
            </Text>
            {ContactInfo.headline ? (
              <Text style={styles.subheading}>{ContactInfo.headline}</Text>
            ) : null}
            {contactParts.length > 0 ? (
              <View style={styles.contactRow}>
                {contactParts.map((part, i) => (
                  <Text key={i} style={styles.contactLine}>
                    {i > 0 ? " · " : ""}
                    {part.href ? (
                      <Link src={part.href} style={styles.link}>
                        {part.text}
                      </Link>
                    ) : (
                      part.text
                    )}
                  </Text>
                ))}
              </View>
            ) : null}
          </View>
        )}

        {/* Summary */}
        {htmlNodes.summary.length > 0 && (
          <View>
            <SectionHeading title="Summary" styles={styles} />
            {htmlNodes.summary}
          </View>
        )}

        {/* Skills */}
        {skillsSection?.skills && skillsSection.skills.length > 0 && (() => {
          const sorted = [...skillsSection.skills].sort((a, b) => a.order - b.order);
          const grouped = new Map<string, typeof sorted>();
          for (const s of sorted) {
            const key = s.category ?? "";
            if (!grouped.has(key)) grouped.set(key, []);
            grouped.get(key)!.push(s);
          }
          const hasCategories = Array.from(grouped.keys()).some((k) => k !== "");
          return (
            <View>
              <SectionHeading title={skillsSection.sectionTitle} styles={styles} />
              {hasCategories ? (
                Array.from(grouped.entries()).map(([cat, items]) => (
                  <Text key={cat || "__flat"} style={styles.skillLine}>
                    {cat ? <Text style={styles.bold}>{`${cat}: `}</Text> : null}
                    {items.map((s) => s.Tag?.label).filter(Boolean).join(SEP)}
                  </Text>
                ))
              ) : (
                <Text style={styles.bodyText}>
                  {sorted.map((s) => s.Tag?.label).filter(Boolean).join(" · ")}
                </Text>
              )}
            </View>
          );
        })()}

        {/* Experience */}
        {experienceSection?.workExperiences &&
          experienceSection.workExperiences.length > 0 && (
            <View>
              <SectionHeading title={experienceSection.sectionTitle} styles={styles} />
              {experienceSection.workExperiences.map((exp, i) => (
                <View key={exp.id ?? i} style={styles.entryBlock}>
                  <View wrap={false}>
                    <Text style={styles.entryTitle}>{exp.jobTitle.label}</Text>
                    <Text style={styles.entryMeta}>
                      {joined(
                        exp.Company.label,
                        formatLocation(exp.location?.label),
                        `${formatDate(exp.startDate, lang)} – ${formatDate(exp.endDate, lang)}`,
                      )}
                    </Text>
                  </View>
                  {htmlNodes.experiences[i]}
                </View>
              ))}
            </View>
          )}

        {/* Education */}
        {educationSection?.educations &&
          educationSection.educations.length > 0 && (
            <View>
              <SectionHeading title={educationSection.sectionTitle} styles={styles} />
              {educationSection.educations.map((edu, i) => (
                <View key={edu.id ?? i} style={styles.entryBlock}>
                  <View wrap={false}>
                    <Text style={styles.entryTitle}>{edu.institution}</Text>
                    <Text style={styles.entryMeta}>
                      {joined(
                        [edu.degree, edu.fieldOfStudy].filter(Boolean).join(", "),
                        formatLocation(edu.location?.label),
                        `${formatDate(edu.startDate, lang)} – ${edu.endDate ? formatDate(edu.endDate, lang) : resumeTexts(lang).present}`,
                      )}
                    </Text>
                  </View>
                  {htmlNodes.educations[i]}
                </View>
              ))}
            </View>
          )}

        {/* Certifications */}
        {certificationSection?.licenseOrCertifications &&
          certificationSection.licenseOrCertifications.length > 0 && (
            <View>
              <SectionHeading title={certificationSection.sectionTitle} styles={styles} />
              {certificationSection.licenseOrCertifications.map((cert, i) => (
                <View key={cert.id ?? i} style={styles.certBlock} wrap={false}>
                  <Text style={styles.entryTitle}>{cert.title}</Text>
                  <Text style={styles.entryMeta}>
                    {joined(
                      cert.organization,
                      [
                        cert.issueDate ? formatDate(cert.issueDate, lang) : null,
                        cert.expirationDate ? formatDate(cert.expirationDate, lang) : null,
                      ]
                        .filter(Boolean)
                        .join(" – "),
                    )}
                  </Text>
                  {cert.credentialUrl && (
                    <Text style={styles.entryMeta}>{cert.credentialUrl}</Text>
                  )}
                </View>
              ))}
            </View>
          )}
        {/* Projects, volunteering, languages (R1) */}
        {extraBlocks(ResumeSections, lang).map((block) => (
          <View key={block.heading}>
            {block.entries.map((entry, i) => (
              // The heading goes with the first entry, never alone at the foot of a page.
              <View key={i} style={styles.certBlock} wrap={false}>
                {i === 0 && <SectionHeading title={block.heading} styles={styles} />}
                <Text style={styles.entryTitle}>{entry.title}</Text>
                {entry.meta.map((line, j) => (
                  <Text key={`m${j}`} style={styles.entryMeta}>{line}</Text>
                ))}
                {entry.body.map((line, j) => (
                  <Text key={`b${j}`}>{line}</Text>
                ))}
              </View>
            ))}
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
