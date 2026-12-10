import React from "react";
import { Resume, SectionType } from "@/models/profile.model";
import { htmlToPdfNodes } from "@/components/pdf-export/html-to-pdf";
import { sanitizeFilename } from "@/components/pdf-export/download";
import { defaultFontBase, onePdfAtATime, registerFreshPdfFonts } from "@/components/pdf-export/fonts";
import type { HtmlStyleSet } from "@/components/pdf-export/types";
import {
  RESUME_LAYOUT_LABELS,
  defaultResumeExportSettings,
  type ResumeExportSettings,
} from "@/models/resumeExport.model";
import { buildSimpleStyles } from "./styles/simple.styles";
import { buildProfessionalStyles } from "./styles/professional.styles";
import { buildCatalogStyles } from "./styles/catalog.styles";
import {
  catalogTemplate,
  isCatalogTemplate,
} from "@/models/resumeCatalog.model";

export type ResumeHtmlNodes = {
  summary: React.ReactElement[];
  experiences: React.ReactElement[][];
  educations: React.ReactElement[][];
};

// Parse HTML on the main thread before entering react-pdf's rendering context
function buildHtmlNodes(
  resume: Resume,
  htmlStyles: HtmlStyleSet,
): ResumeHtmlNodes {
  const summarySection = resume.ResumeSections?.find(
    (s) => s.sectionType === SectionType.SUMMARY,
  );
  const experienceSection = resume.ResumeSections?.find(
    (s) => s.sectionType === SectionType.EXPERIENCE,
  );
  const educationSection = resume.ResumeSections?.find(
    (s) => s.sectionType === SectionType.EDUCATION,
  );

  return {
    summary: summarySection?.summary?.content
      ? htmlToPdfNodes(summarySection.summary.content, htmlStyles)
      : [],
    experiences:
      experienceSection?.workExperiences?.map((exp) =>
        exp.description ? htmlToPdfNodes(exp.description, htmlStyles) : [],
      ) ?? [],
    educations:
      educationSection?.educations?.map((edu) =>
        edu.description ? htmlToPdfNodes(edu.description, htmlStyles) : [],
      ) ?? [],
  };
}

async function drawResumePdf(
  resume: Resume,
  settings: ResumeExportSettings = defaultResumeExportSettings,
  fontBase: string = defaultFontBase(),
): Promise<{ blob: Blob; filename: string }> {
  const layout = settings.template;

  const { pdf, Font } = await import("@react-pdf/renderer");
  Font.registerHyphenationCallback((word) => [word]);
  registerFreshPdfFonts(Font, fontBase);

  // Branch fully so each sheet narrows to its own template's prop type
  let document: React.ReactElement;
  if (isCatalogTemplate(layout)) {
    const spec = catalogTemplate(layout);
    const { styles, htmlStyles } = buildCatalogStyles(settings, spec);
    const htmlNodes = buildHtmlNodes(resume, htmlStyles);
    const { CatalogResumeDocument } = await import("./CatalogTemplate");
    document = (
      <CatalogResumeDocument
        resume={resume}
        templateId={layout}
        spec={spec}
        htmlNodes={htmlNodes}
        styles={styles}
        showPageNumbers={settings.showPageNumbers}
      />
    );
  } else if (layout === "professional") {
    const { styles, htmlStyles } = buildProfessionalStyles(settings);
    const htmlNodes = buildHtmlNodes(resume, htmlStyles);
    const { ProfessionalResumeDocument } = await import("./ProfessionalTemplate");
    document = (
      <ProfessionalResumeDocument
        resume={resume}
        htmlNodes={htmlNodes}
        styles={styles}
        showPageNumbers={settings.showPageNumbers}
      />
    );
  } else {
    const { styles, htmlStyles } = buildSimpleStyles(settings);
    const htmlNodes = buildHtmlNodes(resume, htmlStyles);
    const { SimpleResumeDocument } = await import("./SimpleTemplate");
    document = (
      <SimpleResumeDocument
        resume={resume}
        htmlNodes={htmlNodes}
        styles={styles}
        showPageNumbers={settings.showPageNumbers}
      />
    );
  }

  const blob = await pdf(document as any).toBlob();
  const filename = `${sanitizeFilename(resume.title, "resume")} - ${RESUME_LAYOUT_LABELS[layout]}.pdf`;
  return { blob, filename };
}

// Through the shared queue: see onePdfAtATime.
export function generateResumePdfBlob(
  resume: Resume,
  settings: ResumeExportSettings = defaultResumeExportSettings,
  fontBase: string = defaultFontBase(),
): Promise<{ blob: Blob; filename: string }> {
  return onePdfAtATime(() => drawResumePdf(resume, settings, fontBase));
}
