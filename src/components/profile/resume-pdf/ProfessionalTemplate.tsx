import React from "react";
import { Document, Link, Page, Text, View } from "@react-pdf/renderer";
import { format } from "date-fns";
import { Resume, ResumeSection, SectionType } from "@/models/profile.model";
import { coerceResumeLang, resumeLevelText, resumeMonthYear, resumePageText, resumeTexts, type ResumeLang } from "@/models/resumeLanguage.model";
import type { ProfessionalStyles } from "./styles/professional.styles";
import { ResumeHtmlNodes } from "./generateResumePdf";
import { extraBlocks } from "./extraEntries";
import { buildContactParts } from "../pdf-contact-parts";

function formatDate(date: Date | undefined | null, lang: ResumeLang): string {
  if (!date) return resumeTexts(lang).present;
  return resumeMonthYear(lang, date);
}

function formatLocation(label: string | undefined): string {
  return label && label !== "Not specified" ? label : "";
}

// Resume builder R4 (2026-12-09): one column, as the ATS rules ask (plan
// «Конструктор резюме» §5, checked by resumeProfessionalAts.spec): the
// contacts under the name, each date in its employer's line, skills one
// category per line, education and certificates one after the other.
const SEP = " · ";
const joined = (...parts: (string | null | undefined | false)[]) =>
  parts.filter(Boolean).join(SEP);

function yearRange(startDate: Date, endDate: Date | null | undefined, lang: ResumeLang): string {
  const start = format(new Date(startDate), "yyyy");
  const end = endDate ? format(new Date(endDate), "yyyy") : resumeTexts(lang).present;
  return `${start} – ${end}`;
}

function SectionHeading({
  title,
  s,
}: {
  title: string;
  s: ProfessionalStyles;
}) {
  return (
    <View style={s.sectionHeadingRow}>
      <Text style={s.sectionHeadingLabel}>{title}</Text>
      <View style={s.sectionHeadingRule} />
    </View>
  );
}

// Renders sections that use licenseOrCertifications (CERTIFICATION, LICENSE, COURSE, etc.)
function CertLikeSection({
  lang,
  section,
  s,
}: {
  lang: ResumeLang;
  section: ResumeSection;
  s: ProfessionalStyles;
}) {
  const entries = section.licenseOrCertifications;
  if (!entries || entries.length === 0) return null;
  return (
    <View>
      <SectionHeading title={section.sectionTitle} s={s} />
      {entries.map((cert, i) => (
        <View key={cert.id ?? i} style={s.certBlock} wrap={false}>
          <Text style={s.entryTitleBlock}>{cert.title}</Text>
          <Text style={s.entryMeta}>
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
            <Text style={s.entryMeta}>{cert.credentialUrl}</Text>
          )}
        </View>
      ))}
    </View>
  );
}

type Props = {
  resume: Resume;
  htmlNodes: ResumeHtmlNodes;
  styles: ProfessionalStyles;
  showPageNumbers: boolean;
};

// A job's title on its own line; the employer, place and dates in the line under it.
function JobEntry({
  lang,
  exp,
  description,
  s,
}: {
  lang: ResumeLang;
  exp: NonNullable<ResumeSection["workExperiences"]>[number];
  description?: React.ReactNode;
  s: ProfessionalStyles;
}) {
  return (
    <View style={s.entryBlock}>
      <View wrap={false}>
        <Text style={s.entryTitleBlock}>{exp.jobTitle.label}</Text>
        <Text style={s.entryMeta}>
          {joined(
            exp.Company.label,
            formatLocation(exp.location?.label),
            `${formatDate(exp.startDate, lang)} – ${formatDate(exp.endDate, lang)}`,
          )}
        </Text>
      </View>
      {description}
    </View>
  );
}

export function ProfessionalResumeDocument({
  resume,
  htmlNodes,
  styles: s,
  showPageNumbers,
}: Props) {
  const lang = coerceResumeLang(resume.language);
  const { ContactInfo, ResumeSections } = resume;
  const find = (type: SectionType) => ResumeSections?.find((sec) => sec.sectionType === type);
  const summarySection = find(SectionType.SUMMARY);
  const skillsSection = find(SectionType.SKILLS);
  const experienceSection = find(SectionType.EXPERIENCE);
  const educationSection = find(SectionType.EDUCATION);
  const certLikeSections =
    ResumeSections?.filter((sec) =>
      [SectionType.CERTIFICATION, SectionType.LICENSE].includes(sec.sectionType),
    ) ?? [];
  // Sections that don't fit the standard categories — rendered as experience-like blocks
  const otherSections =
    ResumeSections?.filter((sec) =>
      [SectionType.COURSE, SectionType.PROJECT, SectionType.OTHER].includes(sec.sectionType),
    ) ?? [];
  const contactParts = buildContactParts(ContactInfo);

  const skillLines = (() => {
    const sorted = [...(skillsSection?.skills ?? [])].sort((a, b) => a.order - b.order);
    const grouped = new Map<string, string[]>();
    for (const sk of sorted) {
      if (!sk.Tag?.label) continue;
      const key = sk.category ?? "";
      grouped.set(key, [...(grouped.get(key) ?? []), sk.Tag.label]);
    }
    return [...grouped.entries()];
  })();

  return (
    <Document
      author={`${ContactInfo?.firstName ?? ""} ${ContactInfo?.lastName ?? ""}`.trim()}
      creator="SkillKlan Job"
      producer="react-pdf"
      title={resume.title}
    >
      <Page size="A4" style={s.page} wrap>
        {ContactInfo && (
          <View style={s.header}>
            <Text style={s.name}>
              {ContactInfo.firstName} {ContactInfo.lastName}
            </Text>
            {ContactInfo.headline ? <Text style={s.headline}>{ContactInfo.headline}</Text> : null}
            {contactParts.length > 0 ? (
              <Text style={s.contactLine}>
                {contactParts.map((part, i) => (
                  <React.Fragment key={i}>
                    {i > 0 ? SEP : null}
                    {part.href ? (
                      <Link src={part.href} style={s.link}>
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

        <View style={s.thickRule} />

        {summarySection?.summary?.content && htmlNodes.summary.length > 0 && (
          <View>
            <SectionHeading title={summarySection.sectionTitle} s={s} />
            <View style={s.summaryBlock}>{htmlNodes.summary}</View>
          </View>
        )}

        {skillsSection && skillLines.length > 0 && (
          <View>
            <SectionHeading title={skillsSection.sectionTitle} s={s} />
            {skillLines.map(([cat, labels]) => (
              <Text key={cat || "__flat"} style={s.skillLine}>
                {cat ? <Text style={s.bold}>{`${cat}: `}</Text> : null}
                {labels.join(SEP)}
              </Text>
            ))}
          </View>
        )}

        {experienceSection?.workExperiences && experienceSection.workExperiences.length > 0 && (
          <View>
            <SectionHeading title={experienceSection.sectionTitle} s={s} />
            {experienceSection.workExperiences.map((exp, i) => (
              <JobEntry lang={lang} key={exp.id ?? i} exp={exp} description={htmlNodes.experiences[i]} s={s} />
            ))}
          </View>
        )}

        {/* Other sections with work-experience-like entries (PROJECT, COURSE, OTHER) */}
        {otherSections.map((sec) => {
          if (sec.workExperiences && sec.workExperiences.length > 0) {
            return (
              <View key={sec.id}>
                <SectionHeading title={sec.sectionTitle} s={s} />
                {sec.workExperiences.map((exp, i) => (
                  <JobEntry lang={lang} key={exp.id ?? i} exp={exp} s={s} />
                ))}
              </View>
            );
          }
          if (sec.licenseOrCertifications && sec.licenseOrCertifications.length > 0) {
            return <CertLikeSection lang={lang} key={sec.id} section={sec} s={s} />;
          }
          return null;
        })}

        {educationSection?.educations && educationSection.educations.length > 0 && (
          <View>
            <SectionHeading title={educationSection.sectionTitle} s={s} />
            {educationSection.educations.map((edu, i) => (
              <View key={edu.id ?? i} style={s.entryBlock} wrap={false}>
                <Text style={s.entryTitleBlock}>
                  {[edu.degree, edu.fieldOfStudy].filter(Boolean).join(", ")}
                </Text>
                <Text style={s.entryMeta}>
                  {joined(edu.institution, yearRange(edu.startDate, edu.endDate, lang))}
                </Text>
              </View>
            ))}
          </View>
        )}

        {certLikeSections.map((sec) => (
          <CertLikeSection lang={lang} key={sec.id} section={sec} s={s} />
        ))}

        {/* Projects, volunteering, languages (R1), full width after the rest */}
        {extraBlocks(ResumeSections, lang).map((block) => (
          <View key={block.heading}>
            {block.entries.map((entry, i) => (
              // The heading goes with the first entry, never alone at the foot of a page.
              <View key={i} style={s.certBlock} wrap={false}>
                {i === 0 && <SectionHeading title={block.heading} s={s} />}
                <Text style={s.entryTitleBlock}>{entry.title}</Text>
                {entry.meta.map((line, j) => (
                  <Text key={`m${j}`} style={s.entryMeta}>{line}</Text>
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
            style={s.pageNumber}
            render={({ pageNumber, totalPages }) =>
              totalPages > 1 ? resumePageText(lang, pageNumber, totalPages) : ""
            }
          />
        )}
      </Page>
    </Document>
  );
}
