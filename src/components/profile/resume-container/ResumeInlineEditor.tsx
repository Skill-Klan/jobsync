"use client";
import type { ContactInfo, Resume, ResumeSection } from "@/models/profile.model";
import { ResumeOriginalHint } from "./ResumeLanguageTabs";
import { originalLines } from "./resumeOriginal";
import AddContactInfo from "../AddContactInfo";
import AddResumeSummary from "../AddResumeSummary";
import AddSkills from "../AddSkills";
import AddExperience from "../AddExperience";
import AddEducation from "../AddEducation";
import AddCertification from "../AddCertification";
import { ResumeExtraDialog, type ResumeExtraEntry } from "../ResumeExtras";

// Resume builder R2b (owner 2026-12-09): with «Шаблони резюме» on, an entry
// is edited in the page, under its section, and saves by itself while the
// live preview beside it redraws. Adding a new entry still opens a dialog.
export type InlineEditTarget =
  | { kind: "contact"; contactInfo: ContactInfo }
  | { kind: "summary"; section: ResumeSection }
  | { kind: "skills"; section: ResumeSection }
  | { kind: "experience"; section: ResumeSection }
  | { kind: "education"; section: ResumeSection }
  | { kind: "certification"; section: ResumeSection }
  | { kind: "extra"; target: ResumeExtraEntry };

// Which card the editor opens under, and a key that gives every entry a fresh form.
export function inlineEditPlace(target: InlineEditTarget): { card: string; key: string } {
  switch (target.kind) {
    case "contact":
      return { card: "contact", key: "contact" };
    case "summary":
    case "skills":
      return { card: target.kind, key: target.kind };
    case "experience":
      return { card: "experience", key: `experience:${target.section.workExperiences?.[0]?.id}` };
    case "education":
      return { card: "education", key: `education:${target.section.educations?.[0]?.id}` };
    case "certification":
      return {
        card: "certification",
        key: `certification:${target.section.licenseOrCertifications?.[0]?.id}`,
      };
    case "extra":
      return {
        card: target.target.kind,
        key: `${target.target.kind}:${target.target.entry?.id ?? "new"}`,
      };
  }
}

export function ResumeInlineEditor({
  resumeId,
  target,
  onClose,
  resume,
  original,
}: {
  resumeId: string | undefined;
  target: InlineEditTarget;
  onClose: () => void;
  // R7 (D179): on the other-language version, the resume it was made from;
  // the entry being edited shows its original above the form.
  resume?: Resume;
  original?: Resume | null;
}) {
  const lines = resume && original ? originalLines(target, resume, original) : null;
  const form = <EditorForm resumeId={resumeId} target={target} onClose={onClose} />;
  return lines ? (
    <div>
      <ResumeOriginalHint lines={lines} language={original?.language} />
      {form}
    </div>
  ) : (
    form
  );
}

function EditorForm({
  resumeId,
  target,
  onClose,
}: {
  resumeId: string | undefined;
  target: InlineEditTarget;
  onClose: () => void;
}) {
  const setOpen = (open: boolean) => {
    if (!open) onClose();
  };
  const common = { inline: true, resumeId, dialogOpen: true, setDialogOpen: setOpen };
  switch (target.kind) {
    case "contact":
      return <AddContactInfo {...common} contactInfoToEdit={target.contactInfo} />;
    case "summary":
      return <AddResumeSummary {...common} summaryToEdit={target.section} />;
    case "skills":
      return <AddSkills {...common} skillsToEdit={target.section} />;
    case "experience":
      return <AddExperience {...common} sectionId={target.section.id} experienceToEdit={target.section} />;
    case "education":
      return <AddEducation {...common} sectionId={target.section.id} educationToEdit={target.section} />;
    case "certification":
      return (
        <AddCertification {...common} sectionId={target.section.id} certificationToEdit={target.section} />
      );
    case "extra":
      return (
        <ResumeExtraDialog inline resumeId={resumeId} target={target.target} onOpenChange={setOpen} />
      );
  }
}
