"use client";
import { PlusCircle } from "lucide-react";
import { Button } from "../ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu";
import AddContactInfo from "./AddContactInfo";
import { forwardRef, useImperativeHandle, useState } from "react";
import {
  ContactInfo,
  Resume,
  ResumeSection,
  SectionType,
} from "@/models/profile.model";
import AddResumeSummary from "./AddResumeSummary";
import AddExperience from "./AddExperience";
import AddEducation from "./AddEducation";
import AddCertification from "./AddCertification";
import AddSkills from "./AddSkills";
import { useTranslations } from "@/i18n/client";
import { useFeatures } from "@/context/FeaturesContext";
import { ResumeExtraDialog, type ResumeExtraEntry } from "./ResumeExtras";

interface AddResumeSectionProps {
  resume: Resume;
}

export interface AddResumeSectionRef {
  openContactInfoDialog: (c: ContactInfo) => void;
  openSummaryDialog: (s: ResumeSection) => void;
  openExperienceDialog: (s: ResumeSection) => void;
  openEducationDialog: (s: ResumeSection) => void;
  openCertificationDialog: (s: ResumeSection) => void;
  openSkillsDialog: (s: ResumeSection) => void;
  openExtraDialog: (target: ResumeExtraEntry) => void;
}

const AddResumeSection = forwardRef<AddResumeSectionRef, AddResumeSectionProps>(
  ({ resume }, ref) => {
    const t = useTranslations("profile");
    // Projects, languages, volunteering: with the catalog templates (R1).
    const { resumeTemplates } = useFeatures();
    const [extraTarget, setExtraTarget] = useState<ResumeExtraEntry | null>(null);
    const [contactInfoDialogOpen, setContactInfoDialogOpen] = useState(false);
    const [summaryDialogOpen, setSummaryDialogOpen] = useState(false);
    const [experienceDialogOpen, setExperienceDialogOpen] = useState(false);
    const [educationDialogOpen, setEducationDialogOpen] = useState(false);
    const [certificationDialogOpen, setCertificationDialogOpen] =
      useState(false);
    const [skillsDialogOpen, setSkillsDialogOpen] = useState(false);
    const [contactInfoToEdit, setContactInfoToEdit] =
      useState<ContactInfo | null>(null);
    const [summaryToEdit, setSummaryToEdit] = useState<ResumeSection | null>(
      null,
    );
    const [experienceToEdit, setExperienceToEdit] =
      useState<ResumeSection | null>(null);
    const [educationToEdit, setEducationToEdit] =
      useState<ResumeSection | null>(null);
    const [certificationToEdit, setCertificationToEdit] =
      useState<ResumeSection | null>(null);
    const [skillsToEdit, setSkillsToEdit] = useState<ResumeSection | null>(
      null,
    );
    useImperativeHandle(ref, () => ({
      openContactInfoDialog(contactInfo: ContactInfo) {
        setContactInfoDialogOpen(true);
        setContactInfoToEdit({ ...contactInfo });
      },
      openSummaryDialog(summarySection: ResumeSection) {
        setSummaryDialogOpen(true);
        setSummaryToEdit({ ...summarySection });
      },
      openExperienceDialog(experienceSection: ResumeSection) {
        setExperienceDialogOpen(true);
        setExperienceToEdit({ ...experienceSection });
      },
      openEducationDialog(educationSection: ResumeSection) {
        setEducationDialogOpen(true);
        setEducationToEdit({ ...educationSection });
      },
      openCertificationDialog(certificationSection: ResumeSection) {
        setCertificationDialogOpen(true);
        setCertificationToEdit({ ...certificationSection });
      },
      openSkillsDialog(skillsSection: ResumeSection) {
        setSkillsDialogOpen(true);
        setSkillsToEdit({ ...skillsSection });
      },
      openExtraDialog(target: ResumeExtraEntry) {
        setExtraTarget(target);
      },
    }));
    const summarySection = resume?.ResumeSections?.find(
      (section) => section.sectionType === SectionType.SUMMARY,
    );
    const experienceSection = resume?.ResumeSections?.find(
      (section) => section.sectionType === SectionType.EXPERIENCE,
    );
    const educationSection = resume?.ResumeSections?.find(
      (section) => section.sectionType === SectionType.EDUCATION,
    );
    const certificationSection = resume?.ResumeSections?.find(
      (section) => section.sectionType === SectionType.CERTIFICATION,
    );
    const skillsSection = resume?.ResumeSections?.find(
      (section) => section.sectionType === SectionType.SKILLS,
    );
    const resetExperienceToEdit = () => {
      setExperienceToEdit(null);
    };
    const resetEducationToEdit = () => {
      setEducationToEdit(null);
    };
    const resetCertificationToEdit = () => {
      setCertificationToEdit(null);
    };
    const openContactInfoDialog = () => setContactInfoDialogOpen(true);
    const openSummaryDialog = () => setSummaryDialogOpen(true);
    const openExperienceDialog = () => {
      if (experienceToEdit) {
        resetExperienceToEdit();
      }
      setExperienceDialogOpen(true);
    };
    const openEducationDialog = () => {
      if (educationToEdit) {
        resetEducationToEdit();
      }
      setEducationDialogOpen(true);
    };
    const openCertificationDialog = () => {
      if (certificationToEdit) {
        resetCertificationToEdit();
      }
      setCertificationDialogOpen(true);
    };
    const openSkillsDialog = () => {
      setSkillsToEdit(null);
      setSkillsDialogOpen(true);
    };
    return (
      <>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1 cursor-pointer"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              <span className="sr-only sm:not-sr-only sm:whitespace-nowrap">
                {t("sections.addSection")}
              </span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-56">
            <DropdownMenuGroup>
              <DropdownMenuItem
                className="cursor-pointer"
                onClick={openContactInfoDialog}
                disabled={!!resume?.ContactInfo}
              >
                {t("sections.addContactInfo")}
              </DropdownMenuItem>
              <DropdownMenuItem
                className="cursor-pointer"
                onClick={openSummaryDialog}
                disabled={!!summarySection}
              >
                {t("sections.addSummary")}
              </DropdownMenuItem>
              <DropdownMenuItem
                className="cursor-pointer"
                onClick={openSkillsDialog}
                disabled={!!skillsSection}
              >
                {t("sections.addSkills")}
              </DropdownMenuItem>
              <DropdownMenuItem
                className="cursor-pointer"
                onClick={openExperienceDialog}
              >
                {t("sections.addExperience")}
              </DropdownMenuItem>
              <DropdownMenuItem
                className="cursor-pointer"
                onClick={openEducationDialog}
              >
                {t("sections.addEducation")}
              </DropdownMenuItem>
              <DropdownMenuItem
                className="cursor-pointer"
                onClick={openCertificationDialog}
              >
                {t("sections.addCertification")}
              </DropdownMenuItem>
              {resumeTemplates && (
                <>
                  <DropdownMenuItem
                    className="cursor-pointer"
                    onClick={() => setExtraTarget({ kind: "project" })}
                  >
                    {t("sections.addProject")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="cursor-pointer"
                    onClick={() => setExtraTarget({ kind: "language" })}
                  >
                    {t("sections.addLanguage")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="cursor-pointer"
                    onClick={() => setExtraTarget({ kind: "volunteering" })}
                  >
                    {t("sections.addVolunteering")}
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <AddContactInfo
          resumeId={resume?.id}
          dialogOpen={contactInfoDialogOpen}
          setDialogOpen={setContactInfoDialogOpen}
          contactInfoToEdit={contactInfoToEdit}
        />
        <AddResumeSummary
          resumeId={resume?.id}
          dialogOpen={summaryDialogOpen}
          setDialogOpen={setSummaryDialogOpen}
          summaryToEdit={summaryToEdit}
        />
        <AddExperience
          resumeId={resume?.id}
          sectionId={experienceSection?.id}
          dialogOpen={experienceDialogOpen}
          setDialogOpen={setExperienceDialogOpen}
          experienceToEdit={experienceToEdit!}
        />
        <AddEducation
          resumeId={resume?.id}
          sectionId={educationSection?.id}
          dialogOpen={educationDialogOpen}
          setDialogOpen={setEducationDialogOpen}
          educationToEdit={educationToEdit!}
        />
        <AddCertification
          resumeId={resume?.id}
          sectionId={certificationSection?.id}
          dialogOpen={certificationDialogOpen}
          setDialogOpen={setCertificationDialogOpen}
          certificationToEdit={certificationToEdit!}
        />
        <AddSkills
          resumeId={resume?.id}
          dialogOpen={skillsDialogOpen}
          setDialogOpen={setSkillsDialogOpen}
          skillsToEdit={skillsToEdit}
        />
        <ResumeExtraDialog
          resumeId={resume?.id}
          target={extraTarget}
          onOpenChange={(open) => !open && setExtraTarget(null)}
        />
      </>
    );
  },
);

AddResumeSection.displayName = "AddResumeSection";

export default AddResumeSection;
