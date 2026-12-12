"use client";
import {
  Resume,
  ResumeSection,
  SectionType,
  withoutExtraSections,
} from "@/models/profile.model";
import { ResumeExtrasCard, type ResumeExtraEntry, type ResumeExtraKind } from "./ResumeExtras";
import { deleteResumeEntry } from "@/actions/profile/resumeExtras";
import { Card, CardHeader, CardTitle } from "../ui/card";
import { AddResumeSectionRef } from "./AddResumeSection";
import ContactInfoCard from "./ContactInfoCard";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toastSuccess, toastError, toastActionResult } from "@/lib/toast";
import SummarySectionCard from "./SummarySectionCard";
import ExperienceCard from "./ExperienceCard";
import EducationCard from "./EducationCard";
import CertificationCard from "./CertificationCard";
import SkillsSectionCard from "./SkillsSectionCard";
import { ReviewDetails } from "./ReviewDetails";
import { useAgentChat } from "@/components/agent/AgentChatProvider";
import type { ResumeReviewData } from "@/models/ai.schemas";
import { ExportPdfDialog } from "./ExportPdfDialog";
import { Sparkles } from "lucide-react";
import {
  deleteCertification,
  deleteSkillsSection,
  setDefaultResume,
} from "@/actions/profile.actions";
import { DeleteAlertDialog } from "../DeleteAlertDialog";
import { ResumeHeader } from "./resume-container/ResumeHeader";
import { ResumeTranslationNote } from "./resume-container/ResumeLanguageTabs";
import { ImportReviewBanner } from "./resume-container/ImportReviewBanner";
import { StructureWithAiCard } from "./resume-container/StructureWithAiCard";
import {
  AttachPdfDialog,
  ClearChatBeforeReviewDialog,
  DiscardImportDialog,
} from "./resume-container/ResumeDialogs";
import { useResumeImport } from "./resume-container/useResumeImport";
import { useResumePdfExport } from "./resume-container/useResumePdfExport";
import { useResumeDocxExport } from "./resume-container/useResumeDocxExport";
import { useResumeExportSettings } from "./resume-container/useResumeExportSettings";
import {
  RESUME_FORM_PANEL_ID,
  ResumeLivePreview,
  useWideScreen,
} from "./resume-container/ResumeLivePreview";
import {
  ResumeMobileTabs,
  type ResumeMobileView,
} from "./resume-container/ResumeMobileTabs";
import { ResumeReadiness } from "./resume-container/ResumeReadiness";
import { ResumeTemplateGallery } from "./resume-container/ResumeTemplateGallery";
import {
  ResumeInlineEditor,
  inlineEditPlace,
  type InlineEditTarget,
} from "./resume-container/ResumeInlineEditor";
import { useTranslations } from "@/i18n/client";
import { cn } from "@/lib/utils";
import { useFeatures } from "@/context/FeaturesContext";

function ResumeContainer({
  resume: storedResume,
  defaultResumeId,
  original,
}: {
  resume: Resume;
  defaultResumeId?: string | null;
  // R7 (D179): the resume this one is the other-language version of.
  original?: Resume | null;
}) {
  const router = useRouter();
  const t = useTranslations("profile");
  const { ai, resumeTemplates } = useFeatures();
  // Projects, languages and volunteering come with the catalog templates: while
  // «Шаблони резюме» is off they are not shown here nor exported to PDF.
  const resume = useMemo(
    () => (resumeTemplates ? storedResume : withoutExtraSections(storedResume)),
    [storedResume, resumeTemplates],
  );
  // Resume builder R2: with «Шаблони резюме» on, the look is the resume's own
  // and is shared by the live preview beside the sections and the export dialog.
  const look = useResumeExportSettings(resumeTemplates, storedResume);
  const goBack = () => router.back();
  const isDefault = !!resume?.id && resume.id === defaultResumeId;
  const [setDefaultConfirmOpen, setSetDefaultConfirmOpen] = useState(false);
  const {
    open: openChat,
    sendMessage,
    clear: clearChat,
    approvalPending,
  } = useAgentChat();
  const [showClearChatConfirm, setShowClearChatConfirm] = useState(false);
  const parsedReviewData = useMemo(() => {
    if (!resume.reviewData) return null;
    try {
      return JSON.parse(resume.reviewData) as ResumeReviewData;
    } catch {
      return null;
    }
  }, [resume.reviewData]);
  const resumeSectionRef = useRef<AddResumeSectionRef>(null);
  // R2b: with «Шаблони резюме» on, an entry opens for editing in the page.
  const [inlineEdit, setInlineEdit] = useState<InlineEditTarget | null>(null);
  const edit = (target: InlineEditTarget, inDialog: () => void) =>
    resumeTemplates ? setInlineEdit(target) : inDialog();
  const inlinePlace = inlineEdit ? inlineEditPlace(inlineEdit) : null;
  const editorUnder = (card: string) =>
    inlineEdit && inlinePlace?.card === card ? (
      <ResumeInlineEditor
        key={inlinePlace.key}
        resumeId={resume?.id}
        target={inlineEdit}
        onClose={() => setInlineEdit(null)}
        resume={resume}
        original={resumeTemplates ? original : null}
      />
    ) : null;
  const [showExportDialog, setShowExportDialog] = useState(false);
  const [showTemplateGallery, setShowTemplateGallery] = useState(false);
  // R5 (D173): below 1024 px the preview is a tab at the foot of the page.
  const wide = useWideScreen();
  const [mobileView, setMobileView] = useState<ResumeMobileView>("form");
  const tabs = resumeTemplates && !wide;
  // Hidden, not unmounted: an entry open for editing keeps its text and its
  // pending autosave while the person looks at the PDF.
  const formHidden = tabs && mobileView === "preview";
  // The preview opens at its top; back on the form, the person is where they
  // left it — mid-way down a long resume, next to the entry being edited.
  const formScroll = useRef(0);
  const scrollAfterSwitch = useRef<number | null>(null);
  const showMobileView = (next: ResumeMobileView) => {
    if (next === mobileView) return;
    if (next === "preview") formScroll.current = window.scrollY;
    scrollAfterSwitch.current = next === "preview" ? 0 : formScroll.current;
    setMobileView(next);
  };
  // After the switch has rendered: the page is only as tall as the shown tab.
  useEffect(() => {
    const top = scrollAfterSwitch.current;
    if (top === null) return;
    scrollAfterSwitch.current = null;
    window.scrollTo({ top });
  }, [mobileView]);
  const [showDiscardImportConfirm, setShowDiscardImportConfirm] =
    useState(false);

  const {
    pendingCards,
    importTruncated,
    unrecognizedSections,
    importMode,
    aiModel,
    aiReady,
    ollamaConnected,
    connectionError,
    isStructuring,
    handleAcceptCard,
    handleDiscardCard,
    handleDiscardImport,
    handleStructureWithAI,
  } = useResumeImport(resume);

  const {
    showAttachConfirm,
    setShowAttachConfirm,
    handleExportPdf,
    handleAttachChoice,
    cancelAttach,
  } = useResumePdfExport(resume);
  const { handleExportDocx } = useResumeDocxExport(resume);

  const { title, ContactInfo, ResumeSections } = resume ?? {};
  const summarySection = ResumeSections?.find(
    (s) => s.sectionType === SectionType.SUMMARY,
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
  const skillsSection = ResumeSections?.find(
    (s) => s.sectionType === SectionType.SKILLS,
  );
  const extraSections = (
    [
      ["project", SectionType.PROJECT],
      ["language", SectionType.LANGUAGE],
      ["volunteering", SectionType.VOLUNTEERING],
    ] as const
  ).flatMap(([kind, type]) => {
    const section = ResumeSections?.find((s) => s.sectionType === type);
    return section ? [{ kind, section }] : [];
  });
  const handleDeleteExtra = async (kind: ResumeExtraKind, id: string) => {
    const result = await deleteResumeEntry(kind, id);
    toastActionResult(result, {
      success: t("resumePage.entryDeleted"),
      onSuccess: () => router.refresh(),
    });
  };

  // Panel first so a failed clear can never leave the button looking dead,
  // and the review is sent either way — a conversation that would not clear
  // is no reason to withhold it.
  const startReview = async () => {
    openChat();
    try {
      await clearChat();
    } catch {
      // Reported by the action itself; the review still goes out.
    }
    void sendMessage({ parts: [{ type: "text", text: `Review ${title}` }] });
  };

  const onReviewClick = () => {
    if (approvalPending) {
      setShowClearChatConfirm(true);
      return;
    }
    void startReview();
  };

  const openContactInfoDialog = () =>
    edit({ kind: "contact", contactInfo: ContactInfo! }, () =>
      resumeSectionRef.current?.openContactInfoDialog(ContactInfo!),
    );
  const openSummaryDialogForEdit = () =>
    edit({ kind: "summary", section: summarySection! }, () =>
      resumeSectionRef.current?.openSummaryDialog(summarySection!),
    );
  const openExperienceDialogForEdit = (experienceId: string) => {
    const section: ResumeSection = {
      ...experienceSection!,
      workExperiences: experienceSection?.workExperiences?.filter(
        (exp) => exp.id === experienceId,
      ),
    };
    edit({ kind: "experience", section }, () =>
      resumeSectionRef.current?.openExperienceDialog(section),
    );
  };
  const openEducationDialogForEdit = (educationId: string) => {
    const section: ResumeSection = {
      ...educationSection!,
      educations: educationSection?.educations?.filter(
        (edu) => edu.id === educationId,
      ),
    };
    edit({ kind: "education", section }, () =>
      resumeSectionRef.current?.openEducationDialog(section),
    );
  };
  const openSkillsDialogForEdit = () => {
    edit({ kind: "skills", section: skillsSection! }, () =>
      resumeSectionRef.current?.openSkillsDialog(skillsSection!),
    );
  };
  const handleDeleteSkillsSection = async () => {
    if (!skillsSection?.id) return;
    const result = await deleteSkillsSection(skillsSection.id);
    toastActionResult(result, {
      success: t("resumePage.skillsDeleted"),
      onSuccess: () => router.refresh(),
    });
  };

  const openCertificationDialogForEdit = (certificationId: string) => {
    const section: ResumeSection = {
      ...certificationSection!,
      licenseOrCertifications:
        certificationSection?.licenseOrCertifications?.filter(
          (cert) => cert.id === certificationId,
        ),
    };
    edit({ kind: "certification", section }, () =>
      resumeSectionRef.current?.openCertificationDialog(section),
    );
  };
  const handleDeleteCertification = async (certificationId: string) => {
    const result = await deleteCertification(certificationId);
    toastActionResult(result, {
      success: t("resumePage.certificationDeleted"),
      onSuccess: () => router.refresh(),
    });
  };

  const isEmptyResume =
    !ContactInfo && (!ResumeSections || ResumeSections.length === 0);
  const showStructureWithAI =
    ai && isEmptyResume && !!resume.File?.filePath && aiReady && !importMode;
  // A resume made from a file and nothing else yet: point at the file (the
  // Preview button), not at filling sections by hand. The AI card above has its
  // own text when it is shown.
  const showFileHint =
    isEmptyResume && !!resume.File?.filePath && !importMode && !showStructureWithAI;

  const handleSetDefault = async () => {
    if (!resume?.id) return;
    const { success, message } = await setDefaultResume(resume.id);
    if (success) {
      toastSuccess(t("resumePage.nowDefault"));
      router.refresh();
    } else {
      toastError(message);
    }
  };

  return (
    <>
      <ResumeHeader
        resume={resume}
        title={title}
        isDefault={isDefault}
        resumeSectionRef={resumeSectionRef}
        onBack={goBack}
        onReview={onReviewClick}
        onExport={() => setShowExportDialog(true)}
        onSetDefault={() => setSetDefaultConfirmOpen(true)}
        onTemplates={
          resumeTemplates ? () => setShowTemplateGallery(true) : undefined
        }
      />

      {resumeTemplates && (
        <ResumeTranslationNote resume={resume} originalTitle={original?.title} />
      )}

      {resumeTemplates && (
        <ResumeTemplateGallery
          open={showTemplateGallery}
          onOpenChange={setShowTemplateGallery}
          current={look.settings.template}
          onChoose={(template) => look.setSettings({ ...look.settings, template })}
          language={resume.language}
        />
      )}

      <DeleteAlertDialog
        pageTitle={t("deleteItem.resume")}
        open={setDefaultConfirmOpen}
        onOpenChange={setSetDefaultConfirmOpen}
        onDelete={handleSetDefault}
        alertTitle={t("resumePage.changeDefaultTitle")}
        alertDescription={t("resumePage.changeDefaultDescription")}
        actionLabel={t("buttons.setAsDefault")}
        actionVariant="default"
      />

      {parsedReviewData && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="h-4 w-4" />
              {t("resumePage.aiReview")}
            </CardTitle>
            <ReviewDetails reviewData={parsedReviewData} />
          </CardHeader>
        </Card>
      )}

      {/* IMPORT REVIEW BANNER */}
      {importMode && (pendingCards.length > 0 || isStructuring) && (
        <ImportReviewBanner
          pendingCards={pendingCards}
          isStructuring={isStructuring}
          importTruncated={importTruncated}
          unrecognizedSections={unrecognizedSections}
          onAccept={handleAcceptCard}
          onDiscard={handleDiscardCard}
          onDiscardImport={() => setShowDiscardImportConfirm(true)}
        />
      )}

      {/* STRUCTURE WITH AI BUTTON (empty imported resume, AI available) */}
      {showStructureWithAI && (
        <StructureWithAiCard
          aiModel={aiModel}
          ollamaConnected={ollamaConnected}
          connectionError={connectionError}
          isStructuring={isStructuring}
          onStructure={handleStructureWithAI}
        />
      )}

      {showFileHint && (
        <p className="px-1 py-4 text-sm text-muted-foreground">{t("resumePage.fileHint")}</p>
      )}

      <div
        className={
          resumeTemplates
            ? cn(
                "lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start lg:gap-4",
                // At least a screen tall, so the tabs below, sticky to the
                // bottom, sit at the foot of the screen on a short resume too.
                tabs && "min-h-[calc(100dvh-8rem)]",
              )
            : undefined
        }
      >
        <div
          className="min-w-0"
          id={tabs ? RESUME_FORM_PANEL_ID : undefined}
          role={tabs ? "tabpanel" : undefined}
          hidden={formHidden}
        >
          {resumeTemplates && <ResumeReadiness resume={resume} />}
          {/* SAVED SECTIONS */}
          {ContactInfo && (
            <ContactInfoCard
              contactInfo={ContactInfo}
              openDialog={openContactInfoDialog}
            />
          )}
          {editorUnder("contact")}
          {summarySection && (
            <SummarySectionCard
              summarySection={summarySection}
              openDialogForEdit={openSummaryDialogForEdit}
            />
          )}
          {editorUnder("summary")}
          {skillsSection && (
            <SkillsSectionCard
              skillsSection={skillsSection}
              openDialogForEdit={openSkillsDialogForEdit}
              onDelete={handleDeleteSkillsSection}
            />
          )}
          {editorUnder("skills")}
          {experienceSection && (
            <ExperienceCard
              experienceSection={experienceSection}
              openDialogForEdit={openExperienceDialogForEdit}
            />
          )}
          {editorUnder("experience")}
          {educationSection && (
            <EducationCard
              educationSection={educationSection}
              openDialogForEdit={openEducationDialogForEdit}
            />
          )}
          {editorUnder("education")}
          {certificationSection && (
            <CertificationCard
              certificationSection={certificationSection}
              openDialogForEdit={openCertificationDialogForEdit}
              onDelete={handleDeleteCertification}
            />
          )}
          {editorUnder("certification")}
          {extraSections.map(({ kind, section }) => (
            <div key={kind}>
            <ResumeExtrasCard
              key={kind}
              kind={kind}
              section={section}
              onEdit={(target: ResumeExtraEntry) =>
                edit({ kind: "extra", target }, () =>
                  resumeSectionRef.current?.openExtraDialog(target),
                )
              }
              onDelete={handleDeleteExtra}
            />
            {editorUnder(kind)}
            </div>
          ))}
        </div>
        {resumeTemplates && (
          <ResumeLivePreview
            resume={resume}
            look={look}
            wide={wide}
            tabOpen={formHidden}
          />
        )}
      </div>
      {tabs && <ResumeMobileTabs view={mobileView} onChange={showMobileView} />}

      {/* PDF EXPORT PREVIEW + SETTINGS */}
      <ExportPdfDialog
        open={showExportDialog}
        onOpenChange={setShowExportDialog}
        resume={resume}
        onExport={handleExportPdf}
        onExportDocx={resumeTemplates ? handleExportDocx : undefined}
        look={resumeTemplates ? look : undefined}
      />

      <AttachPdfDialog
        open={showAttachConfirm}
        onOpenChange={setShowAttachConfirm}
        onChoice={handleAttachChoice}
        onCancel={cancelAttach}
      />

      <ClearChatBeforeReviewDialog
        open={showClearChatConfirm}
        onOpenChange={setShowClearChatConfirm}
        onConfirm={() => void startReview()}
      />

      <DiscardImportDialog
        open={showDiscardImportConfirm}
        onOpenChange={setShowDiscardImportConfirm}
        onConfirm={handleDiscardImport}
      />
    </>
  );
}

export default ResumeContainer;
