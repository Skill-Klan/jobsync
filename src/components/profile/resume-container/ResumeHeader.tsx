"use client";
import type { RefObject } from "react";
import { ArrowLeft, FileDown, LayoutTemplate, MoreVertical, Sparkles, Star } from "lucide-react";
import type { Resume } from "@/models/profile.model";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { CardTitle } from "../../ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../ui/dropdown-menu";
import AddResumeSection, { AddResumeSectionRef } from "../AddResumeSection";
import { DownloadFileButton } from "../DownloadFileButton";
import { ResumeFilePreviewButton } from "../ResumeFilePreview";
import { useFeatures } from "@/context/FeaturesContext";
import { useTranslations } from "@/i18n/client";
import { ResumeLanguageTabs } from "./ResumeLanguageTabs";

export function ResumeHeader({
  resume,
  title,
  isDefault,
  resumeSectionRef,
  onBack,
  onReview,
  onExport,
  onSetDefault,
  onTemplates,
}: {
  resume: Resume;
  title: string;
  isDefault: boolean;
  resumeSectionRef: RefObject<AddResumeSectionRef | null>;
  onBack: () => void;
  onReview: () => void;
  onExport: () => void;
  onSetDefault: () => void;
  // Resume builder R3: the template gallery; absent while «Шаблони резюме» is off.
  onTemplates?: () => void;
}) {
  const t = useTranslations("profile");
  const { ai, resumeTemplates } = useFeatures();
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Button
          title={t("buttons.goBack")}
          size="sm"
          variant="outline"
          onClick={onBack}
        >
          <ArrowLeft />
        </Button>
        <CardTitle className="min-w-0 truncate">
          {resume.FileId && resume.File?.filePath
            ? DownloadFileButton(
                resume.id!,
                resume.File?.filePath,
                title,
                resume.File?.fileName,
              )
            : title}
        </CardTitle>
        {resume.FileId && resume.File?.filePath && (
          <ResumeFilePreviewButton
            resumeId={resume.id!}
            title={title}
          />
        )}
        {/* R7 (D179): the resume's languages, while «Шаблони резюме» is on. */}
        {/* A resume that is only a file has nothing to translate yet. */}
        {resumeTemplates && resume.id && !(resume.FileId && !resume.ResumeSections?.length) && (
          <ResumeLanguageTabs resume={resume} />
        )}
        {isDefault && (
          <Badge className="border-transparent bg-green-600 text-white hover:bg-green-600/90">
            {t("badges.default")}
          </Badge>
        )}
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        {onTemplates && (
          <Button
            className="h-8 gap-1 cursor-pointer"
            onClick={onTemplates}
            size="sm"
            variant="outline"
          >
            <LayoutTemplate className="h-3.5 w-3.5" />
            {t("templateGallery.open")}
          </Button>
        )}
        <AddResumeSection resume={resume} ref={resumeSectionRef} />
        {ai && (
        <Button
          className="h-8 gap-1 cursor-pointer"
          onClick={onReview}
          size="sm"
          variant="outline"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span className="sr-only sm:not-sr-only sm:whitespace-nowrap">
            {t("resumePage.review")}
          </span>
        </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="outline">
              <MoreVertical className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem className="cursor-pointer" onClick={onExport}>
              <FileDown className="h-4 w-4 mr-2" />
              {/* The dialog offers Word too while «Шаблони резюме» is on (R6). */}
              {t(resumeTemplates ? "buttons.exportToPdfOrWord" : "buttons.exportToPdf")}
            </DropdownMenuItem>
            {!isDefault && (
              <DropdownMenuItem
                className="cursor-pointer"
                onClick={onSetDefault}
              >
                <Star className="h-4 w-4 mr-2" />
                {t("buttons.setAsDefault")}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
