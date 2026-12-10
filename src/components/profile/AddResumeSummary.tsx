import { FormShell, FormShellFooter } from "./form-shell/FormShell";
import { useInlineAutosave } from "./form-shell/useInlineAutosave";
import { useForm } from "react-hook-form";

import { AddSummarySectionFormSchema } from "@/models/addSummaryForm.schema";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "../ui/form";
import { Input } from "../ui/input";
import { useEffect, useTransition, useRef } from "react";
import { toastSuccess, toastError } from "@/lib/toast";
import { z } from "zod";
import TiptapEditor from "../TiptapEditor";
import { useFeatures } from "@/context/FeaturesContext";
import {
  addResumeSummary,
  updateResumeSummary,
} from "@/actions/profile.actions";
import { ResumeSection } from "@/models/profile.model";
import { useTranslations } from "@/i18n/client";

interface AddResumeSummaryProps {
  // Edited in the page beside the live preview, saving by itself (R2b).
  inline?: boolean;
  resumeId: string | undefined;
  dialogOpen: boolean;
  setDialogOpen: (e: boolean) => void;
  summaryToEdit?: ResumeSection | null;
}

function AddResumeSummary({
  resumeId,
  dialogOpen,
  setDialogOpen,
  summaryToEdit,
  inline,
}: AddResumeSummaryProps) {
  const [isPending, startTransition] = useTransition();
  const t = useTranslations("profile");
  const { resumeTemplates } = useFeatures();

  const pageTitle = summaryToEdit
    ? t("summary.editTitle")
    : t("summary.addTitle");
  const pageDescription = summaryToEdit
    ? t("summary.editDescription")
    : t("summary.addDescription");

  const form = useForm<z.infer<typeof AddSummarySectionFormSchema>>({
    resolver: zodResolver(AddSummarySectionFormSchema),
    defaultValues: {
      resumeId,
      sectionTitle: "",
    },
  });

  const { reset, formState } = form;

  const seeded = useRef(false);
  useEffect(() => {
    // In the page the form is seeded once: a save refreshes the resume, and
    // seeding again would overwrite what is being typed.
    if (inline) {
      if (seeded.current) return;
      seeded.current = true;
    }
    if (summaryToEdit) {
      reset(
        {
          id: summaryToEdit.id,
          sectionTitle: summaryToEdit.sectionTitle,
          sectionType: summaryToEdit.sectionType,
          content: summaryToEdit.summary?.content!,
        },
        {
          keepDefaultValues: true,
        }
      );
    }
  }, [inline, summaryToEdit, reset]);

  const persist = (data: z.infer<typeof AddSummarySectionFormSchema>) =>
    summaryToEdit ? updateResumeSummary(data) : addResumeSummary(data);
  const autosave = useInlineAutosave(form, persist, !!inline && !!summaryToEdit);

  const onSubmit = (data: z.infer<typeof AddSummarySectionFormSchema>) => {
    startTransition(async () => {
      const res = await persist(data);
      if (!res.success) {
        toastError(res.message);
      } else {
        reset();
        setDialogOpen(false);
        toastSuccess(
          summaryToEdit ? t("summary.updated") : t("summary.created"),
        );
      }
    });
  };

  const closeDialog = () => setDialogOpen(false);

  return (
    <FormShell
      inline={inline}
      open={dialogOpen}
      onOpenChange={setDialogOpen}
      title={pageTitle}
      description={pageDescription}
      dialogClassName="lg:max-h-screen overflow-y-scroll"
    >
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            className="grid grid-cols-1 md:grid-cols-2 gap-4 p-2"
          >
            {/* SECTION TITLE */}
            <div className="md:col-span-2">
              <FormField
                control={form.control}
                name="sectionTitle"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("sections.sectionTitle")}</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        placeholder={t("summary.sectionTitlePlaceholder")}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            {/* SUMMARY CONTENT */}
            <div className="md:col-span-2">
              <FormField
                control={form.control}
                name="content"
                render={({ field }) => (
                  <FormItem className="flex flex-col">
                    <FormLabel>{t("summary.contentLabel")}</FormLabel>
                    <FormControl>
                      <TiptapEditor field={field} />
                    </FormControl>
                    {/* Resume builder R7: what a strong entry for a middle role says (D178). */}
                    {resumeTemplates && <FormDescription>{t("summary.contentHint")}</FormDescription>}
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <FormShellFooter
              inline={inline}
              autosave={autosave}
              onCancel={closeDialog}
              isPending={isPending}
              saveDisabled={!formState.isDirty}
            />
          </form>
        </Form>
    </FormShell>
  );
}

export default AddResumeSummary;
